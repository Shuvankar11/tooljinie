'use client';

import Link from 'next/link';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { useFeatureFlags } from './FeatureFlagsProvider';
import { allTools } from '@/lib/tools';
import type { ReactNode } from 'react';

export default function ToolGuard({
  toolId,
  children,
}: {
  toolId: string;
  children: ReactNode;
}) {
  const { config, checkToolEnabled } = useFeatureFlags();
  const toolMeta = allTools.find((t) => t.id === toolId);
  const enabled = checkToolEnabled(toolId, toolMeta?.categorySlug);

  if (!enabled) {
    return (
      <div className="min-h-[75vh] px-4 sm:px-8 py-16 max-w-2xl mx-auto flex items-center justify-center">
        <div className="w-full bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center shadow-sm space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-900/60">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {toolMeta?.name || 'Utility'} Temporarily Paused
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {config.maintenanceMessage}
            </p>
          </div>
          <div className="pt-2">
            <Link href="/" className="btn-primary inline-flex items-center gap-2 text-sm">
              <ArrowLeft className="w-4 h-4" />
              Back to Available Tools
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
