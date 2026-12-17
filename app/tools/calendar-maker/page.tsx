'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  Download,
  FileText,
  Image as ImageIcon,
  Printer,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import ToolGuard from '@/components/ToolGuard';
import {
  drawCoverImage,
  exportCanvasesToPdf,
  exportCanvasToPng,
  loadSafeImageFromFile,
} from '@/lib/print-pdf';

type LayoutMode = 'full-year' | '12-pages' | 'single-month';
type LangMode = 'hi' | 'en';

const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTHS_HI = [
  'जनवरी',
  'फरवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
];

const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_HI = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];

const COLOR_PRESETS = [
  '#1d4ed8',
  '#dc2626',
  '#0f766e',
  '#7c3aed',
  '#c2410c',
  '#1e293b',
];

// Fixed national holidays (month 0-indexed: day)
const FIXED_HOLIDAYS: Record<string, string> = {
  '0-1': 'New Year',
  '0-26': 'Republic Day',
  '7-15': 'Independence Day',
  '9-2': 'Gandhi Jayanti',
  '11-25': 'Christmas',
};

function getMonthMatrix(year: number, monthIndex: number): Array<Array<number | null>> {
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  const weeks: Array<Array<number | null>> = [];
  let row: Array<number | null> = Array(firstDay).fill(null);

  for (let d = 1; d <= totalDays; d++) {
    row.push(d);
    if (row.length === 7) {
      weeks.push(row);
      row = [];
    }
  }
  if (row.length > 0) {
    while (row.length < 7) row.push(null);
    weeks.push(row);
  }
  return weeks;
}

interface CalendarRenderConfig {
  year: number;
  layout: LayoutMode;
  month: number;
  language: LangMode;
  color: string;
  shopName: string;
  tagline: string;
  mobile: string;
  address: string;
  photoImg: HTMLImageElement | null;
}

function renderFooter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: CalendarRenderConfig
) {
  const footerH = 66;
  ctx.fillStyle = cfg.color;
  ctx.fillRect(0, h - footerH, w, footerH);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  const parts = [
    cfg.mobile ? `Mob: ${cfg.mobile}` : '',
    cfg.address ? cfg.address : '',
  ].filter(Boolean);
  const footerText =
    parts.length > 0
      ? parts.join('   •   ')
      : `${cfg.shopName || 'ToolJinie Calendar Studio'} — ${cfg.year}`;
  ctx.fillText(footerText.slice(0, 88), w / 2, h - 26);
}

function renderHeaderAndPhoto(
  ctx: CanvasRenderingContext2D,
  w: number,
  cfg: CalendarRenderConfig
): number {
  const headerH = cfg.tagline ? 132 : 104;
  ctx.fillStyle = cfg.color;
  ctx.fillRect(0, 0, w, headerH);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText((cfg.shopName || 'Shree Ganesh Enterprises').slice(0, 42), w / 2, 62);

  if (cfg.tagline) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '500 22px sans-serif';
    ctx.fillText(cfg.tagline.slice(0, 68), w / 2, 102);
  }

  let cursorY = headerH + 22;
  if (cfg.photoImg) {
    const imgH = cfg.layout === 'full-year' ? 235 : 320;
    drawCoverImage(ctx, cfg.photoImg, 48, cursorY, w - 96, imgH, 16);
    ctx.strokeStyle = cfg.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(48, cursorY, w - 96, imgH, 16);
    ctx.stroke();
    cursorY += imgH + 24;
  }

  return cursorY;
}

