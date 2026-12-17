'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useRef, useEffect } from 'react';
import {
  ImageDown,
  ArrowLeft,
  Upload,
  Download,
  Trash2,
  RefreshCw,
  CheckCircle2,
  FileImage,
  AlertCircle,
} from 'lucide-react';
import Link from 'next/link';
import imageCompression from 'browser-image-compression';

interface ImageItem {
  id: string;
  file: File;
  originalSize: number;
  compressedBlob: Blob | null;
  compressedSize: number | null;
  previewUrl: string;
  compressedPreviewUrl: string | null;
  status: 'pending' | 'compressing' | 'done' | 'error';
  errorMsg?: string;
}

export default function ImageCompressorPage() {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [quality, setQuality] = useState<number>(0.75);
  const [maxDimension, setMaxDimension] = useState<number>(1920);
  const [isProcessingAll, setIsProcessingAll] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      images.forEach((img) => {
        if (img.previewUrl) URL.revokeObjectURL(img.previewUrl);
        if (img.compressedPreviewUrl) URL.revokeObjectURL(img.compressedPreviewUrl);
      });
    };
  }, []);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleFiles = (files: FileList | null) => {
    if (!files) return;

    const newItems: ImageItem[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;

      const previewUrl = URL.createObjectURL(file);
      newItems.push({
        id: `${file.name}-${Date.now()}-${i}`,
        file,
        originalSize: file.size,
        compressedBlob: null,
        compressedSize: null,
        previewUrl,
        compressedPreviewUrl: null,
        status: 'pending',
      });
    }

    setImages((prev) => [...prev, ...newItems]);
  };

  const compressSingleImage = async (item: ImageItem): Promise<ImageItem> => {
    const options = {
      maxSizeMB: 5,
      maxWidthOrHeight: maxDimension,
      useWebWorker: true,
      initialQuality: quality,
    };

    try {
      const compressed = await imageCompression(item.file, options);
      const compressedPreviewUrl = URL.createObjectURL(compressed);

      return {
        ...item,
        compressedBlob: compressed,
        compressedSize: compressed.size,
        compressedPreviewUrl,
        status: 'done',
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Compression failed';
      return {
        ...item,
        status: 'error',
        errorMsg: message,
      };
    }
  };

  const handleCompressAll = async () => {
    if (images.length === 0) return;
    setIsProcessingAll(true);

    const updatedImages = [...images];
    for (let i = 0; i < updatedImages.length; i++) {
      if (updatedImages[i].status !== 'done') {
        updatedImages[i].status = 'compressing';
        setImages([...updatedImages]);

        const res = await compressSingleImage(updatedImages[i]);
        updatedImages[i] = res;
        setImages([...updatedImages]);
      }
    }

    setIsProcessingAll(false);
  };

  const handleDownload = (item: ImageItem) => {
    if (!item.compressedBlob) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(item.compressedBlob);
    link.download = `compressed-${item.file.name}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
  };

  const handleRemove = (id: string) => {
    setImages((prev) => {
      const item = prev.find((x) => x.id === id);
      if (item) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        if (item.compressedPreviewUrl) URL.revokeObjectURL(item.compressedPreviewUrl);
      }
      return prev.filter((x) => x.id !== id);
    });
  };

  const handleClearAll = () => {
    images.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      if (item.compressedPreviewUrl) URL.revokeObjectURL(item.compressedPreviewUrl);
    });
    setImages([]);
  };

  return (
    <ToolGuard toolId="image-compressor">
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
        <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400">
          <ImageDown className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            Client-Side Image Compressor
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Compress JPG, PNG, and WebP images directly in your browser. Fast, private, and 100% free.
          </p>
        </div>
      </div>

      {/* Settings Bar */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 mb-8 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div>
            <div className="flex justify-between items-center mb-1 text-sm">
              <label className="font-medium text-gray-700 dark:text-gray-300">
                Compression Quality
              </label>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {Math.round(quality * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.05"
              value={quality}
              onChange={(e) => setQuality(parseFloat(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-gray-500 mt-1">
              <span>Smaller Size (High Compression)</span>
              <span>Best Quality</span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Max Dimension (Width / Height px)
            </label>
            <select
              value={maxDimension}
              onChange={(e) => setMaxDimension(parseInt(e.target.value, 10))}
              className="input-field text-sm"
            >
              <option value="1280">1280px (HD - Fast Web)</option>
              <option value="1920">1920px (Full HD - Recommended)</option>
              <option value="2560">2560px (2K QHD)</option>
              <option value="3840">3840px (4K UHD)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFiles(e.dataTransfer.files);
        }}
        className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-2xl p-8 text-center bg-gray-50 dark:bg-gray-800/50 hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-900/10 transition-colors cursor-pointer mb-8"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
        />
        <div className="w-14 h-14 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center mx-auto mb-3 text-blue-600 dark:text-blue-400">
          <Upload className="w-7 h-7" />
        </div>
        <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-1">
          Click to upload or drag &amp; drop images
        </h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Supports JPG, PNG, and WebP (Batch compression supported)
        </p>
      </div>

      {/* Action Controls for Batch */}
      {images.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Selected Images: <span className="text-blue-600 font-bold">{images.length}</span>
          </div>
          <div className="flex gap-3">
            <button
              onClick={handleClearAll}
              className="px-4 py-2 text-xs btn-secondary flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear All
            </button>
            <button
              onClick={handleCompressAll}
              disabled={isProcessingAll}
              className="px-5 py-2 text-xs btn-primary flex items-center gap-2"
            >
              {isProcessingAll ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Compressing...
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" /> Compress All Images
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Image Cards List */}
      <div className="space-y-4">
        {images.map((item) => {
          const savings =
            item.compressedSize && item.originalSize
              ? Math.max(0, Math.round(((item.originalSize - item.compressedSize) / item.originalSize) * 100))
              : 0;

          return (
            <div
              key={item.id}
              className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 flex flex-col sm:flex-row items-center gap-4 shadow-sm"
            >
              {/* Thumbnail preview */}
              <div className="w-20 h-20 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-700 flex-shrink-0 flex items-center justify-center">
                <img
                  src={item.compressedPreviewUrl || item.previewUrl}
                  alt={item.file.name}
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0 text-center sm:text-left">
                <h4 className="font-semibold text-sm text-gray-900 dark:text-white truncate">
                  {item.file.name}
                </h4>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mt-1 text-xs text-gray-500 dark:text-gray-400">
                  <span>Original: {formatFileSize(item.originalSize)}</span>
                  {item.compressedSize && (
                    <>
                      <span>&rarr;</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatFileSize(item.compressedSize)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                        Saved {savings}%
                      </span>
                    </>
                  )}
                </div>

                {item.status === 'compressing' && (
                  <span className="text-xs text-blue-600 dark:text-blue-400 flex items-center gap-1 mt-2">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Compressing image...
                  </span>
                )}
                {item.status === 'error' && (
                  <span className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1 mt-2">
                    <AlertCircle className="w-3 h-3" /> {item.errorMsg || 'Failed to compress'}
                  </span>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                {item.status === 'done' ? (
                  <button
                    onClick={() => handleDownload(item)}
                    className="p-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs flex items-center gap-1.5 transition-colors"
                    title="Download Compressed Image"
                  >
                    <Download className="w-4 h-4" /> Download
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      const res = await compressSingleImage(item);
                      setImages((prev) => prev.map((x) => (x.id === item.id ? res : x)));
                    }}
                    disabled={item.status === 'compressing'}
                    className="p-2.5 rounded-lg btn-primary text-xs flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-4 h-4 ${item.status === 'compressing' ? 'animate-spin' : ''}`} />
                    Compress
                  </button>
                )}

                <button
                  onClick={() => handleRemove(item.id)}
                  className="p-2.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                  title="Remove image"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
    </ToolGuard>
  );
}
