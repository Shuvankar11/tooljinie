'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useRef } from 'react';
import {
  FileStack,
  ArrowLeft,
  Upload,
  Download,
  Trash2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  FileText,
} from 'lucide-react';
import Link from 'next/link';
import { PDFDocument } from 'pdf-lib';

interface PDFFileItem {
  id: string;
  file: File;
  name: string;
  size: number;
  pageCount?: number;
}

export default function MergePdfPage() {
  const [files, setFiles] = useState<PDFFileItem[]>([]);
  const [isMerging, setIsMerging] = useState<boolean>(false);
  const [mergedPdfUrl, setMergedPdfUrl] = useState<string | null>(null);
  const [mergedPdfName, setMergedPdfName] = useState<string>('merged-document.pdf');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    setErrorMessage(null);
    setMergedPdfUrl(null);

    const newFiles: PDFFileItem[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        continue;
      }

      let pageCount: number | undefined = undefined;
      try {
        const arrayBuf = await file.arrayBuffer();
        const doc = await PDFDocument.load(arrayBuf, { ignoreEncryption: true });
        pageCount = doc.getPageCount();
      } catch {
        // Continue even if page count could not be pre-read
      }

      newFiles.push({
        id: `${file.name}-${Date.now()}-${i}`,
        file,
        name: file.name,
        size: file.size,
        pageCount,
      });
    }

    setFiles((prev) => [...prev, ...newFiles]);
  };

  const moveFile = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === files.length - 1)
    ) {
      return;
    }
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const newFiles = [...files];
    const temp = newFiles[index];
    newFiles[index] = newFiles[targetIndex];
    newFiles[targetIndex] = temp;
    setFiles(newFiles);
  };

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleMerge = async () => {
    if (files.length < 2) {
      setErrorMessage('Please select at least 2 PDF files to merge.');
      return;
    }

    setIsMerging(true);
    setErrorMessage(null);

    try {
      const mergedPdf = await PDFDocument.create();

      for (const item of files) {
        const arrayBuf = await item.file.arrayBuffer();
        const sourceDoc = await PDFDocument.load(arrayBuf);
        const copiedPages = await mergedPdf.copyPages(
          sourceDoc,
          sourceDoc.getPageIndices()
        );
        copiedPages.forEach((page) => mergedPdf.addPage(page));
      }

      const mergedPdfBytes = await mergedPdf.save();
      const blob = new Blob([mergedPdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      setMergedPdfUrl(url);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to merge PDFs';
      setErrorMessage(`Error: ${msg}. Make sure none of the PDFs are password protected.`);
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <ToolGuard toolId="merge-pdf">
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
          <FileStack className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            Merge PDF Files
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Combine multiple PDF files into a single document completely client-side in seconds.
          </p>
        </div>
      </div>

      {/* Upload Box */}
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
          accept="application/pdf"
          multiple
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
        />
        <div className="w-14 h-14 bg-blue-100 dark:bg-blue-900/40 rounded-full flex items-center justify-center mx-auto mb-3 text-blue-600 dark:text-blue-400">
          <Upload className="w-7 h-7" />
        </div>
        <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-1">
          Select or drop PDF files here
        </h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Select two or more PDFs to combine them into one file
        </p>
      </div>

      {errorMessage && (
        <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center gap-2 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Merged Success Banner */}
      {mergedPdfUrl && (
        <div className="mb-8 p-6 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <div>
              <h3 className="font-bold text-gray-900 dark:text-white text-base">
                PDFs Merged Successfully!
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                Your combined PDF document is ready for download.
              </p>
            </div>
          </div>
          <a
            href={mergedPdfUrl}
            download={mergedPdfName}
            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium text-sm flex items-center gap-2 transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" /> Download Merged PDF
          </a>
        </div>
      )}

      {/* File List */}
      {files.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm mb-8">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900 dark:text-white text-sm">
              Files to Merge ({files.length})
            </h3>
            <button
              onClick={() => setFiles([])}
              className="text-xs text-red-500 hover:underline flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove All
            </button>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
            Use the up and down arrows to arrange the order of pages in the merged document.
          </p>

          <div className="space-y-2.5">
            {files.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center justify-between p-3 rounded-lg bg-gray-50 dark:bg-gray-750 border border-gray-200 dark:border-gray-700"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs flex-shrink-0">
                    {idx + 1}
                  </div>
                  <FileText className="w-5 h-5 text-gray-400 flex-shrink-0" />
                  <div className="truncate">
                    <p className="font-medium text-sm text-gray-900 dark:text-white truncate">
                      {item.name}
                    </p>
                    <div className="flex items-center gap-3 text-[11px] text-gray-500">
                      <span>{formatFileSize(item.size)}</span>
                      {item.pageCount && <span>• {item.pageCount} pages</span>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => moveFile(idx, 'up')}
                    disabled={idx === 0}
                    className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-30"
                    title="Move up"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => moveFile(idx, 'down')}
                    disabled={idx === files.length - 1}
                    className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-30"
                    title="Move down"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => removeFile(item.id)}
                    className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-gray-400 hover:text-red-500"
                    title="Remove"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 pt-4 border-t border-gray-200 dark:border-gray-700 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="w-full sm:w-auto">
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Output File Name
              </label>
              <input
                type="text"
                value={mergedPdfName}
                onChange={(e) => setMergedPdfName(e.target.value)}
                className="input-field py-1.5 px-3 text-xs w-full sm:w-64"
              />
            </div>

            <button
              onClick={handleMerge}
              disabled={isMerging || files.length < 2}
              className="btn-primary w-full sm:w-auto flex items-center justify-center gap-2"
            >
              {isMerging ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Merging Files...
                </>
              ) : (
                <>
                  <FileStack className="w-4 h-4" /> Merge {files.length} PDFs
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
    </ToolGuard>
  );
}
