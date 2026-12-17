'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState } from 'react';
import {
  Image as ImageIcon,
  ArrowLeft,
  Download,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Eye,
  CheckCircle2,
} from 'lucide-react';
import Link from 'next/link';

interface ThumbnailItem {
  quality: string;
  url: string;
}

export default function YtThumbnailDownloaderPage() {
  const [url, setUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [thumbnails, setThumbnails] = useState<ThumbnailItem[]>([]);
  const [videoId, setVideoId] = useState<string | null>(null);

  const handleFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setErrorMessage('Please enter a YouTube video URL.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setThumbnails([]);
    setVideoId(null);

    try {
      const match = url.trim().match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/);
      const extractedId = match?.[1] ?? null;

      if (!extractedId) {
        throw new Error('Could not extract YouTube video ID from URL.');
      }

      const generatedThumbnails: ThumbnailItem[] = [
        { quality: 'Max Resolution (1280x720)', url: `https://img.youtube.com/vi/${extractedId}/maxresdefault.jpg` },
        { quality: 'Standard (640x480)', url: `https://img.youtube.com/vi/${extractedId}/sddefault.jpg` },
        { quality: 'High (480x360)', url: `https://img.youtube.com/vi/${extractedId}/hqdefault.jpg` },
        { quality: 'Medium (320x180)', url: `https://img.youtube.com/vi/${extractedId}/mqdefault.jpg` },
        { quality: 'Default (120x90)', url: `https://img.youtube.com/vi/${extractedId}/default.jpg` },
      ];

      setVideoId(extractedId);
      setThumbnails(generatedThumbnails);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const downloadImageDirectly = async (imgUrl: string, qualityName: string) => {
    try {
      const res = await fetch(imgUrl);
      const blob = await res.blob();
      const localUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = localUrl;
      a.download = `yt-thumbnail-${videoId || 'video'}-${qualityName.replace(/\s+/g, '-').toLowerCase()}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(localUrl);
    } catch {
      // Fallback: open in new tab
      window.open(imgUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <ToolGuard toolId="yt-thumbnail-downloader">
    <div className="max-w-5xl mx-auto px-4 py-8">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400 hover:underline mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to all tools
      </Link>

      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-12 rounded-xl bg-red-100 dark:bg-red-900/40 flex items-center justify-center text-red-600 dark:text-red-400">
          <ImageIcon className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            YouTube Thumbnail Downloader
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Download full resolution YouTube video cover artwork in 1080p Full HD, 720p, and 480p.
          </p>
        </div>
      </div>

      {/* Input Box */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm mb-8">
        <form onSubmit={handleFetch} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              YouTube Video URL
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
                className="btn-primary bg-red-600 hover:bg-red-700 flex items-center justify-center gap-2 px-6"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Fetching...
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" /> Get Thumbnails
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      {errorMessage && (
        <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center gap-2 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Thumbnails Display */}
      {thumbnails.length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              Available Thumbnail Resolutions
            </h2>
            <span className="text-xs text-gray-500">Video ID: {videoId}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {thumbnails.map((t, idx) => (
              <div
                key={idx}
                className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-sm flex flex-col"
              >
                <div className="relative aspect-video bg-gray-100 dark:bg-gray-700 overflow-hidden group">
                  <img
                    src={t.url}
                    alt={t.quality}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                  <a
                    href={t.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80 transition-colors"
                    title="View Full Size"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-semibold text-sm text-gray-900 dark:text-white">
                      {t.quality}
                    </h3>
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex gap-2">
                    <button
                      onClick={() => downloadImageDirectly(t.url, t.quality)}
                      className="flex-1 btn-primary bg-red-600 hover:bg-red-700 py-2 text-xs flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Download Image
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
    </ToolGuard>
  );
}
