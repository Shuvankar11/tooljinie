'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useMemo } from 'react';
import { CalendarDays, Clock, Heart, Award, ArrowLeft, RotateCcw } from 'lucide-react';
import Link from 'next/link';

export default function AgeCalculatorPage() {
  const [birthDate, setBirthDate] = useState<string>('2000-01-01');
  const [targetDate, setTargetDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );

  const ageDetails = useMemo(() => {
    if (!birthDate) return null;
    const start = new Date(birthDate);
    const end = targetDate ? new Date(targetDate) : new Date();

    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
      return null;
    }

    let years = end.getFullYear() - start.getFullYear();
    let months = end.getMonth() - start.getMonth();
    let days = end.getDate() - start.getDate();

    if (days < 0) {
      months -= 1;
      const prevMonth = new Date(end.getFullYear(), end.getMonth(), 0);
      days += prevMonth.getDate();
    }
    if (months < 0) {
      years -= 1;
      months += 12;
    }

    // Total calculations
    const diffTime = Math.abs(end.getTime() - start.getTime());
    const totalDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    const totalWeeks = Math.floor(totalDays / 7);
    const totalHours = totalDays * 24;
    const totalMinutes = totalHours * 60;
    const totalSeconds = totalMinutes * 60;

    // Day of birth
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const birthDayOfWeek = dayNames[start.getDay()];

    // Next Birthday countdown
    let nextBday = new Date(end.getFullYear(), start.getMonth(), start.getDate());
    if (nextBday < end) {
      nextBday = new Date(end.getFullYear() + 1, start.getMonth(), start.getDate());
    }
    const daysToNextBday = Math.ceil(
      (nextBday.getTime() - end.getTime()) / (1000 * 60 * 60 * 24)
    );

    return {
      years,
      months,
      days,
      totalDays,
      totalWeeks,
      totalHours,
      totalMinutes,
      totalSeconds,
      birthDayOfWeek,
      daysToNextBday,
    };
  }, [birthDate, targetDate]);

  return (
    <ToolGuard toolId="age-calculator">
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
          <CalendarDays className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            Age Calculator
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Calculate your exact age in years, months, days, hours, and find upcoming birthday details.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {/* Controls Card */}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 md:col-span-1 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
            Select Dates
          </h2>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="input-field"
                aria-label="Date of Birth"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Age at the Date of
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="input-field"
                aria-label="Target Date"
              />
            </div>

            <button
              onClick={() => {
                setBirthDate('2000-01-01');
                setTargetDate(new Date().toISOString().split('T')[0]);
              }}
              className="inline-flex items-center justify-center gap-2 w-full btn-secondary text-sm"
            >
              <RotateCcw className="w-4 h-4" /> Reset
            </button>
          </div>
        </div>

        {/* Results Card */}
        <div className="md:col-span-2 space-y-6">
          {ageDetails ? (
            <>
              {/* Primary Age Banner */}
              <div className="result-card">
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
                  Current Exact Age
                </span>
                <div className="mt-2 flex flex-wrap items-baseline gap-3">
                  <div className="text-3xl md:text-5xl font-extrabold text-gray-900 dark:text-white">
                    {ageDetails.years} <span className="text-xl font-normal text-gray-500">years</span>
                  </div>
                  <div className="text-2xl md:text-3xl font-bold text-blue-600 dark:text-blue-400">
                    {ageDetails.months} <span className="text-lg font-normal text-gray-500">months</span>
                  </div>
                  <div className="text-2xl md:text-3xl font-bold text-blue-600 dark:text-blue-400">
                    {ageDetails.days} <span className="text-lg font-normal text-gray-500">days</span>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-blue-200 dark:border-blue-800 flex flex-wrap gap-4 text-sm text-gray-600 dark:text-gray-300">
                  <div className="flex items-center gap-1.5">
                    <Heart className="w-4 h-4 text-red-500" />
                    <span>Born on a <strong>{ageDetails.birthDayOfWeek}</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-amber-500" />
                    <span>Next Birthday in <strong>{ageDetails.daysToNextBday} days</strong></span>
                  </div>
                </div>
              </div>

              {/* Breakdown Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-xs text-gray-500 dark:text-gray-400 block">Total Months</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    {(ageDetails.years * 12 + ageDetails.months).toLocaleString()}
                  </span>
                </div>
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-xs text-gray-500 dark:text-gray-400 block">Total Weeks</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    {ageDetails.totalWeeks.toLocaleString()}
                  </span>
                </div>
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-xs text-gray-500 dark:text-gray-400 block">Total Days</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    {ageDetails.totalDays.toLocaleString()}
                  </span>
                </div>
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-xs text-gray-500 dark:text-gray-400 block">Total Hours</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    {ageDetails.totalHours.toLocaleString()}
                  </span>
                </div>
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-xs text-gray-500 dark:text-gray-400 block">Total Minutes</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    {ageDetails.totalMinutes.toLocaleString()}
                  </span>
                </div>
                <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-xs text-gray-500 dark:text-gray-400 block">Total Seconds</span>
                  <span className="text-lg font-bold text-gray-900 dark:text-white">
                    {ageDetails.totalSeconds.toLocaleString()}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-6 text-red-600 dark:text-red-400">
              Please select a valid birth date that is earlier than or equal to the target date.
            </div>
          )}
        </div>
      </div>
    </div>
    </ToolGuard>
  );
}
