'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Lock,
  LogOut,
  Power,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { CLOUD_API_BASE } from '@/lib/backend-config';
import { allTools, toolCategories } from '@/lib/tools';
import {
  DEFAULT_FEATURE_FLAGS,
  DOWNLOADER_TOOL_IDS,
  sanitizeFeatureFlags,
  type FeatureFlagsConfig,
} from '@/lib/feature-flags';
import { useFeatureFlags } from '@/components/FeatureFlagsProvider';
import { triggerBlobDownload } from '@/lib/print-pdf';

export default function AdminPanelPage() {
  const { setLiveConfig } = useFeatureFlags();
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminConfigured, setAdminConfigured] = useState(true);
  const [githubSyncConfigured, setGithubSyncConfigured] = useState(false);
  const [csrfToken, setCsrfToken] = useState<string>('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [draftConfig, setDraftConfig] = useState<FeatureFlagsConfig>(DEFAULT_FEATURE_FLAGS);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const checkStatus = useCallback(async () => {
    setCheckingSession(true);
    try {
      const res = await fetch(`${CLOUD_API_BASE}/api/admin/status`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setAdminConfigured(Boolean(data.admin_configured));
        setGithubSyncConfigured(Boolean(data.github_sync_configured));
        if (data.authenticated) {
          setAuthenticated(true);
          setCsrfToken(String(data.csrf_token || ''));
          if (data.config) {
            setDraftConfig(sanitizeFeatureFlags(data.config));
          }
        } else {
          setAuthenticated(false);
          setCsrfToken('');
        }
      }
    } catch {
      setAuthError('Could not reach cloud backend right now. Please wait a few seconds and retry.');
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setIsSubmitting(true);
    try {
      const res = await fetch(`${CLOUD_API_BASE}/api/admin/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.authenticated) {
        throw new Error(data?.detail || 'Login failed. Please verify your password.');
      }
      setPassword('');
      setCsrfToken(String(data.csrf_token || ''));
      setGithubSyncConfigured(Boolean(data.github_sync_configured));
      if (data.config) {
        const clean = sanitizeFeatureFlags(data.config);
        setDraftConfig(clean);
        setLiveConfig(clean);
      }
      setAuthenticated(true);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch(`${CLOUD_API_BASE}/api/admin/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
      });
    } catch {
      // Proceed cleanly with local state reset
    } finally {
      setAuthenticated(false);
      setCsrfToken('');
      setPassword('');
      window.location.href = '/admin';
    }
  };

  const toggleTool = (toolId: string) => {
    setSaveMessage(null);
    setDraftConfig((prev) => {
      const nextDisabled = { ...prev.disabledTools };
      if (nextDisabled[toolId]) {
        delete nextDisabled[toolId];
      } else {
        nextDisabled[toolId] = true;
      }
      const nextSafeMode = DOWNLOADER_TOOL_IDS.every((id) => Boolean(nextDisabled[id]));
      return {
        ...prev,
        adsenseSafeMode: nextSafeMode,
        disabledTools: nextDisabled,
      };
    });
  };

  const toggleCategory = (catSlug: string) => {
    setSaveMessage(null);
    setDraftConfig((prev) => {
      const nextCats = { ...prev.disabledCategories };
      if (nextCats[catSlug]) {
        delete nextCats[catSlug];
      } else {
        nextCats[catSlug] = true;
      }
      return {
        ...prev,
        disabledCategories: nextCats,
      };
    });
  };

  const applyAdSensePreset = (enableSafeMode: boolean) => {
    setSaveMessage(null);
    setDraftConfig((prev) => {
      const nextTools = { ...prev.disabledTools };
      for (const id of DOWNLOADER_TOOL_IDS) {
        if (enableSafeMode) {
          nextTools[id] = true;
        } else {
          delete nextTools[id];
        }
      }
      return {
        ...prev,
        adsenseSafeMode: enableSafeMode,
        disabledTools: nextTools,
      };
    });
  };

  const enableAllTools = () => {
    setSaveMessage(null);
    setDraftConfig((prev) => ({
      ...prev,
      adsenseSafeMode: false,
      disabledTools: {},
      disabledCategories: {},
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      const res = await fetch(`${CLOUD_API_BASE}/api/admin/config`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ config: draftConfig }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        setAuthenticated(false);
        throw new Error('Session expired. Please sign in again.');
      }
      if (!res.ok || !data?.success) {
        throw new Error(data?.detail || 'Could not save configuration.');
      }
      const clean = sanitizeFeatureFlags(data.config);
      setDraftConfig(clean);
      setLiveConfig(clean);
      setSaveMessage(data.sync_note || 'Feature flags saved successfully.');
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const exportStaticJson = () => {
    const clean = sanitizeFeatureFlags(draftConfig);
    triggerBlobDownload(
      new Blob([JSON.stringify(clean, null, 2) + '\n'], { type: 'application/json' }),
      'feature-flags.json'
    );
  };

  const enabledCount = allTools.filter(
    (t) =>
      !(draftConfig.adsenseSafeMode && (DOWNLOADER_TOOL_IDS as readonly string[]).includes(t.id)) &&
      !draftConfig.disabledCategories[t.categorySlug] &&
      !draftConfig.disabledTools[t.id]
  ).length;

  return (
    <div className="min-h-screen px-4 sm:px-8 py-8 max-w-6xl mx-auto space-y-6">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-blue-600"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-200 dark:border-blue-900">
            <SlidersHorizontal className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              ToolJinie Admin Panel
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Toggle any feature or downloader ON/OFF globally for Google AdSense compliance &amp; maintenance.
            </p>
          </div>
        </div>

        {authenticated && (
          <button
            type="button"
            onClick={handleLogout}
            className="btn-secondary text-xs inline-flex items-center gap-1.5 text-red-600 dark:text-red-400"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        )}
      </div>

      {checkingSession ? (
        <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
          Checking admin session...
        </div>
      ) : !authenticated ? (
        <div className="max-w-lg mx-auto bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Administrator Sign In
              </h2>
              <p className="text-xs text-slate-500">
                Protected by HttpOnly signed session cookies &amp; CSRF validation.
              </p>
            </div>
          </div>

          {!adminConfigured && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-200 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" /> First-Time Setup Required
              </div>
              <p>
                Set <code className="font-mono font-bold">ADMIN_PASSWORD</code> (and optionally{' '}
                <code className="font-mono font-bold">ADMIN_SESSION_SECRET</code> &amp;{' '}
                <code className="font-mono font-bold">GITHUB_TOKEN</code>) in your Render Dashboard
                Environment Variables to activate admin login.
              </p>
            </div>
          )}

          {authError && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Admin Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your ADMIN_PASSWORD"
                className="input-field"
                required
                autoComplete="current-password"
              />
            </div>
            <button
              type="submit"
              disabled={isSubmitting || !adminConfigured}
              className="btn-primary w-full flex items-center justify-center gap-2 text-sm"
            >
              <ShieldCheck className="w-4 h-4" />
              {isSubmitting ? 'Signing In...' : 'Sign In to Admin Panel'}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          {/* AdSense Compliance Quick Controls */}
          <div className="rounded-3xl bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {enabledCount} / {allTools.length} Tools Active
              </div>
              <h2 className="text-lg font-bold">Google AdSense Safe Mode</h2>
              <p className="text-xs text-blue-100 max-w-xl">
                Hide YouTube &amp; Instagram downloaders with 1 click during AdSense site review while keeping calculators, calendar maker, PDF &amp; design tools live.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyAdSensePreset(true)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  draftConfig.adsenseSafeMode
                    ? 'bg-emerald-400 text-slate-950 shadow-sm'
                    : 'bg-white text-blue-700 hover:bg-blue-50'
                }`}
              >
                {draftConfig.adsenseSafeMode
                  ? 'AdSense Safe Mode ON'
                  : 'Turn ON AdSense Safe Mode'}
              </button>
              <button
                type="button"
                onClick={enableAllTools}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-white/15 hover:bg-white/25 text-white"
              >
                Enable All Tools
              </button>
            </div>
          </div>

          {/* Save & Sync Toolbar */}
          <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Publish Feature Configuration
                </h3>
                <p className="text-xs text-slate-500">
                  {githubSyncConfigured
                    ? 'GITHUB_TOKEN active: saving updates Render AND commits public/feature-flags.json to GitHub Pages automatically.'
                    : 'Live Render sync active. Tip: add GITHUB_TOKEN on Render (or upload exported feature-flags.json to public/) so toggles persist across Render cold-starts too.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={exportStaticJson}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export feature-flags.json
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSave}
                  className="btn-primary text-xs inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSaving ? 'Saving...' : 'Save & Apply'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Paused Tool Notice Message (shown if someone opens a disabled tool directly)
              </label>
              <input
                type="text"
                maxLength={300}
                value={draftConfig.maintenanceMessage}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    maintenanceMessage: e.target.value,
                  }))
                }
                className="input-field"
              />
            </div>

            {saveMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{saveMessage}</span>
              </div>
            )}
            {saveError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{saveError}</span>
              </div>
            )}
          </div>

          {/* Category & Individual Tool Toggles */}
          <div className="space-y-4">
            {toolCategories.map((cat) => {
              const catDisabled = Boolean(draftConfig.disabledCategories[cat.slug]);
              return (
                <div
                  key={cat.slug}
                  className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {cat.name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {cat.tools.length} tools in this suite
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCategory(cat.slug)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                        catDisabled
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 border-red-200 dark:border-red-900/60'
                          : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      {catDisabled ? 'Suite OFF' : 'Suite ON'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {cat.tools.map((tool) => {
                      const toolOff =
                        catDisabled ||
                        Boolean(draftConfig.disabledTools[tool.id]) ||
                        (draftConfig.adsenseSafeMode &&
                          (DOWNLOADER_TOOL_IDS as readonly string[]).includes(tool.id));

                      return (
                        <div
                          key={tool.id}
                          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                            toolOff
                              ? 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-75'
                              : 'bg-white dark:bg-[#0f172a] border-slate-200 dark:border-slate-700/80'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {tool.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {tool.href}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={catDisabled}
                            onClick={() => toggleTool(tool.id)}
                            className={`px-3 py-1 rounded-lg text-[11px] font-bold flex-shrink-0 transition-colors disabled:opacity-50 ${
                              toolOff
                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                : 'bg-blue-600 text-white'
                            }`}
                          >
                            {toolOff ? 'OFF' : 'ON'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
