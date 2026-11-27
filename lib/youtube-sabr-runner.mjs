import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { BotGuardClient } from 'bgutils-js/botguard';
import { WebPoMinter } from 'bgutils-js/webpo';
import { buildURL, getHeaders, parseLooseJSON, USER_AGENT } from 'bgutils-js/utils';
import {
  Constants,
  Innertube,
  Log,
  Platform,
  UniversalCache,
  YTNodes,
} from 'youtubei.js';
import { SabrStream } from 'googlevideo/sabr-stream';
import { buildSabrFormat, EnabledTrackTypes } from 'googlevideo/utils';

Log.setLevel(Log.Level.NONE);

Platform.shim.eval = async (data) => {
  return vm.runInNewContext(`(function(){ ${data.output} })()`, Object.create(null), {
    timeout: 5000,
  });
};

const INNERTUBE_CACHE_DIR = path.resolve(os.tmpdir(), 'tooljinie_innertube_cache');
const REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

async function createWebPoMinterAndVisitor() {
  const dom = new JSDOM(
    '<!DOCTYPE html><html><head><title></title></head><body></body></html>',
    {
      url: 'https://www.youtube.com/',
      referrer: 'https://www.youtube.com/',
    }
  );

  const pageHtml = await (
    await fetch('https://www.youtube.com/', {
      headers: {
        accept: '*/*',
        'accept-language': 'en-US,en;q=0.7',
        'user-agent': USER_AGENT,
      },
    })
  ).text();

  const ytConfigRaw = pageHtml.match(/ytcfg\.set\((\{[\s\S]+?\})\);/)?.[1];
  if (!ytConfigRaw) throw new Error('Could not locate ytcfg in YouTube HTML.');
  const ytCfg = JSON.parse(ytConfigRaw);
  dom.window.yt = { config_: ytCfg };

  Object.assign(globalThis, {
    yt: dom.window.yt,
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    origin: dom.window.origin,
  });
  if (!('navigator' in globalThis)) {
    Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator });
  }

  const attMatch = pageHtml.match(/window\.ytAtN\(\s*({[\s\S]*?})\s*\)/);
  if (!attMatch?.[1]) throw new Error('Could not locate BotGuard challenge in YouTube HTML.');
  const challenge = parseLooseJSON(attMatch[1])?.R?.bgChallenge;
  if (!challenge?.program || !challenge?.interpreterUrl) {
    throw new Error('Incomplete BotGuard challenge payload.');
  }

  const interpUrl = challenge.interpreterUrl.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue;
  const interpJs = await (await fetch(`https:${interpUrl}`)).text();
  new Function(interpJs)();

  const bgClient = await BotGuardClient.create({
    program: challenge.program,
    globalName: challenge.globalName,
    globalObject: globalThis,
  });

  const webPoSignalOutput = [];
  const botguardResponse = await bgClient.snapshot({ webPoSignalOutput });

  const itRes = await fetch(buildURL('GenerateIT', true), {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify([REQUEST_KEY, botguardResponse]),
  });
  if (!itRes.ok) throw new Error(`Integrity token HTTP ${itRes.status}`);

  const [integrityToken, estimatedTtlSecs, mintRefreshThreshold, websafeFallbackToken] =
    await itRes.json();

  const minter = await WebPoMinter.create(
    { integrityToken, estimatedTtlSecs, mintRefreshThreshold, websafeFallbackToken },
    webPoSignalOutput
  );
  return { minter, visitorData: ytCfg.VISITOR_DATA };
}

async function makeWebPlayerRequest(innertube, videoId, reloadPlaybackContext) {
  const watchEndpoint = new YTNodes.NavigationEndpoint({ watchEndpoint: { videoId } });
  return watchEndpoint.call(innertube.actions, {
    playbackContext: {
      contentPlaybackContext: {
        vis: 0,
        splay: false,
        signatureTimestamp: innertube.session.player?.signature_timestamp,
        ...(reloadPlaybackContext ? { reloadPlaybackContext } : {}),
      },
    },
    contentCheckOk: true,
    racyCheckOk: true,
    client: 'WEB',
    parse: true,
  });
}

function writeWebStreamToFile(webStream, destPath) {
  let bytes = 0;
  const out = fs.createWriteStream(destPath);
  return webStream
    .pipeTo(
      new WritableStream({
        write(chunk) {
          bytes += chunk.length;
          return new Promise((resolve, reject) => {
            out.write(chunk, (err) => (err ? reject(err) : resolve()));
          });
        },
        close() {
          return new Promise((resolve) => out.end(() => resolve()));
        },
        abort(reason) {
          out.destroy(reason instanceof Error ? reason : new Error(String(reason)));
        },
      })
    )
    .then(() => bytes);
}

