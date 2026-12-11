import { useEffect, useId, useRef, useState } from 'react';
import type { TracePoint } from '../data/store';

export type ChartSeries = { name: string; color: string; points: TracePoint[] };
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' });
const clockWithSeconds = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const compact = (v: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0, notation: Math.abs(v) > 9999 ? 'compact' : 'standard' }).format(v);

export function TimeChart({ title, series, unit, threshold, band, height = 214 }: {
  title: string; series: ChartSeries[]; unit: string; threshold?: number;
  band?: { start: number; end: number; label: string }; height?: number;
}) {
  const id = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(720);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 200) setWidth(entry.contentRect.width); });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  const points = series.flatMap((s) => s.points);
  const values = points.flatMap((p) => p.value === undefined || !Number.isFinite(p.value) ? [] : [p.value]);
  if (!values.length) return <div ref={container} className="sf-chart-empty">Awaiting measurements for {title.toLowerCase()}.</div>;
  const first = Math.min(...points.map((p) => p.time));
  const last = Math.max(...points.map((p) => p.time), first + 1000);
  const hi = Math.max(...values, threshold ?? 0, 0.01) * 1.13;
  const lo = Math.min(0, ...values);
  const left = 44, right = width - 14, top = 14, bottom = height - 32;
  const tickCount = right - left < 320 ? 3 : 5;
  const timeTicks = Array.from({ length: tickCount }, (_, i) => i / (tickCount - 1));
  const axisClock = (last - first) / (tickCount - 1) < 60000 ? clockWithSeconds : clock;
  const cursorClock = last - first <= 900000 ? clockWithSeconds : clock;
  const x = (t: number) => left + (t - first) / (last - first) * (right - left);
  const y = (v: number) => bottom - (v - lo) / (hi - lo) * (bottom - top);
  const selectedTime = hover === null ? null : first + (last - first) * hover;
  const nearest = (s: ChartSeries) => selectedTime === null ? s.points.at(-1) : s.points.reduce<typeof s.points[number] | undefined>((a, b) => !a || Math.abs(b.time - selectedTime) < Math.abs(a.time - selectedTime) ? b : a, undefined);
  const path = (pts: TracePoint[]) => {
    let pen = false;
    return pts.map((p) => {
      if (p.value === undefined || !Number.isFinite(p.value)) { pen = false; return ''; }
      const command = pen ? 'L' : 'M'; pen = true;
      return command + x(p.time).toFixed(2) + ',' + y(p.value).toFixed(2);
    }).join(' ');
  };
  return <div ref={container} className="sf-time-chart">
    <div className="sf-chart-readout" aria-live="off">
      {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}<b>{nearest(s)?.value === undefined ? 'N/A' : compact(nearest(s)!.value!) + ' ' + unit}</b></span>)}
      {selectedTime !== null && <time>{cursorClock.format(selectedTime)}</time>}
    </div>
    <svg viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label={title + '. ' + unit + '. Use left and right keys to inspect the chart.'} tabIndex={0}
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(1, ((e.clientX - r.left) / r.width * width - left) / (right - left)))); }}
      onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setHover(Math.max(0, Math.min(1, (hover ?? 1) + (e.key === 'ArrowLeft' ? -.025 : .025)))); } }}>
      <title>{title}</title>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={series[0]?.color} stopOpacity=".28" /><stop offset="100%" stopColor={series[0]?.color} stopOpacity="0" /></linearGradient></defs>
      {[0, .25, .5, .75, 1].map((t) => <g key={t}><line x1={left} x2={right} y1={y(lo + (hi - lo) * t)} y2={y(lo + (hi - lo) * t)} stroke="var(--sf-line)" strokeDasharray="3 5" /><text x={left - 10} y={y(lo + (hi - lo) * t) + 4} textAnchor="end">{compact(lo + (hi - lo) * t)}</text></g>)}
      {band && band.end > first && band.start < last && <g><rect x={x(Math.max(first, band.start))} y={top} width={Math.max(1, x(Math.min(last, band.end)) - x(Math.max(first, band.start)))} height={bottom - top} fill="var(--sf-amber)" opacity=".16" /><text x={Math.min(right - 65, x(Math.max(first, band.start)) + 5)} y={top + 12} className="sf-band-label">{band.label}</text></g>}
      {series.map((s, index) => <g key={s.name}>{!index && s.points.every((p) => p.value !== undefined) && <path d={path(s.points) + ' L' + x(last) + ',' + bottom + ' L' + x(first) + ',' + bottom + ' Z'} fill={'url(#' + id + ')'} />}<path d={path(s.points)} fill="none" stroke={s.color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></g>)}
      {threshold !== undefined && <g><line x1={left} x2={right} y1={y(threshold)} y2={y(threshold)} stroke="var(--sf-red)" strokeDasharray="5 4" /><text x={right - 3} y={y(threshold) - 7} textAnchor="end" className="sf-limit-label">Alert limit {threshold} {unit}</text></g>}
      {timeTicks.map((t) => <text key={t} x={x(first + (last - first) * t)} y={height - 8} textAnchor={t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}>{axisClock.format(first + (last - first) * t)}</text>)}
      {hover !== null && <g><line x1={x(selectedTime!)} x2={x(selectedTime!)} y1={top} y2={bottom} stroke="var(--sf-secondary)" strokeDasharray="3 3" />{series.map((s) => { const p = nearest(s); return p?.value !== undefined && <circle key={s.name} cx={x(p.time)} cy={y(p.value)} r="4" fill={s.color} stroke="var(--sf-panel)" strokeWidth="2" />; })}</g>}
    </svg>
  </div>;
}

export function BarChart({ items, unit, title, selected, onSelect }: {
  items: { id: string; label: string; value: number | undefined; color?: string; sublabel?: string }[];
  unit: string; title: string; selected?: string; onSelect?: (id: string) => void;
}) {
  const max = Math.max(...items.flatMap((i) => i.value === undefined ? [] : [i.value]), 1);
  return <div className="sf-bar-chart" role="group" aria-label={title}>
    {items.map((item) => {
      const content = <><span className="sf-bar-label">{item.label}<small>{item.sublabel}</small></span><span className="sf-bar-track"><i style={{ width: Math.max(item.value ? 1 : 0, (item.value ?? 0) / max * 100) + '%', background: item.color || 'var(--sf-blue)' }} /></span><b>{item.value === undefined ? 'N/A' : compact(item.value)} <small>{item.value === undefined ? '' : unit}</small></b></>;
      return onSelect ? <button type="button" key={item.id} className={'sf-bar-row' + (selected === item.id ? ' selected' : '')} aria-pressed={selected === item.id} onClick={() => onSelect(item.id)}>{content}</button> : <div key={item.id} className="sf-bar-row">{content}</div>;
    })}
  </div>;
}

export function exportCsv(name: string, rows: (string | number | null)[][]) {
  const body = rows.map((r) => r.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
