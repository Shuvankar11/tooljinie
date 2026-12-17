'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  FileText,
  Image as ImageIcon,
  PenTool,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import ToolGuard from '@/components/ToolGuard';
import { exportCanvasesToPdf, exportCanvasToPng } from '@/lib/print-pdf';

type PaperType = 'ruled' | 'plain' | 'margin-sheet';
type InkType = '#1d4ed8' | '#0f172a' | '#dc2626' | '#047857';

const FONT_OPTIONS = [
  { id: 'segoe', label: 'Neat Cursive', stack: '"Segoe Print", "Bradley Hand", cursive' },
  { id: 'script', label: 'Flowing Script', stack: '"Brush Script MT", "Lucida Handwriting", cursive' },
  { id: 'casual', label: 'Student Pen', stack: '"Comic Sans MS", "Chalkboard SE", cursive' },
  { id: 'serif', label: 'Classic Italic', stack: 'italic 500 Georgia, serif' },
];

function drawHandwritingPages(cfg: {
  title: string;
  body: string;
  paper: PaperType;
  inkColor: InkType;
  fontStack: string;
  fontSize: number;
  lineSpacing: number;
}): HTMLCanvasElement[] {
  const W = 1240;
  const H = 1754;
  const marginLeft = cfg.paper === 'plain' ? 76 : 155;
  const marginRight = 72;
  const maxWidth = W - marginLeft - marginRight;
  const topY = 148;
  const bottomY = H - 80;

  const tempCanvas = document.createElement('canvas');
  const tempCtx = tempCanvas.getContext('2d');
  if (!tempCtx) return [];

  tempCtx.font = cfg.fontStack.startsWith('italic')
    ? `italic ${cfg.fontSize}px Georgia, serif`
    : `${cfg.fontSize}px ${cfg.fontStack}`;

  const wrappedLines: string[] = [];
  if (cfg.title.trim()) {
    wrappedLines.push(cfg.title.trim());
    wrappedLines.push('');
  }

  for (const rawPara of cfg.body.split('\n')) {
    if (!rawPara.trim()) {
      wrappedLines.push('');
      continue;
    }
    const words = rawPara.split(/\s+/);
    let line = '';
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (tempCtx.measureText(candidate).width > maxWidth && line) {
        wrappedLines.push(line);
        line = w;
      } else {
        line = candidate;
      }
    }
    if (line) wrappedLines.push(line);
  }

  const linesPerPage = Math.max(1, Math.floor((bottomY - topY) / cfg.lineSpacing));
  const pageChunks: string[][] = [];
  for (let i = 0; i < Math.max(wrappedLines.length, 1); i += linesPerPage) {
    pageChunks.push(wrappedLines.slice(i, i + linesPerPage));
  }

  return pageChunks.map((pageLines, pageIdx) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    // Warm paper background
    ctx.fillStyle = '#fcfbf7';
    ctx.fillRect(0, 0, W, H);

    // Draw ruled lines & red notebook margin
    if (cfg.paper !== 'plain') {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      for (let y = topY; y <= bottomY; y += cfg.lineSpacing) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(132, 0);
      ctx.lineTo(132, H);
      ctx.stroke();

      if (cfg.paper === 'margin-sheet') {
        ctx.beginPath();
        ctx.moveTo(0, 106);
        ctx.lineTo(W, 106);
        ctx.stroke();
      }
    }

    ctx.fillStyle = cfg.inkColor;
    ctx.textAlign = 'left';
    ctx.font = cfg.fontStack.startsWith('italic')
      ? `italic ${cfg.fontSize}px Georgia, serif`
      : `${cfg.fontSize}px ${cfg.fontStack}`;

    pageLines.forEach((ln, idx) => {
      const y = topY + idx * cfg.lineSpacing - 6;
      const isHeading = pageIdx === 0 && idx === 0 && cfg.title.trim().length > 0;
      ctx.save();
      if (isHeading) {
        ctx.font = cfg.fontStack.startsWith('italic')
          ? `bold italic ${cfg.fontSize + 6}px Georgia, serif`
          : `bold ${cfg.fontSize + 6}px ${cfg.fontStack}`;
      }
      ctx.fillText(ln, marginLeft, y);
      ctx.restore();
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Page ${pageIdx + 1}`, W - 40, H - 30);
    return canvas;
  });
}

export default function TextToHandwritingPage() {
  const [title, setTitle] = useState('Physics Notes — Chapter 1: Motion');
  const [body, setBody] = useState(
    'Motion is the change in position of an object with respect to time and its surroundings.\n\n1. Uniform Motion: Equal distances covered in equal intervals of time.\n2. Velocity: Rate of change of displacement per unit time.\n3. Acceleration: Rate of change of velocity (a = (v - u) / t).'
  );
  const [paper, setPaper] = useState<PaperType>('ruled');
  const [inkColor, setInkColor] = useState<InkType>('#1d4ed8');
  const [fontId, setFontId] = useState<string>('segoe');
  const [fontSize, setFontSize] = useState<number>(30);
  const [lineSpacing, setLineSpacing] = useState<number>(48);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);

  const fontStack = FONT_OPTIONS.find((f) => f.id === fontId)?.stack || FONT_OPTIONS[0].stack;

  const cfg = useMemo(
    () => ({ title, body, paper, inkColor, fontStack, fontSize, lineSpacing }),
    [title, body, paper, inkColor, fontStack, fontSize, lineSpacing]
  );

  useEffect(() => {
    const canvases = drawHandwritingPages(cfg);
    setPreviewUrls(canvases.map((c) => c.toDataURL('image/png')));
  }, [cfg]);

  return (
    <ToolGuard toolId="text-to-handwriting">
      <div className="min-h-screen px-4 sm:px-8 py-8 max-w-7xl mx-auto space-y-6">
        <div className="print:hidden">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-blue-600">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </Link>
        </div>

        <div className="print:hidden flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center border border-sky-200 dark:border-sky-900">
            <PenTool className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Text to Handwriting
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Convert typed notes &amp; assignments into realistic handwritten notebook sheets in PDF or PNG.
            </p>
          </div>
        </div>

        <div className="print:hidden p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>100% browser-based — processed locally on your device.</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="print:hidden lg:col-span-5 bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Heading / Title</label>
              <input className="input-field" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Typed Notes / Text</label>
              <textarea rows={7} className="input-field" value={body} onChange={(e) => setBody(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Paper Style</label>
                <select className="input-field" value={paper} onChange={(e) => setPaper(e.target.value as PaperType)}>
                  <option value="ruled">Ruled Notebook</option>
                  <option value="margin-sheet">Assignment Header Sheet</option>
                  <option value="plain">Plain White Sheet</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Ink Color</label>
                <select className="input-field" value={inkColor} onChange={(e) => setInkColor(e.target.value as InkType)}>
                  <option value="#1d4ed8">Blue Gel Pen</option>
                  <option value="#0f172a">Black Pen</option>
                  <option value="#dc2626">Red Pen</option>
                  <option value="#047857">Green Pen</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Handwriting</label>
                <select className="input-field" value={fontId} onChange={(e) => setFontId(e.target.value)}>
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Font ({fontSize}px)</label>
                <input
                  type="range"
                  min={22}
                  max={42}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="w-full mt-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Spacing ({lineSpacing})</label>
                <input
                  type="range"
                  min={36}
                  max={68}
                  value={lineSpacing}
                  onChange={(e) => setLineSpacing(Number(e.target.value))}
                  className="w-full mt-2"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="print:hidden bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Handwritten Pages ({previewUrls.length})
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportCanvasesToPdf(drawHandwritingPages(cfg), 'handwriting-notes.pdf')}
                  className="btn-primary text-xs inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                >
                  <FileText className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const pages = drawHandwritingPages(cfg);
                    for (let i = 0; i < pages.length; i++) {
                      await exportCanvasToPng(pages[i], `handwriting-page-${i + 1}.png`);
                    }
                  }}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> PNG
                </button>
                <button type="button" onClick={() => window.print()} className="btn-secondary text-xs inline-flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {previewUrls.map((src, idx) => (
                <div key={idx} className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
                  <img src={src} alt={`Handwritten page ${idx + 1}`} className="w-full h-auto rounded-lg border border-slate-200" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </ToolGuard>
  );
}
