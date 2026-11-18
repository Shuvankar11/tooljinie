'use client';

import { useState } from 'react';
import {
  Sparkles,
  ArrowLeft,
  Copy,
  Check,
  RefreshCw,
  Send,
  Sliders,
  AlertCircle,
  Lightbulb,
} from 'lucide-react';
import Link from 'next/link';

export default function PromptGeneratorPage() {
  const [taskDescription, setTaskDescription] = useState<string>('');
  const [targetModel, setTargetModel] = useState<string>('ChatGPT (GPT-4o)');
  const [tone, setTone] = useState<string>('Professional');
  const [format, setFormat] = useState<string>('Detailed Step-by-Step Guide');
  const [context, setContext] = useState<string>('');
  const [generatedPrompt, setGeneratedPrompt] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const presets = [
    {
      title: 'SEO Blog Post',
      task: 'Write a comprehensive 1500-word SEO-optimized blog post about productivity hacks for remote workers',
      format: 'Markdown Article with Headings',
      tone: 'Engaging & Actionable',
    },
    {
      title: 'Code Refactoring',
      task: 'Refactor a legacy JavaScript function into a clean TypeScript async function with error handling and unit tests',
      format: 'Clean Code with Comments',
      tone: 'Technical & Concise',
    },
    {
      title: 'Cold Outreach Email',
      task: 'Write a high-converting cold email pitch to SaaS founders offering web performance optimization audits',
      format: 'Short Email with 3 Variations',
      tone: 'Persuasive & Friendly',
    },
    {
      title: 'Midjourney Image Prompt',
      task: 'Create a photorealistic cinematic render of a futuristic cyberpunk cafe in Tokyo in the rain',
      format: 'Comma-separated descriptive tags with parameters',
      tone: 'Creative & Vivid',
    },
  ];

  const handleGenerate = async () => {
    if (!taskDescription.trim()) {
      setErrorMessage('Please describe the task you want to generate a prompt for.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    const metaPrompt = `You are an elite AI Prompt Engineer.
Create a highly optimized, production-grade prompt for the target AI model: ${targetModel}.

GOAL / TASK:
${taskDescription}

DESIRED TONE / STYLE:
${tone}

OUTPUT FORMAT:
${format}

ADDITIONAL CONTEXT / CONSTRAINTS:
${context || 'None provided'}

INSTRUCTIONS:
1. Provide the exact, ready-to-copy prompt designed with role persona, context, explicit constraints, input placeholders (using [BRACKETS]), and few-shot or chain-of-thought instructions where appropriate.
2. Return ONLY the finalized prompt text. Do not include introductory conversational chit-chat like "Here is your prompt:".`;

    try {
      const response = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: metaPrompt }),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to generate prompt from AI');
      }

      setGeneratedPrompt(data.result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!generatedPrompt) return;
    navigator.clipboard.writeText(generatedPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
        <div className="w-12 h-12 rounded-xl bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center text-purple-600 dark:text-purple-400">
          <Sparkles className="w-6 h-6" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
              AI Prompt Generator
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
              Gemini Powered
            </span>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Convert basic ideas into engineered, high-converting prompts for ChatGPT, Claude, Midjourney, and Gemini.
          </p>
        </div>
      </div>

      {/* Quick Presets */}
      <div className="mb-6">
        <div className="flex items-center gap-2 text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
          <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
          Quick Inspiration Presets
        </div>
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <button
              key={preset.title}
              type="button"
              onClick={() => {
                setTaskDescription(preset.task);
                setFormat(preset.format);
                setTone(preset.tone);
              }}
              className="px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-purple-500 hover:text-purple-600 dark:hover:text-purple-400 transition-colors shadow-sm"
            >
              {preset.title}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Input Column */}
        <div className="md:col-span-6 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm space-y-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-purple-600" /> Prompt Specifications
          </h2>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              What do you want the AI to do? *
            </label>
            <textarea
              rows={4}
              value={taskDescription}
              onChange={(e) => setTaskDescription(e.target.value)}
              placeholder="e.g. Write a customer retention email series for a fitness app..."
              className="input-field text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Target Model
              </label>
              <select
                value={targetModel}
                onChange={(e) => setTargetModel(e.target.value)}
                className="input-field text-xs"
              >
                <option value="ChatGPT (GPT-4o)">ChatGPT (GPT-4o)</option>
                <option value="Claude 3.5 Sonnet">Claude 3.5 Sonnet</option>
                <option value="Google Gemini">Google Gemini</option>
                <option value="Midjourney v6">Midjourney v6</option>
                <option value="Stable Diffusion">Stable Diffusion</option>
                <option value="General AI">General / Any LLM</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Tone / Persona
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="input-field text-xs"
              >
                <option value="Professional & Authoritative">Professional</option>
                <option value="Casual & Conversational">Casual</option>
                <option value="Creative & Engaging">Creative</option>
                <option value="Technical & Analytical">Technical</option>
                <option value="Persuasive & Sales-Oriented">Persuasive</option>
                <option value="Academic & Formal">Academic</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Desired Output Format
            </label>
            <input
              type="text"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              placeholder="e.g. Markdown table, step-by-step list, bullet points"
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Additional Context or Constraints (Optional)
            </label>
            <textarea
              rows={2}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="e.g. Under 500 words, no jargon, include emojis..."
              className="input-field text-xs"
            />
          </div>

          <button
            onClick={handleGenerate}
            disabled={isLoading || !taskDescription.trim()}
            className="w-full btn-primary bg-purple-600 hover:bg-purple-700 flex items-center justify-center gap-2 mt-4"
          >
            {isLoading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" /> Crafting Optimized Prompt...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" /> Generate Engineered Prompt
              </>
            )}
          </button>
        </div>

        {/* Output Column */}
        <div className="md:col-span-6 flex flex-col">
          {errorMessage && (
            <div className="mb-4 p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center gap-2 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex-1 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-700 mb-4">
              <span className="font-semibold text-gray-900 dark:text-white text-sm">
                Generated Prompt Output
              </span>
              {generatedPrompt && (
                <button
                  onClick={handleCopy}
                  className="px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 text-xs font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy Prompt
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex-1 min-h-[300px]">
              {generatedPrompt ? (
                <div className="h-full bg-gray-50 dark:bg-gray-900 rounded-lg p-4 font-mono text-xs sm:text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap leading-relaxed overflow-y-auto max-h-[500px]">
                  {generatedPrompt}
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 text-gray-400">
                  <Sparkles className="w-10 h-10 mb-2 opacity-30" />
                  <p className="text-xs">
                    Fill in your task on the left and click generate to build an AI-ready prompt.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
