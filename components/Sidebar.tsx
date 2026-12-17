'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from './ThemeProvider';
import { useFeatureFlags } from './FeatureFlagsProvider';
import { toolCategories } from '@/lib/tools';
import {
  Menu,
  X,
  Sun,
  Moon,
  ChevronDown,
  ChevronRight,
  Calculator,
  Film,
  Sparkles,
  Share2,
  Palette,
  Home,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';

const categoryIcons: Record<string, React.ElementType> = {
  financial: Calculator,
  design: Palette,
  media: Film,
  ai: Sparkles,
  social: Share2,
};

export default function Sidebar() {
  const [isOpen, setIsOpen] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<string[]>([
    'financial',
    'design',
    'media',
    'ai',
    'social',
  ]);
  const pathname = usePathname();
  const { isDark, toggle } = useTheme();
  const { checkToolEnabled } = useFeatureFlags();

  const toggleCategory = (slug: string) => {
    setExpandedCategories((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0f172a] border-r border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-300">
      {/* Brand Header */}
      <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-200/80 dark:border-slate-800/80">
        <img
          src="/logo.jpg"
          alt="ToolJinie Brand Logo"
          className="w-10 h-10 rounded-xl object-cover shadow-md border border-slate-200 dark:border-slate-700 flex-shrink-0"
        />
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Tool<span className="text-blue-600">Jinie</span>
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
              HUB
            </span>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium block">
            All-in-One Utility Hub
          </span>
        </div>
      </div>

      {/* Primary Dashboard Link */}
      <div className="px-3 pt-4">
        <Link
          href="/"
          onClick={() => setIsOpen(false)}
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
            pathname === '/'
              ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 border border-blue-200/80 dark:border-blue-800/60 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <Home className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Dashboard &amp; Overview</span>
        </Link>
      </div>

      {/* Category Navigation */}
      <div className="px-5 pt-5 pb-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Tool Suites
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 space-y-1 pb-4">
        {toolCategories.map((category) => {
          const visibleTools = category.tools.filter((tool) =>
            checkToolEnabled(tool.id, tool.categorySlug)
          );
          if (visibleTools.length === 0) return null;
          const CategoryIcon = categoryIcons[category.slug] || Calculator;
          const isExpanded = expandedCategories.includes(category.slug);

          return (
            <div key={category.slug}>
              <button
                type="button"
                onClick={() => toggleCategory(category.slug)}
                className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
                    <CategoryIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <span>{category.name}</span>
                </div>
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>

              {isExpanded && (
                <div className="ml-5 pl-3 border-l border-slate-200 dark:border-slate-800 space-y-0.5 mt-0.5">
                  {visibleTools.map((tool) => {
                    const isActive = pathname === tool.href;
                    return (
                      <Link
                        key={tool.id}
                        href={tool.href}
                        onClick={() => setIsOpen(false)}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-xs font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <tool.icon className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                          <span className="truncate">{tool.name}</span>
                        </div>
                        {tool.badge && !isActive && (
                          <span
                            className={`ml-1 text-[9px] px-1.5 py-0.2 rounded-full font-bold uppercase tracking-wider ${
                              tool.badge === 'AI Powered'
                                ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300'
                                : tool.badge === 'New'
                                ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {tool.badge === 'AI Powered' ? 'AI' : tool.badge === 'New' ? 'New' : 'Soon'}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom Footer Section: Theme Toggle & Privacy badge (NO API credentials button) */}
      <div className="p-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
        <button
          type="button"
          onClick={toggle}
          className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
        >
          <div className="flex items-center gap-2">
            {isDark ? (
              <Moon className="w-4 h-4 text-blue-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
            <span>{isDark ? 'Dark Mode' : 'Light Mode'}</span>
          </div>
          <span className="text-[10px] text-slate-400 font-normal">Switch</span>
        </button>

        <Link
          href="/admin"
          onClick={() => setIsOpen(false)}
          className={`flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
            pathname === '/admin'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-blue-500" />
            <span>Admin Panel</span>
          </div>
          <span className="text-[10px] opacity-75">Controls</span>
        </Link>

        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-900/40 text-xs">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 flex-shrink-0" />
          <span className="text-[11px] font-medium leading-tight">
            100% Client-Side Privacy Guaranteed
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Top Navbar */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-50 bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsOpen(true)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <img
              src="/logo.jpg"
              alt="ToolJinie Brand Logo"
              className="w-7 h-7 rounded-lg object-cover shadow-sm border border-slate-200 dark:border-slate-700 flex-shrink-0"
            />
            <span className="font-bold text-slate-900 dark:text-white text-base">
              Tool<span className="text-blue-600">Jinie</span>
            </span>
          </div>
        </div>

        <button
          onClick={toggle}
          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
          aria-label="Toggle theme"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-blue-600" />}
        </button>
      </div>

      {/* Mobile Sidebar Overlay */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute left-0 top-0 bottom-0 w-72 bg-white dark:bg-[#0f172a] shadow-2xl border-r border-slate-200 dark:border-slate-800">
            <button
              onClick={() => setIsOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 z-40">
        {sidebarContent}
      </aside>
    </>
  );
}
