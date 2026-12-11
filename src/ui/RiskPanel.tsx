import {
  CalendarDays,
  Boxes,
  Clock3,
  Play,
  ShieldCheck,
  ShieldAlert,
  CircleHelp,
} from 'lucide-react';
import { byId, format, metrics, type Mode } from '../config/sensors';
import { assessRisk } from '../data/risk';
import { feed, useFeed } from '../data/store';
import { operating } from '../data/telemetry';
import { forecastText, riskLabel } from './riskText';

export function RiskPanel({
  mode,
  onExplode,
  onPlan,
}: {
  mode: Mode;
  onExplode?: () => void;
  onPlan: () => void;
}) {
  const snapshot = useFeed();
  const { level, driver, forecast, forecastModel } = assessRisk(snapshot);
  const alert = level === 'medium' || level === 'high';
  const SeverityIcon = alert ? ShieldAlert : level === 'low' ? ShieldCheck : CircleHelp;
  const simulation = snapshot.source === 'simulation';
  const canSimulate =
    simulation && feed.scenario === 'Nominal load' && operating(snapshot) === 'Running';

  return (
    <section className="risk-panel" aria-label="Failure risk" data-risk={level}>
      <div className="risk-heading">
        <h2>Failure risk</h2>
        <span className="risk-level" aria-live="polite">
          <SeverityIcon size={15} />
          {riskLabel[level]}
        </span>
      </div>
      <div className="risk-scale" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      {alert && driver ? (
        <div className="risk-driver" data-risk-station={driver.station}>
          <div className="risk-location">
            <b>{driver.station}</b> {byId[driver.station].name}
          </div>
          <div className="risk-reading">
            {metrics[driver.metric].name}
            <strong>
              {format(driver.metric, driver.value)} {metrics[driver.metric].unit}
            </strong>
          </div>
        </div>
      ) : (
        <p className="risk-note">
          {level === 'unknown'
            ? 'Awaiting fresh condition readings.'
            : 'Monitored readings are within limits.'}
        </p>
      )}
      {level === 'high' && (
        <div className="risk-forecast" data-risk-forecast="">
          <Clock3 size={17} aria-hidden="true" />
          <div>
            <span>
              {simulation && forecast
                ? 'Simulated time to failure limit'
                : 'Estimated time to failure'}
            </span>
            <strong>{forecastText(forecast, snapshot.source)}</strong>
            {forecastModel && <small>Model · {forecastModel}</small>}
            {!forecast && (
              <small>
                {simulation ? 'No active wear forecast.' : 'No model estimate for this reading.'}
              </small>
            )}
          </div>
        </div>
      )}
      {alert && (
        <button type="button" className="risk-action" data-open-planner="" onClick={onPlan}>
          <CalendarDays size={15} /> Plan maintenance
        </button>
      )}
      {alert && mode !== 'Exploded' && onExplode && (
        <button className="risk-action risk-inspect" onClick={onExplode}>
          <Boxes size={15} /> Inspect in exploded view
        </button>
      )}
      {canSimulate && level === 'low' && (
        <button
          className="simulate-action"
          onClick={() => feed.setScenario('Progressive bearing wear')}
        >
          <Play size={12} /> Simulate bearing wear
        </button>
      )}
    </section>
  );
}
