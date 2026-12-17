'use client';

import ToolGuard from '@/components/ToolGuard';

import { useState, useMemo } from 'react';
import { Landmark, ArrowLeft, RotateCcw, CheckCircle, AlertCircle } from 'lucide-react';
import Link from 'next/link';

export default function TaxCalculatorPage() {
  const [income, setIncome] = useState<number>(1200000);
  const [deductions80C, setDeductions80C] = useState<number>(150000);
  const [otherDeductions, setOtherDeductions] = useState<number>(50000);
  const [ageGroup, setAgeGroup] = useState<'regular' | 'senior' | 'superSenior'>('regular');

  const taxAnalysis = useMemo(() => {
    const gross = Math.max(0, income);

    // ==========================================
    // 1. NEW REGIME (FY 2024-25 / AY 2025-26)
    // Standard Deduction: ₹75,000
    // Slabs:
    // 0 - 3,00,000: Nil
    // 3,00,001 - 7,00,000: 5%
    // 7,00,001 - 10,00,000: 10%
    // 10,00,001 - 12,00,000: 15%
    // 12,00,001 - 15,00,000: 20%
    // Above 15,00,000: 30%
    // Rebate u/s 87A: If taxable income <= 7,00,000, tax is 0.
    // ==========================================
    const newStdDeduction = 75000;
    const newTaxable = Math.max(0, gross - newStdDeduction);
    let newTax = 0;

    if (newTaxable <= 300000) {
      newTax = 0;
    } else if (newTaxable <= 700000) {
      newTax = (newTaxable - 300000) * 0.05;
    } else if (newTaxable <= 1000000) {
      newTax = 400000 * 0.05 + (newTaxable - 700000) * 0.10;
    } else if (newTaxable <= 1200000) {
      newTax = 400000 * 0.05 + 300000 * 0.10 + (newTaxable - 1000000) * 0.15;
    } else if (newTaxable <= 1500000) {
      newTax =
        400000 * 0.05 +
        300000 * 0.10 +
        200000 * 0.15 +
        (newTaxable - 1200000) * 0.20;
    } else {
      newTax =
        400000 * 0.05 +
        300000 * 0.10 +
        200000 * 0.15 +
        300000 * 0.20 +
        (newTaxable - 1500000) * 0.30;
    }

    // 87A rebate for new regime (taxable income <= 7L)
    if (newTaxable <= 700000) {
      newTax = 0;
    }

    const newCess = newTax * 0.04;
    const totalNewTax = Math.round(newTax + newCess);

    // ==========================================
    // 2. OLD REGIME
    // Standard Deduction: ₹50,000
    // Slabs for regular (<60 yrs):
    // 0 - 2,50,000: Nil
    // 2,50,001 - 5,00,000: 5%
    // 5,00,001 - 10,00,000: 20%
    // Above 10,00,000: 30%
    // Rebate u/s 87A: If taxable income <= 5,00,000, tax is 0.
    // ==========================================
    const oldStdDeduction = 50000;
    const capped80C = Math.min(150000, Math.max(0, deductions80C));
    const totalOldDeductions =
      oldStdDeduction + capped80C + Math.max(0, otherDeductions);
    const oldTaxable = Math.max(0, gross - totalOldDeductions);

    let oldBasicExemption = 250000;
    if (ageGroup === 'senior') oldBasicExemption = 300000;
    if (ageGroup === 'superSenior') oldBasicExemption = 500000;

    let oldTax = 0;
    if (oldTaxable <= oldBasicExemption) {
      oldTax = 0;
    } else if (oldTaxable <= 500000) {
      oldTax = (oldTaxable - oldBasicExemption) * 0.05;
    } else if (oldTaxable <= 1000000) {
      oldTax = (500000 - oldBasicExemption) * 0.05 + (oldTaxable - 500000) * 0.20;
    } else {
      oldTax =
        (500000 - oldBasicExemption) * 0.05 +
        500000 * 0.20 +
        (oldTaxable - 1000000) * 0.30;
    }

    // 87A rebate for old regime (taxable income <= 5L)
    if (oldTaxable <= 500000) {
      oldTax = 0;
    }

    const oldCess = oldTax * 0.04;
    const totalOldTax = Math.round(oldTax + oldCess);

    const difference = Math.abs(totalNewTax - totalOldTax);
    const recommended = totalNewTax <= totalOldTax ? 'new' : 'old';

    return {
      gross,
      newTaxable,
      newTax,
      newCess,
      totalNewTax,
      oldTaxable,
      oldTax,
      oldCess,
      totalOldTax,
      totalOldDeductions,
      recommended,
      difference,
    };
  }, [income, deductions80C, otherDeductions, ageGroup]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  return (
    <ToolGuard toolId="tax-calculator">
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
          <Landmark className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
            Income Tax Slab Calculator (FY 2024-25)
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Compare Old vs New Tax Regime side by side and find out which one saves you more money.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Controls Column */}
        <div className="lg:col-span-5 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Income &amp; Deductions
            </h2>
            <button
              onClick={() => {
                setIncome(1200000);
                setDeductions80C(150000);
                setOtherDeductions(50000);
                setAgeGroup('regular');
              }}
              className="text-xs text-blue-600 dark:text-blue-400 flex items-center gap-1 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Annual Gross Income (₹)
            </label>
            <input
              type="number"
              min="0"
              step="50000"
              value={income}
              onChange={(e) => setIncome(Math.max(0, Number(e.target.value)))}
              className="input-field text-base font-semibold"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Taxpayer Age Group
            </label>
            <select
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value as any)}
              className="input-field text-sm"
            >
              <option value="regular">Below 60 Years (Regular)</option>
              <option value="senior">60 - 80 Years (Senior Citizen)</option>
              <option value="superSenior">Above 80 Years (Super Senior)</option>
            </select>
          </div>

          <div className="pt-4 border-t border-gray-200 dark:border-gray-700 space-y-4">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              Old Regime Deductions
            </h3>

            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Section 80C (PPF, EPF, ELSS, Life Insurance - Max ₹1.5L)
              </label>
              <input
                type="number"
                min="0"
                max="150000"
                value={deductions80C}
                onChange={(e) => setDeductions80C(Math.min(150000, Math.max(0, Number(e.target.value))))}
                className="input-field text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Other Deductions (80D Health, HRA, Home Loan Interest)
              </label>
              <input
                type="number"
                min="0"
                value={otherDeductions}
                onChange={(e) => setOtherDeductions(Math.max(0, Number(e.target.value)))}
                className="input-field text-sm"
              />
            </div>
          </div>
        </div>

        {/* Comparison Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Recommendation Banner */}
          <div
            className={`p-5 rounded-xl border flex items-start gap-3 ${
              taxAnalysis.recommended === 'new'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-blue-50 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200'
            }`}
          >
            <CheckCircle className="w-6 h-6 flex-shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
            <div>
              <h3 className="font-bold text-base">
                {taxAnalysis.recommended === 'new' ? 'New Tax Regime is Better!' : 'Old Tax Regime is Better!'}
              </h3>
              <p className="text-sm mt-0.5">
                {taxAnalysis.difference === 0 ? (
                  'Both regimes result in the exact same tax liability.'
                ) : (
                  <>
                    You will save <strong>{formatCurrency(taxAnalysis.difference)}</strong> by opting for the{' '}
                    <strong>{taxAnalysis.recommended === 'new' ? 'New Tax Regime' : 'Old Tax Regime'}</strong>.
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Comparison Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* New Regime Card */}
            <div
              className={`rounded-xl border p-5 ${
                taxAnalysis.recommended === 'new'
                  ? 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20 ring-2 ring-emerald-500/20'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800'
              }`}
            >
              <div className="flex justify-between items-center mb-3">
                <span className="font-bold text-gray-900 dark:text-white">New Tax Regime</span>
                <span className="text-[11px] px-2 py-0.5 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded font-medium">
                  Default (FY 24-25)
                </span>
              </div>

              <div className="text-2xl font-extrabold text-gray-900 dark:text-white mb-4">
                {formatCurrency(taxAnalysis.totalNewTax)}
              </div>

              <div className="space-y-2 text-xs border-t border-gray-200 dark:border-gray-700 pt-3 text-gray-600 dark:text-gray-300">
                <div className="flex justify-between">
                  <span>Gross Income:</span>
                  <span>{formatCurrency(taxAnalysis.gross)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Standard Deduction:</span>
                  <span>- ₹75,000</span>
                </div>
                <div className="flex justify-between font-semibold text-gray-900 dark:text-white">
                  <span>Taxable Income:</span>
                  <span>{formatCurrency(taxAnalysis.newTaxable)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tax Amount:</span>
                  <span>{formatCurrency(taxAnalysis.newTax)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Cess (4%):</span>
                  <span>{formatCurrency(taxAnalysis.newCess)}</span>
                </div>
              </div>
            </div>

            {/* Old Regime Card */}
            <div
              className={`rounded-xl border p-5 ${
                taxAnalysis.recommended === 'old'
                  ? 'border-blue-500 bg-blue-50/20 dark:bg-blue-950/20 ring-2 ring-blue-500/20'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800'
              }`}
            >
              <div className="flex justify-between items-center mb-3">
                <span className="font-bold text-gray-900 dark:text-white">Old Tax Regime</span>
                <span className="text-[11px] px-2 py-0.5 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded font-medium">
                  With Deductions
                </span>
              </div>

              <div className="text-2xl font-extrabold text-gray-900 dark:text-white mb-4">
                {formatCurrency(taxAnalysis.totalOldTax)}
              </div>

              <div className="space-y-2 text-xs border-t border-gray-200 dark:border-gray-700 pt-3 text-gray-600 dark:text-gray-300">
                <div className="flex justify-between">
                  <span>Gross Income:</span>
                  <span>{formatCurrency(taxAnalysis.gross)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Standard Deduction:</span>
                  <span>- ₹50,000</span>
                </div>
                <div className="flex justify-between">
                  <span>80C &amp; Other Deductions:</span>
                  <span>- {formatCurrency(taxAnalysis.totalOldDeductions - 50000)}</span>
                </div>
                <div className="flex justify-between font-semibold text-gray-900 dark:text-white">
                  <span>Taxable Income:</span>
                  <span>{formatCurrency(taxAnalysis.oldTaxable)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tax Amount:</span>
                  <span>{formatCurrency(taxAnalysis.oldTax)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Cess (4%):</span>
                  <span>{formatCurrency(taxAnalysis.oldCess)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ToolGuard>
  );
}
