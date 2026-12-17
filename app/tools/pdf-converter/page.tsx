'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState } from 'react';
import {
  FileOutput,
  ArrowLeft,
  FileText,
  FileSpreadsheet,
  Zap,
  Sparkles,
  Bell,
  CheckCircle,
  Clock,
  Layers,
} from 'lucide-react';
import Link from 'next/link';

export default function PdfConverterPage() {
  const [email, setEmail] = useState('');
  const [notified, setNotified] = useState(false);

  const handleNotify = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) return;
    setNotified(true);
  };

  return (
    <ToolGuard toolId="pdf-converter">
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
        <div className="w-12 h-12 rounded-xl bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center text-amber-600 dark:text-amber-400">
          <FileOutput className="w-6 h-6" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
              PDF to Word &amp; Excel Converter
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
              In Development
            </span>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Next-generation client-side document conversion engine powered by WebAssembly.
          </p>
        </div>
      </div>

      {/* Feature Showcase Banner */}
      <div className="bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-700 rounded-2xl p-8 md:p-12 text-white mb-10 text-center relative overflow-hidden shadow-xl">
        <div className="max-w-xl mx-auto relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/20 backdrop-blur-md text-xs font-semibold mb-4">
            <Clock className="w-4 h-4" /> Launching in v1.2 Release
          </div>
          <h2 className="text-2xl md:text-4xl font-extrabold mb-3">
            Zero-Server PDF Conversion
          </h2>
          <p className="text-blue-100 text-sm md:text-base leading-relaxed mb-6">
            We are engineering a high-speed browser-native WebAssembly parser so you can convert complex
            PDF files to editable Word (.docx) and Excel (.xlsx) spreadsheets without your sensitive
            data ever leaving your device.
          </p>

          {/* Simulated Notify Box */}
          {notified ? (
            <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/20 backdrop-blur-md text-sm font-semibold">
              <CheckCircle className="w-5 h-5 text-emerald-300" />
              You're on the early access list! We'll notify you as soon as it's ready.
            </div>
          ) : (
            <form onSubmit={handleNotify} className="flex flex-col sm:flex-row gap-2 max-w-md mx-auto">
              <input
                type="email"
                placeholder="Enter your email for early access"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="px-4 py-2.5 rounded-lg text-gray-900 bg-white placeholder-gray-400 text-sm flex-1 outline-none focus:ring-2 focus:ring-amber-400"
                required
              />
              <button
                type="submit"
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-gray-900 font-bold rounded-lg text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Bell className="w-4 h-4" /> Notify Me
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Planned Capabilities */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm">
          <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400 mb-4">
            <FileText className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-white text-base mb-2">
            PDF to Word (.docx)
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            Preserves headings, paragraphs, bullet points, font weights, and embedded tables accurately.
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm">
          <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-4">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-white text-base mb-2">
            PDF to Excel (.xlsx)
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            Auto-detects tabular invoice borders, financial columns, and extracts numbers directly into sheet cells.
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm">
          <div className="w-10 h-10 rounded-lg bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center text-purple-600 dark:text-purple-400 mb-4">
            <Zap className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-white text-base mb-2">
            Local OCR Support
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            Extract text from scanned PDF documents and images using browser-embedded Tesseract WebAssembly.
          </p>
        </div>
      </div>
    </div>
    </ToolGuard>
  );
}
