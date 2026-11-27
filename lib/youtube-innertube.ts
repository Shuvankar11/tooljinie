import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface InnerTubeStreamFormat {
  itag: number;
  url: string;
  mimeType: string;
  ext: string;
  width?: number;
  height?: number;
  qualityLabel?: string;
  bitrate?: number;
  audioQuality?: string;
  audioChannels?: number;
  contentLength?: number;
  hasVideo: boolean;
  hasAudio: boolean;
  isAvc1: boolean;
  isM4a: boolean;
}

export interface InnerTubeMediaResult {
  videoId: string;
  title: string;
  thumbnail: string;
  duration: number;
  userAgent: string;
  clientName: string;
  progressiveFormats: InnerTubeStreamFormat[];
  videoFormats: InnerTubeStreamFormat[];
  audioFormats: InnerTubeStreamFormat[];
}

export const ALLOWED_QUALITIES = [
  '2160p',
  '1440p',
  '1080p',
  '720p',
  '480p',
  '360p',
  'audio',
  'best',
] as const;

export type AllowedQuality = (typeof ALLOWED_QUALITIES)[number];

interface ClientProfile {
  name: string;
  userAgent: string;
  context: {
    client: Record<string, string | number>;
  };
}

const INNERTUBE_CLIENTS: ClientProfile[] = [
  {
    name: 'ANDROID',
    userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
    context: {
      client: {
        clientName: 'ANDROID',
        clientVersion: '20.10.38',
        osName: 'Android',
        osVersion: '14',
        androidSdkVersion: 34,
        hl: 'en',
        gl: 'IN',
      },
    },
  },
  {
    name: 'IOS',
    userAgent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    context: {
      client: {
        clientName: 'IOS',
        clientVersion: '20.10.4',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        osName: 'iPhone',
        osVersion: '18.3.2.22D82',
        hl: 'en',
        gl: 'IN',
      },
    },
  },
];

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/** Validates that a candidate YouTube video ID strictly matches the 11-char allow-list. */
export function isValidVideoId(id: unknown): id is string {
  return typeof id === 'string' && VIDEO_ID_REGEX.test(id);
}

