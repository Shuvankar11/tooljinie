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
  User,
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

export default function SiteControlsPage() {
  const { setLiveConfig } = useFeatureFlags();
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminConfigured, setAdminConfigured] = useState(true);
  const [usernameRequired, setUsernameRequired] = useState(false);
  const [githubSyncConfigured, setGithubSyncConfigured] = useState(false);
  const [csrfToken, setCsrfToken] = useState<string>('');
  const [username, setUsername] = useState('');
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
        setUsernameRequired(Boolean(data.username_required));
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
      setAuthError('Service is temporarily unreachable. Please retry in a moment.');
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
        body: JSON.stringify({ username: username.trim() || undefined, password }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.authenticated) {
        throw new Error(data?.detail || 'Invalid credentials.');
      }
      setPassword('');
      setUsername('');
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
      window.location.href = '/';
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

  const applySafePreset = (enableSafeMode: boolean) => {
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
        throw new Error(data?.detail || 'Could not save changes.');
      }
      const clean = sanitizeFeatureFlags(data.config);
      setDraftConfig(clean);
      setLiveConfig(clean);
      setSaveMessage(data.sync_note || 'Settings published successfully.');
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const exportBackupJson = () => {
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
    <div className="min-h-screen px-4 sm:px-8 py-8 max-w-6xl mx-auto space-y-6 animate-fade-up">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-blue-600 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-200 dark:border-blue-900">
            <SlidersHorizontal className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Site Controls
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Manage tool availability and maintenance notices.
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
          Verifying access...
        </div>
      ) : !authenticated ? (
        <div className="max-w-md mx-auto bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Authorized Sign In
              </h2>
              <p className="text-xs text-slate-500">
                Enter your private workspace credentials.
              </p>
            </div>
          </div>

          {!adminConfigured && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>Workspace access is not configured yet.</span>
            </div>
          )}

          {authError && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            {usernameRequired && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Username
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter username"
                    className="input-field pl-10 min-h-[44px]"
                    required
                    autoComplete="username"
                  />
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="input-field min-h-[44px]"
                required
                autoComplete="current-password"
              />
            </div>
            <button
              type="submit"
              disabled={isSubmitting || !adminConfigured}
              className="btn-primary w-full min-h-[44px] flex items-center justify-center gap-2 text-sm"
            >
              <ShieldCheck className="w-4 h-4" />
              {isSubmitting ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Quick Mode Controls */}
          <div className="rounded-3xl bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {enabledCount} / {allTools.length} Tools Active
              </div>
              <h2 className="text-lg font-bold">Quick Safe Mode</h2>
              <p className="text-xs text-blue-100 max-w-xl">
                Pause all download tools in one click while keeping calculators, design, and PDF tools live.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applySafePreset(true)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  draftConfig.adsenseSafeMode
                    ? 'bg-emerald-400 text-slate-950 shadow-sm'
                    : 'bg-white text-blue-700 hover:bg-blue-50'
                }`}
              >
                {draftConfig.adsenseSafeMode ? 'Safe Mode ON' : 'Turn ON Safe Mode'}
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
                  Publish Changes
                </h3>
                <p className="text-xs text-slate-500">
                  {githubSyncConfigured
                    ? 'Automatic cloud sync is active.'
                    : 'Live changes active. Export backup JSON anytime.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={exportBackupJson}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export Backup
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSave}
                  className="btn-primary text-xs inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSaving ? 'Saving...' : 'Save & Publish'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Paused Tool Notice Message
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

          {/* Category & Tool Toggles */}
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
                        {cat.tools.length} tools in this category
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
