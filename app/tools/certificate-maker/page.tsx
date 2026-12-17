'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Award,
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

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawCertificateCanvas(cfg: {
  orgName: string;
  heading: string;
  recipient: string;
  description: string;
  dateText: string;
  signatory: string;
  signatoryRole: string;
  accentColor: string;
  logoImg: HTMLImageElement | null;
}): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const W = 1600;
  const H = 1130; // Landscape A4 certificate
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);

  // Outer & inner decorative frame
  ctx.strokeStyle = cfg.accentColor;
  ctx.lineWidth = 18;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 4;
  ctx.strokeRect(46, 46, W - 92, H - 92);

  // Top corner accents
  ctx.fillStyle = cfg.accentColor;
  ctx.fillRect(64, 64, 90, 8);
  ctx.fillRect(64, 64, 8, 90);
  ctx.fillRect(W - 154, 64, 90, 8);
  ctx.fillRect(W - 72, 64, 8, 90);

  let y = 135;
  if (cfg.logoImg) {
    drawCoverImage(ctx, cfg.logoImg, W / 2 - 55, 86, 110, 110, 16);
    y = 235;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 28px serif';
  ctx.fillText((cfg.orgName || 'TOOLJINIE ACADEMY').toUpperCase().slice(0, 48), W / 2, y);

  y += 88;
  ctx.fillStyle = cfg.accentColor;
  ctx.font = 'bold 64px serif';
  ctx.fillText((cfg.heading || 'Certificate of Achievement').slice(0, 40), W / 2, y);

  y += 54;
  ctx.fillStyle = '#64748b';
  ctx.font = 'italic 26px serif';
  ctx.fillText('THIS CERTIFICATE IS PROUDLY PRESENTED TO', W / 2, y);

  y += 96;
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold italic 68px serif';
  ctx.fillText((cfg.recipient || 'Aarav Sharma').slice(0, 38), W / 2, y);

  // Underline
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 340, y + 18);
  ctx.lineTo(W / 2 + 340, y + 18);
  ctx.stroke();

  y += 80;
  ctx.fillStyle = '#334155';
  ctx.font = '26px sans-serif';
  const descLines = wrapTextLines(
    ctx,
    cfg.description ||
      'For outstanding dedication, excellence, and successful completion of the program with distinction.',
    W - 320
  );
  descLines.slice(0, 4).forEach((ln, idx) => {
    ctx.fillText(ln, W / 2, y + idx * 40);
  });

  // Bottom Seal & Signature Row
  const bottomY = H - 185;
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(190, bottomY);
  ctx.lineTo(490, bottomY);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(cfg.dateText || '17 December 2026', 340, bottomY - 16);
  ctx.fillStyle = '#64748b';
  ctx.font = '18px sans-serif';
  ctx.fillText('DATE OF ISSUE', 340, bottomY + 32);

  // Gold Seal
  ctx.beginPath();
  ctx.arc(W / 2, bottomY - 16, 56, 0, Math.PI * 2);
  ctx.fillStyle = '#d4af37';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(W / 2, bottomY - 16, 46, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('VERIFIED', W / 2, bottomY - 12);

  ctx.beginPath();
  ctx.moveTo(W - 490, bottomY);
  ctx.lineTo(W - 190, bottomY);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold italic 28px serif';
  ctx.fillText(cfg.signatory || 'Director', W - 340, bottomY - 16);
  ctx.fillStyle = '#64748b';
  ctx.font = '18px sans-serif';
  ctx.fillText((cfg.signatoryRole || 'Authorized Signatory').toUpperCase(), W - 340, bottomY + 32);

  return canvas;
}

export default function CertificateMakerPage() {
  const [orgName, setOrgName] = useState('ToolJinie Computer Institute');
  const [heading, setHeading] = useState('Certificate of Completion');
  const [recipient, setRecipient] = useState('Rohan Verma');
  const [description, setDescription] = useState(
    'has successfully completed the Professional Web & Digital Productivity Program with distinction and excellence.'
  );
  const [dateText, setDateText] = useState('17 Dec 2026');
  const [signatory, setSignatory] = useState('Shuvankar');
  const [signatoryRole, setSignatoryRole] = useState('Founder & Director');
  const [accentColor, setAccentColor] = useState('#1e3a8a');
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cfg = useMemo(
    () => ({
      orgName,
      heading,
      recipient,
      description,
      dateText,
      signatory,
      signatoryRole,
      accentColor,
      logoImg,
    }),
    [orgName, heading, recipient, description, dateText, signatory, signatoryRole, accentColor, logoImg]
  );

  useEffect(() => {
    setPreviewSrc(drawCertificateCanvas(cfg).toDataURL('image/png'));
  }, [cfg]);

  useEffect(() => {
    return () => {
      if (logoPreview) URL.revokeObjectURL(logoPreview);
    };
  }, [logoPreview]);

  const handleLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const { img, previewUrl } = await loadSafeImageFromFile(file);
      if (logoPreview) URL.revokeObjectURL(logoPreview);
      setLogoImg(img);
      setLogoPreview(previewUrl);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid image');
    }
  };

  return (
    <ToolGuard toolId="certificate-maker">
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
          <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-200 dark:border-indigo-900">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Certificate Maker
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Design instant printable certificates for institutes, workshops, and awards.
            </p>
          </div>
        </div>

        <div className="print:hidden p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>100% browser-based — no data leaves your device.</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="print:hidden lg:col-span-5 bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Institute / Organization</label>
              <input className="input-field" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Certificate Title</label>
              <input className="input-field" value={heading} onChange={(e) => setHeading(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Recipient Name</label>
              <input className="input-field" value={recipient} onChange={(e) => setRecipient(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Citation / Description</label>
              <textarea
                rows={3}
                className="input-field"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Issue Date</label>
                <input className="input-field" value={dateText} onChange={(e) => setDateText(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Border Color</label>
                <input
                  type="color"
                  className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Signatory Name</label>
                <input className="input-field" value={signatory} onChange={(e) => setSignatory(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role / Designation</label>
                <input className="input-field" value={signatoryRole} onChange={(e) => setSignatoryRole(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Organization Logo (Optional)</label>
              <div className="flex items-center gap-2">
                <label className="btn-secondary text-xs inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{logoPreview ? 'Change Logo' : 'Upload Logo'}</span>
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogo} />
                </label>
                {logoPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(logoPreview);
                      setLogoPreview(null);
                      setLogoImg(null);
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
                  onClick={() => exportCanvasesToPdf([drawCertificateCanvas(cfg)], 'certificate.pdf')}
                  className="btn-primary text-xs inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                >
                  <FileText className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => exportCanvasToPng(drawCertificateCanvas(cfg), 'certificate.png')}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> PNG
                </button>
                <button type="button" onClick={() => window.print()} className="btn-secondary text-xs inline-flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecipient('Rohan Verma');
                    setAccentColor('#1e3a8a');
                  }}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
              {previewSrc && (
                <img src={previewSrc} alt="Certificate preview" className="w-full h-auto rounded-lg border border-slate-200" />
              )}
            </div>
          </div>
        </div>
      </div>
    </ToolGuard>
  );
}
