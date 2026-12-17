import {
  Calculator,
  CalendarDays,
  Home,
  Receipt,
  Landmark,
  TrendingUp,
  ImageDown,
  FileStack,
  Scissors,
  FileOutput,
  Sparkles,
  PenLine,
  Code2,
  Youtube,
  Image,
  Instagram,
  MessageCircle,
  Calendar,
  Award,
  LayoutTemplate,
  PenTool,
  type LucideIcon,
} from 'lucide-react';

export interface Tool {
  id: string;
  name: string;
  description: string;
  category: string;
  categorySlug: string;
  icon: LucideIcon;
  href: string;
  badge?: string;
}

export interface ToolCategory {
  name: string;
  slug: string;
  tools: Tool[];
}

export const allTools: Tool[] = [
  // CATEGORY 1: Financial & Utility Calculators
  {
    id: 'age-calculator',
    name: 'Age Calculator',
    description: 'Calculate your exact age in years, months, days, hours, and minutes.',
    category: 'Financial & Utility',
    categorySlug: 'financial',
    icon: CalendarDays,
    href: '/tools/age-calculator',
  },
  {
    id: 'date-calculator',
    name: 'Days Between Dates',
    description: 'Find the exact number of days, weeks, and months between any two dates.',
    category: 'Financial & Utility',
    categorySlug: 'financial',
    icon: Calculator,
    href: '/tools/date-calculator',
  },
  {
    id: 'emi-calculator',
    name: 'Home Loan EMI',
    description: 'Calculate your monthly EMI, total interest, and payment schedule.',
    category: 'Financial & Utility',
    categorySlug: 'financial',
    icon: Home,
    href: '/tools/emi-calculator',
  },
  {
    id: 'gst-calculator',
    name: 'GST Calculator',
    description: 'Calculate GST amounts — add or remove GST at various slab rates.',
    category: 'Financial & Utility',
    categorySlug: 'financial',
    icon: Receipt,
    href: '/tools/gst-calculator',
  },
  {
    id: 'tax-calculator',
    name: 'Income Tax Slab',
    description: 'Estimate your income tax liability under Old and New tax regimes.',
    category: 'Financial & Utility',
    categorySlug: 'financial',
    icon: Landmark,
    href: '/tools/tax-calculator',
  },
  {
    id: 'investment-calculator',
    name: 'SIP / Investment',
    description: 'Plan your investments with SIP calculator and see projected returns.',
    category: 'Financial & Utility',
    categorySlug: 'financial',
    icon: TrendingUp,
    href: '/tools/investment-calculator',
  },

  // CATEGORY 2: Media & File Utilities
  {
    id: 'image-compressor',
    name: 'Image Compressor',
    description: 'Compress images locally in your browser without quality loss.',
    category: 'Media & File',
    categorySlug: 'media',
    icon: ImageDown,
    href: '/tools/image-compressor',
  },
  {
    id: 'merge-pdf',
    name: 'Merge PDF',
    description: 'Combine multiple PDF files into a single document — all in your browser.',
    category: 'Media & File',
    categorySlug: 'media',
    icon: FileStack,
    href: '/tools/merge-pdf',
  },
  {
    id: 'split-pdf',
    name: 'Split PDF',
    description: 'Extract specific pages from a PDF file into a new document.',
    category: 'Media & File',
    categorySlug: 'media',
    icon: Scissors,
    href: '/tools/split-pdf',
  },
  {
    id: 'pdf-converter',
    name: 'PDF Converter',
    description: 'Convert PDF to Word or Excel format. (Coming Soon)',
    category: 'Media & File',
    categorySlug: 'media',
    icon: FileOutput,
    href: '/tools/pdf-converter',
    badge: 'Coming Soon',
  },

  // CATEGORY 3: AI Micro-Tools
  {
    id: 'prompt-generator',
    name: 'AI Prompt Generator',
    description: 'Generate optimized prompts for any AI model with context and structure.',
    category: 'AI Tools',
    categorySlug: 'ai',
    icon: Sparkles,
    href: '/tools/prompt-generator',
    badge: 'AI Powered',
  },
  {
    id: 'writing-assistant',
    name: 'AI Writing Assistant',
    description: 'Get help writing, rewriting, summarizing, or expanding your content.',
    category: 'AI Tools',
    categorySlug: 'ai',
    icon: PenLine,
    href: '/tools/writing-assistant',
    badge: 'AI Powered',
  },
  {
    id: 'code-assistant',
    name: 'AI Code Assistant',
    description: 'Generate, debug, or explain code in any programming language.',
    category: 'AI Tools',
    categorySlug: 'ai',
    icon: Code2,
    href: '/tools/code-assistant',
    badge: 'AI Powered',
  },

  // CATEGORY 4: Social Media Tools
  {
    id: 'yt-video-downloader',
    name: 'YouTube Video Downloader',
    description: 'Download YouTube videos in high quality directly to your device.',
    category: 'Social Media',
    categorySlug: 'social',
    icon: Youtube,
    href: '/tools/yt-video-downloader',
  },
  {
    id: 'yt-thumbnail-downloader',
    name: 'YouTube Thumbnail',
    description: 'Download YouTube video thumbnails in all available resolutions.',
    category: 'Social Media',
    categorySlug: 'social',
    icon: Image,
    href: '/tools/yt-thumbnail-downloader',
  },
  {
    id: 'insta-reel-downloader',
    name: 'Instagram Reel Downloader',
    description: 'Download Instagram Reels in high quality without watermarks.',
    category: 'Social Media',
    categorySlug: 'social',
    icon: Instagram,
    href: '/tools/insta-reel-downloader',
  },
  {
    id: 'insta-caption-generator',
    name: 'Instagram Caption',
    description: 'Generate engaging Instagram captions with AI for any content.',
    category: 'Social Media',
    categorySlug: 'social',
    icon: MessageCircle,
    href: '/tools/insta-caption-generator',
    badge: 'AI Powered',
  },

  // CATEGORY 5: Print & Design Studio
  {
    id: 'calendar-maker',
    name: 'Calendar Maker',
    description: 'Create custom Hindi & English printable calendars (1-page or 12-page) with shop details & photo.',
    category: 'Print & Design',
    categorySlug: 'design',
    icon: Calendar,
    href: '/tools/calendar-maker',
    badge: 'New',
  },
  {
    id: 'certificate-maker',
    name: 'Certificate Maker',
    description: 'Design print-ready certificates for institutes, events, and awards in 1 minute.',
    category: 'Print & Design',
    categorySlug: 'design',
    icon: Award,
    href: '/tools/certificate-maker',
    badge: 'New',
  },
  {
    id: 'banner-maker',
    name: 'Banner / Flex Maker',
    description: 'Create custom shop banners, promotional posters, and flex designs in PNG or PDF.',
    category: 'Print & Design',
    categorySlug: 'design',
    icon: LayoutTemplate,
    href: '/tools/banner-maker',
    badge: 'New',
  },
  {
    id: 'text-to-handwriting',
    name: 'Text to Handwriting',
    description: 'Convert typed notes into realistic handwritten ruled notebook pages and export PDF/PNG.',
    category: 'Print & Design',
    categorySlug: 'design',
    icon: PenTool,
    href: '/tools/text-to-handwriting',
    badge: 'New',
  },
];

export const toolCategories: ToolCategory[] = [
  {
    name: 'Financial & Utility',
    slug: 'financial',
    tools: allTools.filter((t) => t.categorySlug === 'financial'),
  },
  {
    name: 'Print & Design',
    slug: 'design',
    tools: allTools.filter((t) => t.categorySlug === 'design'),
  },
  {
    name: 'Media & File',
    slug: 'media',
    tools: allTools.filter((t) => t.categorySlug === 'media'),
  },
  {
    name: 'AI Tools',
    slug: 'ai',
    tools: allTools.filter((t) => t.categorySlug === 'ai'),
  },
  {
    name: 'Social Media',
    slug: 'social',
    tools: allTools.filter((t) => t.categorySlug === 'social'),
  },
];
