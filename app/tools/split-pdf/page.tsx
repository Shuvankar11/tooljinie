'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useRef } from 'react';
import {
  Scissors,
  ArrowLeft,
  Upload,
  Download,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  FileText,
} from 'lucide-react';
import Link from 'next/link';
import { PDFDocument } from 'pdf-lib';

export default function SplitPdfPage() {
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const [pageRange, setPageRange] = useState<string>('1');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [extractedPdfUrl, setExtractedPdfUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleFileChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const selected = files[0];
    if (selected.type !== 'application/pdf' && !selected.name.toLowerCase().endsWith('.pdf')) {
      setErrorMessage('Please select a valid PDF file.');
      return;
    }

    setErrorMessage(null);
    setExtractedPdfUrl(null);
    setFile(selected);

    try {
      const arrayBuf = await selected.arrayBuffer();
      const doc = await PDFDocument.load(arrayBuf, { ignoreEncryption: true });
      const count = doc.getPageCount();
      setPageCount(count);
      setPageRange(count > 1 ? `1-${Math.min(count, 3)}` : '1');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to read PDF';
      setErrorMessage(`Could not read PDF: ${msg}`);
      setFile(null);
      setPageCount(0);
    }
  };

  // Parse page range string (e.g., "1-3, 5, 8-10") into 0-indexed page numbers
  const parsePageRange = (rangeStr: string, total: number): number[] => {
    const pages = new Set<number>();
    const parts = rangeStr.split(',').map((p) => p.trim());

    for (const part of parts) {
      if (!part) continue;
      if (part.includes('-')) {
        const [startStr, endStr] = part.split('-').map((s) => s.trim());
        const start = parseInt(startStr, 10);
        const end = parseInt(endStr, 10);
        if (isNaN(start) || isNaN(end) || start < 1 || end < start || end > total) {
          throw new Error(`Invalid range: "${part}". Must be between 1 and ${total}.`);
        }
        for (let i = start; i <= end; i++) {
          pages.add(i - 1);
        }
      } else {
        const single = parseInt(part, 10);
        if (isNaN(single) || single < 1 || single > total) {
          throw new Error(`Invalid page number: "${part}". Must be between 1 and ${total}.`);
        }
        pages.add(single - 1);
      }
    }

    return Array.from(pages).sort((a, b) => a - b);
  };

  const handleExtract = async () => {
    if (!file || pageCount === 0) return;
    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const indicesToExtract = parsePageRange(pageRange, pageCount);
      if (indicesToExtract.length === 0) {
        throw new Error('No valid pages specified for extraction.');
      }

      const arrayBuf = await file.arrayBuffer();
      const srcDoc = await PDFDocument.load(arrayBuf);
      const newDoc = await PDFDocument.create();

      const copiedPages = await newDoc.copyPages(srcDoc, indicesToExtract);
      copiedPages.forEach((p) => newDoc.addPage(p));

      const newPdfBytes = await newDoc.save();
      const blob = new Blob([newPdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      setExtractedPdfUrl(url);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error extracting pages';
      setErrorMessage(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ToolGuard toolId="split-pdf">
    <div className="max-w-4xl mx-auto px-4 py-8">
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
          <Scissors className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            Split &amp; Extract PDF Pages
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Extract selected pages or ranges from a PDF document with zero upload to server.
          </p>
        </div>
      </div>

      {/* Upload Box */}
      {!file ? (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFileChange(e.dataTransfer.files);
          }}
          className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-2xl p-10 text-center bg-gray-50 dark:bg-gray-800/50 hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-900/10 transition-colors cursor-pointer mb-8"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            onChange={(e) => handleFileChange(e.target.files)}
            className="hidden"
          />
          <div className="w-14 h-14 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center mx-auto mb-3 text-blue-600 dark:text-blue-400">
            <Upload className="w-7 h-7" />
          </div>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-1">
            Choose a PDF file to split
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Drag &amp; drop or browse from your device
          </p>
        </div>
      ) : (
        /* Selected File Card */
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm mb-8 space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-gray-200 dark:border-gray-700">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white text-sm">
                  {file.name}
                </h3>
                <p className="text-xs text-gray-500">
                  {formatFileSize(file.size)} • {pageCount} Total Pages
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                setFile(null);
                setPageCount(0);
                setExtractedPdfUrl(null);
              }}
              className="text-xs text-red-500 hover:underline flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> Change File
            </button>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Pages to Extract
            </label>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
              Enter page numbers or ranges separated by commas. (e.g.{' '}
              <code className="bg-gray-100 dark:bg-gray-700 px-1 py-0.5 rounded">1-3, 5, 7-9</code>)
            </p>
            <input
              type="text"
              value={pageRange}
              onChange={(e) => setPageRange(e.target.value)}
              placeholder="e.g. 1-3, 5"
              className="input-field text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setPageRange(`1-${pageCount}`)}
              className="text-xs px-2.5 py-1 rounded bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 text-gray-700 dark:text-gray-300"
            >
              All Pages (1-{pageCount})
            </button>
            <button
              type="button"
              onClick={() => setPageRange('1')}
              className="text-xs px-2.5 py-1 rounded bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 text-gray-700 dark:text-gray-300"
            >
              First Page (1)
            </button>
            {pageCount > 1 && (
              <button
                type="button"
                onClick={() => setPageRange(`${pageCount}`)}
                className="text-xs px-2.5 py-1 rounded bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 text-gray-700 dark:text-gray-300"
              >
                Last Page ({pageCount})
              </button>
            )}
          </div>

          <div className="pt-2">
            <button
              onClick={handleExtract}
              disabled={isProcessing}
              className="btn-primary w-full sm:w-auto flex items-center justify-center gap-2"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Extracting Pages...
                </>
              ) : (
                <>
                  <Scissors className="w-4 h-4" /> Extract Selected Pages
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center gap-2 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Extracted Success Banner */}
      {extractedPdfUrl && (
        <div className="p-6 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <div>
              <h3 className="font-bold text-gray-900 dark:text-white text-base">
                Pages Extracted Successfully!
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                Extracted: {pageRange}
              </p>
            </div>
          </div>
          <a
            href={extractedPdfUrl}
            download={`extracted-${file?.name || 'pages.pdf'}`}
            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium text-sm flex items-center gap-2 transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" /> Download Extracted PDF
          </a>
        </div>
      )}
    </div>
    </ToolGuard>
  );
}
