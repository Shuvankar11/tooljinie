import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  AllowedQuality,
  cleanupOldCacheFiles,
  extractYouTubeId,
  fetchInnerTubeMedia,
  isValidVideoId,
  normalizeQuality,
  resolveFfmpegPath,
  sanitizeDownloadTitle,
  YT_DOWNLOAD_CACHE_DIR,
} from '@/lib/youtube-innertube';
import { downloadTracksViaSabr } from '@/lib/youtube-sabr';

// TODO(security): Add rate limiting for production deployment.

export const dynamic = 'force-dynamic';

const SAFE_CACHE_FILE_REGEX =
  /^[a-zA-Z0-9_-]{11}_(2160p|1440p|1080p|720p|480p|360p|audio|best)\.(mp4|mp3|m4a)$/;

async function downloadDirectStream(url: string, userAgent: string, destPath: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': userAgent,
        Accept: '*/*',
      },
    });
    if (!res.ok || !res.body) {
      throw new Error(`Upstream CDN returned HTTP ${res.status}`);
    }
    const writer = fs.createWriteStream(destPath);
    const nodeStream = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
    for await (const chunk of nodeStream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (!writer.write(buf)) {
        await new Promise<void>((resolve) => writer.once('drain', resolve));
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.on('error', reject);
      writer.end(resolve);
    });
  } finally {
    clearTimeout(timeout);
  }
}

