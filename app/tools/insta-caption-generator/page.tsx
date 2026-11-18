'use client';

import { useState } from 'react';
import {
  MessageCircle,
  ArrowLeft,
  Copy,
  Check,
  RefreshCw,
  Sparkles,
  Hash,
  Smile,
  AlertCircle,
  Sliders,
} from 'lucide-react';
import Link from 'next/link';

export default function InstaCaptionGeneratorPage() {
  const [topic, setTopic] = useState<string>('');
  const [mood, setMood] = useState<string>('Aesthetic & Inspiring');
  const [includeHashtags, setIncludeHashtags] = useState<boolean>(true);
  const [includeEmojis, setIncludeEmojis] = useState<boolean>(true);
  const [count, setCount] = useState<number>(3);
  const [length, setLength] = useState<string>('Medium (2-3 lines)');
  const [captions, setCaptions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const moods = [
    'Aesthetic & Inspiring',
    'Funny & Relatable',
    'Motivational & Hustle',
    'Sarcastic & Witty',
    'Minimalist & Short',
    'Romantic & Sweet',
    'Travel & Adventure',
    'Fitness & Health',
    'Business & Professional',
  ];

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) {
      setErrorMessage('Please describe the context or video idea for the Reel.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setCaptions([]);

    const prompt = `You are a viral social media strategist.
Generate exactly ${count} distinct, high-engagement Instagram Reel captions for the following content:
"""
${topic}
"""

CRITERIA:
- Vibe / Mood: ${mood}
- Length: ${length}
- Include Emojis: ${includeEmojis ? 'Yes, use fitting trendy emojis' : 'No emojis'}
- Include Hashtags: ${includeHashtags ? 'Yes, include 4-7 targeted viral hashtags at the end' : 'No hashtags'}

FORMAT:
Separate each caption strictly with "---CAPTION_SPLIT---".
Do not add conversational preamble. Return only the captions.`;

    try {
      const response = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to generate captions from AI');
      }

      const raw = data.result || '';
      const splitCaptions = raw
        .split('---CAPTION_SPLIT---')
        .map((c: string) => c.trim())
        .filter((c: string) => c.length > 0);

      setCaptions(splitCaptions.length > 0 ? splitCaptions : [raw.trim()]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400 hover:underline mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to all tools
      </Link>

      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center text-white">
          <MessageCircle className="w-6 h-6" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
              Instagram Caption &amp; Hashtag Generator
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
              Gemini Powered
            </span>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Generate viral, scroll-stopping Instagram Reel captions with targeted hashtags in one click.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Controls Column */}
        <div className="md:col-span-5 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-rose-500" /> Caption Preferences
          </h2>

          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Describe your Reel or Post *
            </label>
            <textarea
              rows={4}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Sunset view from a mountain peak after a 4-hour hike..."
              className="input-field text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Mood / Style
            </label>
            <select
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              className="input-field text-xs"
            >
              {moods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Length
              </label>
              <select
                value={length}
                onChange={(e) => setLength(e.target.value)}
                className="input-field text-xs"
              >
                <option value="Short (1 line punch)">Short (1 line punch)</option>
                <option value="Medium (2-3 lines)">Medium (2-3 lines)</option>
                <option value="Story style (4+ lines)">Story style (4+ lines)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Count
              </label>
              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="input-field text-xs"
              >
                <option value={1}>1 Option</option>
                <option value={3}>3 Options</option>
                <option value={5}>5 Options</option>
              </select>
            </div>
          </div>

          <div className="pt-2 space-y-2">
            <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeHashtags}
                onChange={(e) => setIncludeHashtags(e.target.checked)}
                className="rounded text-rose-600 focus:ring-rose-500"
              />
              <span className="flex items-center gap-1">
                <Hash className="w-3.5 h-3.5 text-rose-500" /> Include viral hashtags
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeEmojis}
                onChange={(e) => setIncludeEmojis(e.target.checked)}
                className="rounded text-rose-600 focus:ring-rose-500"
              />
              <span className="flex items-center gap-1">
                <Smile className="w-3.5 h-3.5 text-amber-500" /> Include emojis
              </span>
            </label>
          </div>

          <button
            onClick={handleGenerate}
            disabled={isLoading || !topic.trim()}
            className="w-full btn-primary bg-gradient-to-r from-rose-500 to-purple-600 hover:from-rose-600 hover:to-purple-700 flex items-center justify-center gap-2 mt-4"
          >
            {isLoading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" /> Generating Captions...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" /> Generate Captions
              </>
            )}
          </button>
        </div>

        {/* Results Column */}
        <div className="md:col-span-7 space-y-4">
          {errorMessage && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center gap-2 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {captions.length > 0 ? (
            captions.map((cap, idx) => (
              <div
                key={idx}
                className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm space-y-3 relative group"
              >
                <div className="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-gray-750">
                  <span className="text-xs font-semibold text-rose-500">
                    Option #{idx + 1}
                  </span>
                  <button
                    onClick={() => handleCopy(cap, idx)}
                    className="px-3 py-1 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 text-xs font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5 transition-colors"
                  >
                    {copiedIndex === idx ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy Caption
                      </>
                    )}
                  </button>
                </div>

                <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap leading-relaxed">
                  {cap}
                </p>
              </div>
            ))
          ) : (
            <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-12 text-center text-gray-400">
              <MessageCircle className="w-10 h-10 mx-auto mb-2 opacity-30 text-rose-500" />
              <h3 className="font-semibold text-sm text-gray-700 dark:text-gray-300">
                No captions generated yet
              </h3>
              <p className="text-xs mt-1">
                Enter your video or photo context on the left and click "Generate Captions".
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
