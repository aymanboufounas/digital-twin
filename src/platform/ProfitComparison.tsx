import { useState, type FormEvent } from 'react';
import { repairClock } from '../data/maintenance';
import { assumptionFields, profitLabel, validAssumptions, type AssumptionSet, type ProfitAssumptions, type RepairDayEstimate } from './profit';
import './profit.css';

const fieldLabels: Record<keyof ProfitAssumptions, string> = {
  sellingPrice: 'Selling price', variableCost: 'Variable cost',
  dailyFixedCost: 'Daily fixed cost', repairCost: 'Repair cost',
};

function ProfitInputs({ unit, assumptions, onApply }: {
  unit: string; assumptions: AssumptionSet; onApply: (rates: ProfitAssumptions) => void;
}) {
  const [draft, setDraft] = useState(() => Object.fromEntries(
    assumptionFields.map(key => [key, assumptions.rates ? String(assumptions.rates[key]) : '']),
  ));
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState(false);
  const units = { sellingPrice: 'MAD/' + unit, variableCost: 'MAD/' + unit, dailyFixedCost: 'MAD/day', repairCost: 'MAD/repair' };
  function apply(event: FormEvent) {
    event.preventDefault();
    const rates = Object.fromEntries(assumptionFields.map(key => [key, draft[key].trim() ? Number(draft[key]) : NaN]));
    if (!validAssumptions(rates)) {
      setError('Enter a finite, nonnegative amount in every field.');
      return;
    }
    setError('');
    setUpdated(true);
    onApply(rates);
  }
  const source = {
    example: 'Illustrative prices and costs', saved: 'Custom inputs saved on this device',
    session: 'Custom inputs for this session', missing: 'Unit prices and costs required',
  }[assumptions.source];
  return <form className="sf-profit-inputs" onSubmit={apply}>
    <h4>Economic assumptions</h4>
    <p>{source}</p>
    <div className="sf-economic-fields">{assumptionFields.map(key =>
      <label key={key}>{fieldLabels[key]} <span>({units[key]})</span>
        <input type="number" required min="0" step="any" inputMode="decimal" value={draft[key]}
          onChange={event => { setDraft(prev => ({ ...prev, [key]: event.target.value })); setUpdated(false); setError(''); }} />
      </label>,
    )}</div>
    <div className="sf-profit-submit"><button className="sf-button" type="submit">Apply assumptions</button>
      <span role="status">{error || (updated ? 'Estimates updated.' : '')}</span>
    </div>
  </form>;
}

interface ComparisonProps {
  days: RepairDayEstimate[];
  selectedDate: string;
  recommendedDate?: string;
  timeZone: string;
  unit: string;
  assumptions: AssumptionSet;
  onApply: (rates: ProfitAssumptions) => void;
  onSelect: (date: string) => void;
}

export function ProfitComparison({ days, selectedDate, recommendedDate, timeZone, unit, assumptions, onApply, onSelect }: ComparisonProps) {
  const dates = repairClock(timeZone);
  const values = days.flatMap(day => day.profit === null ? [] : [day.profit]);
  const magnitude = Math.max(1, ...values.map(Math.abs));
  const min = Math.min(0, ...values) / magnitude;
  const max = Math.max(0, ...values) / magnitude;
  const scale = 100 / (max - min || 1);
  const zero = -min * scale;
  const costs = assumptions.rates;
  return <section className="sf-panel sf-profit-panel" aria-label="Maintenance profit estimates">
    <header className="sf-panel-heading"><div><h3>Estimated daily profit</h3>
      <p>Each day assumes its own repair window and sale of all retained production. Values are in Moroccan dirhams.</p>
    </div></header>
    <div className="sf-profit-columns">
      <div className="sf-profit-chart" role="group" aria-label="Estimated daily profit by repair day">
        {days.map(({ window, output, profit }) => {
          const width = profit === null ? 0 : Math.abs(profit / magnitude) * scale;
          const label = window.date === recommendedDate ? 'Recommended repair day' : window.feasible ? 'Before deadline' : 'Past deadline';
          return <button key={window.date} type="button" data-profit-date={window.date} data-estimated-profit={profit ?? ''}
            aria-pressed={selectedDate === window.date} onClick={() => onSelect(window.date)} className="sf-profit-row">
            <span>{dates.shortDay.format(window.start)}<small>{label}</small></span>
            <span className="sf-profit-track" aria-hidden="true"><i className="sf-profit-zero" style={{ left: zero + '%' }} />
              <i className={'sf-profit-bar' + (profit !== null && profit < 0 ? ' negative' : '')}
                style={{ left: (profit !== null && profit < 0 ? zero - width : zero) + '%', width: width + '%' }} />
            </span>
            <span className="sf-profit-number">{profitLabel(profit)}
              {profit === null && <small>{!output.fullCoverage ? 'Partial forecast' : costs ? 'Out of range' : 'Inputs needed'}</small>}
            </span>
          </button>;
        })}
      </div>
      <ProfitInputs key={unit} unit={unit} assumptions={assumptions} onApply={onApply} />
    </div>
    <div className="sf-profit-method">
      <p>Retained output × (selling price − variable cost) − daily fixed cost − repair cost.</p>
      <p>The repair cost is charged on the start day. A full local day of forecast coverage is required.</p>
      <p className="sf-profit-print">{costs ? 'Applied assumptions · Selling price ' + profitLabel(costs.sellingPrice) + '/' + unit + ' · Variable cost ' + profitLabel(costs.variableCost) + '/' + unit + ' · Fixed ' + profitLabel(costs.dailyFixedCost) + '/day · Repair ' + profitLabel(costs.repairCost) + ' · ' + (assumptions.source === 'example' ? 'Illustrative inputs' : 'Custom inputs') : 'Economic assumptions unavailable for ' + unit + '.'}</p>
    </div>
  </section>;
}
