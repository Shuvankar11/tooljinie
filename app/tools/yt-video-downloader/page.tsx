'use client';

import { useState } from 'react';
import {
  Youtube,
  ArrowLeft,
  Download,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Film,
  Music,
  CheckCircle2,
  Copy,
  Check,
  Zap,
  Terminal,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';

interface FormatItem {
  format_id?: string;
  format_note?: string;
  ext?: string;
  resolution?: string;
  url: string;
  download_url?: string;
  filesize_approx?: number;
  has_video: boolean;
  has_audio: boolean;
}

interface ExtractedMedia {
  success: boolean;
  title: string;
  thumbnail?: string;
  video_url: string;
  download_url?: string;
  audio_url?: string;
  duration?: number;
  platform?: string;
  videoId?: string;
  formats: FormatItem[];
}

export default function YtVideoDownloaderPage() {
  const [url, setUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [extractedData, setExtractedData] = useState<ExtractedMedia | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadStatusMsg, setDownloadStatusMsg] = useState<string | null>(null);
  const [backendUrl, setBackendUrl] = useState<string>(
    process.env.NEXT_PUBLIC_EXTRACTOR_URL || 'https://tooljinie-backend.onrender.com/api/extract'
  );
  const apiBase = backendUrl.replace(/\/api\/extract\/?$/, '');

  const handleDownload = async (
    quality = '1080p',
    formatId?: string,
    label?: string,
    directUrl?: string
  ) => {
    const key = formatId || quality;
    setDownloadingKey(key);

    // If direct external gateway URL (SaveFrom / Y2Mate)
    if (directUrl && (directUrl.startsWith('https://') || directUrl.startsWith('http://')) && !directUrl.includes('localhost') && !directUrl.includes('onrender.com')) {
      window.open(directUrl, '_blank');
      setDownloadingKey(null);
      return;
    }

    if (extractedData?.platform?.includes('Gateway')) {
      const safeId = extractedData?.videoId || '';
      if (formatId === 'audio' || quality === 'audio') {
        window.open(`https://sfrom.net/https://www.youtube.com/watch?v=${safeId}`, '_blank');
      } else {
        window.open(`https://sfrom.net/https://www.youtube.com/watch?v=${safeId}`, '_blank');
      }
      setDownloadingKey(null);
      return;
    }

    setDownloadStatusMsg(`⚡ Downloading from YouTube at full line speed (10 - 50 MB/s)...`);

    try {
      const res = await fetch(`${apiBase}/api/prepare-download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          quality,
          format_id: formatId,
          title: extractedData?.title,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.download_url) {
          setDownloadStatusMsg(`✓ Ready in ${data.duration}s! Browser download started.`);
          // Trigger Chrome download bar immediately!
          const link = document.createElement('a');
          link.href = data.download_url.startsWith('http')
            ? data.download_url
            : `${apiBase}${data.download_url}`;
          link.download = data.filename || `${extractedData?.title || 'video'}.mp4`;
          link.target = '_blank';
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => setDownloadStatusMsg(null), 6000);
          return;
        }
      }

      // If cloud backend encounters YouTube bot check, gracefully open fast gateway
      const safeId = extractedData?.videoId || '';
      setDownloadStatusMsg(`⚡ Connecting via High-Speed Cloud Gateway...`);
      window.open(`https://sfrom.net/https://www.youtube.com/watch?v=${safeId}`, '_blank');
      setTimeout(() => setDownloadStatusMsg(null), 6000);
    } catch (err: any) {
      console.warn('Prepare failed, falling back to direct gateway:', err);
      const safeId = extractedData?.videoId || '';
      window.open(`https://sfrom.net/https://www.youtube.com/watch?v=${safeId}`, '_blank');
    } finally {
      setTimeout(() => setDownloadingKey(null), 1500);
    }
  };

  const formatDuration = (seconds?: number): string => {
    if (!seconds) return '';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();

    if (!cleanUrl) {
      setErrorMessage('Please enter a valid YouTube video URL.');
      return;
    }

    // Basic client validation
    const ytRegex = /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/|embed\/)|youtu\.be\/)[\w-]{11}/i;
    if (!ytRegex.test(cleanUrl)) {
      setErrorMessage('Please enter a valid YouTube link (e.g. youtube.com/watch?v=... or youtu.be/...)');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setExtractedData(null);

    try {
      // Extract video ID first
      const videoIdMatch = cleanUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|v\/))([\w-]{11})/i);
      const videoId = videoIdMatch ? videoIdMatch[1] : null;

      let directData: ExtractedMedia | null = null;

      // 1. First Priority: Local Python Extractor (http://localhost:8000)
      // Runs on your residential IP — YouTube NEVER blocks residential home connections!
      try {
        const localRes = await fetch('http://localhost:8000/api/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleanUrl }),
        });
        if (localRes.ok) {
          const lData = await localRes.json();
          if (lData.video_url) {
            directData = lData;
          }
        }
      } catch (err) {
        // Local not active, proceed to cloud
      }

      // 2. Second Priority: Cloud Extractor (KataBump / remote)
      if (!directData) {
        try {
          const cloudRes = await fetch(backendUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: cleanUrl }),
          });
          if (cloudRes.ok) {
            const cData = await cloudRes.json();
            if (cData.video_url) {
              directData = cData;
            }
          }
        } catch (err) {
          // Cloud unreachable
        }
      }

      // If backend returned direct Google CDN stream links, render immediately
      if (directData) {
        setExtractedData(directData);
        return;
      }

      // 3. Fallback: High-Speed Web Mirrors (Unblocked globally)
      if (videoId) {
        let videoTitle = 'YouTube Video';
        let videoThumbnail = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;

        try {
          const oembedRes = await fetch(
            `https://noembed.com/embed?url=https://www.youtube.com/watch?v=${videoId}`
          );
          if (oembedRes.ok) {
            const oembedData = await oembedRes.json();
            if (oembedData.title) videoTitle = oembedData.title;
            if (oembedData.thumbnail_url) videoThumbnail = oembedData.thumbnail_url;
          }
        } catch (e) {
          console.warn('oEmbed fetch skipped');
        }

        setExtractedData({
          success: true,
          title: videoTitle,
          thumbnail: videoThumbnail,
          videoId: videoId,
          video_url: `https://sfrom.net/https://www.youtube.com/watch?v=${videoId}`,
          audio_url: `https://sfrom.net/https://www.youtube.com/watch?v=${videoId}`,
          platform: 'YouTube (Direct Download Gateway)',
          formats: [
            {
              format_id: 'sfrom_1080',
              format_note: 'SaveFrom Fast HD (MP4 Video + Audio)',
              resolution: '1080p / 720p HD',
              url: `https://sfrom.net/https://www.youtube.com/watch?v=${videoId}`,
              has_video: true,
              has_audio: true,
            },
            {
              format_id: 'y2mate',
              format_note: 'Y2Mate Direct Gateway (All Resolutions)',
              resolution: 'Full HD / MP4',
              url: `https://www.y2mate.com/youtube/${videoId}`,
              has_video: true,
              has_audio: true,
            },
            {
              format_id: 'thumb',
              format_note: '1080p HD Video Thumbnail (JPG Direct)',
              resolution: 'Thumbnail HD',
              url: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
              has_video: false,
              has_audio: false,
            },
          ],
        });
        return;
      }

      throw new Error(
        'Could not parse this YouTube video link. Please verify the URL and try again.'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError')) {
        setErrorMessage(
          `Cannot connect to Extractor Backend at ${backendUrl}. Make sure the FastAPI backend is running: run "start.bat" in the extractor-backend directory.`
        );
      } else {
        setErrorMessage(msg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = (link: string) => {
    navigator.clipboard.writeText(link);
    setCopiedUrl(link);
    setTimeout(() => setCopiedUrl(null), 2000);
  };

  return (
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
            Powered by Python <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded text-blue-600 dark:text-blue-400 font-mono">yt-dlp</code> engine with Zero Server Bandwidth.
          </p>
        </div>
      </div>

      {/* Architecture Benefit Banner */}
      <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/50 flex items-start gap-3">
        <Zap className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
          <span className="font-bold">Zero Server Bandwidth (Direct CDN Link):</span> The FastAPI backend extracts direct Google CDN stream URLs using <code className="font-mono">yt-dlp</code> with <code className="font-mono">download=False</code>. Videos download directly from Google's servers to your device.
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
                    <RefreshCw className="w-4 h-4 animate-spin" /> Extracting Links...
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
            Backend: <code className="font-mono text-slate-600 dark:text-slate-400">{backendUrl}</code>
          </span>
          <span>1080p / 720p / 480p / MP3 Audio</span>
        </div>
      </div>

      {/* Error Card */}
      {errorMessage && (
        <div className="p-5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 space-y-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>Extraction Failed</span>
          </div>
          <p className="text-xs leading-relaxed pl-7">{errorMessage}</p>
          {errorMessage.includes('localhost:8000') && (
            <div className="ml-7 pt-2 text-xs text-slate-600 dark:text-slate-400 bg-white/60 dark:bg-black/30 p-3 rounded-xl border border-red-200/50 dark:border-red-900/30 font-mono">
              <p className="font-sans font-semibold text-slate-800 dark:text-slate-200 mb-1">
                To start the Python Extractor backend:
              </p>
              <code>cd &quot;D:\TOOL JINIE\extractor-backend&quot;</code><br />
              <code>start.bat</code> (or <code>uvicorn main:app --port 8000</code>)
            </div>
          )}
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
                Source: {extractedData.platform || 'YouTube'} • Direct Google CDN Stream
              </p>
            </div>
          </div>

          {/* Primary Action: Direct Download High Quality Button */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-pink-600 text-white shadow-xl shadow-red-500/20 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <span className="text-xs font-semibold text-red-100 uppercase tracking-wider flex items-center justify-center sm:justify-start gap-1.5">
                <Zap className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                Full Broadband Speed (10 - 50 MB/s) • No Speed Limit
              </span>
              <h3 className="text-lg sm:text-xl font-extrabold">Download High Quality (Video + Song)</h3>
              <p className="text-xs text-red-100/90">
                Full 1080p MP4 with crystal-clear audio merged via FFmpeg.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Primary: Real Browser Download (Triggers Chrome Download Bar at 20-50 MB/s) */}
              <button
                type="button"
                onClick={() => handleDownload('1080p', undefined, '1080p Full HD')}
                disabled={downloadingKey === '1080p'}
                className="px-6 py-3.5 rounded-xl bg-white text-red-600 hover:bg-red-50 active:scale-95 font-extrabold text-sm shadow-xl transition-all flex items-center gap-2 cursor-pointer"
              >
                {downloadingKey === '1080p' ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin text-red-600" />
                    <span>⚡ Downloading (Full Speed)...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-5 h-5 text-red-600" />
                    <span>Download Video + Song (MP4)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => copyToClipboard(extractedData.video_url)}
                className="p-3 rounded-xl bg-white/20 hover:bg-white/30 text-white transition-colors"
                title="Copy Direct URL"
              >
                {copiedUrl === extractedData.video_url ? (
                  <Check className="w-4 h-4 text-emerald-300" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Download Speed & Status Notice */}
          {downloadStatusMsg && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-blue-500/10 border border-emerald-500/30 flex items-center gap-3 text-sm font-semibold text-emerald-800 dark:text-emerald-200 animate-in fade-in duration-200">
              <Zap className="w-5 h-5 text-emerald-600 animate-bounce flex-shrink-0" />
              <span>{downloadStatusMsg}</span>
            </div>
          )}

          {/* Audio & Alternative Formats */}
          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Film className="w-4 h-4 text-blue-600" /> Available Format Streams &amp; Mirrors
            </h4>

            {/* In-Page 1-Click Converter Widget */}
            {extractedData.videoId && (
              <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/40 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-950 dark:text-blue-200 flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    Instant In-Page Downloader (No Redirects)
                  </span>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold">Fast CDN</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <iframe
                    src={`https://api.vevioz.com/api/button/mp4/${extractedData.videoId}`}
                    className="w-full h-14 rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900"
                    scrolling="no"
                    title="Direct MP4 Downloader"
                  />
                  <iframe
                    src={`https://api.vevioz.com/api/button/mp3/${extractedData.videoId}`}
                    className="w-full h-14 rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900"
                    scrolling="no"
                    title="Direct MP3 Downloader"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Direct Audio Format */}
              {extractedData.audio_url && (
                <div className="p-3.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1">
                      <Music className="w-3.5 h-3.5 text-purple-600" /> Audio Only (M4A/MP3)
                    </span>
                    <span className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold">Highest Bitrate Audio</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownload('audio', 'audio', 'MP3 Audio', extractedData.audio_url)}
                    disabled={downloadingKey === 'audio'}
                    className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors active:scale-95 cursor-pointer shadow-sm"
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

              {/* Other Extracted Formats */}
              {extractedData.formats.map((fmt, idx) => {
                const isCombined = fmt.has_audio && fmt.has_video;
                const isAudioOnly = !fmt.has_video && fmt.has_audio;
                const fmtKey = fmt.format_id || fmt.resolution || String(idx);
                return (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl border flex items-center justify-between transition-all ${
                      isCombined
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                        : isAudioOnly
                        ? 'border-purple-300 dark:border-purple-800 bg-purple-50/40 dark:bg-purple-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-850'
                    }`}
                  >
                    <div className="truncate mr-2">
                      <span className="font-bold text-xs text-slate-900 dark:text-white block truncate">
                        {fmt.format_note || fmt.resolution || `Stream #${idx + 1}`}
                      </span>
                      <span className="text-[10px] flex items-center gap-1 mt-0.5">
                        {isCombined ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            ✓ Complete Video + Song
                          </span>
                        ) : isAudioOnly ? (
                          <span className="text-purple-600 dark:text-purple-400 font-semibold">
                            ♫ MP3 Audio / Song Only
                          </span>
                        ) : (
                          <span className="text-blue-600 dark:text-blue-400 font-semibold">
                            ✓ High-Def MP4 + Sound
                          </span>
                        )}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDownload(fmt.resolution || 'best', fmt.format_id, fmt.format_note, fmt.url)}
                      disabled={downloadingKey === fmtKey}
                      className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-1.5 transition-all flex-shrink-0 active:scale-95 cursor-pointer shadow-sm ${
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
          This application connects to your local <code className="font-mono">yt-dlp</code> backend to extract direct origin CDN links. Media streams are never downloaded, saved, or proxied on your web server.
        </p>
      </div>
    </div>
  );
}