function drawCalendarPageCanvas(
  cfg: CalendarRenderConfig,
  monthIndexForSingle?: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const W = 1240;
  const H = 1754; // Crisp A4 aspect ratio
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Outer decorative border
  ctx.strokeStyle = cfg.color;
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, W - 28, H - 28);

  let startY = renderHeaderAndPhoto(ctx, W, cfg);
  const monthNames = cfg.language === 'hi' ? MONTHS_HI : MONTHS_EN;
  const weekdays = cfg.language === 'hi' ? WEEKDAYS_HI : WEEKDAYS_EN;

  if (cfg.layout === 'full-year') {
    // Title banner for year
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    const yearHeading =
      cfg.language === 'hi' ? `कैलेंडर ${cfg.year}` : `Calendar ${cfg.year}`;
    ctx.fillText(yearHeading, W / 2, startY + 26);
    startY += 46;

    const cols = 3;
    const rows = 4;
    const padX = 48;
    const gapX = 24;
    const gapY = 20;
    const availH = H - 88 - startY;
    const cardW = (W - padX * 2 - gapX * (cols - 1)) / cols;
    const cardH = (availH - gapY * (rows - 1)) / rows;

    for (let m = 0; m < 12; m++) {
      const r = Math.floor(m / cols);
      const c = m % cols;
      const x = padX + c * (cardW + gapX);
      const y = startY + r * (cardH + gapY);

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 10);
      ctx.fill();
      ctx.stroke();

      // Month ribbon
      ctx.fillStyle = cfg.color;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, 34, [10, 10, 0, 0]);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${monthNames[m]} ${cfg.year}`, x + cardW / 2, y + 23);

      const cellW = (cardW - 16) / 7;
      const headerY = y + 54;
      ctx.font = 'bold 12px sans-serif';
      for (let wd = 0; wd < 7; wd++) {
        ctx.fillStyle = wd === 0 ? '#dc2626' : '#475569';
        ctx.fillText(weekdays[wd], x + 8 + wd * cellW + cellW / 2, headerY);
      }

      const matrix = getMonthMatrix(cfg.year, m);
      const cellH = (cardH - 68) / Math.max(matrix.length, 5);
      ctx.font = '600 15px sans-serif';

      matrix.forEach((week, wi) => {
        week.forEach((day, di) => {
          if (!day) return;
          const holiday = Boolean(FIXED_HOLIDAYS[`${m}-${day}`]);
          ctx.fillStyle = di === 0 || holiday ? '#dc2626' : '#0f172a';
          ctx.fillText(
            String(day),
            x + 8 + di * cellW + cellW / 2,
            headerY + 24 + wi * cellH
          );
        });
      });
    }
  } else {
    const mIdx = monthIndexForSingle ?? cfg.month;
    ctx.fillStyle = cfg.color;
    ctx.beginPath();
    ctx.roundRect(48, startY, W - 96, 68, 12);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${monthNames[mIdx]} ${cfg.year}`, W / 2, startY + 46);
    startY += 86;

    const tableW = W - 96;
    const cellW = tableW / 7;
    const availH = H - 96 - startY;

    // Weekday strip
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(48, startY, tableW, 56);
    ctx.font = 'bold 23px sans-serif';
    for (let wd = 0; wd < 7; wd++) {
      ctx.fillStyle = wd === 0 ? '#dc2626' : '#1e293b';
      ctx.fillText(weekdays[wd], 48 + wd * cellW + cellW / 2, startY + 37);
    }

    const matrix = getMonthMatrix(cfg.year, mIdx);
    const bodyTop = startY + 60;
    const cellH = (availH - 64) / matrix.length;

    matrix.forEach((week, wi) => {
      week.forEach((day, di) => {
        const cx = 48 + di * cellW;
        const cy = bodyTop + wi * cellH;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx, cy, cellW, cellH);

        if (!day) return;
        const holidayLabel = FIXED_HOLIDAYS[`${mIdx}-${day}`];
        const isRed = di === 0 || Boolean(holidayLabel);

        if (isRed) {
          ctx.fillStyle = 'rgba(220, 38, 38, 0.05)';
          ctx.fillRect(cx + 1, cy + 1, cellW - 2, cellH - 2);
        }

        ctx.fillStyle = isRed ? '#dc2626' : '#0f172a';
        ctx.font = 'bold 42px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(day), cx + cellW / 2, cy + cellH / 2 + 12);

        if (holidayLabel) {
          ctx.fillStyle = '#dc2626';
          ctx.font = '600 13px sans-serif';
          ctx.fillText(holidayLabel, cx + cellW / 2, cy + cellH - 14);
        }
      });
    });
  }

  renderFooter(ctx, W, H, cfg);
  return canvas;
}

