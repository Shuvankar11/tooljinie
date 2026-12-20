export interface BrowserFormatItem {
  format_id?: string;
  format_note?: string;
  ext?: string;
  resolution?: string;
  url: string;
  proxy_url?: string;
  download_url?: string;
  filesize_approx?: number;
  has_video: boolean;
  has_audio: boolean;
  is_progressive?: boolean;
}

export interface BrowserExtractedMedia {
  success: boolean;
  title: string;
  thumbnail?: string;
  video_url: string;
  download_url?: string;
  audio_url?: string;
  audio_proxy_url?: string;
  audio_webm_proxy_url?: string;
  duration?: number;
  platform?: string;
  videoId?: string;
  formats: BrowserFormatItem[];
}

interface InvidiousStreamRaw {
  itag?: string | number;
  type?: string;
  container?: string;
  qualityLabel?: string;
  resolution?: string;
  bitrate?: string | number;
  clen?: string | number;
  url?: string;
}

interface InvidiousVideoPayload {
  title?: string;
  lengthSeconds?: number;
  videoThumbnails?: Array<{ url?: string }>;
  formatStreams?: InvidiousStreamRaw[];
  adaptiveFormats?: InvidiousStreamRaw[];
  error?: string;
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const match = rawUrl
    .trim()
    .match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/i);
  return match?.[1] ?? null;
}

function extractApproxSize(item: InvidiousStreamRaw): number | undefined {
  if (item.clen && Number(item.clen) > 0) return Number(item.clen);
  const m = item.url?.match(/[?&]clen=(\d+)/);
  return m ? Number(m[1]) : undefined;
}

function parseHeight(item: InvidiousStreamRaw): number {
  const ql = String(item.qualityLabel || item.resolution || '');
  const m = ql.match(/(\d{3,4})p/i);
  if (m) return Number(m[1]);
  const m2 = String(item.resolution || '').match(/x(\d{3,4})/i);
  return m2 ? Number(m2[1]) : 0;
}

function extractIssuerHost(streamUrl?: string): string | undefined {
  if (!streamUrl) return undefined;
  const match = streamUrl.match(/[?&]issuer=([a-z0-9.-]+\.chocolatemoo53\.com)/i);
  return match?.[1];
}

function buildCompanionProxyUrl(
  instanceBase: string,
  videoId: string,
  itag?: string | number,
  streamUrl?: string
): string | undefined {
  const cleanItag = String(itag || '').trim();
  if (!/^\d{1,4}$/.test(cleanItag)) return undefined;
  const cleanBase = instanceBase.replace(/\/$/, '');
  // yt.chocolatemoo53.com/latest_version sends 302 without ACAO header, whereas yt-comp1..4
  // companion endpoints emit Access-Control-Allow-Origin: * on every hop for browser fetch().
  if (cleanBase === 'https://yt.chocolatemoo53.com') {
    const issuerHost = extractIssuerHost(streamUrl) || 'yt-comp4.chocolatemoo53.com';
    return `https://${issuerHost}/companion/latest_version?id=${encodeURIComponent(videoId)}&itag=${cleanItag}&local=true`;
  }
  return `${cleanBase}/latest_version?id=${encodeURIComponent(videoId)}&itag=${cleanItag}&local=true`;
}

async function fetchWithAbort(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function probeInvidiousInstance(
  baseUrl: string,
  videoId: string,
  timeoutMs = 12000
): Promise<{ instanceBase: string; payload: InvidiousVideoPayload } | null> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const maxAttempts = cleanBase === 'https://yt.chocolatemoo53.com' ? 3 : 1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetchWithAbort(`${cleanBase}/api/v1/videos/${videoId}`, timeoutMs);
      if (res.ok) {
        const data = (await res.json()) as InvidiousVideoPayload;
        if (
          data &&
          !data.error &&
          ((data.formatStreams?.length || 0) > 0 || (data.adaptiveFormats?.length || 0) > 0)
        ) {
          return { instanceBase: cleanBase, payload: data };
        }
      }
    } catch {
      // Retry on transient companion/network failure
    }
    if (attempt + 1 < maxAttempts) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  return null;
}

async function discoverInvidiousInstances(): Promise<string[]> {
  const known = ['https://yt.chocolatemoo53.com'];
  try {
    const res = await fetchWithAbort('https://api.invidious.io/instances.json', 5000);
    if (!res.ok) return known;
    const entries = (await res.json()) as Array<[string, { type?: string; uri?: string }]>;
    for (const entry of entries.slice(0, 12)) {
      const uri = entry?.[1]?.uri;
      if (uri && entry?.[1]?.type === 'https') {
        const clean = uri.replace(/\/$/, '');
        if (!known.includes(clean)) known.push(clean);
      }
    }
  } catch {
    // Keep known primary instance
  }
  return known.slice(0, 6);
}

