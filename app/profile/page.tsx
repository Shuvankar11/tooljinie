'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  LogOut,
  Mail,
  RefreshCw,
  Save,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { processAvatarImage } from '@/lib/avatar';

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '•••';
  const visible = local.length <= 2 ? local[0] : `${local.slice(0, 2)}`;
  return `${visible}${'•'.repeat(Math.min(5, Math.max(2, local.length - 2)))}@${domain}`;
}

export default function ProfilePage() {
  const { user, profile, loading, updateAvatar, updateUserProfile, signOut } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName || '');
      setAge(profile.age ? String(profile.age) : '');
    }
  }, [profile]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSavingPhoto(true);
    try {
      const sanitized = await processAvatarImage(file);
      await updateAvatar(sanitized);
      setStatusMsg('Profile photo updated successfully.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update photo.');
    } finally {
      setSavingPhoto(false);
      e.target.value = '';
    }
  };

  const handleRemovePhoto = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSavingPhoto(true);
    try {
      await updateAvatar(null);
      setStatusMsg('Profile photo removed.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove photo.');
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const parsedAge = Number.parseInt(age, 10);
    if (!Number.isInteger(parsedAge) || parsedAge < 13 || parsedAge > 120) {
      setErrorMsg('Please enter a valid age (13 to 120).');
      return;
    }
    setSavingProfile(true);
    try {
      await updateUserProfile({ fullName, age: parsedAge });
      setStatusMsg('Profile details saved.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-slate-500 gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
        Loading profile...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] lg:min-h-screen px-4 py-12 flex items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-5 shadow-lg animate-fade-up">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
            <User className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Sign in to view your profile
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Manage your name, age, and profile photo anytime.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/login" className="btn-primary text-sm flex-1">
              Sign In
            </Link>
            <Link href="/signup" className="btn-secondary text-sm flex-1">
              Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const displayName = profile?.fullName || user.displayName || 'ToolJinie User';
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="min-h-screen px-4 sm:px-8 py-8 max-w-3xl mx-auto space-y-6 animate-fade-up">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-blue-600 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
        </Link>
        <button
          type="button"
          onClick={() => void signOut()}
          className="btn-secondary text-xs py-2 px-3.5 inline-flex items-center gap-1.5 text-red-600 dark:text-red-400"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>

      <div className="bg-white dark:bg-[#111827] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-7">
        {/* Profile Header + Change DP */}
        <div className="flex flex-col sm:flex-row items-center gap-5 pb-6 border-b border-slate-100 dark:border-slate-800">
          <div className="relative flex-shrink-0">
            <div className="w-28 h-28 rounded-full overflow-hidden border-4 border-blue-100 dark:border-blue-900/60 bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg">
              {profile?.avatarDataUrl ? (
                <img
                  src={profile.avatarDataUrl}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-3xl font-extrabold text-white">{initials || 'TJ'}</span>
              )}
            </div>
            <button
              type="button"
              disabled={savingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-md flex items-center justify-center transition-transform hover:scale-110 disabled:opacity-60"
              aria-label="Change profile photo"
              title="Change photo"
            >
              {savingPhoto ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePhotoUpload}
            className="hidden"
          />

          <div className="text-center sm:text-left space-y-2 flex-1 min-w-0">
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white truncate">
              {displayName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 flex items-center justify-center sm:justify-start gap-1.5">
              <Mail className="w-3.5 h-3.5" />
              <span>{maskEmail(profile?.email || user.email || '')}</span>
            </p>
            <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
              <button
                type="button"
                disabled={savingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                {savingPhoto ? 'Updating...' : 'Change Photo'}
              </button>
              {profile?.avatarDataUrl && (
                <button
                  type="button"
                  disabled={savingPhoto}
                  onClick={() => void handleRemovePhoto()}
                  className="px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>
          </div>
        </div>

        {statusMsg && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2 animate-fade-in">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center gap-2 animate-fade-in">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Edit Account Details Form */}
        <form onSubmit={handleSaveDetails} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor="profile-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Full Name
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="profile-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  minLength={2}
                  maxLength={80}
                  className="input-field pl-10 min-h-[44px]"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-age"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Age
              </label>
              <div className="relative">
                <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  id="profile-age"
                  type="number"
                  min={13}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="input-field pl-10 min-h-[44px]"
                  required
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-between items-center gap-3 pt-2">
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Change password via email link
            </Link>
            <button
              type="submit"
              disabled={savingProfile}
              className="btn-primary text-sm min-h-[44px] inline-flex items-center gap-2"
            >
              {savingProfile ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
