import * as T from 'three';
import { byId } from '../config/sensors';
import { formatRepairWindow, type planMaintenance, type RepairWindow } from '../data/maintenance';
import type { RiskAssessment } from '../data/risk';
import type { Snapshot } from '../data/telemetry';
import { riskLabel } from '../ui/riskText';
import { button, clear, ink, sign, type Sign } from './sign';

const rowsPerPage = 3;
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const blue = '#93c4ff';
const muted = '#a6b9cf';
type Plan = ReturnType<typeof planMaintenance>;

export function createMaintenanceDisplay(root: T.Group) {
  const board = sign(1200, 840, 1.18);
  board.mesh.name = 'Maintenance dashboard';
  board.mesh.userData.sign = board;
  board.mesh.visible = false;
  board.mesh.material.depthTest = false;
  board.mesh.material.depthWrite = false;
  board.mesh.renderOrder = 8;
  board.texture.generateMipmaps = true;
  board.texture.minFilter = T.LinearMipmapLinearFilter;
  root.add(board.mesh);
  return board;
}

function cell(
  s: Sign,
  label: string,
  x: number,
  y: number,
  w: number,
  size: number,
  color: string,
  bold = false,
) {
  const c = s.ctx;
  c.font = (bold ? 'bold ' : '') + size + 'px sans-serif';
  c.fillStyle = color;
  c.fillText(label, x, y, w);
}

