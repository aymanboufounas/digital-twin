import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck2,
  CalendarClock,
  Clock3,
  Factory,
  Gauge,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { byId } from '../config/sensors';
import { assessRisk } from '../data/risk';
import { demoProductionPlan, planMaintenance, repairClock, type RepairWindow } from '../data/maintenance';
import { currentProductionPlan } from '../data/telemetry';
import { feed, useFeed } from '../data/store';
import { DayDetails } from '../platform/DayDetails';
import { summarizeRepairDay } from '../platform/dayAnalytics';
import { assumptionStorageKey, estimateDayProfit, loadAssumptions, profitLabel, validAssumptions, type AssumptionSet, type ProfitAssumptions } from '../platform/profit';
import { riskLabel } from './riskText';
import './maintenance.css';

const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

function duration(minutes: number) {
  if (minutes > 0 && minutes < 1) return '<1 min';
  if (minutes >= 48 * 60) return number.format(minutes / (24 * 60)) + ' days';
  if (minutes >= 60) return number.format(minutes / 60) + ' h';
  return number.format(minutes) + ' min';
}

export function MaintenanceDashboard({ onBack, embedded = false }: { onBack: () => void; embedded?: boolean }) {
  const snapshot = useFeed();
  const risk = useMemo(() => assessRisk(snapshot), [snapshot]);
  const plan = useMemo(() => planMaintenance(snapshot, risk), [snapshot, risk]);
  const dates = repairClock(plan.timeZone);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  const { recommended, candidates, earliestFailure, unit, repairMinutes } = plan;
  const production = snapshot.source === 'simulation' ? demoProductionPlan(snapshot.now) : currentProductionPlan(snapshot);
  const productionUnit = production?.unit ?? '';
  const storedAssumptions = useMemo(() => loadAssumptions(productionUnit), [productionUnit]);
  const [applied, setApplied] = useState(() => new Map<string, AssumptionSet>());
  const assumptions = applied.get(productionUnit) ?? storedAssumptions;
  const dailyEstimates = useMemo(() => production ? candidates.map(window => {
    const output = summarizeRepairDay(production, window);
    return { window, output, profit: estimateDayProfit(output, assumptions.rates) };
  }) : [], [candidates, production, assumptions.rates]);
  const recommendedEstimate = recommended ? dailyEstimates.find(day => day.window.start === recommended.start) : undefined;
  function applyAssumptions(rates: ProfitAssumptions) {
    if (!productionUnit || !validAssumptions(rates)) return;
    let source: AssumptionSet['source'] = 'session';
    try {
      localStorage.setItem(assumptionStorageKey(productionUnit), JSON.stringify(rates));
      source = 'saved';
    } catch { /* The new rates still apply for this session. */ }
    setApplied(previous => new Map(previous).set(productionUnit, { rates, source }));
  }
  const nearDeadline = (w: RepairWindow) =>
    earliestFailure !== null && w.feasible && earliestFailure - w.end < 60000;
  const station = risk.driver ? byId[risk.driver.station] : null;
  const loss = (v: number) => number.format(v) + (unit ? ' ' + unit : '');
  const missingNames = plan.unmodeledStations.join(', ');
  const message = {
    inactive: [
      'No active maintenance alert',
      'A current Medium or High condition alert is needed to plan a repair.',
    ],
    'missing-forecast': [
      'Failure forecast needed',
      missingNames
        ? 'A matching time-to-failure estimate is missing for ' +
          missingNames +
          '. A repair date needs a deadline for each active station.'
        : 'A matching time-to-failure estimate is needed to compare repair windows.',
    ],
    'missing-production': [
      'Production forecast needed',
      'Supply a current production calendar and repair duration to compare the expected output loss.',
    ],
    'no-window': [
      'No repair window fits before the deadline',
      'Review the outage with the maintenance team now. The available production calendar contains no full repair window before the earliest predicted failure.',
    ],
    recommended: ['', ''],
  }[plan.status];

  return (
    <div className={'maintenance-dashboard' + (embedded ? ' sf-embedded-planner' : '')} data-plan-status={plan.status}>
      <header className="planner-bar">
        <div className="planner-bar-inner">
          <div className="planner-brand">
            <Factory size={20} />
            <strong>COSUMAR</strong>
            <span>Process water</span>
          </div>
          <button type="button" className="return-factory" onClick={onBack}>
            <ArrowLeft size={16} /> Back to factory
          </button>
        </div>
      </header>
      <div className="planner-content">
        <header className="planner-heading">
          <div>
            <h1 ref={heading} tabIndex={-1}>
              Maintenance planner
            </h1>
            <p>
              <b>P-101</b> Centrifugal pump
              {station && (
                <>
                  {' '}
                  <span> / </span> {station.id} · {station.name}
                </>
              )}
            </p>
          </div>
          <div className="planner-badges">
            <span>{snapshot.source === 'simulation' ? 'Simulation' : 'Live data'}</span>
            <span className="planner-severity" data-risk={risk.level}>
              {riskLabel[risk.level]} risk
            </span>
          </div>
        </header>

        <div className="planner-overview">
          <section
            className={'repair-recommendation' + (!recommended ? ' empty-recommendation' : '')}
            aria-label="Recommended repair window"
          >
            <h2>
              <CalendarCheck2 size={19} /> Recommended repair window
            </h2>
            {recommended ? (
              <>
                <time
                  className="repair-day"
                  data-recommended-start={recommended.start}
                  dateTime={new Date(recommended.start).toISOString()}
                >
                  {dates.day.format(recommended.start)}
                </time>
                <div className="repair-clock">
                  <Clock3 size={17} />
                  {dates.range(recommended, nearDeadline(recommended))}
                </div>
                <div className="repair-measures">
                  <div>
                    <span>Expected loss</span>
                    <strong data-expected-loss={recommended.expectedLoss}>
                      {loss(recommended.expectedLoss)}
                    </strong>
                  </div>
                  <div>
                    <span>Forecast load</span>
                    <strong data-yield-percent={recommended.yieldPercent}>
                      {number.format(recommended.yieldPercent)}%
                    </strong>
                  </div>
                  <div>
                    <span>Repair duration</span>
                    <strong data-repair-minutes={repairMinutes ?? undefined}>
                      {repairMinutes !== null ? duration(repairMinutes) : 'Unknown'}
                    </strong>
                  </div>
                  <div className="repair-profit">
                    <span>Estimated daily profit after repair</span>
                    <strong data-recommended-profit={recommendedEstimate?.profit ?? ''}>{profitLabel(recommendedEstimate?.profit ?? null)}</strong>
                    <span>{recommendedEstimate && !recommendedEstimate.output.fullCoverage ? 'Incomplete day forecast' : assumptions.source === 'example' ? 'Illustrative economic assumptions' : assumptions.rates ? 'Custom economic assumptions' : 'Economic assumptions required'}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <h3>{message[0]}</h3>
                <p>{message[1]}</p>
                {snapshot.source === 'simulation' && plan.status === 'inactive' && <button className="sf-button sf-planner-demo" onClick={() => feed.setScenario('Progressive bearing wear')}>Explore bearing-wear planning demo</button>}
                {repairMinutes !== null && (
                  <span className="empty-duration" data-repair-minutes={repairMinutes}>
                    <Wrench size={15} />
                    {duration(repairMinutes)} repair
                  </span>
                )}
              </>
            )}
          </section>

          <section className="deadline-panel" aria-label="Earliest predicted failure">
            <h2>
              <ShieldAlert size={18} />{' '}
              {plan.unmodeledStations.length && earliestFailure !== null
                ? 'Earliest available failure estimate'
                : 'Earliest predicted failure'}
            </h2>
            {earliestFailure !== null ? (
              <>
                <time
                  data-deadline={earliestFailure}
                  dateTime={new Date(earliestFailure).toISOString()}
                >
                  {dates.shortDay.format(earliestFailure)}{' '}
                  <b>
                    {dates.clock(earliestFailure, !!recommended && nearDeadline(recommended))}
                  </b>
                </time>
                <p>
                  {plan.limitingStation && <b>{plan.limitingStation} · </b>}
                  {plan.deadlineModel || 'Condition forecast'}
                </p>
                {recommended && (
                  <div className="repair-margin">
                    <Clock3 size={16} />
                    <span>
                      Repair finishes{' '}
                      <strong>{duration((earliestFailure - recommended.end) / 60000)}</strong>{' '}
                      before this estimate.
                    </span>
                  </div>
                )}
              </>
            ) : (
              <p className="no-deadline">A confirmed planning deadline is unavailable.</p>
            )}
          </section>
        </div>

        {candidates.length > 0 && production && <DayDetails plan={plan} production={production} now={snapshot.now} estimates={dailyEstimates} assumptions={assumptions} onApply={applyAssumptions} />}
        {candidates.length > 0 && (
          <section className="window-comparison" aria-labelledby="comparison-title">
            <header>
              <div>
                <h2 id="comparison-title">
                  <CalendarClock size={19} /> Compare repair days
                </h2>
                <p>
                  Lowest-loss window per displayed day. Repairs must finish before the earliest
                  failure estimate.
                </p>
              </div>
              <span className="calendar-zone">{plan.timeZone}</span>
            </header>
            <div className="windows-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Repair day</th>
                    <th scope="col">Time window</th>
                    <th scope="col">Forecast load</th>
                    <th scope="col">Expected loss</th>
                    <th scope="col">Availability</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((w) => {
                    const preferred = w.start === recommended?.start;
                    return (
                      <tr
                        key={w.start}
                        data-window-start={w.start}
                        data-window-end={w.end}
                        data-loss={w.expectedLoss}
                        data-yield={w.yieldPercent}
                        data-feasible={w.feasible}
                        className={preferred ? 'preferred' : ''}
                      >
                        <th scope="row">{dates.shortDay.format(w.start)}</th>
                        <td>{dates.range(w, nearDeadline(w))}</td>
                        <td>
                          <div className="yield-cell">
                            <span className="yield-track" aria-hidden="true">
                              <i
                                style={{ width: Math.max(0, Math.min(100, w.yieldPercent)) + '%' }}
                              />
                            </span>
                            {number.format(w.yieldPercent)}%
                          </div>
                        </td>
                        <td className="window-loss">{loss(w.expectedLoss)}</td>
                        <td>
                          <span
                            className={
                              'window-status ' + (preferred ? 'best' : w.feasible ? '' : 'late')
                            }
                          >
                            {preferred ? 'Recommended' : w.feasible ? 'Available' : 'Past deadline'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <footer className="planner-foot">
          <p>
            <Gauge size={16} />
            <span>
              Forecast load (rendement) is expected output as a share of rated capacity. Expected
              loss is the output forgone during the repair.
            </span>
          </p>
          <p>
            {plan.planName && <>{plan.planName} · </>}
            {plan.timeZone}
          </p>
        </footer>
      </div>
    </div>
  );
}
