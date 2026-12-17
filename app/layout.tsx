import type { Metadata } from 'next';
import { ThemeProvider } from '@/components/ThemeProvider';
import { FeatureFlagsProvider } from '@/components/FeatureFlagsProvider';
import Sidebar from '@/components/Sidebar';
import './globals.css';

export const metadata: Metadata = {
  title: 'ToolJinie — All-in-One Utility Hub',
  description:
    'Free online tools: calculators, PDF utilities, image compressor, AI assistants, and social media downloaders. Processed directly in your browser for maximum privacy and performance.',
  icons: {
    icon: '/logo.jpg',
    apple: '/logo.jpg',
  },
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
          <FeatureFlagsProvider>
            <Sidebar />
            <main className="lg:ml-64 min-h-screen pt-14 lg:pt-0">
              {children}
            </main>
          </FeatureFlagsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
