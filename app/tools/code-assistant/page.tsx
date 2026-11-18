'use client';

import { useState } from 'react';
import {
  Code2,
  ArrowLeft,
  Copy,
  Check,
  RefreshCw,
  Terminal,
  Bug,
  BookOpen,
  ArrowRightLeft,
  Zap,
  AlertCircle,
} from 'lucide-react';
import Link from 'next/link';

type CodeMode = 'generate' | 'debug' | 'explain' | 'convert' | 'optimize';

export default function CodeAssistantPage() {
  const [mode, setMode] = useState<CodeMode>('generate');
  const [language, setLanguage] = useState<string>('TypeScript');
  const [targetLang, setTargetLang] = useState<string>('Python');
  const [taskInput, setTaskInput] = useState<string>('');
  const [codeInput, setCodeInput] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [resultCode, setResultCode] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [uiError, setUiError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const languages = [
    'TypeScript',
    'JavaScript',
    'Python',
    'Rust',
    'Go',
    'Java',
    'C++',
    'C#',
    'PHP',
    'SQL',
    'HTML/Tailwind CSS',
    'Bash / Shell',
  ];

  const handleExecute = async () => {
    let finalPrompt = '';

    if (mode === 'generate') {
      if (!taskInput.trim()) {
        setUiError('Please describe the code you want to generate.');
        return;
      }
      finalPrompt = `You are a Principal Software Engineer. Write clean, idiomatic, fully-typed ${language} code for the following specification:
"""
${taskInput}
"""
Include comprehensive error handling, inline documentation comments, and if helpful, a brief usage example. Return ONLY the code inside standard markdown code fences with the language tag.`;
    } else if (mode === 'debug') {
      if (!codeInput.trim()) {
        setUiError('Please paste the code you need to debug.');
        return;
      }
      finalPrompt = `You are an expert debugger. Find and fix all bugs, vulnerabilities, race conditions, or edge case failures in this ${language} code:
Error/Issue Description: ${errorMessage || 'Unknown error or unexpected behavior'}

Code:
\`\`\`${language.toLowerCase()}
${codeInput}
\`\`\`

Explain the root cause briefly, then provide the corrected, production-ready code.`;
    } else if (mode === 'explain') {
      if (!codeInput.trim()) {
        setUiError('Please paste the code you want explained.');
        return;
      }
      finalPrompt = `Explain this ${language} code clearly for developers. Break down:
1. High-level summary of what it does
2. Key functions, variables, and algorithms used
3. Time & Space complexity (Big-O) if applicable
4. Potential edge cases to watch out for

Code:
\`\`\`${language.toLowerCase()}
${codeInput}
\`\`\``;
    } else if (mode === 'convert') {
      if (!codeInput.trim()) {
        setUiError('Please paste the code you want to convert.');
        return;
      }
      finalPrompt = `Convert this ${language} code into idiomatic, modern ${targetLang}. Preserve the logic and performance:
\`\`\`${language.toLowerCase()}
${codeInput}
\`\`\`
Return only the converted ${targetLang} code with necessary imports and comments.`;
    } else if (mode === 'optimize') {
      if (!codeInput.trim()) {
        setUiError('Please paste the code you want to optimize.');
        return;
      }
      finalPrompt = `Optimize this ${language} code for maximum performance, minimal memory allocation, and cleaner readability.
Code:
\`\`\`${language.toLowerCase()}
${codeInput}
\`\`\`
Explain the optimizations made and provide the refactored code.`;
    }

    setIsLoading(true);
    setUiError(null);

    try {
      const response = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: finalPrompt }),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to complete code request');
      }

      setResultCode(data.result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setUiError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!resultCode) return;
    navigator.clipboard.writeText(resultCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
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
          <Code2 className="w-6 h-6" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
              AI Code Assistant
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
              Gemini Powered
            </span>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Generate, debug, convert, explain, and optimize code in any programming language.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 border-b border-gray-200 dark:border-gray-700 pb-3">
        {[
          { id: 'generate', label: 'Generate Code', icon: Terminal },
          { id: 'debug', label: 'Debug & Fix', icon: Bug },
          { id: 'explain', label: 'Explain Code', icon: BookOpen },
          { id: 'convert', label: 'Convert Language', icon: ArrowRightLeft },
          { id: 'optimize', label: 'Optimize & Refactor', icon: Zap },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setMode(tab.id as CodeMode);
                setUiError(null);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors ${
                mode === tab.id
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Controls Bar */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 mb-6 shadow-sm flex flex-wrap items-center gap-4 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-medium text-gray-700 dark:text-gray-300">
            {mode === 'convert' ? 'Source Language:' : 'Language:'}
          </span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="input-field py-1 px-2.5 text-xs w-40"
          >
            {languages.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>

        {mode === 'convert' && (
          <div className="flex items-center gap-2">
            <span className="font-medium text-gray-700 dark:text-gray-300">Target Language:</span>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="input-field py-1 px-2.5 text-xs w-40"
            >
              {languages.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {uiError && (
        <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center gap-2 text-xs">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{uiError}</span>
        </div>
      )}

      {/* Split Code Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Input Side */}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm flex flex-col">
          <div className="pb-3 border-b border-gray-200 dark:border-gray-700 mb-3 text-xs font-semibold text-gray-700 dark:text-gray-300">
            {mode === 'generate' ? 'Task / Function Specification' : 'Input Code'}
          </div>

          {mode === 'generate' ? (
            <textarea
              rows={14}
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              placeholder="e.g. Write a rate limiter middleware for Next.js API routes using a token bucket algorithm with Redis..."
              className="input-field flex-1 text-sm font-mono"
            />
          ) : (
            <div className="flex-1 flex flex-col space-y-3">
              <textarea
                rows={mode === 'debug' ? 10 : 14}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder={`Paste your ${language} code here...`}
                className="input-field flex-1 font-mono text-xs leading-relaxed resize-none"
                spellCheck={false}
              />

              {mode === 'debug' && (
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Error Log / Observed Behavior (Optional)
                  </label>
                  <input
                    type="text"
                    value={errorMessage}
                    onChange={(e) => setErrorMessage(e.target.value)}
                    placeholder="e.g. TypeError: Cannot read property 'map' of undefined"
                    className="input-field text-xs"
                  />
                </div>
              )}
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700">
            <button
              onClick={handleExecute}
              disabled={isLoading}
              className="w-full btn-primary bg-purple-600 hover:bg-purple-700 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Analyzing &amp; Writing Code...
                </>
              ) : (
                <>
                  <Code2 className="w-4 h-4" /> Run Assistant
                </>
              )}
            </button>
          </div>
        </div>

        {/* Output Side */}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-700 mb-3 text-xs">
            <span className="font-semibold text-gray-700 dark:text-gray-300">
              Assistant Output
            </span>
            {resultCode && (
              <button
                onClick={handleCopy}
                className="px-2.5 py-1 rounded bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 text-xs text-gray-700 dark:text-gray-200 flex items-center gap-1.5 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>

          <div className="flex-1 min-h-[350px]">
            {resultCode ? (
              <div className="h-full bg-gray-900 text-gray-100 rounded-lg p-4 font-mono text-xs leading-relaxed overflow-x-auto overflow-y-auto max-h-[500px]">
                <pre className="whitespace-pre-wrap">{resultCode}</pre>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-gray-400">
                <Terminal className="w-10 h-10 mb-2 opacity-30" />
                <p className="text-xs">
                  Your generated or refactored code will appear here.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
