'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from './ThemeProvider';
import { useFeatureFlags } from './FeatureFlagsProvider';
import { useAuth } from './AuthProvider';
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
  LogIn,
  UserPlus,
  User,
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
  const { user, profile } = useAuth();

  const displayName = profile?.fullName || user?.displayName || 'Account';
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const toggleCategory = (slug: string) => {
    setExpandedCategories((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0f172a] border-r border-slate-200/80 dark:border-slate-800/90 text-slate-700 dark:text-slate-300">
      {/* Brand Header */}
      <Link
        href="/"
        onClick={() => setIsOpen(false)}
        className="flex items-center gap-3 px-6 py-5 border-b border-slate-200/70 dark:border-slate-800/80 group"
      >
        <img
          src="/logo.jpg"
          alt="ToolJinie"
          className="w-10 h-10 rounded-xl object-cover shadow-md border border-slate-200 dark:border-slate-700 flex-shrink-0 transition-transform duration-300 group-hover:scale-105"
        />
        <div>
          <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white block leading-tight">
            Tool<span className="text-blue-600">Jinie</span>
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">
            Everyday Online Tools
          </span>
        </div>
      </Link>

      {/* Primary Home Link */}
      <div className="px-3 pt-4">
        <Link
          href="/"
          onClick={() => setIsOpen(false)}
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
            pathname === '/'
              ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 border border-blue-200/70 dark:border-blue-800/60 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <Home className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Home</span>
        </Link>
      </div>

      {/* Category Navigation */}
      <div className="px-5 pt-5 pb-1.5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Categories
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
                  <div className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    <CategoryIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <span>{category.name}</span>
                </div>
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 transition-transform duration-200" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 transition-transform duration-200" />
                )}
              </button>

              {isExpanded && (
                <div className="ml-5 pl-3 border-l border-slate-200/80 dark:border-slate-800 space-y-0.5 mt-0.5 animate-fade-in">
                  {visibleTools.map((tool) => {
                    const isActive = pathname === tool.href;
                    return (
                      <Link
                        key={tool.id}
                        href={tool.href}
                        onClick={() => setIsOpen(false)}
                        className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-all duration-150 ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-sm font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <tool.icon
                            className={`w-3.5 h-3.5 flex-shrink-0 ${
                              isActive ? 'text-white' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{tool.name}</span>
                        </div>
                        {tool.badge && !isActive && (
                          <span
                            className={`ml-1 text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${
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

      {/* Bottom Footer: Theme Switch & Account Card (NO public Admin link) */}
      <div className="p-4 border-t border-slate-200/70 dark:border-slate-800 space-y-2.5">
        <button
          type="button"
          onClick={toggle}
          className="flex items-center justify-between w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors"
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

        {user ? (
          <Link
            href="/profile"
            onClick={() => setIsOpen(false)}
            className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-xl border transition-all duration-200 ${
              pathname === '/profile'
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800'
                : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70 hover:border-blue-300 dark:hover:border-blue-700'
            }`}
          >
            <div className="w-9 h-9 rounded-full overflow-hidden bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center flex-shrink-0 shadow-xs">
              {profile?.avatarDataUrl ? (
                <img
                  src={profile.avatarDataUrl}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-extrabold text-white">{initials || 'U'}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {displayName}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                View Profile
              </div>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          </Link>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/login"
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </Link>
            <Link
              href="/signup"
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Sign Up</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Top Navbar */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-50 h-16 bg-white/90 dark:bg-[#0f172a]/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800 px-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center active:scale-95 transition-transform flex-shrink-0"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Link href="/" className="flex items-center gap-2 min-w-0">
            <img
              src="/logo.jpg"
              alt="ToolJinie"
              className="w-8 h-8 rounded-lg object-cover shadow-xs border border-slate-200 dark:border-slate-700 flex-shrink-0"
            />
            <span className="font-extrabold text-slate-900 dark:text-white text-base tracking-tight truncate">
              Tool<span className="text-blue-600">Jinie</span>
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={toggle}
            className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Toggle theme"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : (
              <Moon className="w-4 h-4 text-blue-600" />
            )}
          </button>

          <Link
            href={user ? '/profile' : '/login'}
            className="w-10 h-10 rounded-xl overflow-hidden bg-blue-600 text-white flex items-center justify-center shadow-xs active:scale-95 transition-transform"
            aria-label={user ? 'My profile' : 'Sign in'}
          >
            {user && profile?.avatarDataUrl ? (
              <img
                src={profile.avatarDataUrl}
                alt={displayName}
                className="w-full h-full object-cover"
              />
            ) : user ? (
              <span className="text-xs font-extrabold">{initials || 'U'}</span>
            ) : (
              <User className="w-4 h-4" />
            )}
          </Link>
        </div>
      </header>

      {/* Mobile Sidebar Overlay */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs animate-fade-in"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute left-0 top-0 bottom-0 w-[82vw] max-w-72 bg-white dark:bg-[#0f172a] shadow-2xl border-r border-slate-200 dark:border-slate-800 animate-slide-in-left">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="absolute top-4 right-3.5 w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center justify-center z-10"
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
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
