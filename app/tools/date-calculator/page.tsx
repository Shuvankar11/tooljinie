'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useMemo } from 'react';
import { Calculator, ArrowLeft, Calendar, Briefcase, Sun, RotateCcw } from 'lucide-react';
import Link from 'next/link';

export default function DateCalculatorPage() {
  const today = new Date().toISOString().split('T')[0];
  const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

  const [startDate, setStartDate] = useState<string>(today);
  const [endDate, setEndDate] = useState<string>(nextMonth);
  const [includeEndDay, setIncludeEndDay] = useState<boolean>(true);

  const stats = useMemo(() => {
    if (!startDate || !endDate) return null;
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) return null;

    const isReversed = start > end;
    const from = isReversed ? end : start;
    const to = isReversed ? start : end;

    let totalDays = Math.round(
      (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)
    );

    if (includeEndDay) {
      totalDays += 1;
    }

    // Business Days calculation (Monday-Friday)
    let businessDays = 0;
    let weekendDays = 0;
    const cur = new Date(from);
    const limitDays = includeEndDay ? totalDays : totalDays;

    for (let i = 0; i < (includeEndDay ? totalDays : totalDays); i++) {
      const day = cur.getDay();
      if (day === 0 || day === 6) {
        weekendDays++;
      } else {
        businessDays++;
      }
      cur.setDate(cur.getDate() + 1);
    }

    const weeks = Math.floor(totalDays / 7);
    const remainingDays = totalDays % 7;
    const monthsApprox = (totalDays / 30.4375).toFixed(1);
    const yearsApprox = (totalDays / 365.25).toFixed(2);
    const totalHours = totalDays * 24;

    return {
      totalDays,
      weeks,
      remainingDays,
      businessDays,
      weekendDays,
      monthsApprox,
      yearsApprox,
      totalHours,
      isReversed,
    };
  }, [startDate, endDate, includeEndDay]);

  return (
    <ToolGuard toolId="date-calculator">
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
          <Calculator className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            Days Between Dates Calculator
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Calculate the exact duration, working days, and calendar stats between any two dates.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Input Form */}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 md:col-span-1 shadow-sm space-y-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Date Range
          </h2>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input-field"
              aria-label="Start Date"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              End Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="input-field"
              aria-label="End Date"
            />
          </div>

          <div className="pt-2">
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeEndDay}
                onChange={(e) => setIncludeEndDay(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
              />
              <span>Include End Date in calculation</span>
            </label>
          </div>

          <button
            onClick={() => {
              setStartDate(today);
              setEndDate(nextMonth);
              setIncludeEndDay(true);
            }}
            className="inline-flex items-center justify-center gap-2 w-full btn-secondary text-sm mt-4"
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>

        {/* Results Area */}
        <div className="md:col-span-2 space-y-6">
          {stats ? (
            <>
              {stats.isReversed && (
                <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 p-3 rounded-lg text-xs">
                  Note: Start date was after end date. The duration has been computed as absolute difference.
                </div>
              )}

              {/* Primary Output */}
              <div className="result-card">
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                  Total Duration
                </span>
                <div className="mt-2 flex flex-wrap items-baseline gap-2">
                  <div className="text-4xl md:text-5xl font-extrabold text-gray-900 dark:text-white">
                    {stats.totalDays.toLocaleString()}
                  </div>
                  <span className="text-xl text-gray-600 dark:text-gray-400 font-medium">days</span>
                </div>
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                  Equivalent to <strong>{stats.weeks} weeks</strong> and <strong>{stats.remainingDays} days</strong>
                </p>
              </div>

              {/* Working vs Weekend Split */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 mb-2">
                    <Briefcase className="w-5 h-5" />
                    <span className="font-semibold text-sm">Working Days (Mon-Fri)</span>
                  </div>
                  <div className="text-2xl font-bold text-gray-900 dark:text-white">
                    {stats.businessDays.toLocaleString()}
                  </div>
                  <span className="text-xs text-gray-500">
                    {stats.totalDays > 0
                      ? Math.round((stats.businessDays / stats.totalDays) * 100)
                      : 0}% of total time
                  </span>
                </div>

                <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 mb-2">
                    <Sun className="w-5 h-5" />
                    <span className="font-semibold text-sm">Weekend Days (Sat-Sun)</span>
                  </div>
                  <div className="text-2xl font-bold text-gray-900 dark:text-white">
                    {stats.weekendDays.toLocaleString()}
                  </div>
                  <span className="text-xs text-gray-500">
                    {stats.totalDays > 0
                      ? Math.round((stats.weekendDays / stats.totalDays) * 100)
                      : 0}% of total time
                  </span>
                </div>
              </div>

              {/* Other breakdown */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 text-center">
                  <span className="text-xs text-gray-500 block mb-1">Months (Approx)</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    ~{stats.monthsApprox}
                  </span>
                </div>
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 text-center">
                  <span className="text-xs text-gray-500 block mb-1">Years (Approx)</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    ~{stats.yearsApprox}
                  </span>
                </div>
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 text-center">
                  <span className="text-xs text-gray-500 block mb-1">Total Hours</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    {stats.totalHours.toLocaleString()}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-6 text-red-600 dark:text-red-400">
              Please enter valid start and end dates.
            </div>
          )}
        </div>
      </div>
    </div>
    </ToolGuard>
  );
}
