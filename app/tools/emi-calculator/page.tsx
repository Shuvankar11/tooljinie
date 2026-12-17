'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useMemo } from 'react';
import { Home, ArrowLeft, RotateCcw, PieChart, IndianRupee } from 'lucide-react';
import Link from 'next/link';

export default function EmiCalculatorPage() {
  const [loanAmount, setLoanAmount] = useState<number>(2500000);
  const [interestRate, setInterestRate] = useState<number>(8.5);
  const [tenureYears, setTenureYears] = useState<number>(20);

  const calculations = useMemo(() => {
    const P = Math.max(0, loanAmount);
    const annualR = Math.max(0, interestRate);
    const r = annualR / 12 / 100;
    const n = Math.max(1, tenureYears * 12);

    let monthlyEmi = 0;
    if (r === 0) {
      monthlyEmi = P / n;
    } else {
      monthlyEmi = (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    }

    const totalPayment = monthlyEmi * n;
    const totalInterest = Math.max(0, totalPayment - P);
    const principalPct = totalPayment > 0 ? (P / totalPayment) * 100 : 0;
    const interestPct = totalPayment > 0 ? (totalInterest / totalPayment) * 100 : 0;

    return {
      monthlyEmi: Math.round(monthlyEmi),
      totalInterest: Math.round(totalInterest),
      totalPayment: Math.round(totalPayment),
      principalPct: Math.round(principalPct),
      interestPct: Math.round(interestPct),
      totalMonths: n,
    };
  }, [loanAmount, interestRate, tenureYears]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  return (
    <ToolGuard toolId="emi-calculator">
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
          <Home className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            Home Loan EMI Calculator
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Calculate your monthly home/car loan EMI, total interest, and visualize the repayment split.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Controls Column */}
        <div className="md:col-span-7 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Loan Parameters
            </h2>
            <button
              onClick={() => {
                setLoanAmount(2500000);
                setInterestRate(8.5);
                setTenureYears(20);
              }}
              className="text-xs text-blue-600 dark:text-blue-400 flex items-center gap-1 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>

          {/* Loan Amount */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-sm">
              <label className="font-medium text-gray-700 dark:text-gray-300">
                Loan Amount
              </label>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {formatCurrency(loanAmount)}
              </span>
            </div>
            <input
              type="range"
              min="100000"
              max="20000000"
              step="50000"
              value={loanAmount}
              onChange={(e) => setLoanAmount(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
              aria-label="Loan Amount Slider"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min="10000"
                value={loanAmount}
                onChange={(e) => setLoanAmount(Math.max(0, Number(e.target.value)))}
                className="input-field text-sm"
                aria-label="Loan Amount Value"
              />
            </div>
          </div>

          {/* Interest Rate */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-sm">
              <label className="font-medium text-gray-700 dark:text-gray-300">
                Interest Rate (p.a)
              </label>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {interestRate}%
              </span>
            </div>
            <input
              type="range"
              min="5"
              max="20"
              step="0.1"
              value={interestRate}
              onChange={(e) => setInterestRate(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
              aria-label="Interest Rate Slider"
            />
            <input
              type="number"
              step="0.1"
              min="1"
              max="50"
              value={interestRate}
              onChange={(e) => setInterestRate(Math.max(0, Number(e.target.value)))}
              className="input-field text-sm"
              aria-label="Interest Rate Value"
            />
          </div>

          {/* Tenure */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-sm">
              <label className="font-medium text-gray-700 dark:text-gray-300">
                Loan Tenure (Years)
              </label>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {tenureYears} Years ({tenureYears * 12} Months)
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="30"
              step="1"
              value={tenureYears}
              onChange={(e) => setTenureYears(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
              aria-label="Loan Tenure Slider"
            />
            <input
              type="number"
              min="1"
              max="40"
              value={tenureYears}
              onChange={(e) => setTenureYears(Math.max(1, Number(e.target.value)))}
              className="input-field text-sm"
              aria-label="Loan Tenure Value"
            />
          </div>
        </div>

        {/* Results Column */}
        <div className="md:col-span-5 space-y-6">
          <div className="result-card">
            <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              Monthly Repayment (EMI)
            </span>
            <div className="mt-2 text-3xl lg:text-4xl font-extrabold text-gray-900 dark:text-white">
              {formatCurrency(calculations.monthlyEmi)}
            </div>
            <p className="text-xs text-gray-500 mt-1">Per month for {tenureYears} years</p>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 space-y-4">
            <h3 className="font-semibold text-gray-900 dark:text-white text-sm">
              Payment Breakdown
            </h3>

            {/* Visual ratio bar */}
            <div>
              <div className="h-4 w-full bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden flex">
                <div
                  style={{ width: `${calculations.principalPct}%` }}
                  className="bg-blue-600 h-full transition-all duration-300"
                  title={`Principal: ${calculations.principalPct}%`}
                />
                <div
                  style={{ width: `${calculations.interestPct}%` }}
                  className="bg-amber-500 h-full transition-all duration-300"
                  title={`Interest: ${calculations.interestPct}%`}
                />
              </div>
              <div className="flex justify-between items-center text-xs mt-2">
                <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                  Principal ({calculations.principalPct}%)
                </span>
                <span className="flex items-center gap-1.5 text-amber-500 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                  Interest ({calculations.interestPct}%)
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-gray-200 dark:border-gray-700 space-y-2.5 text-sm">
              <div className="flex justify-between text-gray-600 dark:text-gray-300">
                <span>Principal Amount:</span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {formatCurrency(loanAmount)}
                </span>
              </div>
              <div className="flex justify-between text-gray-600 dark:text-gray-300">
                <span>Total Interest Payable:</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  {formatCurrency(calculations.totalInterest)}
                </span>
              </div>
              <div className="flex justify-between text-base font-bold text-gray-900 dark:text-white pt-2 border-t border-gray-100 dark:border-gray-700">
                <span>Total Payment:</span>
                <span>{formatCurrency(calculations.totalPayment)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ToolGuard>
  );
}