async function main() {
  const mode = process.argv[2];
  const videoId = process.argv[3];

  if (!VIDEO_ID_REGEX.test(videoId || '')) {
    throw new Error('Invalid YouTube videoId.');
  }

  fs.mkdirSync(INNERTUBE_CACHE_DIR, { recursive: true });
  const { minter: webpoMinter, visitorData } = await createWebPoMinterAndVisitor();
  const innertube = await Innertube.create({
    cache: new UniversalCache(true, INNERTUBE_CACHE_DIR),
    visitor_data: visitorData,
  });

  const playerResponse = await makeWebPlayerRequest(innertube, videoId);
  if (playerResponse.playability_status?.status !== 'OK') {
    throw new Error(
      playerResponse.playability_status?.reason ||
        `Video unplayable: ${playerResponse.playability_status?.status}`
    );
  }

  if (mode === 'metadata') {
    const thumbs = playerResponse.video_details?.thumbnail || [];
    const adaptive = playerResponse.streaming_data?.adaptive_formats || [];
    const heights = Array.from(
      new Set(adaptive.filter((f) => (f.height || 0) >= 144).map((f) => f.height))
    ).sort((a, b) => b - a);
    process.stdout.write(
      JSON.stringify({
        ok: true,
        title: playerResponse.video_details?.title || 'YouTube Video',
        thumbnail: thumbs[0]?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        duration: Number(playerResponse.video_details?.duration || 0),
        heights,
      })
    );
    return;
  }

  const quality = process.argv[4] || '1080p';
  const videoDestPath = process.argv[5] || '';
  const audioDestPath = process.argv[6] || '';

  const rawAbrUrl = playerResponse.streaming_data?.server_abr_streaming_url;
  const serverAbrStreamingUrl = rawAbrUrl
    ? await innertube.session.player?.decipher(rawAbrUrl)
    : undefined;
  const videoPlaybackUstreamerConfig =
    playerResponse.player_config?.media_common_config.media_ustreamer_request_config
      ?.video_playback_ustreamer_config;
  const sabrFormats = playerResponse.streaming_data?.adaptive_formats.map(buildSabrFormat) || [];

  if (!serverAbrStreamingUrl || !videoPlaybackUstreamerConfig || sabrFormats.length === 0) {
    throw new Error('SABR streaming metadata unavailable.');
  }

  const clientName = parseInt(
    Constants.CLIENT_NAME_IDS[innertube.session.context.client.clientName],
    10
  );

  const sabrStream = new SabrStream({
    videoId,
    formats: sabrFormats,
    serverAbrStreamingUrl,
    videoPlaybackUstreamerConfig,
    clientInfo: {
      clientName,
      clientVersion: innertube.session.context.client.clientVersion,
    },
    callbacks: {
      onMintPoToken: () => webpoMinter.mint(videoId),
      onReloadPlayerResponse: async (playbackContext) => {
        const reloaded = await makeWebPlayerRequest(innertube, videoId, playbackContext);
        const rUrl = reloaded.streaming_data?.server_abr_streaming_url;
        const dUrl = rUrl ? await innertube.session.player?.decipher(rUrl) : undefined;
        const cfg =
          reloaded.player_config?.media_common_config.media_ustreamer_request_config
            ?.video_playback_ustreamer_config;
        return { serverAbrStreamingUrl: dUrl, videoPlaybackUstreamerConfig: cfg };
      },
    },
  });

  const isAudioOnly = quality === 'audio';
  const targetQuality = quality === 'best' ? '1080p' : quality;
  const isUltraHd = targetQuality === '2160p' || targetQuality === '1440p';

  const { videoStream, audioStream, selectedFormats } = sabrStream.start({
    enabledTrackTypes: isAudioOnly ? EnabledTrackTypes.AUDIO_ONLY : EnabledTrackTypes.VIDEO_AND_AUDIO,
    audioPreferences: {
      container: 'mp4',
      preferredAudioCodec: 'aac',
      dynamicRangeCompression: false,
      voiceBoost: false,
    },
    ...(isAudioOnly
      ? {}
      : {
          videoPreferences: {
            quality: targetQuality,
            container: isUltraHd ? undefined : 'mp4',
            preferredVideoCodec: isUltraHd ? 'vp9' : 'h264',
          },
        }),
    isPostLiveDvr: Boolean(playerResponse.video_details?.is_post_live_dvr),
  });

  const tasks = [];
  let videoBytes = 0;
  let audioBytes = 0;

  if (!isAudioOnly && videoDestPath && videoStream) {
    tasks.push(writeWebStreamToFile(videoStream, videoDestPath).then((n) => (videoBytes = n)));
  }
  if (audioStream && audioDestPath) {
    tasks.push(writeWebStreamToFile(audioStream, audioDestPath).then((n) => (audioBytes = n)));
  }

  await Promise.all(tasks);

  process.stdout.write(
    JSON.stringify({
      ok: true,
      title: playerResponse.video_details?.title || 'YouTube Video',
      duration: Number(playerResponse.video_details?.duration || 0),
      videoFormat: { mimeType: selectedFormats.videoFormat?.mimeType },
      audioFormat: { mimeType: selectedFormats.audioFormat?.mimeType },
      videoBytes,
      audioBytes,
    })
  );
}

main().catch((err) => {
  process.stderr.write(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
