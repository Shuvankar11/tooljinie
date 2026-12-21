import type { Metadata, Viewport } from 'next';
import { ThemeProvider } from '@/components/ThemeProvider';
import { FeatureFlagsProvider } from '@/components/FeatureFlagsProvider';
import { AuthProvider } from '@/components/AuthProvider';
import Sidebar from '@/components/Sidebar';
import './globals.css';

export const metadata: Metadata = {
  title: 'ToolJinie — Everyday Online Tools',
  description:
    'Free, fast, and easy online tools for calculators, design templates, PDF editing, writing help, and media utilities — built for desktop and mobile.',
  icons: {
    icon: '/logo.jpg',
    apple: '/logo.jpg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#2563eb',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-slate-50 dark:bg-[#0b0f19] text-slate-900 dark:text-slate-100 min-h-screen">
        <ThemeProvider>
          <AuthProvider>
            <FeatureFlagsProvider>
              <Sidebar />
              <main className="lg:ml-64 min-h-screen pt-16 lg:pt-0">
                {children}
              </main>
            </FeatureFlagsProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