export default function CalendarMakerPage() {
  const [year, setYear] = useState<number>(2027);
  const [layout, setLayout] = useState<LayoutMode>('full-year');
  const [month, setMonth] = useState<number>(0);
  const [language, setLanguage] = useState<LangMode>('hi');
  const [color, setColor] = useState<string>('#1d4ed8');
  const [shopName, setShopName] = useState<string>('ToolJinie Digital Studio');
  const [tagline, setTagline] = useState<string>('Aapki seva me sadaiv tatpar');
  const [mobile, setMobile] = useState<string>('9876543210');
  const [address, setAddress] = useState<string>('Main Market, Near Bus Stand');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const safeYear = Number.isFinite(year) && year >= 1900 && year <= 2100 ? year : 2027;

  const cfg: CalendarRenderConfig = useMemo(
    () => ({
      year: safeYear,
      layout,
      month,
      language,
      color,
      shopName,
      tagline,
      mobile,
      address,
      photoImg,
    }),
    [safeYear, layout, month, language, color, shopName, tagline, mobile, address, photoImg]
  );

  useEffect(() => {
    const pagesToRender =
      cfg.layout === 'full-year'
        ? [undefined]
        : cfg.layout === 'single-month'
        ? [cfg.month]
        : [0, 1, 2]; // Fast live preview of first 3 pages in 12-page mode; PDF/PNG exports all 12

    const urls = pagesToRender.map((mIdx) =>
      drawCalendarPageCanvas(cfg, mIdx).toDataURL('image/jpeg', 0.86)
    );
    setPreviewUrls(urls);
  }, [cfg]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const { img, previewUrl } = await loadSafeImageFromFile(file);
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoImg(img);
      setPhotoPreviewUrl(previewUrl);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Invalid image file.');
    }
  };

  const clearPhoto = () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoPreviewUrl(null);
    setPhotoImg(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const buildAllCanvases = (): HTMLCanvasElement[] => {
    if (cfg.layout === 'full-year') return [drawCalendarPageCanvas(cfg)];
    if (cfg.layout === 'single-month') return [drawCalendarPageCanvas(cfg, cfg.month)];
    return Array.from({ length: 12 }, (_, idx) => drawCalendarPageCanvas(cfg, idx));
  };

  const handleDownloadPdf = async () => {
    setIsExporting(true);
    try {
      const canvases = buildAllCanvases();
      await exportCanvasesToPdf(canvases, `calendar-${safeYear}.pdf`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadPng = async () => {
    setIsExporting(true);
    try {
      const canvases = buildAllCanvases();
      if (canvases.length === 1) {
        await exportCanvasToPng(canvases[0], `calendar-${safeYear}.png`);
      } else {
        for (let i = 0; i < canvases.length; i++) {
          await exportCanvasToPng(canvases[i], `calendar-${safeYear}-month-${i + 1}.png`);
        }
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleReset = () => {
    setYear(2027);
    setLayout('full-year');
    setMonth(0);
    setLanguage('hi');
    setColor('#1d4ed8');
    setShopName('ToolJinie Digital Studio');
    setTagline('Aapki seva me sadaiv tatpar');
    setMobile('9876543210');
    setAddress('Main Market, Near Bus Stand');
    clearPhoto();
  };

  return (
    <ToolGuard toolId="calendar-maker">
      <div className="min-h-screen px-4 sm:px-8 py-8 max-w-7xl mx-auto space-y-6">
        <div className="print:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-blue-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </Link>
        </div>

        <div className="print:hidden flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-sm border border-blue-200 dark:border-blue-900">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Custom Calendar Maker (Hindi &amp; English)
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Create 1-page full year, 12-month 12-page, or single-month branded shop calendars in 1 minute.
            </p>
          </div>
        </div>

        <div className="print:hidden p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>
            100% browser-based — all details &amp; photos stay on your device and never leave your browser.
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Controls Panel */}
          <div className="print:hidden lg:col-span-5 bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5">
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Calendar Settings
              </h2>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Saal (Year)
                  </label>
                  <input
                    type="number"
                    min={1900}
                    max={2100}
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value) || 2027)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Prakar (Layout)
                  </label>
                  <select
                    value={layout}
                    onChange={(e) => setLayout(e.target.value as LayoutMode)}
                    className="input-field"
                  >
                    <option value="full-year">Poora saal 1 page par</option>
                    <option value="12-pages">12 mahine 12 page</option>
                    <option value="single-month">Sirf ek mahina</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Mahina (Single Month)
                  </label>
                  <select
                    value={month}
                    disabled={layout !== 'single-month'}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className="input-field disabled:opacity-50"
                  >
                    {MONTHS_EN.map((mName, idx) => (
                      <option key={mName} value={idx}>
                        {language === 'hi' ? `${MONTHS_HI[idx]} (${mName})` : mName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Bhasha (Language)
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as LangMode)}
                    className="input-field"
                  >
                    <option value="hi">Hindi (हिन्दी)</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                  Theme Color (Rang)
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-10 h-9 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer bg-transparent"
                  />
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setColor(preset)}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        color === preset ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: preset }}
                      aria-label={`Select color ${preset}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <hr className="border-slate-200 dark:border-slate-800" />

            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Aapki Details (Shop / Sanstha)
              </h2>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Dukan / Sanstha ka Naam *
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g., Shree Ram Enterprises"
                  className="input-field"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Tagline
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Aapki seva me sadaiv tatpar"
                  className="input-field"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="9876543210"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Pata (Address)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Main Market, City"
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                  Photo (Bhagwan / Dukan / Logo)
                </label>
                <div className="flex items-center gap-2">
                  <label className="btn-secondary inline-flex items-center gap-2 text-xs cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{photoPreviewUrl ? 'Change Photo' : 'Choose Photo'}</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {photoPreviewUrl && (
                    <button
                      type="button"
                      onClick={clearPhoto}
                      className="px-3 py-2 rounded-xl text-xs font-semibold bg-red-50 text-red-600 hover:bg-red-100 inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Remove
                    </button>
                  )}
                </div>
                {uploadError && (
                  <p className="text-xs text-red-600 mt-1">{uploadError}</p>
                )}
              </div>
            </div>
          </div>

          {/* Live Preview & Export Panel */}
          <div className="lg:col-span-7 space-y-4">
            <div className="print:hidden bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Live Preview
                </span>
                <p className="text-xs text-slate-400">
                  {layout === '12-pages'
                    ? 'Showing preview sheets (PDF/PNG exports all 12 months)'
                    : 'Print-ready high resolution A4 sheet'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleDownloadPdf}
                  className="btn-primary text-xs inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {isExporting ? 'Exporting...' : 'PDF'}
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleDownloadPng}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> PNG
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {previewUrls.map((src, idx) => (
                <div
                  key={idx}
                  className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 shadow-sm"
                >
                  <img
                    src={src}
                    alt={`Calendar Preview Page ${idx + 1}`}
                    className="w-full h-auto rounded-lg border border-slate-200"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </ToolGuard>
  );
}
