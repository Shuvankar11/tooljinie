import type { FFmpeg } from '@ffmpeg/ffmpeg';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadingPromise: Promise<FFmpeg> | null = null;

function sanitizeBaseFilename(raw: string): string {
  return (raw || 'tooljinie-video')
    .replace(/[\\/*?:"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'tooljinie-video';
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

async function fetchStreamBytes(
  url: string,
  onProgress?: (loadedBytes: number, totalBytes: number) => void
): Promise<Uint8Array> {
  const candidates = url.includes('yt-comp2.chocolatemoo53.com')
    ? [
        url,
        url.replace('yt-comp2.chocolatemoo53.com', 'yt-comp4.chocolatemoo53.com'),
        url.replace('yt-comp2.chocolatemoo53.com', 'yt-comp3.chocolatemoo53.com'),
      ]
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

  const totalBytes = Number(res.headers.get('content-length') || 0);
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

export interface BrowserMuxResult {
  blobUrl: string;
  filename: string;
  size: number;
}

/**
 * Downloads video + audio streams via CORS companion proxy inside the browser,
 * muxes them cleanly into a single MP4 with FFmpeg.wasm (-c:v copy -c:a copy),
 * and returns a local Blob URL ready for instant Save-As download.
 */
export async function muxVideoAndAudioInBrowser(options: {
  videoProxyUrl: string;
  audioProxyUrl?: string;
  videoExt?: string;
  title: string;
  isProgressive?: boolean;
  onStatus: (msg: string) => void;
}): Promise<BrowserMuxResult> {
  const safeName = sanitizeBaseFilename(options.title);
  const startMs = Date.now();

  if (options.isProgressive || !options.audioProxyUrl) {
    options.onStatus('⚡ Downloading video stream in browser...');
    const bytes = await fetchStreamBytes(options.videoProxyUrl, (loaded, total) => {
      if (total > 0) {
        const pct = Math.min(99, Math.round((loaded / total) * 100));
        options.onStatus(`⚡ Downloading MP4 (${pct}%)...`);
      }
    });
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
    return {
      blobUrl: URL.createObjectURL(blob),
      filename: `${safeName}.mp4`,
      size: blob.size,
    };
  }

  let vLoaded = 0;
  let vTotal = 0;
  let aLoaded = 0;
  let aTotal = 0;

  const updateCombinedProgress = () => {
    const total = vTotal + aTotal;
    const loaded = vLoaded + aLoaded;
    if (total > 0) {
      const pct = Math.min(99, Math.round((loaded / total) * 100));
      options.onStatus(`⚡ Downloading HD Video + Audio (${pct}%)...`);
    }
  };

  options.onStatus('⚡ Downloading HD Video + Audio streams...');
  const [ffmpeg, videoBytes, audioBytes] = await Promise.all([
    getBrowserFFmpeg(options.onStatus),
    fetchStreamBytes(options.videoProxyUrl, (l, t) => {
      vLoaded = l;
      vTotal = t;
      updateCombinedProgress();
    }),
    fetchStreamBytes(options.audioProxyUrl, (l, t) => {
      aLoaded = l;
      aTotal = t;
      updateCombinedProgress();
    }),
  ]);

  const vExt = options.videoExt === 'webm' ? 'webm' : 'mp4';
  const vFile = `v_in.${vExt}`;
  const aFile = 'a_in.m4a';
  const outFile = 'out.mp4';

  options.onStatus('🔧 Merging HD Video + Audio into MP4...');
  try {
    await ffmpeg.writeFile(vFile, videoBytes);
    await ffmpeg.writeFile(aFile, audioBytes);

    const codecArgs =
      vExt === 'mp4'
        ? ['-c:v', 'copy', '-c:a', 'copy']
        : ['-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac'];

    const exitCode = await ffmpeg.exec([
      '-i',
      vFile,
      '-i',
      aFile,
      ...codecArgs,
      '-movflags',
      '+faststart',
      outFile,
    ]);
    if (exitCode !== 0) {
      throw new Error(`FFmpeg mux exited with code ${exitCode}`);
    }

    const outData = (await ffmpeg.readFile(outFile)) as Uint8Array;
    const outCopy = new Uint8Array(outData.byteLength);
    outCopy.set(outData);
    const blob = new Blob([outCopy.buffer], { type: 'video/mp4' });
    const secs = ((Date.now() - startMs) / 1000).toFixed(1);
    options.onStatus(`✓ Merged in ${secs}s! Chrome download started.`);
    return {
      blobUrl: URL.createObjectURL(blob),
      filename: `${safeName}.mp4`,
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
}): Promise<BrowserMuxResult> {
  const safeName = sanitizeBaseFilename(options.title);
  options.onStatus('⚡ Downloading high-quality audio...');
  const audioBytes = await fetchStreamBytes(options.audioProxyUrl, (loaded, total) => {
    if (total > 0) {
      const pct = Math.min(99, Math.round((loaded / total) * 100));
      options.onStatus(`⚡ Downloading audio (${pct}%)...`);
    }
  });

  try {
    const ffmpeg = await getBrowserFFmpeg(options.onStatus);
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
    // Fallback to native M4A audio file (playable everywhere, zero quality loss)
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
