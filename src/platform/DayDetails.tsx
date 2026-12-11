import { useState } from 'react';
import { CalendarCheck2, Download, Printer, Clock3 } from 'lucide-react';
import { repairClock, type MaintenancePlan } from '../data/maintenance';
import type { ProductionPlan } from '../data/telemetry';
import { analyzeRepairDay } from './dayAnalytics';
import { BarChart, TimeChart, exportCsv } from './Charts';
import { valueText } from './factory';
import { ProfitComparison } from './ProfitComparison';
import { profitLabel, type AssumptionSet, type ProfitAssumptions, type RepairDayEstimate } from './profit';

export function DayDetails({ plan, production, now, estimates, assumptions, onApply }: {
  plan: MaintenancePlan; production: ProductionPlan; now: number;
  estimates: RepairDayEstimate[]; assumptions: AssumptionSet; onApply: (rates: ProfitAssumptions) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const dates = repairClock(plan.timeZone);
  const selected = plan.candidates.find((w) => w.date === chosen) ?? plan.recommended ?? plan.candidates[0];
  if (!selected) return null;
  const day = analyzeRepairDay(production, selected);
  const unit = production.unit;
  const n = (v: number) => valueText(v);
  const recommended = selected.start === plan.recommended?.start;
  const selectedProfit = estimates.find(item => item.window.date === selected.date)?.profit ?? null;
  const rates = assumptions.rates;
  const save = () => exportCsv('P-101-maintenance-days.csv', [
    ['Plant timezone', 'Day', 'Start UTC', 'Finish UTC', 'Repair minutes', 'Window loss (' + unit + ')', 'Window capacity (%)', 'Before deadline', 'Covered day production (' + unit + ')', 'Retained day production (' + unit + ')', 'Coverage hours', 'Deadline margin hours', 'Recommended', 'Full day coverage', 'Selling price (MAD/' + unit + ')', 'Variable cost (MAD/' + unit + ')', 'Daily fixed cost (MAD)', 'Repair cost (MAD)', 'Economic inputs', 'Estimated daily profit (MAD)'],
    ...estimates.map(({ window: w, output: d, profit }) => [
      plan.timeZone, w.date, new Date(w.start).toISOString(), new Date(w.end).toISOString(),
      production.repairMinutes, w.expectedLoss, w.yieldPercent, w.feasible ? 'Yes' : 'No',
      d.output, d.retainedOutput, d.coverageHours, plan.earliestFailure === null ? null : (plan.earliestFailure - w.end) / 3600000,
      w.start === plan.recommended?.start ? 'Yes' : 'No', d.fullCoverage ? 'Yes' : 'No',
      rates?.sellingPrice ?? null, rates?.variableCost ?? null, rates?.dailyFixedCost ?? null, rates?.repairCost ?? null,
      assumptions.source === 'example' ? 'Illustrative' : rates ? 'Custom' : 'Missing', profit,
    ]),
  ]);
  return <section className="sf-daily-analysis" aria-label="Daily maintenance analysis">
    <header className="sf-section-head"><div><span className="sf-eyebrow">PRODUCTION & MAINTENANCE</span><h2>Find the right day to intervene</h2><p>Compare every day, then inspect the production forecast behind its repair window.</p></div><div className="sf-button-row"><button className="sf-button" onClick={save}><Download size={16} /> Export days</button><button className="sf-button" onClick={() => window.print()}><Printer size={16} /> Print report</button></div></header>
    <div className="sf-planning-columns">
      <div className="sf-panel"><header className="sf-panel-heading"><h3>Output lost during repair</h3><span>{unit} · lower is better</span></header>
        <BarChart title="Expected output loss for each repair day" unit={unit} selected={selected.date} onSelect={setChosen} items={plan.candidates.map((w) => ({ id: w.date, label: dates.shortDay.format(w.start), value: w.expectedLoss, color: !w.feasible ? 'var(--sf-muted)' : w.start === plan.recommended?.start ? 'var(--sf-cyan)' : 'var(--sf-blue)', sublabel: w.start === plan.recommended?.start ? 'Best available day' : w.feasible ? 'Before deadline' : 'Past deadline' }))} />
      </div>
      <div className="sf-day-summary sf-panel"><span className="sf-eyebrow">SELECTED DAY</span><h3>{dates.day.format(selected.start)}</h3><span className={'sf-status ' + (recommended ? 'healthy' : selected.feasible ? 'standby' : 'critical')}><CalendarCheck2 size={14} />{recommended ? 'Recommended' : selected.feasible ? 'Available window' : 'Past failure deadline'}</span><div className="sf-day-window"><Clock3 size={18} /><strong>{dates.range(selected)}</strong><small>{production.repairMinutes} min repair · {plan.timeZone}</small></div><div className="sf-selected-profit"><span>Estimated daily profit</span><strong data-selected-profit={selectedProfit ?? ''}>{profitLabel(selectedProfit)}</strong><small>{!day.fullCoverage ? 'Incomplete day forecast' : !rates ? 'Enter unit prices and costs' : 'After production and repair costs'}</small></div><p>{recommended ? 'This complete repair window has the lowest expected production loss before the earliest failure bound.' : selected.feasible ? 'This repair fits before the current deadline. Compare its output loss with the recommended day.' : 'This repair would finish after the earliest failure estimate.'}</p></div>
    </div>
    <div className="sf-day-picker" aria-label="Choose a repair day">{plan.candidates.map((w) => <button key={w.date} onClick={() => setChosen(w.date)} aria-pressed={selected.date === w.date} className={(selected.date === w.date ? 'selected ' : '') + (w.start === plan.recommended?.start ? 'best' : '')}><span>{dates.shortDay.format(w.start)}</span><strong>{n(w.expectedLoss)} <small>{unit} lost</small></strong><small>{w.start === plan.recommended?.start ? 'Recommended' : w.feasible ? n(w.yieldPercent) + '% load' : 'Past deadline'}</small></button>)}</div>
    <ProfitComparison days={estimates} selectedDate={selected.date} recommendedDate={plan.recommended?.date} timeZone={plan.timeZone} unit={unit} assumptions={assumptions} onApply={onApply} onSelect={setChosen} />
    <div className="sf-panel sf-day-profile"><header className="sf-panel-heading"><div><h3>Production profile · {dates.shortDay.format(selected.start)}</h3><p>Expected hourly output. The shaded area is the proposed repair.</p></div><span>{unit}/h</span></header><TimeChart title={'Hourly production forecast for ' + selected.date} unit={unit + '/h'} series={[{ name: 'Forecast output', color: 'var(--sf-blue)', points: day.profile }]} band={{ start: selected.start, end: selected.end, label: 'Repair' }} />
      <div className="sf-detailed-metrics">
        {[
          ['Covered-day production', n(day.output) + ' ' + unit, 'Forecast volume over known periods'],
          ['Retained day production', n(day.retainedOutput) + ' ' + unit, 'After the repair’s loss within this day'],
          ['Full repair-window loss', n(selected.expectedLoss) + ' ' + unit, 'Includes the next day if the repair crosses midnight'],
          ['Average day load', day.averageLoad === null ? 'N/A' : n(day.averageLoad) + '%', 'Over covered production hours'],
          ['Repair-window load', n(selected.yieldPercent) + '%', 'Mean output / rated hourly output'],
          ['Peak planned output', n(day.peakRate) + ' ' + unit + '/h', 'Highest covered production period'],
          ['Calendar coverage', n(day.coverageHours) + ' / ' + n(day.dayHours) + ' h', 'Uncovered hours are unknown, never zero'],
          ['Margin before failure', plan.earliestFailure === null ? 'Unavailable' : n((plan.earliestFailure - selected.end) / 3600000) + ' h', 'Negative means repair finishes after the bound'],
        ].map(([label, value, note]) => <div key={label}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>)}
      </div>
    </div>
    <div className="sf-panel sf-shift-panel"><header className="sf-panel-heading"><div><h3>Production periods for this day</h3><p>Rated capacity {n(production.ratedOutputPerHour)} {unit}/h · repair starts in {n(Math.max(0, (selected.start - now) / 3600000))} hours.</p></div></header><div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>Plant time</th><th>Duration</th><th>Planned output</th><th>Capacity</th><th>Forecast volume</th><th>Repair overlap</th></tr></thead><tbody>{day.periods.map((p) => <tr key={p.start}><td>{dates.clock(p.start)}–{dates.clock(p.end)}</td><td>{n((p.end - p.start) / 3600000)} h</td><td>{n(p.rate)} {unit}/h</td><td>{n(p.rate / production.ratedOutputPerHour * 100)}%</td><td>{n(p.rate * (p.end - p.start) / 3600000)} {unit}</td><td>{n(Math.max(0, Math.min(p.end, selected.end) - Math.max(p.start, selected.start)) / 60000)} min</td></tr>)}</tbody></table></div></div>
  </section>;
}
