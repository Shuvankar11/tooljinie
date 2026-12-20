import type { FFmpeg } from '@ffmpeg/ffmpeg';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadingPromise: Promise<FFmpeg> | null = null;

const MAX_BROWSER_STREAM_BYTES = 650 * 1024 * 1024; // 650 MB WASM safety ceiling

function sanitizeBaseFilename(raw: string): string {
  return (raw || 'tooljinie-video')
    .replace(/[\\/*?:"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'tooljinie-video';
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function getBrowserFFmpeg(onStatus?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance) return ffmpegInstance;
  if (ffmpegLoadingPromise) return ffmpegLoadingPromise;

  ffmpegLoadingPromise = (async () => {
    onStatus?.('⚡ Loading in-browser FFmpeg engine...');
    const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
      import('@ffmpeg/ffmpeg'),
      import('@ffmpeg/util'),
    ]);

    const ffmpeg = new FFmpeg();
    const cdnBases = [
      'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm',
      'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm',
    ];

    let loaded = false;
    let lastLoadErr: unknown = null;
    for (const coreBase of cdnBases) {
      try {
        await ffmpeg.load({
          classWorkerURL: new URL('/ffmpeg/worker.js', window.location.origin).href,
          coreURL: await toBlobURL(`${coreBase}/ffmpeg-core.js`, 'text/javascript'),
          wasmURL: await toBlobURL(`${coreBase}/ffmpeg-core.wasm`, 'application/wasm'),
        });
        loaded = true;
        break;
      } catch (err) {
        lastLoadErr = err;
      }
    }

    if (!loaded) {
      throw lastLoadErr instanceof Error ? lastLoadErr : new Error('Failed to load browser FFmpeg engine');
    }

    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await ffmpegLoadingPromise;
  } catch (err) {
    ffmpegLoadingPromise = null;
    throw err;
  }
}

async function readStreamSequentially(
  res: Response,
  totalBytes: number,
  onProgress?: (loadedBytes: number, totalBytes: number) => void
): Promise<Uint8Array> {
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onProgress?.(buf.byteLength, buf.byteLength);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.(loaded, totalBytes);
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Downloads a stream directly from the companion CORS proxy with live byte progress.
 * (Uses a single clean connection per stream since companion proxies throttle multi-range bursts.)
 */
async function fetchStreamBytes(
  url: string,
  expectedSize?: number,
  onProgress?: (loadedBytes: number, totalBytes: number) => void
): Promise<Uint8Array> {
  const candidates = url.includes('chocolatemoo53.com')
    ? Array.from(
        new Set([
          url,
          url.replace(/yt-comp\d+\.chocolatemoo53\.com/, 'yt-comp4.chocolatemoo53.com'),
          url.replace(/yt-comp\d+\.chocolatemoo53\.com/, 'yt-comp6.chocolatemoo53.com'),
          url.replace(/yt-comp\d+\.chocolatemoo53\.com/, 'yt-comp1.chocolatemoo53.com'),
          url.replace(/yt-comp\d+\.chocolatemoo53\.com/, 'yt-comp3.chocolatemoo53.com'),
          url.replace(/yt-comp\d+\.chocolatemoo53\.com/, 'yt-comp5.chocolatemoo53.com'),
        ])
      )
    : [url];

  let res: Response | null = null;
  let lastErr: unknown = null;
  for (const candidateUrl of candidates) {
    try {
      const attempt = await fetch(candidateUrl);
      if (attempt.ok) {
        res = attempt;
        break;
      }
      lastErr = new Error(`Stream fetch failed (HTTP ${attempt.status})`);
    } catch (err) {
      lastErr = err;
    }
  }

  if (!res) {
    throw lastErr instanceof Error ? lastErr : new Error('Stream fetch failed');
  }

  const headerLen = Number(res.headers.get('content-length') || 0);
  const clenParam = Number(res.url.match(/[?&]clen=(\d+)/)?.[1] || 0);
  const totalBytes = headerLen || clenParam || expectedSize || 0;

  if (totalBytes > MAX_BROWSER_STREAM_BYTES) {
    try {
      await res.body?.cancel();
    } catch {
      // Ignore
    }
    throw new Error(
      `This stream is ${formatMb(totalBytes)} which exceeds browser memory limits. Please select 2160p (4K) or 1080p for instant download.`
    );
  }

  return readStreamSequentially(res, totalBytes, onProgress);
}

export interface BrowserMuxProgress {
  percent: number;
  loaded: number;
  total: number;
  speedBps: number;
  etaSec: number;
  detail: string;
}

export interface BrowserMuxResult {
  blobUrl: string;
  filename: string;
  size: number;
}

function getEffectiveBrowserStreamLimit(): number {
  if (typeof navigator === 'undefined') return MAX_BROWSER_STREAM_BYTES;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const memGb = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0);
  if (isMobile || (memGb > 0 && memGb <= 3)) {
    return 240 * 1024 * 1024; // 240 MB mobile safety ceiling; larger files use cloud cache
  }
  return MAX_BROWSER_STREAM_BYTES;
}

/**
 * Downloads video + audio streams directly in the browser at full broadband speed,
 * losslessly stream-copies them with FFmpeg.wasm (-c:v copy -c:a copy +faststart) in ~1-2s,
 * and returns a local Blob URL ready for instant Chrome download with exact file size.
 */
export async function muxVideoAndAudioInBrowser(options: {
  videoProxyUrl: string;
  audioProxyUrl?: string;
  audioWebmProxyUrl?: string;
  videoExt?: string;
  videoSizeApprox?: number;
  title: string;
  isProgressive?: boolean;
  onStatus: (msg: string) => void;
  onProgress?: (info: BrowserMuxProgress) => void;
}): Promise<BrowserMuxResult> {
  const safeName = sanitizeBaseFilename(options.title);
  const startMs = Date.now();
  const isWebm = options.videoExt === 'webm';
  const chosenAudioUrl =
    isWebm && options.audioWebmProxyUrl ? options.audioWebmProxyUrl : options.audioProxyUrl;
  const streamLimit = getEffectiveBrowserStreamLimit();
  if (options.videoSizeApprox && options.videoSizeApprox > streamLimit) {
    throw new Error('File exceeds in-browser memory limit; using cloud preparation.');
  }

  let highestPct = 5;
  const formatProgressMsg = (loaded: number, total: number) => {
    const elapsedSec = Math.max(0.4, (Date.now() - startMs) / 1000);
    const speedBps = loaded / elapsedSec;
    const speedMbps = (speedBps / (1024 * 1024)).toFixed(1);
    const rawPct = total > 0 ? Math.min(92, Math.max(5, Math.round((loaded / total) * 92))) : 15;
    highestPct = Math.max(highestPct, rawPct);
    const etaSec = speedBps > 0 && total > loaded ? Math.max(1, Math.round((total - loaded) / speedBps)) : 0;
    const totalStr = total > 0 ? ` / ${formatMb(total)}` : '';
    const etaStr = etaSec > 0 ? ` • ~${etaSec}s left` : '';
    const detail = `Downloading HD Video + Audio (${formatMb(loaded)}${totalStr} • ${speedMbps} MB/s${etaStr})`;
    options.onProgress?.({
      percent: highestPct,
      loaded,
      total,
      speedBps,
      etaSec,
      detail,
    });
    options.onStatus(`⚡ ${highestPct}% — ${detail}`);
  };

  if (options.isProgressive || !chosenAudioUrl) {
    options.onProgress?.({
      percent: 5,
      loaded: 0,
      total: options.videoSizeApprox || 0,
      speedBps: 0,
      etaSec: 0,
      detail: 'Starting instant download...',
    });
    options.onStatus('⚡ Starting instant download...');
    const bytes = await fetchStreamBytes(
      options.videoProxyUrl,
      options.videoSizeApprox,
      formatProgressMsg
    );
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
    return {
      blobUrl: URL.createObjectURL(blob),
      filename: `${safeName}.mp4`,
      size: blob.size,
    };
  }

  let vLoaded = 0;
  let vTotal = options.videoSizeApprox || 0;
  let aLoaded = 0;
  let aTotal = 0;

  const updateCombinedProgress = () => {
    formatProgressMsg(vLoaded + aLoaded, vTotal + aTotal);
  };

  options.onProgress?.({
    percent: 5,
    loaded: 0,
    total: options.videoSizeApprox || 0,
    speedBps: 0,
    etaSec: 0,
    detail: 'Starting instant HD download...',
  });
  options.onStatus('⚡ Starting instant HD Video + Audio download...');
  const [ffmpeg, videoBytes, audioBytes] = await Promise.all([
    getBrowserFFmpeg((msg) => {
      if (!vLoaded && !aLoaded) options.onStatus(msg);
    }),
    fetchStreamBytes(options.videoProxyUrl, options.videoSizeApprox, (l, t) => {
      vLoaded = l;
      if (t > 0) vTotal = t;
      updateCombinedProgress();
    }),
    fetchStreamBytes(chosenAudioUrl, undefined, (l, t) => {
      aLoaded = l;
      if (t > 0) aTotal = t;
      updateCombinedProgress();
    }),
  ]);

  const vFile = isWebm ? 'v_in.webm' : 'v_in.mp4';
  const useWebmContainer = isWebm && Boolean(options.audioWebmProxyUrl);
  const useMkvContainer = isWebm && !useWebmContainer;
  const aFile = useWebmContainer ? 'a_in.webm' : 'a_in.m4a';
  const outExt = useWebmContainer ? 'webm' : useMkvContainer ? 'mkv' : 'mp4';
  const outMime = useWebmContainer
    ? 'video/webm'
    : useMkvContainer
    ? 'video/x-matroska'
    : 'video/mp4';
  const outFile = `out.${outExt}`;

  const mergeDetail = `Merging HD Video + Audio into ${outExt.toUpperCase()}...`;
  options.onProgress?.({
    percent: 95,
    loaded: vLoaded + aLoaded,
    total: vLoaded + aLoaded,
    speedBps: 0,
    etaSec: 1,
    detail: mergeDetail,
  });
  options.onStatus(`🔧 ${mergeDetail}`);
  try {
    await ffmpeg.writeFile(vFile, videoBytes);
    await ffmpeg.writeFile(aFile, audioBytes);

    const extraFlags = outExt === 'mp4' ? ['-movflags', '+faststart'] : [];
    const exitCode = await ffmpeg.exec([
      '-i',
      vFile,
      '-i',
      aFile,
      '-c:v',
      'copy',
      '-c:a',
      'copy',
      ...extraFlags,
      outFile,
    ]);
    if (exitCode !== 0) {
      throw new Error(`FFmpeg mux exited with code ${exitCode}`);
    }

    const outData = (await ffmpeg.readFile(outFile)) as Uint8Array;
    const outCopy = new Uint8Array(outData.byteLength);
    outCopy.set(outData);
    const blob = new Blob([outCopy.buffer], { type: outMime });
    const secs = ((Date.now() - startMs) / 1000).toFixed(1);
    options.onStatus(`✓ Merged in ${secs}s! Chrome download started.`);
    return {
      blobUrl: URL.createObjectURL(blob),
      filename: `${safeName}.${outExt}`,
      size: blob.size,
    };
  } finally {
    for (const f of [vFile, aFile, outFile]) {
      try {
        await ffmpeg.deleteFile(f);
      } catch {
        // Ignore cleanup failures
      }
    }
  }
}

/**
 * Downloads audio stream inside the browser and transcodes to MP3 via FFmpeg.wasm
 * (falling back cleanly to original M4A audio if WASM transcoding is unavailable).
 */
export async function downloadAudioInBrowser(options: {
  audioProxyUrl: string;
  title: string;
  onStatus: (msg: string) => void;
  onProgress?: (info: BrowserMuxProgress) => void;
}): Promise<BrowserMuxResult> {
  const safeName = sanitizeBaseFilename(options.title);
  const startMs = Date.now();
  options.onProgress?.({
    percent: 5,
    loaded: 0,
    total: 0,
    speedBps: 0,
    etaSec: 0,
    detail: 'Downloading high-quality audio...',
  });
  options.onStatus('⚡ Downloading high-quality audio...');
  let highestPct = 5;
  const audioBytes = await fetchStreamBytes(options.audioProxyUrl, undefined, (loaded, total) => {
    const elapsedSec = Math.max(0.4, (Date.now() - startMs) / 1000);
    const speedBps = loaded / elapsedSec;
    const speedMbps = (speedBps / (1024 * 1024)).toFixed(1);
    const rawPct = total > 0 ? Math.min(85, Math.max(5, Math.round((loaded / total) * 85))) : 25;
    highestPct = Math.max(highestPct, rawPct);
    const etaSec = speedBps > 0 && total > loaded ? Math.max(1, Math.round((total - loaded) / speedBps)) : 0;
    const detail = `Downloading audio (${formatMb(loaded)}${total > 0 ? ` / ${formatMb(total)}` : ''} • ${speedMbps} MB/s)`;
    options.onProgress?.({
      percent: highestPct,
      loaded,
      total,
      speedBps,
      etaSec,
      detail,
    });
    options.onStatus(`⚡ ${highestPct}% — ${detail}`);
  });

  try {
    const ffmpeg = await getBrowserFFmpeg(options.onStatus);
    options.onProgress?.({
      percent: 92,
      loaded: audioBytes.byteLength,
      total: audioBytes.byteLength,
      speedBps: 0,
      etaSec: 2,
      detail: 'Converting audio to MP3...',
    });
    options.onStatus('🔧 Converting audio to MP3...');
    await ffmpeg.writeFile('a_in.m4a', audioBytes);
    const exitCode = await ffmpeg.exec([
      '-i',
      'a_in.m4a',
      '-vn',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      'out.mp3',
    ]);
    if (exitCode !== 0) {
      throw new Error(`FFmpeg MP3 exited with code ${exitCode}`);
    }
    const mp3Data = (await ffmpeg.readFile('out.mp3')) as Uint8Array;
    const mp3Copy = new Uint8Array(mp3Data.byteLength);
    mp3Copy.set(mp3Data);
    const blob = new Blob([mp3Copy.buffer], { type: 'audio/mpeg' });
    for (const f of ['a_in.m4a', 'out.mp3']) {
      try {
        await ffmpeg.deleteFile(f);
      } catch {
        // Ignore
      }
    }
    return {
      blobUrl: URL.createObjectURL(blob),
      filename: `${safeName}.mp3`,
      size: blob.size,
    };
  } catch {
    const fallbackBuf = new Uint8Array(audioBytes.byteLength);
    fallbackBuf.set(audioBytes);
    const blob = new Blob([fallbackBuf.buffer], { type: 'audio/mp4' });
    return {
      blobUrl: URL.createObjectURL(blob),
      filename: `${safeName}.m4a`,
      size: blob.size,
    };
  }
}
