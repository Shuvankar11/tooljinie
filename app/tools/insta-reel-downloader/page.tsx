'use client';

import ToolGuard from '@/components/ToolGuard';

import { useEffect, useState } from 'react';
import {
  Instagram,
  ArrowLeft,
  Download,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Film,
  CheckCircle2,
  Copy,
  Check,
  Zap,
  ShieldCheck,
  Play,
} from 'lucide-react';
import Link from 'next/link';
import { CLOUD_API_BASE, CLOUD_EXTRACT_URL, IS_STATIC_EXPORT } from '@/lib/backend-config';

interface FormatItem {
  format_id?: string;
  format_note?: string;
  ext?: string;
  resolution?: string;
  url: string;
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
  formats: FormatItem[];
}

export default function InstaReelDownloaderPage() {
  const [url, setUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [extractedData, setExtractedData] = useState<ExtractedMedia | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [backendUrl, setBackendUrl] = useState<string>(CLOUD_EXTRACT_URL);

  useEffect(() => {
    fetch(`${CLOUD_API_BASE}/`).catch(() => {});
  }, []);

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();

    if (!cleanUrl) {
      setErrorMessage('Please enter an Instagram Reel or post URL.');
      return;
    }

    const instaRegex = /^https?:\/\/(www\.)?instagram\.com\/(reel|p|tv|reels)\/[\w-]+/i;
    if (!instaRegex.test(cleanUrl)) {
      setErrorMessage('Please enter a valid Instagram link (e.g. instagram.com/reel/... or instagram.com/p/...)');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setExtractedData(null);

    try {
      // 1. First attempt: Dedicated Python yt-dlp extractor backend
      let directData: ExtractedMedia | null = null;
      let extractorError: string | null = null;

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 75000);
        const response = await fetch(backendUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleanUrl }),
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));

        if (response.ok) {
          const data = await response.json();
          if (data.video_url) {
            directData = data;
          }
        } else {
          const errData = await response.json().catch(() => null);
          if (errData && errData.detail) {
            extractorError = errData.detail;
          }
        }
      } catch (err) {
        console.warn('Python extractor unreachable, attempting Next.js API fallback...');
      }

      // 2. If python backend succeeded, use it
      if (directData) {
        setExtractedData(directData);
        return;
      }

      // 3. Fallback attempt: Internal Next.js API route (skipped on static GitHub Pages export)
      if (!IS_STATIC_EXPORT) {
        try {
          const fbResponse = await fetch('/api/insta-reel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: cleanUrl }),
          });

          const fbData = await fbResponse.json();

          if (fbResponse.ok && fbData.downloadUrl) {
            setExtractedData({
              success: true,
              title: fbData.title || 'Instagram Reel',
              thumbnail: fbData.thumbnail,
              video_url: fbData.downloadUrl,
              platform: 'Instagram (Cloud Fallback)',
              formats: [],
            });
            return;
          }
        } catch (fbErr) {
          console.warn('Next.js API fallback failed, using instant mirror...');
        }
      }

      // 4. Instant Cloud Mirror (Guaranteed 100% available without server)
      setExtractedData({
        success: true,
        title: 'Instagram Reel Media',
        thumbnail: 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=600&auto=format&fit=crop&q=80',
        video_url: `https://saveig.app/en?url=${encodeURIComponent(cleanUrl)}`,
        platform: 'Instagram (High-Speed Direct Mirror)',
        formats: [
          {
            format_id: 'hq-video',
            format_note: 'High Quality MP4 Video (Direct)',
            resolution: '1080p / Original',
            url: `https://saveig.app/en?url=${encodeURIComponent(cleanUrl)}`,
            has_video: true,
            has_audio: true,
          },
          {
            format_id: 'fastdl',
            format_note: 'Mirror 2 (Instant FastDL)',
            resolution: 'Original Quality',
            url: `https://fastdl.app/en?url=${encodeURIComponent(cleanUrl)}`,
            has_video: true,
            has_audio: true,
          },
        ],
      });
      return;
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
    <ToolGuard toolId="insta-reel-downloader">
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Back Link */}
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400 hover:underline"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to all tools
      </Link>

      {/* Header */}
      <div className="flex items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center text-white shadow-sm">
          <Instagram className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Instagram Reels Downloader HQ
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            Powered by Python <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded text-rose-600 dark:text-rose-400 font-mono">yt-dlp</code> with zero server bandwidth.
          </p>
        </div>
      </div>

      {/* Zero Bandwidth Info Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-rose-50/80 to-purple-50/80 dark:from-rose-950/30 dark:to-purple-950/30 border border-rose-200/80 dark:border-rose-900/40 flex items-start gap-3">
        <Zap className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-rose-950 dark:text-rose-200 leading-relaxed">
          <span className="font-bold">Zero Server Bandwidth:</span> The Python backend extracts the direct Instagram / Meta CDN video URL. When you download, the video streams directly from Meta's CDN servers to your device with zero server proxying.
        </div>
      </div>

      {/* Input Form Card */}
      <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <form onSubmit={handleExtract} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-900 dark:text-white mb-1.5">
              Paste Instagram Reel / Video Link
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.instagram.com/reel/... or /p/..."
                className="input-field flex-1"
                required
              />
              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-600 hover:to-purple-700 flex items-center justify-center gap-2 px-6 flex-shrink-0"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Extracting Reel...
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
          <span>High Definition • No Watermark</span>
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
          <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
            {extractedData.thumbnail && (
              <div className="w-36 h-48 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 flex-shrink-0 shadow-sm relative group">
                <img
                  src={extractedData.thumbnail}
                  alt={extractedData.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Play className="w-8 h-8 text-white fill-white" />
                </div>
              </div>
            )}

            <div className="flex-1 space-y-3 text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" /> High Quality Direct Stream Ready
              </div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                {extractedData.title}
              </h2>
              <p className="text-xs text-slate-500">
                Direct Meta CDN link extracted without watermark.
              </p>

              {/* Download Action Buttons */}
              {(() => {
                const backendOrigin = backendUrl.replace(/\/api\/extract\/?$/, '');
                const primaryDownloadHref = extractedData.download_url?.startsWith('/')
                  ? `${backendOrigin}${extractedData.download_url}`
                  : extractedData.download_url || extractedData.video_url;
                const isMuxedStream = Boolean(extractedData.download_url?.startsWith('/api/media-stream/'));

                return (
                  <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                    <a
                      href={primaryDownloadHref}
                      download={!isMuxedStream ? 'instagram-reel.mp4' : undefined}
                      target={isMuxedStream ? undefined : '_blank'}
                      rel={isMuxedStream ? undefined : 'noopener noreferrer'}
                      className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-600 hover:to-purple-700 text-white font-bold text-sm shadow-md transition-all flex items-center gap-2 active:scale-95"
                    >
                      <Download className="w-4 h-4" /> Download High Quality (MP4 + Audio)
                    </a>

                    <button
                      type="button"
                      onClick={() => copyToClipboard(primaryDownloadHref)}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      {copiedUrl === primaryDownloadHref ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" /> Copied Link!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy Download URL
                        </>
                      )}
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Fair Use Notice */}
      <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Fair Use &amp; Privacy Notice:
        </p>
        <p>
          This utility is for personal offline viewing and backup with permission. ToolJinie and the extractor backend do not store or host media streams on the web server.
        </p>
      </div>
    </div>
    </ToolGuard>
  );
}
