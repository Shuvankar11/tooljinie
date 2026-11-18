'use client';

import { useState } from 'react';
import {
  PenLine,
  ArrowLeft,
  Copy,
  Check,
  RefreshCw,
  Sparkles,
  ArrowRightLeft,
  AlertCircle,
  FileText,
} from 'lucide-react';
import Link from 'next/link';

type Mode = 'write' | 'rewrite' | 'summarize' | 'expand' | 'grammar' | 'translate';

export default function WritingAssistantPage() {
  const [mode, setMode] = useState<Mode>('rewrite');
  const [inputText, setInputText] = useState<string>('');
  const [topic, setTopic] = useState<string>('');
  const [length, setLength] = useState<string>('Medium (~300 words)');
  const [tone, setTone] = useState<string>('Professional');
  const [targetLanguage, setTargetLanguage] = useState<string>('Spanish');
  const [resultText, setResultText] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const getWordCount = (text: string) => {
    return text.trim() ? text.trim().split(/\s+/).length : 0;
  };

  const handleProcess = async () => {
    let finalPrompt = '';

    if (mode === 'write') {
      if (!topic.trim()) {
        setErrorMessage('Please enter a topic to write about.');
        return;
      }
      finalPrompt = `You are an expert copywriter. Write a high-quality ${length} article/piece on the topic: "${topic}".
Tone: ${tone}.
Ensure excellent structure, readability, and engaging flow. Return only the written content without extra conversational filler.`;
    } else {
      if (!inputText.trim()) {
        setErrorMessage('Please enter or paste the text to process.');
        return;
      }

      if (mode === 'rewrite') {
        finalPrompt = `Rewrite the following text with a ${tone} tone. Keep the original intent and key facts intact while improving vocabulary, sentence variety, and clarity:
\n"""\n${inputText}\n"""\n
Return only the rewritten text.`;
      } else if (mode === 'summarize') {
        finalPrompt = `Summarize the following text concisely. Capture the key takeaways and main points clearly:
\n"""\n${inputText}\n"""\n
Return only the summary.`;
      } else if (mode === 'expand') {
        finalPrompt = `Expand the following text with more thorough explanations, relevant examples, supporting arguments, and depth while maintaining a ${tone} tone:
\n"""\n${inputText}\n"""\n
Return only the expanded text.`;
      } else if (mode === 'grammar') {
        finalPrompt = `Proofread the following text. Fix all grammatical mistakes, spelling errors, punctuation issues, and awkward phrasing while preserving the user's original voice:
\n"""\n${inputText}\n"""\n
Return only the corrected text.`;
      } else if (mode === 'translate') {
        finalPrompt = `Translate the following text accurately and naturally into ${targetLanguage}. Maintain proper idiomatic fluency:
\n"""\n${inputText}\n"""\n
Return only the translated text.`;
      }
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: finalPrompt }),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to process writing request');
      }

      setResultText(data.result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!resultText) return;
    navigator.clipboard.writeText(resultText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleUseAsInput = () => {
    if (!resultText) return;
    setInputText(resultText);
    setResultText('');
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
          <PenLine className="w-6 h-6" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
              AI Writing Assistant
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
              Gemini Powered
            </span>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Write, rewrite, summarize, fix grammar, and expand your articles with AI.
          </p>
        </div>
      </div>

      {/* Mode Navigation Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 border-b border-gray-200 dark:border-gray-700 pb-3">
        {[
          { id: 'rewrite', label: 'Rewrite & Paraphrase' },
          { id: 'write', label: 'Write from Scratch' },
          { id: 'summarize', label: 'Summarize' },
          { id: 'expand', label: 'Expand Content' },
          { id: 'grammar', label: 'Grammar & Spell Check' },
          { id: 'translate', label: 'Translate' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setMode(tab.id as Mode);
              setErrorMessage(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              mode === tab.id
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Configuration bar */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 mb-6 shadow-sm flex flex-wrap items-center gap-4 text-xs">
        {mode !== 'translate' && mode !== 'grammar' && (
          <div className="flex items-center gap-2">
            <span className="font-medium text-gray-700 dark:text-gray-300">Tone:</span>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="input-field py-1 px-2.5 text-xs w-36"
            >
              <option value="Professional & Clear">Professional</option>
              <option value="Casual & Friendly">Casual</option>
              <option value="Academic & Formal">Academic</option>
              <option value="Creative & Engaging">Creative</option>
              <option value="Persuasive">Persuasive</option>
            </select>
          </div>
        )}

        {mode === 'write' && (
          <div className="flex items-center gap-2">
            <span className="font-medium text-gray-700 dark:text-gray-300">Length:</span>
            <select
              value={length}
              onChange={(e) => setLength(e.target.value)}
              className="input-field py-1 px-2.5 text-xs w-44"
            >
              <option value="Short (~150 words)">Short (~150 words)</option>
              <option value="Medium (~300 words)">Medium (~300 words)</option>
              <option value="Long (~600 words)">Long (~600 words)</option>
            </select>
          </div>
        )}

        {mode === 'translate' && (
          <div className="flex items-center gap-2">
            <span className="font-medium text-gray-700 dark:text-gray-300">Language:</span>
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="input-field py-1 px-2.5 text-xs w-36"
            >
              <option value="Spanish">Spanish</option>
              <option value="French">French</option>
              <option value="German">German</option>
              <option value="Hindi">Hindi</option>
              <option value="Japanese">Japanese</option>
              <option value="Chinese (Mandarin)">Chinese</option>
              <option value="Arabic">Arabic</option>
              <option value="Russian">Russian</option>
              <option value="Portuguese">Portuguese</option>
            </select>
          </div>
        )}
      </div>

      {errorMessage && (
        <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center gap-2 text-xs">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Split Editor */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Input Panel */}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-700 mb-3 text-xs">
            <span className="font-semibold text-gray-700 dark:text-gray-300">
              {mode === 'write' ? 'Topic Description' : 'Input Content'}
            </span>
            {mode !== 'write' && (
              <span className="text-gray-400">{getWordCount(inputText)} words</span>
            )}
          </div>

          {mode === 'write' ? (
            <textarea
              rows={12}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Benefits of microservices vs monolithic architecture in modern cloud software..."
              className="input-field flex-1 text-sm resize-none"
            />
          ) : (
            <textarea
              rows={12}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Paste or type your text here to process..."
              className="input-field flex-1 text-sm resize-none"
            />
          )}

          <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700">
            <button
              onClick={handleProcess}
              disabled={isLoading}
              className="w-full btn-primary bg-purple-600 hover:bg-purple-700 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Processing with AI...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Process Text
                </>
              )}
            </button>
          </div>
        </div>

        {/* Output Panel */}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-700 mb-3 text-xs">
            <span className="font-semibold text-gray-700 dark:text-gray-300">
              AI Generated Output
            </span>
            <div className="flex items-center gap-2">
              <span className="text-gray-400">{getWordCount(resultText)} words</span>
              {resultText && (
                <>
                  <button
                    onClick={handleUseAsInput}
                    className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 hover:text-purple-600"
                    title="Send to Input for another pass"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={handleCopy}
                    className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 hover:text-purple-600"
                    title="Copy Result"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-[300px]">
            {resultText ? (
              <div className="h-full bg-gray-50 dark:bg-gray-900 rounded-lg p-4 text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap leading-relaxed overflow-y-auto max-h-[460px]">
                {resultText}
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-gray-400">
                <FileText className="w-10 h-10 mb-2 opacity-30" />
                <p className="text-xs">
                  Your AI processed content will appear here.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
