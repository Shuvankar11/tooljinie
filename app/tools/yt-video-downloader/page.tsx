'use client';

import ToolGuard from '@/components/ToolGuard';

import { useEffect, useState } from 'react';
import {
  Youtube,
  ArrowLeft,
  Download,
  RefreshCw,
  AlertCircle,
  Film,
  Music,
  CheckCircle2,
  Copy,
  Check,
  Zap,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { CLOUD_API_BASE, CLOUD_EXTRACT_URL, IS_STATIC_EXPORT } from '@/lib/backend-config';
import { extractViaBrowserInvidious } from '@/lib/browser-invidious';
import { downloadAudioInBrowser, muxVideoAndAudioInBrowser } from '@/lib/browser-muxer';

interface FormatItem {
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

interface ExtractedMedia {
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
  formats: FormatItem[];
}

type EngineMode = 'nextjs' | 'local-python' | 'cloud-render';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function triggerBrowserDownload(href: string, filename: string): void {
  if (href.includes('/api/stream-mux')) {
    // Use hidden iframe so a slow or failing stream never replaces the ToolJinie tab with raw JSON
    const frame = document.createElement('iframe');
    frame.style.display = 'none';
    frame.src = href;
    document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 30000);
    return;
  }
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export default function YtVideoDownloaderPage() {
  const [url, setUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingHint, setLoadingHint] = useState<string>('Extracting Links...');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [extractedData, setExtractedData] = useState<ExtractedMedia | null>(null);
  const [engineMode, setEngineMode] = useState<EngineMode>('nextjs');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadStatusMsg, setDownloadStatusMsg] = useState<string | null>(null);
  const [prepareProgress, setPrepareProgress] = useState<{
    percent: number;
    detail: string;
  } | null>(null);
  const [instantStreamAction, setInstantStreamAction] = useState<{
    href: string;
    filename: string;
  } | null>(null);
  const [cloudAwake, setCloudAwake] = useState<boolean>(false);

  const cloudExtractUrl = CLOUD_EXTRACT_URL;
  const cloudApiBase = CLOUD_API_BASE;

  useEffect(() => {
    // Wake up Render free-tier backend immediately & keep warm while tool is open
    const pingCloud = () => {
      fetch(`${cloudApiBase}/`)
        .then((res) => {
          if (res.ok) setCloudAwake(true);
        })
        .catch(() => {});
    };
    pingCloud();
    const keepWarmTimer = setInterval(pingCloud, 240000);
    return () => clearInterval(keepWarmTimer);
  }, [cloudApiBase]);

  const fetchWithTimeout = async (
    targetUrl: string,
    options: RequestInit,
    timeoutMs: number
  ): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(targetUrl, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const handleDownload = async (
    quality = '1080p',
    formatId?: string,
    label?: string
  ) => {
    const key = formatId || quality;
    setDownloadingKey(key);
    setErrorMessage(null);
    setInstantStreamAction(null);
    setDownloadStatusMsg(
      quality === 'audio'
        ? '⚡ Extracting & preparing high-quality audio...'
        : `⚡ Preparing ${label || quality} (Video + Audio MP4)... Please wait a moment.`
    );

    try {
      if (engineMode === 'nextjs') {
        const res = await fetch('/api/yt-video/download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoId: extractedData?.videoId,
            url: url.trim(),
            quality,
            title: extractedData?.title,
          }),
        });

        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.download_url) {
          throw new Error(data?.error || 'Could not prepare download from direct stream engine.');
        }

        setDownloadStatusMsg(
          `✓ Ready in ${data.duration || 'a few'}s (${formatBytes(data.size) || 'MP4'})! Chrome download started.`
        );
        triggerBrowserDownload(data.download_url, data.filename || 'video.mp4');
        setTimeout(() => setDownloadStatusMsg(null), 7000);
        return;
      }

      const activeBase = engineMode === 'local-python' ? 'http://localhost:8000' : cloudApiBase;
      const isAudio =
        quality.toLowerCase().includes('audio') ||
        (formatId || '').toLowerCase().includes('audio');

      const matchedFormat =
        extractedData?.formats.find(
          (f) =>
            (formatId && f.format_id === formatId) ||
            (isAudio ? !f.has_video && f.has_audio : f.has_video && f.resolution === quality)
        ) ||
        (isAudio
          ? extractedData?.formats.find((f) => !f.has_video && f.has_audio)
          : extractedData?.formats.find((f) => f.has_video));

      const videoStreamUrl = !isAudio ? matchedFormat?.url : undefined;
      const audioStreamUrl =
        extractedData?.audio_url ||
        extractedData?.formats.find((f) => !f.has_video && f.has_audio)?.url;

      const extractItagFromUrl = (raw?: string): string | null =>
        raw?.match(/[?&]itag=(\d{1,4})/)?.[1] ?? null;

      const vItag = !isAudio
        ? extractItagFromUrl(matchedFormat?.proxy_url || matchedFormat?.url)
        : null;
      const rawAudioProxy = isAudio
        ? matchedFormat?.proxy_url
        : matchedFormat?.ext === 'webm' && extractedData?.audio_webm_proxy_url
        ? extractedData.audio_webm_proxy_url
        : extractedData?.audio_proxy_url ||
          extractedData?.formats.find((f) => !f.has_video && f.has_audio)?.proxy_url;
      const aItag = extractItagFromUrl(rawAudioProxy || audioStreamUrl) || '140';
      const companionHost =
        (matchedFormat?.proxy_url || rawAudioProxy || '').match(
          /https?:\/\/(yt-comp\d+\.chocolatemoo53\.com)/i
        )?.[1] || '';
      const streamMode = isAudio ? 'mp3' : 'mp4';
      const instantStreamHref =
        engineMode !== 'local-python' && extractedData?.videoId && matchedFormat?.proxy_url && (isAudio || vItag)
          ? (() => {
              const p = new URLSearchParams({
                video_id: extractedData.videoId,
                a_itag: aItag,
                mode: streamMode,
                title: extractedData.title || 'video',
              });
              if (!isAudio && vItag) p.set('v_itag', vItag);
              if (companionHost) p.set('host', companionHost);
              return `${cloudApiBase}/api/stream-mux?${p.toString()}`;
            })()
          : null;
      if (instantStreamHref) {
        setInstantStreamAction({
          href: instantStreamHref,
          filename: `${(extractedData?.title || 'video').slice(0, 60)}.${streamMode}`,
        });
      }

      const openDirectStreamFallback = (): boolean => {
        const directUrl =
          matchedFormat?.is_progressive || isAudio
            ? matchedFormat?.url
            : extractedData?.formats.find((f) => f.is_progressive)?.url;
        if (!directUrl) return false;
        setDownloadStatusMsg('✓ Direct stream link opened! Use ⋮ → Download in the player if needed.');
        window.open(directUrl, '_blank', 'noopener,noreferrer');
        setTimeout(() => setDownloadStatusMsg(null), 7000);
        return true;
      };

      // Primary Path for companion streams: instant browser-direct download + FFmpeg.wasm merge
      // Starts in <0.5s at full user broadband speed (zero cloud 403/wait, exact MP4 Blob size, +faststart).
      const canUseBrowserDirect =
        engineMode !== 'local-python' &&
        Boolean(matchedFormat?.proxy_url) &&
        Boolean(matchedFormat?.proxy_url?.includes('chocolatemoo53.com'));

      if (canUseBrowserDirect && matchedFormat?.proxy_url) {
        try {
          setPrepareProgress({
            percent: 5,
            detail: isAudio ? 'Starting audio download...' : `Starting ${label || quality} download...`,
          });
          const muxed = isAudio
            ? await downloadAudioInBrowser({
                audioProxyUrl: matchedFormat.proxy_url,
                title: extractedData?.title || 'YouTube Audio',
                onStatus: setDownloadStatusMsg,
                onProgress: (info) =>
                  setPrepareProgress({ percent: info.percent, detail: info.detail }),
              })
            : await muxVideoAndAudioInBrowser({
                videoProxyUrl: matchedFormat.proxy_url,
                audioProxyUrl:
                  extractedData?.audio_proxy_url ||
                  extractedData?.formats.find((f) => !f.has_video && f.has_audio)?.proxy_url,
                audioWebmProxyUrl: extractedData?.audio_webm_proxy_url,
                videoExt: matchedFormat.ext,
                videoSizeApprox: matchedFormat.filesize_approx,
                title: extractedData?.title || 'YouTube Video',
                isProgressive: matchedFormat.is_progressive,
                onStatus: setDownloadStatusMsg,
                onProgress: (info) =>
                  setPrepareProgress({ percent: info.percent, detail: info.detail }),
              });

          const sizeLabel = formatBytes(muxed.size);
          setInstantStreamAction(null);
          setPrepareProgress({
            percent: 100,
            detail: `Ready (${sizeLabel})! Download started in Chrome.`,
          });
          setDownloadStatusMsg(`✓ Ready (${sizeLabel})! Chrome download started.`);
          triggerBrowserDownload(muxed.blobUrl, muxed.filename);
          setTimeout(() => URL.revokeObjectURL(muxed.blobUrl), 15000);
          setTimeout(() => {
            setDownloadStatusMsg(null);
            setPrepareProgress(null);
          }, 7000);
          return;
        } catch (browserMuxErr) {
          console.warn('Direct browser mux unavailable, seamlessly using cloud cache:', browserMuxErr);
        }
      }

      // Backup Path (and Primary for local-python / oversized files): Cloud async fast-merge -> FileResponse with EXACT Content-Length
      const reqBody = JSON.stringify({
        url: url.trim(),
        quality,
        format_id: formatId,
        title: extractedData?.title,
        video_stream_url: videoStreamUrl || matchedFormat?.proxy_url,
        audio_stream_url: matchedFormat?.is_progressive
          ? undefined
          : audioStreamUrl || rawAudioProxy,
        v_itag: vItag || undefined,
        a_itag: aItag,
      });

      setPrepareProgress({
        percent: 5,
        detail: isAudio
          ? 'Preparing high-quality MP3...'
          : `Preparing ${label || quality} via cloud engine...`,
      });

      const finishCachedDownload = (data: {
        download_url: string;
        size?: number;
        filename?: string;
      }) => {
        const sizeText = formatBytes(data.size);
        setInstantStreamAction(null);
        setPrepareProgress({
          percent: 100,
          detail: `Ready (${sizeText || 'MP4'})! Download started in Chrome.`,
        });
        setDownloadStatusMsg(
          `✓ Ready (${sizeText || 'MP4'})! Chrome download started with exact file size.`
        );
        const finalHref = data.download_url.startsWith('http')
          ? data.download_url
          : `${activeBase}${data.download_url}`;
        triggerBrowserDownload(
          finalHref,
          data.filename || `${extractedData?.title || 'video'}.${isAudio ? 'mp3' : 'mp4'}`
        );
        setTimeout(() => {
          setDownloadStatusMsg(null);
          setPrepareProgress(null);
        }, 7000);
      };

      let cloudJobFailed = false;
      try {
        const startRes = await fetchWithTimeout(
          `${activeBase}/api/prepare-start`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: reqBody,
          },
          20000
        );
        const startJson = await startRes.json().catch(() => null);
        if (startRes.ok && startJson?.job_id) {
          const startedAt = Date.now();
          let highestPct = 5;
          while (Date.now() - startedAt < 150000) {
            await new Promise((r) => setTimeout(r, 500));
            const stRes = await fetchWithTimeout(
              `${activeBase}/api/prepare-status/${startJson.job_id}`,
              {},
              10000
            );
            const st = await stRes.json().catch(() => null);
            if (!stRes.ok || !st) continue;
            if (st.stage === 'error') {
              cloudJobFailed = true;
              break;
            }
            const rawPct = Math.max(5, Math.min(100, Number(st.percent || 5)));
            highestPct = Math.max(highestPct, rawPct);
            const mbDone = formatBytes(st.downloaded_bytes);
            const mbTotal = formatBytes(st.total_bytes);
            const speedBps = Number(st.speed_bps || 0);
            const speedTxt =
              speedBps > 0 ? ` • ${(speedBps / (1024 * 1024)).toFixed(1)} MB/s` : '';
            const remainBytes =
              speedBps > 0 && st.total_bytes > st.downloaded_bytes
                ? st.total_bytes - st.downloaded_bytes
                : 0;
            const etaTxt =
              remainBytes > 0 ? ` • ~${Math.max(1, Math.round(remainBytes / speedBps))}s left` : '';
            const mbNote = mbDone && mbTotal ? ` (${mbDone} / ${mbTotal})` : '';
            const cleanDetail = `${st.detail || 'Preparing file...'}${mbNote}${speedTxt}${etaTxt}`;
            setPrepareProgress({
              percent: highestPct,
              detail: cleanDetail,
            });
            setDownloadStatusMsg(`⚡ ${highestPct}% — ${cleanDetail}`);
            if (st.stage === 'ready' && st.result?.download_url) {
              finishCachedDownload(st.result);
              return;
            }
          }
        }
      } catch (asyncErr) {
        console.warn('Async prepare-start unavailable, trying fallback:', asyncErr);
      }

      // Only try blocking /api/prepare-download if /api/prepare-start was unavailable (NOT when backend job already failed)
      if (!cloudJobFailed) {
        setDownloadStatusMsg(
          isAudio
            ? '⚡ Preparing high-quality MP3 with exact file size...'
            : `⚡ Fast-merging ${label || quality} with audio for exact file size...`
        );
        try {
          const res = await fetchWithTimeout(
            `${activeBase}/api/prepare-download`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: reqBody,
            },
            120000
          );

          const data = await res.json().catch(() => null);
          if (res.ok && data?.download_url) {
            finishCachedDownload(data);
            return;
          }
        } catch (prepareErr) {
          console.warn('Cloud prepare-download failed, trying stream-mux fallback:', prepareErr);
        }
      }
      setPrepareProgress(null);

      // Final Fallback: Live stream-mux only when non-yt-comp2 or direct progressive link
      if (engineMode !== 'local-python' && extractedData?.videoId && matchedFormat?.proxy_url && (isAudio || vItag)) {
        const streamMode = isAudio ? 'mp3' : 'mp4';
        const params = new URLSearchParams({
          video_id: extractedData.videoId,
          a_itag: aItag,
          mode: streamMode,
          title: extractedData.title || 'video',
        });
        if (!isAudio && vItag) params.set('v_itag', vItag);
        if (companionHost) params.set('host', companionHost);
        const streamMuxUrl = `${cloudApiBase}/api/stream-mux?${params.toString()}`;
        setDownloadStatusMsg('✓ Fallback stream download started in Chrome.');
        triggerBrowserDownload(streamMuxUrl, `${(extractedData.title || 'video').slice(0, 60)}.${streamMode}`);
        setTimeout(() => setDownloadStatusMsg(null), 8000);
        return;
      }

      if (openDirectStreamFallback()) return;
      throw new Error('Could not prepare download right now. Please try again in a moment.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Download failed.';
      setDownloadStatusMsg(null);
      setPrepareProgress(null);
      setInstantStreamAction(null);
      setErrorMessage(msg);
    } finally {
      setTimeout(() => setDownloadingKey(null), 800);
    }
  };

  const formatDuration = (seconds?: number): string => {
    if (!seconds) return '';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hrs > 0) {
      return `${hrs}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();

    if (!cleanUrl) {
      setErrorMessage('Please enter a valid YouTube video URL.');
      return;
    }

    const ytRegex =
      /^(https?:\/\/)?(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)[\w-]{11}/i;
    if (!ytRegex.test(cleanUrl)) {
      setErrorMessage(
        'Please enter a valid YouTube link (e.g. youtube.com/watch?v=... or youtu.be/...)'
      );
      return;
    }

    setIsLoading(true);
    setLoadingHint('Extracting Links...');
    setErrorMessage(null);
    setExtractedData(null);
    setDownloadStatusMsg(null);

    try {
      // 1. Check optional local Python extractor quickly (1s timeout)
      try {
        const localRes = await fetchWithTimeout(
          'http://localhost:8000/api/extract',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: cleanUrl }),
          },
          1000
        );
        if (localRes.ok) {
          const lData = await localRes.json();
          if (lData?.video_url) {
            setEngineMode('local-python');
            setExtractedData(lData);
            return;
          }
        }
      } catch {
        // Local Python server not running; continue to built-in Next.js engine
      }

      // 2. Native Built-in Next.js Engine (skipped on static GitHub Pages export)
      if (!IS_STATIC_EXPORT) {
        setLoadingHint('Fetching direct YouTube streams...');
        try {
          const nextRes = await fetchWithTimeout(
            '/api/yt-video',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: cleanUrl }),
            },
            12000
          );
          if (nextRes.ok) {
            const nData = await nextRes.json();
            if (nData?.success && (nData?.formats?.length > 0 || nData?.video_url)) {
              setEngineMode('nextjs');
              setExtractedData(nData);
              return;
            }
          }
        } catch {
          // Proceed to Render Cloud backend
        }
      }

      // 3. Parallel Cloud Extractor (Render) + Direct Browser Invidious Gateway
      setLoadingHint('Fetching direct HD YouTube streams...');
      const coldStartHintTimer = setTimeout(() => {
        setLoadingHint('Waking up cloud server & checking HD gateways (up to ~30s)...');
      }, 6000);
      let cloudErrorDetail: string | null = null;
      try {
        const renderPromise: Promise<ExtractedMedia> = (async () => {
          const cloudRes = await fetchWithTimeout(
            cloudExtractUrl,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: cleanUrl }),
            },
            110000
          );
          const cData = await cloudRes.json().catch(() => null);
          if (cloudRes.ok && cData?.video_url) {
            return cData as ExtractedMedia;
          }
          if (cData?.detail) {
            cloudErrorDetail = String(cData.detail);
          }
          throw new Error(cloudErrorDetail || 'Render extraction failed');
        })();

        const browserPromise: Promise<ExtractedMedia> = (async () => {
          const bData = await extractViaBrowserInvidious(cleanUrl);
          if (bData?.video_url) {
            return bData;
          }
          throw new Error('Browser gateway extraction failed');
        })();

        const winner = await Promise.any([renderPromise, browserPromise]);
        setEngineMode('cloud-render');
        setExtractedData(winner);
        return;
      } catch {
        cloudErrorDetail =
          cloudErrorDetail || 'Cloud & direct gateways could not extract this video.';
      } finally {
        clearTimeout(coldStartHintTimer);
      }

      const friendlyError =
        cloudErrorDetail && /sign in to confirm you.?re not a bot|cookies/i.test(cloudErrorDetail)
          ? 'YouTube temporarily blocked this cloud server IP for this music/restricted track. Try updating YOUTUBE_COOKIES or setting YOUTUBE_PROXY on the Render backend, or use a standard public video URL.'
          : cloudErrorDetail;

      throw new Error(
        friendlyError ||
          'Could not extract streams for this video. Please verify the link is public and try again.'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown extraction error';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = (link: string) => {
    if (!link) return;
    navigator.clipboard.writeText(link);
    setCopiedUrl(link);
    setTimeout(() => setCopiedUrl(null), 2000);
  };

  const bestHdQuality =
    extractedData?.formats.find((f) => f.has_video && f.resolution?.includes('1080'))?.resolution ||
    extractedData?.formats.find((f) => f.has_video)?.resolution ||
    '1080p';

  return (
    <ToolGuard toolId="yt-video-downloader">
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Back Link */}
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400 hover:underline"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to all tools
      </Link>

      {/* Page Header */}
      <div className="flex items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-900/40 flex items-center justify-center text-red-600 dark:text-red-400 shadow-sm">
          <Youtube className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            YouTube Video Downloader HQ
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            Direct high-speed MP4 (Video + Audio) and MP3 audio extraction with automatic FFmpeg muxing.
          </p>
        </div>
      </div>

      {/* Architecture Benefit Banner */}
      <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/50 flex items-start gap-3">
        <Zap className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
          <span className="font-bold">Direct Stream + Auto FFmpeg Merge:</span> Extracts real HD Google CDN streams without third-party popups, merges crystal-clear audio, and triggers native browser download.
        </div>
      </div>

      {/* Input Form Card */}
      <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <form onSubmit={handleExtract} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-900 dark:text-white mb-1.5">
              Paste YouTube Video Link
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                className="input-field flex-1"
                required
              />
              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary bg-red-600 hover:bg-red-700 flex items-center justify-center gap-2 px-6 flex-shrink-0"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> {loadingHint}
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" /> Get Download Links
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            Engine: Hybrid Direct Stream + Cloud Extractor
          </span>
          <span>1080p / 720p / 480p / 360p MP4 / MP3 Audio</span>
        </div>
      </div>

      {/* Error Card */}
      {errorMessage && (
        <div className="p-5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 space-y-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>Action Failed</span>
          </div>
          <p className="text-xs leading-relaxed pl-7">{errorMessage}</p>
        </div>
      )}

      {/* Extracted Media Result Card */}
      {extractedData && (
        <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-md space-y-6 animate-in fade-in duration-300">
          {/* Video Metadata Header */}
          <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center">
            {extractedData.thumbnail && (
              <div className="w-full sm:w-56 h-36 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 flex-shrink-0 shadow-sm relative group">
                <img
                  src={extractedData.thumbnail}
                  alt={extractedData.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                {extractedData.duration ? (
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/80 text-white text-[10px] font-bold">
                    {formatDuration(extractedData.duration)}
                  </span>
                ) : null}
              </div>
            )}

            <div className="flex-1 space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" /> Direct Media Links Ready
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                {extractedData.title}
              </h2>
              <p className="text-xs text-slate-500">
                Source: {extractedData.platform || 'YouTube'}
              </p>
            </div>
          </div>

          {/* Primary Action: Direct Download High Quality Button */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-pink-600 text-white shadow-xl shadow-red-500/20 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <span className="text-xs font-semibold text-red-100 uppercase tracking-wider flex items-center justify-center sm:justify-start gap-1.5">
                <Zap className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                Full Broadband Speed • Video + Synced Audio
              </span>
              <h3 className="text-lg sm:text-xl font-extrabold">
                Download High Quality ({bestHdQuality})
              </h3>
              <p className="text-xs text-red-100/90">
                Complete MP4 with crystal-clear audio merged directly into your Downloads.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => handleDownload(bestHdQuality, undefined, `${bestHdQuality} HD`)}
                disabled={downloadingKey !== null}
                className="px-6 py-3.5 rounded-xl bg-white text-red-600 hover:bg-red-50 active:scale-95 font-extrabold text-sm shadow-xl transition-all flex items-center gap-2 cursor-pointer disabled:opacity-70"
              >
                {downloadingKey === bestHdQuality ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin text-red-600" />
                    <span>Preparing MP4...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-5 h-5 text-red-600" />
                    <span>Download Video + Song (MP4)</span>
                  </>
                )}
              </button>

              {extractedData.video_url && (
                <button
                  type="button"
                  onClick={() => copyToClipboard(extractedData.video_url)}
                  className="p-3 rounded-xl bg-white/20 hover:bg-white/30 text-white transition-colors"
                  title="Copy Direct CDN URL"
                >
                  {copiedUrl === extractedData.video_url ? (
                    <Check className="w-4 h-4 text-emerald-300" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Live Percentage Progress Bar & Status Notice */}
          {(prepareProgress || downloadStatusMsg) && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-blue-500/10 border border-emerald-500/30 space-y-2.5 animate-in fade-in duration-200">
              <div className="flex items-center justify-between gap-3 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Zap className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                  <span className="truncate">
                    {prepareProgress?.detail || downloadStatusMsg}
                  </span>
                </div>
                {prepareProgress && (
                  <span className="text-xs font-extrabold px-2 py-0.5 rounded-lg bg-emerald-600 text-white flex-shrink-0">
                    {prepareProgress.percent}%
                  </span>
                )}
              </div>
              {prepareProgress && (
                <div className="w-full h-2 rounded-full bg-emerald-200/70 dark:bg-emerald-950 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-300 rounded-full"
                    style={{ width: `${prepareProgress.percent}%` }}
                  />
                </div>
              )}
              {instantStreamAction && prepareProgress && prepareProgress.percent < 95 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-emerald-900/80 dark:text-emerald-200/80">
                  <span>Multi-mirror fast download running (exact file size)...</span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerBrowserDownload(instantStreamAction.href, instantStreamAction.filename);
                      setInstantStreamAction(null);
                      setDownloadStatusMsg('✓ Sent to Chrome Downloads! (For huge mobile videos, 720p/480p downloads fastest.)');
                    }}
                    className="font-bold text-emerald-700 dark:text-emerald-300 underline hover:opacity-80 cursor-pointer"
                  >
                    Try instant Chrome bar →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Available Formats Grid */}
          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Film className="w-4 h-4 text-blue-600" /> Available Qualities &amp; Audio Formats
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Standalone Audio Card (if not already present in formats) */}
              {extractedData.audio_url &&
                !extractedData.formats.some((f) => !f.has_video && f.has_audio) && (
                  <div className="p-3.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1">
                        <Music className="w-3.5 h-3.5 text-purple-600" /> Audio Only (MP3)
                      </span>
                      <span className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold">
                        Highest Bitrate Audio
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownload('audio', 'audio', 'MP3 Audio')}
                      disabled={downloadingKey !== null}
                      className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors active:scale-95 cursor-pointer shadow-sm disabled:opacity-70"
                    >
                      {downloadingKey === 'audio' ? (
                        <>
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          <span>Preparing...</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3 h-3" />
                          <span>Audio (MP3)</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

              {extractedData.formats.map((fmt, idx) => {
                const isCombined = fmt.has_audio && fmt.has_video;
                const isAudioOnly = !fmt.has_video && fmt.has_audio;
                const fmtKey = fmt.format_id || fmt.resolution || String(idx);
                const sizeText = formatBytes(fmt.filesize_approx);
                const requestedQuality = isAudioOnly ? 'audio' : fmt.resolution || 'best';

                return (
                  <div
                    key={fmtKey}
                    className={`p-3.5 rounded-xl border flex items-center justify-between transition-all ${
                      isCombined
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                        : isAudioOnly
                        ? 'border-purple-300 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850'
                    }`}
                  >
                    <div className="min-w-0 flex-1 mr-3">
                      <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white block truncate">
                        {isAudioOnly
                          ? 'MP3 Audio'
                          : (fmt.resolution || fmt.format_note || `Quality #${idx + 1}`).replace(/Video\s*\+\s*Audio/i, '').trim()}
                      </span>
                      <span className="text-[11px] flex items-center gap-1.5 mt-0.5 flex-wrap">
                        {isCombined ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            ✓ Video + Audio
                          </span>
                        ) : isAudioOnly ? (
                          <span className="text-purple-600 dark:text-purple-400 font-semibold">
                            ♫ Audio Only
                          </span>
                        ) : (
                          <span className="text-blue-600 dark:text-blue-400 font-semibold">
                            ✓ HD Video + Audio
                          </span>
                        )}
                        {sizeText && <span className="text-slate-400">• {sizeText}</span>}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleDownload(requestedQuality, fmt.format_id, fmt.format_note)
                      }
                      disabled={downloadingKey !== null}
                      className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-1.5 transition-all flex-shrink-0 active:scale-95 cursor-pointer shadow-sm disabled:opacity-70 ${
                        isCombined
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : isAudioOnly
                          ? 'bg-purple-600 hover:bg-purple-700'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      {downloadingKey === fmtKey ? (
                        <>
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          <span>Preparing...</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3 h-3" />
                          <span>Download</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Fair Use Notice */}
      <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Fair Use &amp; Privacy Architecture:
        </p>
        <p>
          ToolJinie resolves direct YouTube stream links for personal offline viewing and automatically cleans up temporary merge caches.
        </p>
      </div>
    </div>
    </ToolGuard>
  );
}