/** Extracts a valid 11-character YouTube video ID from a URL or ID string. */
export function extractYouTubeId(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;
  if (VIDEO_ID_REGEX.test(trimmed)) return trimmed;

  const patterns = [
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/(?:watch\?v=|shorts\/|embed\/|v\/|live\/)([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/.*[&?]v=([a-zA-Z0-9_-]{11})/,
  ];

  for (const pat of patterns) {
    const m = trimmed.match(pat);
    if (m?.[1] && VIDEO_ID_REGEX.test(m[1])) {
      return m[1];
    }
  }
  return null;
}

/** Validates and normalizes requested download quality against strict allow-list. */
export function normalizeQuality(raw: string | null | undefined): AllowedQuality {
  const cleaned = (raw || '1080p').toLowerCase().trim();
  if (cleaned.includes('audio') || cleaned.includes('mp3') || cleaned.includes('m4a')) {
    return 'audio';
  }
  if (cleaned.includes('2160') || cleaned.includes('4k')) return '2160p';
  if (cleaned.includes('1440') || cleaned.includes('2k')) return '1440p';
  if (cleaned.includes('1080')) return '1080p';
  if (cleaned.includes('720')) return '720p';
  if (cleaned.includes('480')) return '480p';
  if (cleaned.includes('360')) return '360p';
  if (cleaned === 'best') return 'best';
  return '1080p';
}

/** Sanitizes a video title for safe Content-Disposition filenames without path/header injection. */
export function sanitizeDownloadTitle(rawTitle: string | null | undefined): string {
  const ascii = (rawTitle || 'ToolJinie_Video')
    .replace(/[\r\n\t"\\/:*?<>|]/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return (ascii || 'ToolJinie_Video').slice(0, 60);
}

interface RawInnerTubeFormat {
  itag?: number;
  url?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  qualityLabel?: string;
  bitrate?: number;
  audioQuality?: string;
  audioChannels?: number;
  contentLength?: string;
}

function parseRawFormat(raw: RawInnerTubeFormat, isProgressive: boolean): InnerTubeStreamFormat | null {
  if (!raw.url || !raw.itag) return null;
  const mimeType = raw.mimeType || '';
  const isAudioMime = mimeType.startsWith('audio/');
  const isVideoMime = mimeType.startsWith('video/');
  const hasAudio = isProgressive || isAudioMime || (raw.audioChannels ?? 0) > 0;
  const hasVideo = isProgressive || isVideoMime || (raw.height ?? 0) > 0;
  const isMp4 = mimeType.includes('mp4');
  const ext = isAudioMime ? (isMp4 ? 'm4a' : 'webm') : isMp4 ? 'mp4' : 'webm';

  return {
    itag: raw.itag,
    url: raw.url,
    mimeType,
    ext,
    width: raw.width,
    height: raw.height,
    qualityLabel: raw.qualityLabel || (raw.height ? `${raw.height}p` : undefined),
    bitrate: raw.bitrate,
    audioQuality: raw.audioQuality,
    audioChannels: raw.audioChannels,
    contentLength: raw.contentLength ? Number(raw.contentLength) : undefined,
    hasVideo,
    hasAudio,
    isAvc1: mimeType.includes('avc1'),
    isM4a: mimeType.includes('mp4a'),
  };
}

/** Fetches playable direct stream formats from YouTube InnerTube mobile APIs. */
export async function fetchInnerTubeMedia(videoId: string): Promise<InnerTubeMediaResult | null> {
  if (!isValidVideoId(videoId)) return null;

  for (const profile of INNERTUBE_CLIENTS) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': profile.userAgent,
        },
        body: JSON.stringify({
          videoId,
          context: profile.context,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      clearTimeout(timeout);

      if (!res.ok) continue;
      const data = await res.json();
      if (data?.playabilityStatus?.status !== 'OK') continue;

      const rawProg: RawInnerTubeFormat[] = data?.streamingData?.formats || [];
      const rawAdap: RawInnerTubeFormat[] = data?.streamingData?.adaptiveFormats || [];

      const progressiveFormats = rawProg
        .map((f) => parseRawFormat(f, true))
        .filter((f): f is InnerTubeStreamFormat => Boolean(f));

      const adaptiveParsed = rawAdap
        .map((f) => parseRawFormat(f, false))
        .filter((f): f is InnerTubeStreamFormat => Boolean(f));

      const videoFormats = adaptiveParsed.filter((f) => f.hasVideo && !f.hasAudio);
      const audioFormats = adaptiveParsed.filter((f) => !f.hasVideo && f.hasAudio);

      if (progressiveFormats.length === 0 && videoFormats.length === 0 && audioFormats.length === 0) {
        continue;
      }

      const thumbs: { url?: string }[] = data?.videoDetails?.thumbnail?.thumbnails || [];
      const bestThumb =
        thumbs[thumbs.length - 1]?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

      return {
        videoId,
        title: data?.videoDetails?.title || 'YouTube Video',
        thumbnail: bestThumb,
        duration: Number(data?.videoDetails?.lengthSeconds || 0),
        userAgent: profile.userAgent,
        clientName: profile.name,
        progressiveFormats,
        videoFormats,
        audioFormats,
      };
    } catch {
      continue;
    }
  }

  return null;
}

/** Finds an installed FFmpeg binary cleanly from verified host paths without shell invocation. */
export function resolveFfmpegPath(): string | null {
  const staticCandidates = [
    '/usr/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    'C:\\ffmpeg\\bin\\ffmpeg.exe',
  ];

  for (const candidate of staticCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const pathEnv = process.env.PATH || '';
  const sep = process.platform === 'win32' ? ';' : ':';
  for (const dir of pathEnv.split(sep)) {
    const cleanDir = dir.trim();
    if (!cleanDir) continue;
    const candidate = path.join(cleanDir, exeName);
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      continue;
    }
  }

  // Check Windows WinGet Gyan.FFmpeg package folder cleanly
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const wingetBase = path.resolve(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    try {
      if (fs.existsSync(wingetBase)) {
        for (const pkg of fs.readdirSync(wingetBase)) {
          if (!pkg.startsWith('Gyan.FFmpeg')) continue;
          const pkgDir = path.resolve(wingetBase, pkg);
          if (!pkgDir.startsWith(wingetBase + path.sep)) continue;
          for (const sub of fs.readdirSync(pkgDir)) {
            const binCandidate = path.resolve(pkgDir, sub, 'bin', 'ffmpeg.exe');
            if (binCandidate.startsWith(pkgDir + path.sep) && fs.existsSync(binCandidate)) {
              return binCandidate;
            }
          }
        }
      }
    } catch {
      // Ignore permission/read errors on WinGet scan
    }
  }

  return null;
}

export const YT_DOWNLOAD_CACHE_DIR = path.resolve(os.tmpdir(), 'tooljinie_yt_cache');

/** Removes cached temporary media files older than maxAgeMs. */
export function cleanupOldCacheFiles(maxAgeMs = 30 * 60 * 1000): void {
  try {
    if (!fs.existsSync(YT_DOWNLOAD_CACHE_DIR)) return;
    const now = Date.now();
    for (const name of fs.readdirSync(YT_DOWNLOAD_CACHE_DIR)) {
      const fullPath = path.resolve(YT_DOWNLOAD_CACHE_DIR, name);
      if (!fullPath.startsWith(YT_DOWNLOAD_CACHE_DIR + path.sep)) continue;
      try {
        const stat = fs.statSync(fullPath);
        if (now - stat.mtimeMs > maxAgeMs) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }
      } catch {
        // Ignore individual entry cleanup errors
      }
    }
  } catch {
    // Ignore cache directory scan errors
  }
}
