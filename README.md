<p align="center">
  <img src="public/logo.jpg" alt="ToolJinie Brand Logo" width="120" />
</p>

<h1 align="center">ToolJinie — All-in-One Utility Hub 🚀</h1>

<p align="center">
  <a href="https://tooljinie.de5.net">
    <img src="https://img.shields.io/badge/Live%20Website-tooljinie.de5.net-2563EB?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Live Website" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge" alt="MIT License" />
  </a>
</p>

🌐 **Use Live Web App:** **[https://tooljinie.de5.net](https://tooljinie.de5.net)**

A modern, fast, and privacy-focused web application packed with 17+ essential everyday utilities. Built with Next.js 14 App Router, TypeScript, and Tailwind CSS.

## 🛠️ Key Architectural Highlights
- **100% Client-Side Processing**: Heavy media and file operations (image compression, PDF merging and page extraction) run exclusively inside the user's browser using Web Workers and WebAssembly. Zero file uploads to the server means zero bandwidth cost and total user privacy.
- **Direct-to-Device Media Links**: Social media downloaders fetch direct stream URLs so your Next.js server never proxies heavy video streams.
- **AI Micro-Tools**: Powered by Google's Gemini models via Next.js server-side API routes keeping API credentials private.
- **Theme Support**: Seamless dark and light mode toggle with local persistence.

---

## 🧰 Available Tools (17 Tools Across 4 Categories)

### 📊 Category 1: Financial & Utility Calculators
1. **Age Calculator** (`/tools/age-calculator`): Exact age in years, months, days, total hours/minutes/seconds, day of birth, and next birthday countdown.
2. **Days Between Dates** (`/tools/date-calculator`): Calendar days, working/business days (Mon-Fri), weekend days, and duration approximations.
3. **Home Loan EMI Calculator** (`/tools/emi-calculator`): Monthly EMI, total interest, interactive sliders, and visual principal vs interest breakdown.
4. **GST Calculator** (`/tools/gst-calculator`): Exclusive (+Add GST) and Inclusive (-Remove GST) modes with CGST/SGST/IGST breakdown and one-click summary copy.
5. **Income Tax Slab Calculator** (`/tools/tax-calculator`): FY 2024-25 Old vs New Tax Regime side-by-side comparison with automatic recommendation and savings breakdown.
6. **SIP / Investment Calculator** (`/tools/investment-calculator`): Monthly SIP & Lumpsum compound growth calculator with year-by-year corpus projections.

### 📁 Category 2: Media & File Utilities
7. **Image Compressor** (`/tools/image-compressor`): Client-side batch compression for JPG, PNG, and WebP images with custom quality, dimension limits, and before/after size comparisons.
8. **Merge PDF** (`/tools/merge-pdf`): Combine multiple PDF documents into one directly in your browser. Reorder files up/down before merging.
9. **Split PDF** (`/tools/split-pdf`): Extract specific pages or page ranges (e.g., `1-3, 5, 8-10`) into a new PDF document.
10. **PDF to Word/Excel Converter** (`/tools/pdf-converter`): Dedicated feature teaser with early access notification.

### 🤖 Category 3: AI Micro-Tools
11. **AI Prompt Generator** (`/tools/prompt-generator`): Transform ideas into structured prompts for ChatGPT, Claude, Gemini, and Midjourney with tone, format, and preset options.
12. **AI Writing Assistant** (`/tools/writing-assistant`): Rewrite, summarize, expand, fix grammar, and translate content in 9+ languages.
13. **AI Code Assistant** (`/tools/code-assistant`): Generate, debug, explain, convert, and optimize code across 12+ programming languages.

### 📱 Category 4: Social Media Tools
14. **YouTube Video Downloader HQ** (`/tools/yt-video-downloader`): Fetch direct 1080p, 720p, 480p, and audio stream links directly to device.
15. **YouTube Thumbnail Downloader** (`/tools/yt-thumbnail-downloader`): Download official video thumbnails in HD (1280x720), SD, HQ, and MQ resolutions.
16. **Instagram Reels Downloader HQ** (`/tools/insta-reel-downloader`): Direct download links for public Instagram Reels and video posts.
17. **Instagram Caption Generator** (`/tools/insta-caption-generator`): Generate viral, engaging captions with matching hashtags and emojis.

---

## 🚀 Getting Started

### 1. Prerequisites
- Node.js 18+ (tested on Node v24)
- npm or yarn

### 2. Environment Setup
Create a `.env.local` file in the project root:
```bash
# Google Gemini API Key (Required for AI tools)
# Get your free key at: https://aistudio.google.com/apikey
GEMINI_API_KEY=your_gemini_api_key_here

# RapidAPI Key (Required for Social Media download tools)
# Get your key at: https://rapidapi.com
RAPIDAPI_KEY=your_rapidapi_key_here
```

### 3. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### 4. Production Build
```bash
npm run build
npm start
```