export function drawMaintenance(
  s: Sign,
  plan: Plan,
  risk: RiskAssessment,
  snap: Snapshot,
  page: number,
) {
  clear(s, '#49739e');
  const c = s.ctx;
  const rec = plan.recommended;
  const nearDeadline = (window: RepairWindow) =>
    window.feasible && plan.earliestFailure !== null && plan.earliestFailure - window.end < 60_000;
  const windowText = (window: RepairWindow) =>
    formatRepairWindow(window, plan.timeZone, nearDeadline(window));
  const preciseDeadline = (rec && nearDeadline(rec)) || plan.candidates.some(nearDeadline);
  const driver = risk.level === 'medium' || risk.level === 'high' ? risk.driver : null;
  const divider = (y: number) => {
    c.fillStyle = '#2b435c';
    c.fillRect(32, y, 1136, 2);
  };
  c.fillStyle = '#11283f';
  c.fillRect(5, 5, 1190, 111);
  ink(s, 'Maintenance planning', 32, 57, 43, '#edf5ff', true);
  const station = driver ? driver.station + '  ·  ' + byId[driver.station].name : 'P-101';
  cell(s, station + '   /   ' + riskLabel[risk.level] + ' risk', 34, 94, 790, 26, blue);
  button(s, { x: 908, y: 24, w: 256, h: 59, action: 'maintenance-back' }, 'Back to factory', true);
  const source = snap.source === 'simulation' ? 'Simulation' : 'Live feed';
  const production = plan.planName ? source + '   ·   ' + plan.planName : source;
  cell(s, production, 32, 159, 907, 25, muted);
  cell(s, plan.timeZone, 938, 159, 229, 23, muted);

  const reasons = {
    inactive: 'No active maintenance risk',
    'missing-forecast': 'Failure forecast unavailable',
    'missing-production': 'Production schedule unavailable',
    'no-window': 'No feasible repair window',
    recommended: 'Recommended repair',
  };
  ink(s, reasons[plan.status], 32, 215, rec ? 29 : 40, rec ? blue : '#ffd097', true);
  let summary = '';
  if (rec) {
    cell(s, windowText(rec), 32, 269, 1136, 43, '#ffffff', true);
  } else {
    if (plan.status === 'missing-forecast')
      summary =
        'Awaiting a failure forecast for ' +
        (plan.unmodeledStations.join(', ') || 'the active fault');
    else if (plan.status === 'missing-production')
      summary = 'Repair timing and production data are needed to compare dates.';
    else if (plan.status === 'no-window')
      summary = 'The repair cannot finish within the available windows before the limit.';
    else summary = 'Planning resumes when a monitored station reaches Medium or High risk.';
    ink(s, summary, 32, 266, 28, '#d0deee');
  }
  divider(296);
  const deadline =
    plan.earliestFailure === null
      ? 'Unavailable'
      : new Intl.DateTimeFormat('en-GB', {
          timeZone: plan.timeZone,
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          ...(preciseDeadline ? ({ second: '2-digit', fractionalSecondDigits: 3 } as const) : {}),
        }).format(plan.earliestFailure);
  const loss = (value: number) => number.format(value) + (plan.unit ? ' ' + plan.unit : '');
  cell(s, 'Expected yield', 33, 339, 300, 25, muted);
  cell(s, 'Lost output', 381, 339, 265, 25, muted);
  const partialDeadline = plan.status === 'missing-forecast' && plan.earliestFailure !== null;
  cell(s, partialDeadline ? 'Earliest known limit' : 'Finish before', 710, 339, 447, 25, muted);
  cell(s, rec ? number.format(rec.yieldPercent) + '%' : '—', 32, 394, 310, 45, '#f3f8ff', true);
  cell(s, rec ? loss(rec.expectedLoss) : '—', 380, 394, 295, 45, '#f3f8ff', true);
  cell(s, deadline, 709, 388, 450, 35, '#f3f8ff', true);
  cell(s, 'of rated output', 33, 428, 310, 23, muted);
  if (plan.repairMinutes !== null)
    cell(s, number.format(plan.repairMinutes) + ' min repair', 381, 428, 302, 23, muted);
  if (plan.limitingStation) {
    const limiting =
      plan.limitingStation +
      (plan.deadlineModel ? '  ·  ' + plan.deadlineModel : '  ·  earliest forecast');
    cell(s, limiting, 710, 428, 456, 22, muted);
  }
  divider(457);
  ink(s, 'Compare repair dates', 32, 511, 33, '#e8f2ff', true);
  const pages = Math.max(1, Math.ceil(plan.candidates.length / rowsPerPage));
  const currentPage = Math.min(Math.max(0, page), pages - 1);
  if (plan.candidates.length) {
    cell(s, 'Repair window', 43, 557, 500, 22, muted);
    cell(s, 'Yield', 597, 557, 124, 22, muted);
    cell(s, 'Lost output', 745, 557, 159, 22, muted);
    cell(s, 'Feasibility', 935, 557, 214, 22, muted);
    plan.candidates
      .slice(currentPage * rowsPerPage, (currentPage + 1) * rowsPerPage)
      .forEach((item, i) => {
        const y = 571 + i * 57;
        const chosen = rec?.start === item.start;
        c.fillStyle = chosen ? '#193f66' : i % 2 === 0 ? '#10243a' : '#0d1c2d';
        c.fillRect(32, y, 1136, 53);
        cell(s, windowText(item), 44, y + 35, 524, 27, '#e4edf7', chosen);
        cell(s, number.format(item.yieldPercent) + '%', 597, y + 35, 128, 27, '#d2e4fa');
        cell(s, loss(item.expectedLoss), 745, y + 35, 167, 27, '#d2e4fa');
        cell(
          s,
          chosen ? 'Recommended' : item.feasible ? 'Feasible' : 'After limit',
          935,
          y + 35,
          219,
          25,
          item.feasible ? blue : '#ffc97b',
          chosen,
        );
      });
  } else {
    ink(s, 'No dated candidates available.', 34, 588, 28, muted);
  }
  if (pages > 1) {
    ink(
      s,
      'Dates ' +
        (currentPage * rowsPerPage + 1) +
        '–' +
        Math.min((currentPage + 1) * rowsPerPage, plan.candidates.length) +
        ' of ' +
        plan.candidates.length,
      33,
      804,
      24,
      muted,
    );
    if (currentPage > 0)
      button(
        s,
        { x: 676, y: 765, w: 231, h: 57, action: 'maintenance-page:' + (currentPage - 1) },
        'Earlier dates',
      );
    if (currentPage + 1 < pages)
      button(
        s,
        { x: 926, y: 765, w: 242, h: 57, action: 'maintenance-page:' + (currentPage + 1) },
        'Later dates',
      );
  }
  s.texture.needsUpdate = true;
}
