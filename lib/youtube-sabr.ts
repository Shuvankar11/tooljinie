import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_QUALITIES,
  AllowedQuality,
  isValidVideoId,
  YT_DOWNLOAD_CACHE_DIR,
} from './youtube-innertube';

export interface SabrDownloadResult {
  title: string;
  duration: number;
  videoFormat?: { mimeType?: string };
  audioFormat?: { mimeType?: string };
  videoBytes: number;
  audioBytes: number;
}

export interface SabrMetadataResult {
  title: string;
  thumbnail: string;
  duration: number;
  heights: number[];
}

function resolveRunnerPath(): string {
  const libDir = path.resolve(process.cwd(), 'lib');
  const runnerPath = path.resolve(libDir, 'youtube-sabr-runner.mjs');
  if (!runnerPath.startsWith(libDir + path.sep) || !fs.existsSync(runnerPath)) {
    throw new Error('SABR runner script missing from lib directory.');
  }
  return runnerPath;
}

function execRunner<T>(args: string[], timeoutMs = 180000): Promise<T> {
  const runnerPath = resolveRunnerPath();
  return new Promise<T>((resolve, reject) => {
    const proc = spawn(process.execPath, [runnerPath, ...args], {
      cwd: process.cwd(),
      shell: false,
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error('SABR download timed out.'));
    }, timeoutMs);

    proc.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > 4000) stderr = stderr.slice(-2000);
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `SABR runner exited with code ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim()) as T;
        resolve(parsed);
      } catch {
        reject(new Error('Invalid JSON output from SABR runner.'));
      }
    });
  });
}

function assertSafeTempTarget(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(YT_DOWNLOAD_CACHE_DIR + path.sep)) {
    throw new Error('Invalid temporary output path.');
  }
  return resolved;
}

/** Downloads full YouTube video and/or audio tracks via isolated SABR + BotGuard runner. */
export async function downloadTracksViaSabr(params: {
  videoId: string;
  quality: AllowedQuality;
  videoDestPath?: string;
  audioDestPath: string;
}): Promise<SabrDownloadResult> {
  if (!isValidVideoId(params.videoId)) {
    throw new Error('Invalid YouTube videoId.');
  }
  if (!ALLOWED_QUALITIES.includes(params.quality)) {
    throw new Error('Unsupported quality option.');
  }

  const safeAudio = assertSafeTempTarget(params.audioDestPath);
  const safeVideo = params.videoDestPath ? assertSafeTempTarget(params.videoDestPath) : '';

  return execRunner<SabrDownloadResult>([
    'download',
    params.videoId,
    params.quality,
    safeVideo,
    safeAudio,
  ]);
}

/** Fallback metadata extractor via isolated YouTube.js WEB + BotGuard runner. */
export async function fetchSabrMetadataFallback(
  videoId: string
): Promise<SabrMetadataResult | null> {
  if (!isValidVideoId(videoId)) return null;
  try {
    return await execRunner<SabrMetadataResult>(['metadata', videoId], 20000);
  } catch {
    return null;
  }
}
