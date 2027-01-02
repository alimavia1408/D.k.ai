import { useState, type KeyboardEvent } from 'react';
import { Calculator, Copy, Check, Delete } from 'lucide-react';
import {
  INITIAL_CALC_STATE,
  pressCalcKey,
  type CalcKey,
  type CalculatorState,
} from '../utils/billing';

interface PosCalculatorProps {
  /** Ref handle / optional callback when focusing calculator directly */
  id?: string;
}

const KEY_BUTTONS: { label: string; key: CalcKey; variant?: 'default' | 'op' | 'clear' | 'equals' }[] = [
  { label: 'C', key: 'C', variant: 'clear' },
  { label: '%', key: '%', variant: 'op' },
  { label: '⌫', key: 'BACK', variant: 'op' },
  { label: '÷', key: '/', variant: 'op' },
  { label: '7', key: '7' },
  { label: '8', key: '8' },
  { label: '9', key: '9' },
  { label: '×', key: '*', variant: 'op' },
  { label: '4', key: '4' },
  { label: '5', key: '5' },
  { label: '6', key: '6' },
  { label: '−', key: '-', variant: 'op' },
  { label: '1', key: '1' },
  { label: '2', key: '2' },
  { label: '3', key: '3' },
  { label: '+', key: '+', variant: 'op' },
  { label: '0', key: '0' },
  { label: '.', key: '.' },
  { label: '=', key: '=', variant: 'equals' },
];

/**
 * Built-in independent register calculator.
 * Isolates all click and keyboard events so it never modifies cart quantities or prices.
 */
export function PosCalculator({ id = 'pos-calculator-panel' }: PosCalculatorProps) {
  const [state, setState] = useState<CalculatorState>(INITIAL_CALC_STATE);
  const [copied, setCopied] = useState(false);

  const handlePress = (key: CalcKey) => {
    setState((prev) => pressCalcKey(prev, key));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const k = e.key;
    if (k >= '0' && k <= '9') {
      e.preventDefault();
      e.stopPropagation();
      handlePress(k as CalcKey);
    } else if (k === '.' || k === '+' || k === '-' || k === '*' || k === '/' || k === '%') {
      e.preventDefault();
      e.stopPropagation();
      handlePress(k as CalcKey);
    } else if (k === 'Enter' || k === '=') {
      e.preventDefault();
      e.stopPropagation();
      handlePress('=');
    } else if (k === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      handlePress('BACK');
    } else if (k === 'Escape' || k.toLowerCase() === 'c') {
      e.preventDefault();
      e.stopPropagation();
      handlePress('C');
    }
  };

  const copyResult = async () => {
    if (state.error) return;
    try {
      await navigator.clipboard.writeText(state.display);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div
      id={id}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onClick={(e) => e.stopPropagation()}
      aria-label="Billing counter calculator"
      className="arctic-card rounded-2xl p-4 space-y-3 focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB] transition-shadow"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] dark:bg-blue-500/15 border border-[#DBEAFE] dark:border-blue-500/30 flex items-center justify-center text-[#2563EB] dark:text-blue-400">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold text-[#0F172A] dark:text-slate-100 leading-tight">
              Counter Calculator
            </h3>
            <p className="text-[11px] text-[#64748B] dark:text-slate-400">Independent from cart totals</p>
          </div>
        </div>
        <button
          type="button"
          onClick={copyResult}
          disabled={state.error}
          className="arctic-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg disabled:opacity-40"
          title="Copy calculator value"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {/* Display */}
      <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-slate-700/80 px-3.5 py-2.5 text-right select-all">
        <p className="text-[11px] font-mono text-[#64748B] dark:text-slate-400 h-4 truncate">
          {state.expression || '\u00A0'}
        </p>
        <p
          data-testid="calc-display"
          className={`font-mono font-bold tabular-nums truncate ${
            state.error ? 'text-sm text-rose-700 dark:text-rose-300' : 'text-2xl text-[#0F172A] dark:text-slate-100'
          }`}
        >
          {state.display}
        </p>
      </div>

      {/* Keypad */}
      <div className="grid grid-cols-4 gap-1.5">
        {KEY_BUTTONS.map((btn) => {
          const isEquals = btn.variant === 'equals';
          const isOp = btn.variant === 'op';
          const isClear = btn.variant === 'clear';
          return (
            <button
              key={btn.key}
              type="button"
              onClick={() => handlePress(btn.key)}
              aria-label={
                btn.key === 'BACK'
                  ? 'Backspace'
                  : btn.key === 'C'
                    ? 'Clear calculator'
                    : btn.key === '='
                      ? 'Equals'
                      : btn.label
              }
              className={`h-10 rounded-xl font-mono text-sm font-semibold transition-all active:scale-[0.97] ${
                isEquals
                  ? 'col-span-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-sm'
                  : isClear
                    ? 'bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300'
                    : isOp
                      ? 'bg-[#EFF6FF] dark:bg-blue-500/15 hover:bg-[#DBEAFE] border border-[#BFDBFE] dark:border-blue-500/35 text-[#1D4ED8] dark:text-blue-400'
                      : 'bg-[#FFFFFF] dark:bg-[#111827] hover:bg-[#F8FAFC] dark:hover:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700/80 text-[#0F172A] dark:text-slate-100'
              }`}
            >
              {btn.key === 'BACK' ? <Delete className="w-4 h-4 mx-auto" /> : btn.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
