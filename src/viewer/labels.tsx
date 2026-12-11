import { useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { X, Activity, ChevronRight } from 'lucide-react';
import {
  byId,
  shown,
  colors,
  metrics,
  format,
  partNames,
  stations,
  type SensorId,
  type Category,
  type Mode,
  type Key,
} from '../config/sensors';
import { useFeed } from '../data/store';
import { assessRisk } from '../data/risk';
import { internalLocation } from '../config/inspectionLocations';
import { riskLabel } from '../ui/riskText';
import { read, stationStatus } from '../data/telemetry';
import type { Selection } from './state';
import type { Assembly } from '../model/assembly';
export function primaryFor(id: SensorId, filter: Category): Key {
  const s = byId[id];
  return filter === 'Temperature'
    ? (s.keys.find((k) => k.toLowerCase().includes('temperature')) ?? s.primary)
    : s.primary;
}
export function SensorOverlay({
  mode,
  root,
  filter,
  selection,
  onSelect,
  onClose,
}: {
  root: RefObject<HTMLDivElement | null>;
  filter: Category;
  mode: Mode;
  selection: Selection;
  onSelect: (id: SensorId) => void;
  onClose: () => void;
}) {
  const snap = useFeed();
  const risk = assessRisk(snap);
  const fault =
    mode === 'Exploded' && (risk.level === 'medium' || risk.level === 'high') ? risk.driver : null;
  const visible = shown(filter);
  if (fault && !visible.some((s) => s.id === fault.station)) visible.push(byId[fault.station]);
  if (selection) {
    for (const station of stations) {
      if (
        (station.id === selection.id || station.part === selection.part) &&
        !visible.some((s) => s.id === station.id)
      )
        visible.push(station);
    }
  }
  return (
    <div ref={root} className="sensor-overlay" aria-label="Machine sensor labels">
      <svg aria-hidden="true" className="leaders">
        {visible.map((s) => (
          <g
            key={s.id}
            data-link={s.id}
            data-fault-link={fault?.station === s.id ? s.id : undefined}
          >
            <path />
            <circle r={fault?.station === s.id ? 10 : 6} className="pin-ring" />
            <circle r="2.5" />
          </g>
        ))}
      </svg>
      {visible.map((s) => {
        const faultHere = fault?.station === s.id ? fault : null;
        const status = stationStatus(snap, s.id),
          k = faultHere?.metric ?? primaryFor(s.id, filter),
          v = read(snap, s.id, k),
          open = selection?.id === s.id;
        return (
          <div
            key={s.id}
            className={'anchor-card ' + (open ? 'expanded' : 'compact')}
            data-anchor={s.id}
            data-fault-station={faultHere?.station}
            style={{ '--health': colors[status] } as React.CSSProperties}
          >
            {open ? (
              <>
                <div className="card-top">
                  <b className="station-id">{s.id}</b>
                  <span className="health">
                    <i />
                    {status}
                  </span>
                  <button type="button" aria-label="Close sensor details" onClick={onClose}>
                    <X size={14} />
                  </button>
                </div>
                <h3>{faultHere ? internalLocation(s.id) : s.name}</h3>
                <div className="part-caption">
                  {partNames[selection.part]} · {snap.source === 'live' ? 'Live' : 'Simulation'}
                </div>
                <dl className="readings">
                  {s.keys.map((k) => {
                    const val = read(snap, s.id, k);
                    return (
                      <div key={k}>
                        <dt>
                          {metrics[k].name}
                          {metrics[k].derived && <sup title="Calculated">ƒ</sup>}
                        </dt>
                        <dd>
                          {format(k, val)} {val !== undefined && metrics[k].unit}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
                <div className="card-foot">
                  <span>ƒ Calculated</span>
                  <span>
                    {snap.readings[s.id]?.[k]?.time
                      ? new Date(snap.readings[s.id]![k]!.time).toLocaleTimeString('en-GB', {
                          hour12: false,
                        })
                      : 'No sample'}
                  </span>
                </div>
              </>
            ) : (
              <button type="button" aria-label={s.id + ' ' + s.name} onClick={() => onSelect(s.id)}>
                <span className="card-top">
                  <b className="station-id">{s.id}</b>
                  <span className="station-short">
                    {faultHere ? internalLocation(s.id) : s.short}
                  </span>
                  <ChevronRight size={11} />
                </span>
                <span className="card-measure">
                  <Activity size={13} />
                  <strong>{format(k, v)}</strong>{' '}
                  {v !== undefined && <small>{metrics[k].unit}</small>}
                  <i className="status-dot" title={status} />
                </span>
                <span className="compact-caption">
                  <span>
                    {!faultHere && k === 'vibrationH' ? 'Horizontal RMS' : metrics[k].name}
                  </span>
                  <em>{faultHere ? riskLabel[risk.level] + ' risk' : status}</em>
                </span>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
export function ProjectLabels({
  mode,
  asset,
  root,
  selection,
  immersive,
}: {
  asset: Assembly;
  mode: Mode;
  root: RefObject<HTMLDivElement | null>;
  selection: Selection;
  immersive: boolean;
}) {
  const { camera, size } = useThree(),
    point = useRef(new T.Vector3());
  useFrame(() => {
    const el = root.current;
    if (!el || immersive) return;
    const { width: w, height: h } = size,
      small = w < 620,
      margin = small ? 6 : 14;
    type Label = {
      id: SensorId;
      node: HTMLElement;
      line: SVGGElement;
      px: number;
      py: number;
      x: number;
      y: number;
      cw: number;
      ch: number;
    };
    const labels: Label[] = [];
    for (const s of stations) {
      const node = el.querySelector<HTMLElement>('[data-anchor="' + s.id + '"]'),
        line = el.querySelector<SVGGElement>('[data-link="' + s.id + '"]');
      if (!node || !line) continue;
      const anchor = node.dataset.faultStation
        ? asset.faultAnchor(s.id, mode)
        : asset.anchors[s.id];
      const p = anchor.getWorldPosition(point.current).project(camera);
      const on = p.z >= -1 && p.z <= 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.08;
      node.style.visibility = on ? 'visible' : 'hidden';
      line.style.visibility = node.style.visibility;
      if (!on) continue;
      const px = ((p.x + 1) * w) / 2,
        py = ((1 - p.y) * h) / 2,
        cw = node.offsetWidth,
        ch = node.offsetHeight;
      const spec: Record<SensorId, [number, number]> = {
        M1: [-0.12, -0.25],
        M2: [-0.16, 0.24],
        P1: [0.02, -0.23],
        P2: [0.15, 0.23],
        PT1: [0.18, 0.12],
        PT2: [0.13, -0.05],
        FT1: [0.11, -0.04],
        CT1: [-0.1, -0.13],
        VT1: [-0.22, -0.03],
        WT1: [-0.2, 0.09],
        RPM1: [-0.02, 0.2],
        ST1: [0.11, 0.18],
      };
      const [ox, oy] = spec[s.id];
      let x = px + ox * w - cw / 2,
        y = py + oy * h - ch / 2;
      if (selection?.id === s.id) {
        x = px > w * 0.53 ? px - cw - 34 : px + 34;
        y = py - ch * 0.46;
      }
      labels.push({
        id: s.id,
        node,
        line,
        px,
        py,
        x: T.MathUtils.clamp(x, margin, w - cw - margin),
        y: T.MathUtils.clamp(y, margin, h - ch - margin),
        cw,
        ch,
      });
    }
    // Reserve visible space for the fault location first, then the selected sensor.
    const priority = (item: Label) =>
      item.node.dataset.faultStation ? 2 : Number(item.id === selection?.id);
    labels.sort((a, b) => priority(b) - priority(a));
    const viewport = el.getBoundingClientRect();
    const placed = Array.from(
      el.parentElement?.querySelectorAll<HTMLElement>(
        '.inspection-panel, .hud-actions, .gesture-hint, .options-panel',
      ) ?? [],
      (node) => {
        const box = node.getBoundingClientRect();
        return { x: box.x - viewport.x, y: box.y - viewport.y, cw: box.width, ch: box.height };
      },
    );
    for (const item of labels) {
      const { cw, ch, px, py } = item,
        baseX = item.x,
        baseY = item.y;
      let lowest = Infinity,
        bx = baseX,
        by = baseY;
      for (const dy of [0, -1, 1, -2, 2, -3, 3])
        for (const dx of [0, -1, 1, -2, 2]) {
          const x = T.MathUtils.clamp(baseX + dx * (cw * 0.65 + 6), margin, w - cw - margin),
            y = T.MathUtils.clamp(baseY + dy * (ch + 7), margin, h - ch - margin);
          let penalty = Math.hypot(x - baseX, y - baseY);
          for (const p of placed)
            penalty +=
              Math.max(0, Math.min(x + cw, p.x + p.cw + 5) - Math.max(x, p.x - 5)) *
              Math.max(0, Math.min(y + ch, p.y + p.ch + 6) - Math.max(y, p.y - 6)) *
              3;
          if (penalty < lowest) {
            lowest = penalty;
            bx = x;
            by = y;
          }
          if (penalty === 0) break;
        }
      item.x = bx;
      item.y = by;
      placed.push(item);
      item.node.style.transform = 'translate(' + Math.round(bx) + 'px,' + Math.round(by) + 'px)';
      const ex = T.MathUtils.clamp(px, bx + 4, bx + cw - 4),
        ey = py < by ? by : py > by + ch ? by + ch : T.MathUtils.clamp(py, by + 3, by + ch - 3);
      const edgeX = py >= by && py <= by + ch ? (px < bx ? bx : bx + cw) : ex;
      const [path, ring, dot] = Array.from(item.line.children);
      path.setAttribute(
        'd',
        'M' + px.toFixed(1) + ' ' + py.toFixed(1) + ' L' + edgeX.toFixed(1) + ' ' + ey.toFixed(1),
      );
      for (const c of [ring, dot]) {
        c.setAttribute('cx', String(px));
        c.setAttribute('cy', String(py));
      }
      item.line.style.color = item.node.style.getPropertyValue('--health');
    }
  });
  return null;
}
