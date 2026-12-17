'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useMemo } from 'react';
import { Receipt, ArrowLeft, RotateCcw, Copy, Check } from 'lucide-react';
import Link from 'next/link';

export default function GstCalculatorPage() {
  const [amount, setAmount] = useState<number>(10000);
  const [gstRate, setGstRate] = useState<number>(18);
  const [calculationType, setCalculationType] = useState<'add' | 'remove'>('add');
  const [copied, setCopied] = useState<boolean>(false);

  const predefinedRates = [5, 12, 18, 28];

  const results = useMemo(() => {
    const base = Math.max(0, amount);
    const rate = Math.max(0, gstRate);

    if (calculationType === 'add') {
      const gstAmount = (base * rate) / 100;
      const netAmount = base + gstAmount;
      const cgst = gstAmount / 2;
      const sgst = gstAmount / 2;
      return {
        initialAmount: base,
        gstAmount,
        totalAmount: netAmount,
        cgst,
        sgst,
        igst: gstAmount,
      };
    } else {
      // Remove GST (reverse calculation)
      const originalCost = (base * 100) / (100 + rate);
      const gstAmount = base - originalCost;
      const cgst = gstAmount / 2;
      const sgst = gstAmount / 2;
      return {
        initialAmount: originalCost,
        gstAmount,
        totalAmount: base,
        cgst,
        sgst,
        igst: gstAmount,
      };
    }
  }, [amount, gstRate, calculationType]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(val);
  };

  const handleCopy = () => {
    const text = `GST Calculation Summary:
Type: ${calculationType === 'add' ? 'Add GST' : 'Remove GST'}
GST Rate: ${gstRate}%
Base Amount: ${formatCurrency(results.initialAmount)}
GST Amount: ${formatCurrency(results.gstAmount)} (CGST: ${formatCurrency(results.cgst)}, SGST: ${formatCurrency(results.sgst)})
Final Total: ${formatCurrency(results.totalAmount)}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <ToolGuard toolId="gst-calculator">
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
        <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400">
          <Receipt className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            GST Calculator
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Quickly calculate inclusive and exclusive Goods and Services Tax (GST) amounts.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Controls Column */}
        <div className="md:col-span-6 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Calculation Setup
            </h2>
            <button
              onClick={() => {
                setAmount(10000);
                setGstRate(18);
                setCalculationType('add');
              }}
              className="text-xs text-blue-600 dark:text-blue-400 flex items-center gap-1 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>

          {/* Type Toggle */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              GST Type
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCalculationType('add')}
                className={`py-2.5 px-4 rounded-lg font-medium text-sm transition-colors border ${
                  calculationType === 'add'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'
                }`}
              >
                + Add GST (Exclusive)
              </button>
              <button
                type="button"
                onClick={() => setCalculationType('remove')}
                className={`py-2.5 px-4 rounded-lg font-medium text-sm transition-colors border ${
                  calculationType === 'remove'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'
                }`}
              >
                - Remove GST (Inclusive)
              </button>
            </div>
          </div>

          {/* Amount Input */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {calculationType === 'add' ? 'Base Amount (₹)' : 'Total Amount including GST (₹)'}
            </label>
            <input
              type="number"
              min="0"
              step="100"
              value={amount}
              onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
              className="input-field text-lg font-semibold"
              placeholder="e.g. 10000"
            />
          </div>

          {/* GST Slabs */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              GST Rate (%)
            </label>
            <div className="grid grid-cols-4 gap-2 mb-3">
              {predefinedRates.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setGstRate(rate)}
                  className={`py-2 rounded-lg text-sm font-semibold transition-colors border ${
                    gstRate === rate
                      ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 border-blue-500'
                      : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 text-gray-700 dark:text-gray-300'
                  }`}
                >
                  {rate}%
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500 dark:text-gray-400">Custom rate:</span>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={gstRate}
                onChange={(e) => setGstRate(Math.max(0, Number(e.target.value)))}
                className="input-field py-1 px-3 text-sm w-24"
              />
              <span className="text-sm font-medium">%</span>
            </div>
          </div>
        </div>

        {/* Results Column */}
        <div className="md:col-span-6 space-y-6">
          <div className="result-card">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                  Total Final Amount
                </span>
                <div className="mt-2 text-3xl lg:text-4xl font-extrabold text-gray-900 dark:text-white">
                  {formatCurrency(results.totalAmount)}
                </div>
              </div>
              <button
                onClick={handleCopy}
                className="p-2 rounded-lg bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 border border-gray-200 dark:border-gray-700 text-xs flex items-center gap-1 transition-colors"
                title="Copy Summary"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 space-y-4">
            <h3 className="font-semibold text-gray-900 dark:text-white text-sm">
              Tax Breakdown
            </h3>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-gray-600 dark:text-gray-300">
                <span>Net Base Amount:</span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {formatCurrency(results.initialAmount)}
                </span>
              </div>

              <div className="flex justify-between text-gray-600 dark:text-gray-300">
                <span>Total GST ({gstRate}%):</span>
                <span className="font-semibold text-blue-600 dark:text-blue-400">
                  {formatCurrency(results.gstAmount)}
                </span>
              </div>

              <div className="p-3 bg-gray-50 dark:bg-gray-750 rounded-lg border border-gray-100 dark:border-gray-700 space-y-2">
                <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                  Intra-State GST (Within Same State):
                </div>
                <div className="flex justify-between text-xs text-gray-600 dark:text-gray-300 pl-2">
                  <span>CGST ({gstRate / 2}%):</span>
                  <span>{formatCurrency(results.cgst)}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-600 dark:text-gray-300 pl-2">
                  <span>SGST ({gstRate / 2}%):</span>
                  <span>{formatCurrency(results.sgst)}</span>
                </div>

                <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 pt-2 border-t border-gray-200 dark:border-gray-600">
                  Inter-State GST (Different State):
                </div>
                <div className="flex justify-between text-xs text-gray-600 dark:text-gray-300 pl-2">
                  <span>IGST ({gstRate}%):</span>
                  <span>{formatCurrency(results.igst)}</span>
                </div>
              </div>

              <div className="flex justify-between text-base font-bold text-gray-900 dark:text-white pt-2 border-t border-gray-200 dark:border-gray-700">
                <span>Gross Invoice Total:</span>
                <span>{formatCurrency(results.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ToolGuard>
  );
}
