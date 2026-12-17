'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  FileText,
  Image as ImageIcon,
  LayoutTemplate,
  Printer,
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

type BannerSize = 'flex-16-9' | 'square-1-1' | 'poster-3-4';

function drawBannerCanvas(cfg: {
  size: BannerSize;
  shopTitle: string;
  offerBadge: string;
  headline: string;
  services: string;
  phone: string;
  address: string;
  primaryColor: string;
  secondaryColor: string;
  photoImg: HTMLImageElement | null;
}): HTMLCanvasElement {
  const dims: Record<BannerSize, [number, number]> = {
    'flex-16-9': [1600, 900],
    'square-1-1': [1200, 1200],
    'poster-3-4': [1200, 1600],
  };
  const [W, H] = dims[cfg.size];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, cfg.primaryColor);
  grad.addColorStop(1, cfg.secondaryColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle geometric decorative circles
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.arc(W * 0.9, H * 0.15, Math.min(W, H) * 0.25, 0, Math.PI * 2);
  ctx.fill();

  const hasPhoto = Boolean(cfg.photoImg);
  const isLandscape = W > H;
  const contentW = hasPhoto && isLandscape ? W * 0.56 : W - 120;
  const padX = 64;

  // Offer pill badge
  if (cfg.offerBadge.trim()) {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.roundRect(padX, 64, 340, 52, 26);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(cfg.offerBadge.slice(0, 26).toUpperCase(), padX + 170, 98);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText((cfg.shopTitle || 'Shree Krishna Digital Point').slice(0, 40), padX, 174);

  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${isLandscape ? 64 : 70}px sans-serif`;
  const words = (cfg.headline || 'Grand Festive Mega Offer').split(/\s+/);
  const headlineLines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > contentW && cur) {
      headlineLines.push(cur);
      cur = w;
    } else {
      cur = t;
    }
  }
  if (cur) headlineLines.push(cur);
  headlineLines.slice(0, 3).forEach((ln, idx) => {
    ctx.fillText(ln, padX, 258 + idx * 78);
  });

  const serviceY = 258 + Math.min(headlineLines.length, 3) * 78 + 30;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '500 28px sans-serif';
  cfg.services
    .split('\n')
    .filter(Boolean)
    .slice(0, 5)
    .forEach((item, idx) => {
      ctx.fillText(`• ${item.trim().slice(0, 48)}`, padX, serviceY + idx * 44);
    });

  if (cfg.photoImg) {
    if (isLandscape) {
      drawCoverImage(ctx, cfg.photoImg, W * 0.62, 100, W * 0.34, H - 230, 24);
    } else {
      const photoY = Math.max(serviceY + 230, H * 0.56);
      drawCoverImage(ctx, cfg.photoImg, padX, photoY, W - padX * 2, H - photoY - 125, 24);
    }
  }

  // Footer contact strip
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(0, H - 96, W, 96);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  const contact = [cfg.phone ? `Call: ${cfg.phone}` : '', cfg.address].filter(Boolean).join('   |   ');
  ctx.fillText((contact || cfg.shopTitle).slice(0, 74), W / 2, H - 38);

  return canvas;
}

export default function BannerMakerPage() {
  const [size, setSize] = useState<BannerSize>('flex-16-9');
  const [shopTitle, setShopTitle] = useState('ToolJinie CSC & Print Hub');
  const [offerBadge, setOfferBadge] = useState('100% Fast Service');
  const [headline, setHeadline] = useState('All Online Forms, Prints & Design Services');
  const [services, setServices] = useState(
    'Custom Calendars & Flex Printing\nPAN, Passport & Certificate Design\nInstant PDF & Document Services'
  );
  const [phone, setPhone] = useState('9876543210');
  const [address, setAddress] = useState('Station Road, Main Market');
  const [primaryColor, setPrimaryColor] = useState('#1d4ed8');
  const [secondaryColor, setSecondaryColor] = useState('#4f46e5');
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cfg = useMemo(
    () => ({
      size,
      shopTitle,
      offerBadge,
      headline,
      services,
      phone,
      address,
      primaryColor,
      secondaryColor,
      photoImg,
    }),
    [size, shopTitle, offerBadge, headline, services, phone, address, primaryColor, secondaryColor, photoImg]
  );

  useEffect(() => {
    setPreviewSrc(drawBannerCanvas(cfg).toDataURL('image/jpeg', 0.88));
  }, [cfg]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const { img, previewUrl } = await loadSafeImageFromFile(file);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoImg(img);
      setPhotoPreview(previewUrl);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid image');
    }
  };

  return (
    <ToolGuard toolId="banner-maker">
      <div className="min-h-screen px-4 sm:px-8 py-8 max-w-7xl mx-auto space-y-6">
        <div className="print:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-blue-600"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </Link>
        </div>

        <div className="print:hidden flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center border border-violet-200 dark:border-violet-900">
            <LayoutTemplate className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Banner / Flex Poster Maker
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Design shop flex boards, festival offers, and promotional posters ready for print.
            </p>
          </div>
        </div>

        <div className="print:hidden p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>100% browser-based — no data leaves your device.</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="print:hidden lg:col-span-5 bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Banner Size</label>
                <select className="input-field" value={size} onChange={(e) => setSize(e.target.value as BannerSize)}>
                  <option value="flex-16-9">Flex Landscape (16:9)</option>
                  <option value="square-1-1">Square Post (1:1)</option>
                  <option value="poster-3-4">Vertical Poster (3:4)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Offer Badge</label>
                <input className="input-field" value={offerBadge} onChange={(e) => setOfferBadge(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Shop / Business Name</label>
              <input className="input-field" value={shopTitle} onChange={(e) => setShopTitle(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Main Headline</label>
              <input className="input-field" value={headline} onChange={(e) => setHeadline(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Services / Highlights (1 per line)</label>
              <textarea rows={3} className="input-field" value={services} onChange={(e) => setServices(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Phone</label>
                <input className="input-field" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Address</label>
                <input className="input-field" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Gradient Start</label>
                <input type="color" className="w-full h-10 rounded-xl border border-slate-200 cursor-pointer" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Gradient End</label>
                <input type="color" className="w-full h-10 rounded-xl border border-slate-200 cursor-pointer" value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Feature Photo (Optional)</label>
              <div className="flex items-center gap-2">
                <label className="btn-secondary text-xs inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{photoPreview ? 'Change Photo' : 'Upload Photo'}</span>
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handlePhoto} />
                </label>
                {photoPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(photoPreview);
                      setPhotoPreview(null);
                      setPhotoImg(null);
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-red-50 text-red-600 inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
              {errorMsg && <p className="text-xs text-red-600 mt-1">{errorMsg}</p>}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="print:hidden bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Live Preview</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportCanvasToPng(drawBannerCanvas(cfg), `banner-${size}.png`)}
                  className="btn-primary text-xs inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> PNG
                </button>
                <button
                  type="button"
                  onClick={() => exportCanvasesToPdf([drawBannerCanvas(cfg)], `banner-${size}.pdf`)}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" /> PDF
                </button>
                <button type="button" onClick={() => window.print()} className="btn-secondary text-xs inline-flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
              {previewSrc && (
                <img src={previewSrc} alt="Banner preview" className="w-full h-auto rounded-lg border border-slate-200" />
              )}
            </div>
          </div>
        </div>
      </div>
    </ToolGuard>
  );
}