/**
 * Queries CORS-enabled Invidious gateways directly from the user's browser,
 * returning both CDN URLs and CORS-enabled companion proxy URLs for browser-side muxing.
 */
export async function extractViaBrowserInvidious(rawUrl: string): Promise<BrowserExtractedMedia | null> {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;

  let winner = await probeInvidiousInstance('https://yt.chocolatemoo53.com', videoId, 10000);

  if (!winner) {
    const extraInstances = (await discoverInvidiousInstances()).filter(
      (u) => u !== 'https://yt.chocolatemoo53.com'
    );
    if (extraInstances.length > 0) {
      try {
        winner = await Promise.any(
          extraInstances.map(async (inst) => {
            const res = await probeInvidiousInstance(inst, videoId, 12000);
            if (!res) throw new Error('Empty Invidious response');
            return res;
          })
        );
      } catch {
        winner = null;
      }
    }
  }

  if (!winner) return null;

  const { instanceBase, payload } = winner;
  const title = payload.title || 'YouTube Video';
  const thumbs = payload.videoThumbnails || [];
  const thumbnail =
    thumbs[thumbs.length - 1]?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

  const byHeight = new Map<number, BrowserFormatItem>();

  for (const f of payload.formatStreams || []) {
    if (!f.url) continue;
    const h = parseHeight(f) || 360;
    byHeight.set(h, {
      format_id: String(f.itag || 'prog'),
      format_note: `${f.qualityLabel || `${h}p`} (Video + Song)`,
      ext: f.container || 'mp4',
      resolution: `${h}p MP4`,
      url: f.url,
      proxy_url: buildCompanionProxyUrl(instanceBase, videoId, f.itag, f.url),
      filesize_approx: extractApproxSize(f),
      has_video: true,
      has_audio: true,
      is_progressive: true,
    });
  }

  for (const a of payload.adaptiveFormats || []) {
    if (!a.url) continue;
    const mime = (a.type || '').toLowerCase();
    if (!mime.includes('video/')) continue;
    const h = parseHeight(a);
    if (h < 240) continue;
    const isMp4 = mime.includes('video/mp4');
    const existing = byHeight.get(h);
    if (!existing || (isMp4 && existing.ext !== 'mp4')) {
      const resLabel =
        h >= 4320
          ? '4320p 8K'
          : h >= 2160
          ? '2160p 4K'
          : h >= 1440
          ? '1440p 2K'
          : h >= 1080
          ? '1080p Full HD'
          : `${h}p`;
      byHeight.set(h, {
        format_id: String(a.itag || ''),
        format_note: `${resLabel} (Video + Audio ${isMp4 ? 'MP4' : 'WebM'})`,
        ext: isMp4 ? 'mp4' : 'webm',
        resolution: `${h}p`,
        url: a.url,
        proxy_url: buildCompanionProxyUrl(instanceBase, videoId, a.itag, a.url),
        filesize_approx: extractApproxSize(a),
        has_video: true,
        has_audio: true,
      });
    }
  }

  const videoFormats = Array.from(byHeight.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([, item]) => item);

  const audioStreams = (payload.adaptiveFormats || [])
    .filter((a) => a.url && (a.type || '').toLowerCase().includes('audio/'))
    .sort((a, b) => {
      const aMp4 = (a.type || '').toLowerCase().includes('audio/mp4') ? 1 : 0;
      const bMp4 = (b.type || '').toLowerCase().includes('audio/mp4') ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      return Number(b.bitrate || 0) - Number(a.bitrate || 0);
    });

  const bestAudio = audioStreams[0];
  const bestWebmAudio = audioStreams.find((a) => (a.type || '').toLowerCase().includes('audio/webm'));
  const audioProxyUrl = bestAudio
    ? buildCompanionProxyUrl(instanceBase, videoId, bestAudio.itag, bestAudio.url)
    : undefined;
  const audioWebmProxyUrl = bestWebmAudio
    ? buildCompanionProxyUrl(instanceBase, videoId, bestWebmAudio.itag, bestWebmAudio.url)
    : undefined;
  const formats: BrowserFormatItem[] = [...videoFormats];
  if (bestAudio?.url) {
    formats.push({
      format_id: 'audio',
      format_note: 'MP3 Audio (High Quality)',
      ext: 'mp3',
      resolution: 'Audio',
      url: bestAudio.url,
      proxy_url: audioProxyUrl,
      filesize_approx: extractApproxSize(bestAudio),
      has_video: false,
      has_audio: true,
    });
  }

  if (formats.length === 0) return null;

  return {
    success: true,
    title,
    thumbnail,
    video_url: formats[0].url,
    audio_url: bestAudio?.url,
    audio_proxy_url: audioProxyUrl,
    audio_webm_proxy_url: audioWebmProxyUrl,
    duration: payload.lengthSeconds,
    platform: 'YouTube (Direct Browser Gateway)',
    videoId,
    formats: formats.slice(0, 10),
  };
}
