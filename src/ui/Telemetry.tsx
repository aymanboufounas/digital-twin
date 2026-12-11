import { Activity, Gauge, Zap, Waves, ArrowUpFromLine, Radio } from 'lucide-react';
import { feed, trends, useFeed, type TracePoint } from '../data/store';
import { read } from '../data/telemetry';
import { format, metrics } from '../config/sensors';
export function Spark({ points }: { points: TracePoint[] }) {
  const finite = points.flatMap((p) => (p.value === undefined ? [] : [p.value]));
  if (finite.length < 2)
    return (
      <svg className="sparkline" viewBox="0 0 100 32" aria-hidden="true">
        <path d="M0 23 H100" stroke="currentColor" fill="none" strokeDasharray="2 4" />
      </svg>
    );
  const lo = Math.min(...finite),
    hi = Math.max(...finite),
    span = Math.max(hi - lo, Math.abs(hi) * 0.0006, 0.0001);
  let active = false;
  const path = points
    .map((p, i) => {
      if (p.value === undefined) {
        active = false;
        return '';
      }
      const x = (100 * i) / Math.max(1, points.length - 1),
        y = 27 - 22 * ((p.value - lo) / span);
      const cmd = active ? 'L' : 'M';
      active = true;
      return cmd + x.toFixed(1) + ' ' + y.toFixed(1);
    })
    .join(' ');
  return (
    <svg className="sparkline" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
const icons = [Gauge, Zap, ArrowUpFromLine, Waves, Activity];
export function Telemetry() {
  const s = useFeed();
  return (
    <section className="telemetry" aria-label="Operating measurements">
      <div className="telemetry-head">
        <div>
          <Activity size={16} />
          <h2>Operating measurements</h2>
        </div>
        <span>
          <Radio size={13} /> 60 s history
        </span>
      </div>
      <div className="metric-grid">
        {trends.slice(0, 5).map(([id, k], i) => {
          const Icon = icons[i],
            v = read(s, id, k);
          return (
            <article className="metric" key={k}>
              <header>
                <Icon size={14} />
                {metrics[k].name}
              </header>
              <div className="metric-lower">
                <p data-value={k}>
                  {format(k, v)} {v !== undefined && <small>{metrics[k].unit}</small>}
                </p>
                <Spark points={feed.trace(id, k)} />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
