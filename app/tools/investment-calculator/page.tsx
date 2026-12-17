'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useMemo } from 'react';
import { TrendingUp, ArrowLeft, RotateCcw, PieChart } from 'lucide-react';
import Link from 'next/link';

export default function InvestmentCalculatorPage() {
  const [mode, setMode] = useState<'sip' | 'lumpsum'>('sip');
  const [amount, setAmount] = useState<number>(5000);
  const [returnRate, setReturnRate] = useState<number>(12);
  const [years, setYears] = useState<number>(10);

  const calculations = useMemo(() => {
    const P = Math.max(0, amount);
    const r = Math.max(0, returnRate) / 100;
    const n = Math.max(1, years);

    let invested = 0;
    let totalValue = 0;
    const yearlyData: Array<{ year: number; invested: number; value: number }> = [];

    if (mode === 'sip') {
      const monthlyRate = r / 12;
      invested = P * n * 12;

      let currentVal = 0;
      for (let y = 1; y <= n; y++) {
        const totalMonths = y * 12;
        if (monthlyRate === 0) {
          currentVal = P * totalMonths;
        } else {
          currentVal =
            P *
            ((Math.pow(1 + monthlyRate, totalMonths) - 1) / monthlyRate) *
            (1 + monthlyRate);
        }
        yearlyData.push({
          year: y,
          invested: P * totalMonths,
          value: Math.round(currentVal),
        });
      }
      totalValue = currentVal;
    } else {
      // Lumpsum
      invested = P;
      for (let y = 1; y <= n; y++) {
        const currentVal = P * Math.pow(1 + r, y);
        yearlyData.push({
          year: y,
          invested: P,
          value: Math.round(currentVal),
        });
      }
      totalValue = P * Math.pow(1 + r, n);
    }

    const returns = Math.max(0, totalValue - invested);
    const investedPct = totalValue > 0 ? (invested / totalValue) * 100 : 0;
    const returnsPct = totalValue > 0 ? (returns / totalValue) * 100 : 0;

    return {
      invested: Math.round(invested),
      returns: Math.round(returns),
      totalValue: Math.round(totalValue),
      investedPct: Math.round(investedPct),
      returnsPct: Math.round(returnsPct),
      yearlyData,
    };
  }, [mode, amount, returnRate, years]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  return (
    <ToolGuard toolId="investment-calculator">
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
        <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400">
          <TrendingUp className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            SIP &amp; Investment Calculator
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Calculate wealth accumulation through Systematic Investment Plan (SIP) or one-time Lumpsum investment.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Controls Column */}
        <div className="lg:col-span-5 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Investment Plan
            </h2>
            <button
              onClick={() => {
                setMode('sip');
                setAmount(5000);
                setReturnRate(12);
                setYears(10);
              }}
              className="text-xs text-blue-600 dark:text-blue-400 flex items-center gap-1 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>

          {/* SIP vs Lumpsum Toggle */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setMode('sip');
                if (amount > 100000) setAmount(5000);
              }}
              className={`py-2 rounded-lg font-medium text-sm transition-colors border ${
                mode === 'sip'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'
              }`}
            >
              Monthly SIP
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('lumpsum');
                if (amount < 25000) setAmount(100000);
              }}
              className={`py-2 rounded-lg font-medium text-sm transition-colors border ${
                mode === 'lumpsum'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'
              }`}
            >
              One-Time Lumpsum
            </button>
          </div>

          {/* Amount */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-sm">
              <label className="font-medium text-gray-700 dark:text-gray-300">
                {mode === 'sip' ? 'Monthly Investment' : 'Total One-Time Investment'}
              </label>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {formatCurrency(amount)}
              </span>
            </div>
            <input
              type="range"
              min={mode === 'sip' ? 500 : 5000}
              max={mode === 'sip' ? 100000 : 5000000}
              step={mode === 'sip' ? 500 : 5000}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <input
              type="number"
              min="100"
              value={amount}
              onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
              className="input-field text-sm"
            />
          </div>

          {/* Expected Return Rate */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-sm">
              <label className="font-medium text-gray-700 dark:text-gray-300">
                Expected Annual Return Rate
              </label>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {returnRate}%
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="30"
              step="0.5"
              value={returnRate}
              onChange={(e) => setReturnRate(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <input
              type="number"
              step="0.1"
              min="1"
              max="50"
              value={returnRate}
              onChange={(e) => setReturnRate(Math.max(0.1, Number(e.target.value)))}
              className="input-field text-sm"
            />
          </div>

          {/* Time Period */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-sm">
              <label className="font-medium text-gray-700 dark:text-gray-300">
                Time Horizon
              </label>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {years} Years
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="35"
              step="1"
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <input
              type="number"
              min="1"
              max="50"
              value={years}
              onChange={(e) => setYears(Math.max(1, Number(e.target.value)))}
              className="input-field text-sm"
            />
          </div>
        </div>

        {/* Results Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="result-card">
            <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              Projected Total Wealth
            </span>
            <div className="mt-2 text-3xl lg:text-4xl font-extrabold text-gray-900 dark:text-white">
              {formatCurrency(calculations.totalValue)}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              After {years} years at an estimated {returnRate}% p.a.
            </p>
          </div>

          {/* Ratio bar */}
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 space-y-4">
            <h3 className="font-semibold text-gray-900 dark:text-white text-sm">
              Investment vs Wealth Gain
            </h3>

            <div className="h-4 w-full bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${calculations.investedPct}%` }}
                className="bg-blue-600 h-full transition-all duration-300"
              />
              <div
                style={{ width: `${calculations.returnsPct}%` }}
                className="bg-emerald-500 h-full transition-all duration-300"
              />
            </div>

            <div className="flex justify-between items-center text-xs">
              <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                Invested Amount ({calculations.investedPct}%)
              </span>
              <span className="flex items-center gap-1.5 text-emerald-500 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                Estimated Returns ({calculations.returnsPct}%)
              </span>
            </div>

            <div className="pt-3 border-t border-gray-200 dark:border-gray-700 space-y-2 text-sm">
              <div className="flex justify-between text-gray-600 dark:text-gray-300">
                <span>Total Amount Invested:</span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {formatCurrency(calculations.invested)}
                </span>
              </div>
              <div className="flex justify-between text-gray-600 dark:text-gray-300">
                <span>Estimated Capital Gains:</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(calculations.returns)}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-gray-900 dark:text-white pt-2 border-t border-gray-100 dark:border-gray-700">
                <span>Maturity Corpus:</span>
                <span>{formatCurrency(calculations.totalValue)}</span>
              </div>
            </div>
          </div>

          {/* Growth Timeline Table */}
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 overflow-hidden">
            <h3 className="font-semibold text-gray-900 dark:text-white text-sm mb-3">
              Year-by-Year Growth Projection
            </h3>
            <div className="max-h-48 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-gray-50 dark:bg-gray-750 text-gray-600 dark:text-gray-300 uppercase sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Year</th>
                    <th className="py-2 px-3">Total Invested</th>
                    <th className="py-2 px-3">Projected Corpus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {calculations.yearlyData.map((d) => (
                    <tr key={d.year} className="hover:bg-gray-50 dark:hover:bg-gray-750">
                      <td className="py-2 px-3 font-medium">Year {d.year}</td>
                      <td className="py-2 px-3 text-gray-600 dark:text-gray-400">
                        {formatCurrency(d.invested)}
                      </td>
                      <td className="py-2 px-3 font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(d.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ToolGuard>
  );
}
