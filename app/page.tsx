'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  Zap,
  Shield,
  Sparkles,
  ArrowRight,
  Calculator,
  Film,
  Share2,
  FileStack,
  TrendingUp,
  Cpu,
  Layers,
  CheckCircle2,
  Lock,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import { allTools, type Tool } from '@/lib/tools';
import { useFeatureFlags } from '@/components/FeatureFlagsProvider';

export default function HomePage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const { checkToolEnabled } = useFeatureFlags();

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
          label: 'AI Tools',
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
      const matchesSearch =
        !searchQuery.trim() ||
        tool.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        tool.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        tool.category.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCategory =
        selectedCategory === 'all' || tool.categorySlug === selectedCategory;

      return matchesSearch && matchesCategory;
    });
  }, [activeTools, searchQuery, selectedCategory]);

  return (
    <div className="min-h-screen px-4 sm:px-8 py-8 max-w-7xl mx-auto space-y-10">
      {/* Hero Header Section */}
      <div className="text-center max-w-3xl mx-auto space-y-4 pt-4">
        <div className="flex justify-center">
          <img
            src="/logo.jpg"
            alt="ToolJinie Brand Logo"
            className="w-16 h-16 rounded-2xl object-cover shadow-lg border border-slate-200 dark:border-slate-700"
          />
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold shadow-xs">
          <Zap className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>100% Client-Side Engine • Zero Server Cost • Free Forever</span>
        </div>

        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
          All-in-One Utility Hub — <span className="text-blue-600">ToolJinie</span>
        </h1>

        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed">
          Fast, private, and secure utilities for daily workflows. Calculations, media optimization, PDF tools, AI generation, and media downloads without server limits.
        </p>

        {/* Hero Live Search Bar */}
        <div className="pt-2 max-w-xl mx-auto relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            placeholder={`Search all ${activeTools.length} tools (e.g., Calendar, PDF, EMI, AI)...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-12 pr-4 py-3.5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 shadow-sm hover:border-blue-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 transition-all text-sm sm:text-base"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Feature & Stat Cards Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">{activeTools.length} Tools</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {filterTabs.length - 1} Active Suites
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">100% Private</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">In-Browser Memory</div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">Gemini 2.0</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">AI Micro-Tools</div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">Zero Proxy</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Direct CDN Stream</div>
          </div>
        </div>
      </div>

      {/* Category Filter Pills Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedCategory(tab.id)}
              className={`filter-pill ${
                selectedCategory === tab.id
                  ? 'filter-pill-active'
                  : 'filter-pill-inactive'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`ml-1.5 text-[11px] opacity-80`}>
                ({tab.count})
              </span>
            </button>
          ))}
        </div>

        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Showing <span className="text-blue-600 font-bold">{filteredTools.length}</span> tools
        </div>
      </div>

      {/* Tools Grid Section */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredTools.map((tool) => (
          <Link
            key={tool.id}
            href={tool.href}
            className="tool-card group"
          >
            <div>
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all duration-200 shadow-xs">
                  <tool.icon className="w-6 h-6" />
                </div>

                <div className="flex items-center gap-1.5">
                  {tool.badge && (
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                        tool.badge === 'AI Powered'
                          ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                          : tool.badge === 'New'
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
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

              <h3 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                {tool.name}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                {tool.description}
              </p>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-semibold text-blue-600 dark:text-blue-400">
              <span>Launch Tool</span>
              <div className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950 flex items-center justify-center group-hover:translate-x-1 transition-transform">
                <ChevronRight className="w-4 h-4" />
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Zero Server Cost Architecture Guarantee Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-blue-600 to-indigo-700 p-8 text-white shadow-lg shadow-blue-500/15 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="space-y-2 text-center md:text-left">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-md">
            <Shield className="w-3.5 h-3.5" /> High Performance Architecture
          </div>
          <h2 className="text-2xl font-bold tracking-tight">
            Zero Server Bandwidth • Unlimited Free Usage
          </h2>
          <p className="text-sm text-blue-100 max-w-xl">
            Image compression, PDF merging, and split utilities run entirely inside your browser using WebAssembly. Direct social media downloads redirect straight from origin CDNs to your device.
          </p>
        </div>

        <Link
          href="/tools/image-compressor"
          className="px-6 py-3 rounded-xl bg-white hover:bg-blue-50 text-blue-700 font-bold text-sm shadow-md transition-all flex items-center gap-2 flex-shrink-0"
        >
          <span>Try Image Compressor</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