function runFfmpeg(ffmpegPath: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, {
      shell: false,
      windowsHide: true,
    });
    let stderr = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 4000) stderr = stderr.slice(-2000);
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-400)}`));
    });
  });
}

async function prepareMediaFile(
  videoId: string,
  quality: AllowedQuality
): Promise<{ filePath: string; cacheId: string; ext: 'mp4' | 'mp3' | 'm4a'; size: number; title: string }> {
  cleanupOldCacheFiles();
  fs.mkdirSync(YT_DOWNLOAD_CACHE_DIR, { recursive: true });

  const ffmpegPath = resolveFfmpegPath();
  const targetExt: 'mp4' | 'mp3' | 'm4a' =
    quality === 'audio' ? (ffmpegPath ? 'mp3' : 'm4a') : 'mp4';

  const cacheId = `${videoId}_${quality}.${targetExt}`;
  if (!SAFE_CACHE_FILE_REGEX.test(cacheId)) {
    throw new Error('Invalid cache identifier');
  }
  const finalPath = path.resolve(YT_DOWNLOAD_CACHE_DIR, cacheId);
  if (!finalPath.startsWith(YT_DOWNLOAD_CACHE_DIR + path.sep)) {
    throw new Error('Invalid output path');
  }

  if (fs.existsSync(finalPath)) {
    const stat = fs.statSync(finalPath);
    if (stat.size > 10000) {
      const meta = await fetchInnerTubeMedia(videoId).catch(() => null);
      return {
        filePath: finalPath,
        cacheId,
        ext: targetExt,
        size: stat.size,
        title: meta?.title || 'YouTube Video',
      };
    }
  }

  const workDir = path.resolve(YT_DOWNLOAD_CACHE_DIR, `work_${crypto.randomUUID()}`);
  if (!workDir.startsWith(YT_DOWNLOAD_CACHE_DIR + path.sep)) {
    throw new Error('Invalid working path');
  }
  fs.mkdirSync(workDir, { recursive: true });

  try {
    // 1. Fast direct path for 360p MP4 (combined video + audio natively, zero muxing needed)
    if (quality === '360p' || !ffmpegPath) {
      const media = await fetchInnerTubeMedia(videoId);
      const prog = media?.progressiveFormats[0];
      if (quality !== 'audio' && prog) {
        const outTmp = path.resolve(workDir, 'prog.mp4');
        await downloadDirectStream(prog.url, media.userAgent, outTmp);
        fs.renameSync(outTmp, finalPath);
        const stat = fs.statSync(finalPath);
        return { filePath: finalPath, cacheId, ext: 'mp4', size: stat.size, title: media.title };
      }
    }

    // 2. Full-speed YouTube SABR Engine with BotGuard PO Token (1080p / 720p / 480p / Audio)
    const vidTmp = path.resolve(workDir, 'sabr_vid.bin');
    const audTmp = path.resolve(workDir, 'sabr_aud.bin');

    try {
      const sabrRes = await downloadTracksViaSabr({
        videoId,
        quality,
        videoDestPath: quality === 'audio' ? undefined : vidTmp,
        audioDestPath: audTmp,
      });

      if (quality === 'audio') {
        if (ffmpegPath) {
          const outTmp = path.resolve(workDir, 'out.mp3');
          await runFfmpeg(ffmpegPath, [
            '-y',
            '-i',
            audTmp,
            '-vn',
            '-c:a',
            'libmp3lame',
            '-b:a',
            '192k',
            outTmp,
          ]);
          fs.renameSync(outTmp, finalPath);
        } else {
          fs.renameSync(audTmp, finalPath);
        }
        const stat = fs.statSync(finalPath);
        return {
          filePath: finalPath,
          cacheId,
          ext: targetExt,
          size: stat.size,
          title: sabrRes.title,
        };
      }

      if (!ffmpegPath) {
        throw new Error('FFmpeg is required to merge HD video and audio.');
      }

      const isAudioAac = sabrRes.audioFormat?.mimeType?.includes('mp4') ?? true;
      const outTmp = path.resolve(workDir, 'merged.mp4');

      await runFfmpeg(ffmpegPath, [
        '-y',
        '-i',
        vidTmp,
        '-i',
        audTmp,
        '-c:v',
        'copy',
        '-c:a',
        isAudioAac ? 'copy' : 'aac',
        '-movflags',
        '+faststart',
        outTmp,
      ]);

      if (!fs.existsSync(outTmp) || fs.statSync(outTmp).size < 1000) {
        throw new Error('Merged output file was empty.');
      }

      fs.renameSync(outTmp, finalPath);
      const stat = fs.statSync(finalPath);
      return {
        filePath: finalPath,
        cacheId,
        ext: 'mp4',
        size: stat.size,
        title: sabrRes.title,
      };
    } catch (sabrErr) {
      // 3. Fallback safety net: direct progressive MP4 (itag=18) -> guarantees Video + Audio / MP3!
      const media = await fetchInnerTubeMedia(videoId);
      const prog = media?.progressiveFormats[0];
      if (!prog) {
        throw sabrErr;
      }

      const progPath = path.resolve(workDir, 'fallback_prog.mp4');
      await downloadDirectStream(prog.url, media.userAgent, progPath);

      if (quality === 'audio' && ffmpegPath) {
        const outMp3 = path.resolve(workDir, 'fallback_aud.mp3');
        await runFfmpeg(ffmpegPath, [
          '-y',
          '-i',
          progPath,
          '-vn',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '192k',
          outMp3,
        ]);
        fs.renameSync(outMp3, finalPath);
      } else if (quality === 'audio') {
        throw sabrErr;
      } else {
        fs.renameSync(progPath, finalPath);
      }

      const stat = fs.statSync(finalPath);
      return {
        filePath: finalPath,
        cacheId,
        ext: quality === 'audio' ? targetExt : 'mp4',
        size: stat.size,
        title: media.title,
      };
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

function buildDownloadResponse(
  filePath: string,
  downloadName: string,
  ext: 'mp4' | 'mp3' | 'm4a',
  size: number
): NextResponse {
  const mimeMap = {
    mp4: 'video/mp4',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
  };

  const nodeStream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': mimeMap[ext],
      'Content-Length': String(size),
      'Content-Disposition': `attachment; filename="${downloadName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const rawId = body?.videoId || extractYouTubeId(body?.url || '');
    if (!isValidVideoId(rawId)) {
      return NextResponse.json({ error: 'Valid YouTube videoId or URL is required.' }, { status: 400 });
    }

    const quality = normalizeQuality(body?.quality);
    const start = Date.now();
    const prepared = await prepareMediaFile(rawId, quality);
    const elapsed = ((Date.now() - start) / 1000).toFixed(1);

    const safeTitle = sanitizeDownloadTitle(body?.title || prepared.title);
    const filename = `${safeTitle}.${prepared.ext}`;
    const downloadUrl = `/api/yt-video/download?cacheId=${encodeURIComponent(
      prepared.cacheId
    )}&videoId=${rawId}&quality=${encodeURIComponent(quality)}&title=${encodeURIComponent(safeTitle)}`;

    return NextResponse.json({
      success: true,
      title: prepared.title,
      filename,
      size: prepared.size,
      duration: elapsed,
      download_url: downloadUrl,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Download preparation failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const rawCacheId = sp.get('cacheId') || '';
    const rawVideoId = sp.get('videoId') || '';
    const quality = normalizeQuality(sp.get('quality'));
    const rawTitle = sp.get('title');

    // 1. Fast path: Serve already-prepared file by strictly validated cacheId
    if (rawCacheId && SAFE_CACHE_FILE_REGEX.test(rawCacheId)) {
      const candidate = path.resolve(YT_DOWNLOAD_CACHE_DIR, path.basename(rawCacheId));
      if (candidate.startsWith(YT_DOWNLOAD_CACHE_DIR + path.sep) && fs.existsSync(candidate)) {
        const stat = fs.statSync(candidate);
        if (stat.size > 1000) {
          const ext = path.extname(candidate).slice(1) as 'mp4' | 'mp3' | 'm4a';
          const safeTitle = sanitizeDownloadTitle(rawTitle);
          return buildDownloadResponse(candidate, `${safeTitle}.${ext}`, ext, stat.size);
        }
      }
    }

    // 2. Direct path: Prepare on-the-fly for videoId
    if (!isValidVideoId(rawVideoId)) {
      return NextResponse.json({ error: 'Invalid or missing videoId.' }, { status: 400 });
    }

    const prepared = await prepareMediaFile(rawVideoId, quality);
    const safeTitle = sanitizeDownloadTitle(rawTitle || prepared.title);
    return buildDownloadResponse(
      prepared.filePath,
      `${safeTitle}.${prepared.ext}`,
      prepared.ext,
      prepared.size
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Download failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
