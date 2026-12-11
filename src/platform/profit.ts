import type { summarizeRepairDay } from './dayAnalytics';
import type { RepairWindow } from '../data/maintenance';

export interface ProfitAssumptions {
  sellingPrice: number;
  variableCost: number;
  dailyFixedCost: number;
  repairCost: number;
}

export const assumptionFields = ['sellingPrice', 'variableCost', 'dailyFixedCost', 'repairCost'] as const;
export const exampleTonneAssumptions: ProfitAssumptions = {
  sellingPrice: 1200, variableCost: 750, dailyFixedCost: 55000, repairCost: 12000,
};

export interface AssumptionSet {
  rates: ProfitAssumptions | null;
  source: 'example' | 'saved' | 'session' | 'missing';
}

type DayOutput = ReturnType<typeof summarizeRepairDay>;
export type RepairDayEstimate = { window: RepairWindow; output: DayOutput; profit: number | null };

export function validAssumptions(value: unknown): value is ProfitAssumptions {
  if (!value || typeof value !== 'object') return false;
  const fields = value as Record<string, unknown>;
  return assumptionFields.every(key => typeof fields[key] === 'number' && Number.isFinite(fields[key]) && fields[key] >= 0);
}

// All retained output is assumed sold. The full intervention charge falls on its start day.
export function estimateDayProfit(output: Pick<DayOutput, 'retainedOutput' | 'fullCoverage'>, rates: ProfitAssumptions | null) {
  if (!output.fullCoverage || !validAssumptions(rates)) return null;
  const profit = output.retainedOutput * (rates.sellingPrice - rates.variableCost) - rates.dailyFixedCost - rates.repairCost;
  return Number.isFinite(profit) ? Number(profit.toFixed(2)) : null;
}

export function assumptionStorageKey(unit: string) {
  return 'smartfactory:profit-assumptions:v1:' + unit;
}

export function loadAssumptions(unit: string): AssumptionSet {
  try {
    const stored = localStorage.getItem(assumptionStorageKey(unit));
    if (stored) {
      const rates: unknown = JSON.parse(stored);
      if (validAssumptions(rates)) return { rates, source: 'saved' };
    }
  } catch {
    // Browser-local storage can be unavailable in private or restricted sessions.
  }
  return ['t', 'tonne', 'tonnes'].includes(unit.trim().toLowerCase())
    ? { rates: exampleTonneAssumptions, source: 'example' }
    : { rates: null, source: 'missing' };
}

const formatMAD = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
export const profitLabel = (amount: number | null) => amount === null ? 'N/A' : formatMAD.format(amount) + ' MAD';
