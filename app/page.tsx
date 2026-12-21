'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  Zap,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  LayoutGrid,
  Smartphone,
  ChevronRight,
  X,
} from 'lucide-react';
import { allTools } from '@/lib/tools';
import { useFeatureFlags } from '@/components/FeatureFlagsProvider';
import { useAuth } from '@/components/AuthProvider';

export default function HomePage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const { checkToolEnabled } = useFeatureFlags();
  const { user } = useAuth();

  const activeTools = useMemo(
    () => allTools.filter((t) => checkToolEnabled(t.id, t.categorySlug)),
    [checkToolEnabled]
  );

  const filterTabs = useMemo(
    () =>
      [
        { id: 'all', label: 'All Tools', count: activeTools.length },
        {
          id: 'financial',
          label: 'Calculators',
          count: activeTools.filter((t) => t.categorySlug === 'financial').length,
        },
        {
          id: 'design',
          label: 'Print & Design',
          count: activeTools.filter((t) => t.categorySlug === 'design').length,
        },
        {
          id: 'media',
          label: 'Media & PDF',
          count: activeTools.filter((t) => t.categorySlug === 'media').length,
        },
        {
          id: 'ai',
          label: 'Smart Tools',
          count: activeTools.filter((t) => t.categorySlug === 'ai').length,
        },
        {
          id: 'social',
          label: 'Social Media',
          count: activeTools.filter((t) => t.categorySlug === 'social').length,
        },
      ].filter((tab) => tab.id === 'all' || tab.count > 0),
    [activeTools]
  );

  const filteredTools = useMemo(() => {
    return activeTools.filter((tool) => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.category.toLowerCase().includes(q);

      const matchesCategory =
        selectedCategory === 'all' || tool.categorySlug === selectedCategory;

      return matchesSearch && matchesCategory;
    });
  }, [activeTools, searchQuery, selectedCategory]);

  return (
    <div className="min-h-screen px-4 sm:px-6 lg:px-10 py-6 sm:py-10 max-w-7xl mx-auto space-y-8 sm:space-y-10 relative">
      {/* Subtle ambient background accents */}
      <div className="pointer-events-none fixed top-0 right-0 -z-10 w-[28rem] h-[28rem] rounded-full bg-blue-500/[0.06] dark:bg-blue-500/[0.08] blur-3xl animate-float-slow" />
      <div className="pointer-events-none fixed bottom-0 left-1/4 -z-10 w-[24rem] h-[24rem] rounded-full bg-indigo-500/[0.05] dark:bg-indigo-500/[0.07] blur-3xl animate-float-delayed" />

      {/* Top Account Strip on Desktop */}
      <div className="hidden lg:flex items-center justify-end gap-2.5 animate-fade-in">
        {user ? (
          <Link
            href="/profile"
            className="px-4 py-2 rounded-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-blue-400 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs transition-all"
          >
            My Profile
          </Link>
        ) : (
          <>
            <Link
              href="/login"
              className="px-4 py-2 rounded-full text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm shadow-blue-600/25 transition-all hover:shadow-md active:scale-95"
            >
              Create Free Account
            </Link>
          </>
        )}
      </div>

      {/* Hero Section */}
      <section className="text-center max-w-3xl mx-auto space-y-5 pt-2 sm:pt-4 animate-fade-up">
        <div className="flex justify-center">
          <div className="relative">
            <img
              src="/logo.jpg"
              alt="ToolJinie"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover shadow-xl shadow-slate-900/10 border border-slate-200/80 dark:border-slate-700 transition-transform duration-300 hover:scale-105"
            />
          </div>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/80 text-blue-700 dark:text-blue-300 text-xs font-semibold">
          <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>Simple, Fast &amp; Free Everyday Tools</span>
        </div>

        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-[1.15]">
          Everything You Need,{' '}
          <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
            All in One Place
          </span>
        </h1>

        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed px-1">
          Calculators, printable calendars, certificates, PDF utilities, image tools, and smart assistants — designed to work smoothly on both mobile and desktop.
        </p>

        {/* Hero Live Search Bar */}
        <div className="pt-2 max-w-xl mx-auto relative group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-600 transition-colors" />
          <input
            type="text"
            placeholder={`Search ${activeTools.length} tools (e.g., Calendar, PDF, EMI)...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-12 pr-12 py-3.5 sm:py-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 shadow-sm hover:border-blue-300 dark:hover:border-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-600 transition-all duration-200 text-sm sm:text-base"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* Value Highlights Row */}
      <section
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 animate-fade-up"
        style={{ animationDelay: '90ms' }}
      >
        <div className="bg-white/90 dark:bg-[#111827]/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-5 shadow-xs flex items-center gap-2.5 sm:gap-3.5 hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center flex-shrink-0">
            <LayoutGrid className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
              {activeTools.length}+ Tools
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
              {Math.max(1, filterTabs.length - 1)} Categories
            </div>
          </div>
        </div>

        <div className="bg-white/90 dark:bg-[#111827]/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-5 shadow-xs flex items-center gap-2.5 sm:gap-3.5 hover:border-emerald-200 dark:hover:border-emerald-800 transition-colors">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
              Privacy First
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
              Safe &amp; Secure
            </div>
          </div>
        </div>

        <div className="bg-white/90 dark:bg-[#111827]/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-5 shadow-xs flex items-center gap-2.5 sm:gap-3.5 hover:border-purple-200 dark:hover:border-purple-800 transition-colors">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-purple-50 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 flex items-center justify-center flex-shrink-0">
            <Zap className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
              Fast Speed
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
              Quick Results
            </div>
          </div>
        </div>

        <div className="bg-white/90 dark:bg-[#111827]/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-5 shadow-xs flex items-center gap-2.5 sm:gap-3.5 hover:border-amber-200 dark:hover:border-amber-800 transition-colors">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-50 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
            <Smartphone className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
              Mobile Ready
            </div>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
              All Devices
            </div>
          </div>
        </div>
      </section>

      {/* Scrollable Category Filter Pills */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedCategory(tab.id)}
              className={`filter-pill ${
                selectedCategory === tab.id ? 'filter-pill-active' : 'filter-pill-inactive'
              }`}
            >
              <span>{tab.label}</span>
              <span className="ml-1.5 text-[11px] opacity-80">({tab.count})</span>
            </button>
          ))}
        </div>

        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex-shrink-0">
          Showing <span className="text-blue-600 dark:text-blue-400 font-bold">{filteredTools.length}</span> tools
        </div>
      </section>

      {/* Tools Grid Section */}
      {filteredTools.length === 0 ? (
        <div className="py-16 text-center space-y-3 bg-white dark:bg-[#111827] rounded-3xl border border-slate-200 dark:border-slate-800 animate-fade-in">
          <p className="text-base font-bold text-slate-900 dark:text-white">
            No matching tools found
          </p>
          <p className="text-xs sm:text-sm text-slate-500">
            Try searching another keyword or reset your category filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('all');
            }}
            className="btn-secondary text-xs mt-2"
          >
            Show All Tools
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredTools.map((tool, index) => (
            <Link
              key={tool.id}
              href={tool.href}
              className="tool-card group animate-fade-up"
              style={{ animationDelay: `${Math.min(index * 30, 300)}ms` }}
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white group-hover:scale-105 transition-all duration-300 shadow-xs">
                    <tool.icon className="w-6 h-6" />
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {tool.badge && (
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                          tool.badge === 'AI Powered'
                            ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800'
                            : tool.badge === 'New'
                            ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800'
                            : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800'
                        }`}
                      >
                        {tool.badge}
                      </span>
                    )}
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
                      {tool.category}
                    </span>
                  </div>
                </div>

                <h2 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  {tool.name}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                  {tool.description}
                </p>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-semibold text-blue-600 dark:text-blue-400">
                <span>Open Tool</span>
                <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950 flex items-center justify-center group-hover:translate-x-1 group-hover:bg-blue-600 group-hover:text-white transition-all duration-200">
                  <ChevronRight className="w-4 h-4" />
                </div>
              </div>
            </Link>
          ))}
        </section>
      )}

      {/* Clean Call-to-Action Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-blue-600 via-blue-600 to-indigo-700 p-6 sm:p-8 lg:p-10 text-white shadow-xl shadow-blue-600/20 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="space-y-2 text-center md:text-left">
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            {user ? 'Explore Custom Print & Design Templates' : 'Create Your Free ToolJinie Account'}
          </h2>
          <p className="text-xs sm:text-sm text-blue-100 max-w-xl leading-relaxed">
            {user
              ? 'Design printable shop calendars, certificates, banners, and neat handwritten notes in seconds.'
              : 'Save your profile with your name and photo, recover your password anytime, and enjoy a clean experience across all devices.'}
          </p>
        </div>

        <Link
          href={user ? '/tools/calendar-maker' : '/signup'}
          className="px-6 py-3.5 rounded-xl bg-white hover:bg-blue-50 text-blue-700 font-bold text-sm shadow-lg transition-all duration-200 hover:-translate-y-0.5 active:scale-95 flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-center"
        >
          <span>{user ? 'Open Calendar Maker' : 'Get Started Free'}</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </section>

      {/* Clean Footer */}
      <footer className="pt-2 pb-6 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>© {new Date().getFullYear()} ToolJinie. All rights reserved.</span>
        <div className="flex items-center gap-4">
          <Link href="/" className="hover:text-blue-600 transition-colors">
            Home
          </Link>
          <Link href="/tools/calendar-maker" className="hover:text-blue-600 transition-colors">
            Calendar Maker
          </Link>
          <Link href={user ? '/profile' : '/login'} className="hover:text-blue-600 transition-colors">
            {user ? 'Profile' : 'Account'}
          </Link>
        </div>
      </footer>
    </div>
  );
}
