import * as T from 'three';
import { byId, format, metrics } from '../config/sensors';
import { internalLocation } from '../config/inspectionLocations';
import type { RiskAssessment } from '../data/risk';
import type { Source } from '../data/telemetry';
import { forecastText, riskLabel } from '../ui/riskText';
import { button, clear, ink, sign } from './sign';

const riskColor = { low: '#81bdff', medium: '#ffc66b', high: '#ff817a', unknown: '#a5b4c6' };

export function createRiskReadout(root: T.Group) {
  const panel = sign(624, 590, 0.52);
  const callout = sign(690, 172, 0.46);
  panel.mesh.name = 'P-101 failure risk';
  panel.mesh.userData.sign = panel;
  callout.mesh.name = 'Fault location';
  callout.mesh.visible = false;
  // Keep overlay text legible when the operator approaches equipment.
  for (const { mesh, texture } of [panel, callout]) {
    texture.generateMipmaps = true;
    texture.minFilter = T.LinearMipmapLinearFilter;
    mesh.material.depthTest = false;
    mesh.material.depthWrite = false;
    mesh.renderOrder = 7;
  }
  const leader = new T.Line(
    new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
    new T.LineBasicMaterial({ color: riskColor.high, depthTest: false, depthWrite: false }),
  );
  leader.name = 'Fault location leader';
  leader.frustumCulled = false;
  leader.renderOrder = 6;
  leader.visible = false;
  root.add(panel.mesh, callout.mesh, leader);
  return { panel, callout, leader };
}

export function drawRisk(
  { panel, callout, leader }: ReturnType<typeof createRiskReadout>,
  risk: RiskAssessment,
  source: Source,
) {
  const { driver, level } = risk;
  const color = riskColor[level];
  const sourceLabel = source === 'simulation' ? 'SIMULATION' : 'LIVE FEED';
  clear(panel, color);
  const p = panel.ctx;
  p.fillStyle = '#102640';
  p.fillRect(5, 5, 614, 53);
  ink(panel, 'P-101   /   FAILURE RISK', 23, 42, 25, '#c9e1ff', true);
  ink(panel, sourceLabel, 432, 41, 23, '#a5c5e9');
  ink(panel, riskLabel[level], 23, 137, 67, color, true);
  if (driver && (level === 'medium' || level === 'high')) {
    const station = byId[driver.station];
    const value = format(driver.metric, driver.value) + ' ' + metrics[driver.metric].unit;
    ink(panel, station.id + '   ' + station.name, 25, 186, 32, '#f4f8ff', true);
    ink(panel, metrics[driver.metric].name + '   ' + value, 25, 225, 28, '#d0e2f6');
    clear(callout, color);
    ink(
      callout,
      'FAULT LOCATION   /   ' + riskLabel[level].toUpperCase() + ' RISK',
      18,
      39,
      27,
      color,
      true,
    );
    ink(callout, station.id + '   ' + internalLocation(station.id), 18, 94, 39, '#f4f8ff', true);
    ink(callout, metrics[driver.metric].name + '   ' + value, 18, 145, 31, '#d0e2f6');
    callout.texture.needsUpdate = true;
    leader.material.color.set(color);
  } else {
    ink(
      panel,
      level === 'unknown' ? 'Current risk data unavailable' : 'Monitored readings within limits',
      25,
      201,
      32,
      '#c2d6ed',
    );
  }
  let usedHeight = 250;
  if (level === 'high') {
    usedHeight = 336;
    p.fillStyle = '#29405a';
    p.fillRect(23, 247, 578, 2);
    ink(
      panel,
      source === 'simulation' ? 'Time to modeled failure threshold' : 'Time to failure estimate',
      25,
      284,
      26,
      '#bad1ea',
    );
    ink(panel, forecastText(risk.forecast, source), 25, 320, 33, '#f4f8ff', true);
    if (source === 'live' && risk.forecast && risk.forecastModel) {
      const lines = ('Model   ' + risk.forecastModel).match(/.{1,38}(?:\s+|$)|.{1,38}/gu) ?? [];
      for (const line of lines) {
        ink(panel, line.trim(), 25, usedHeight + 17, 24, '#bad1ea');
        usedHeight += 30;
      }
    }
  }
  if (level === 'medium' || level === 'high') {
    button(
      panel,
      { x: 23, y: usedHeight, w: 578, h: 58, action: 'maintenance-open' },
      'Plan maintenance',
      true,
    );
    usedHeight += 72;
  }
  // Keep quiet states compact without reducing the type size.
  panel.texture.repeat.y = usedHeight / panel.canvas.height;
  panel.texture.offset.y = 1 - panel.texture.repeat.y;
  p.fillStyle = color;
  p.fillRect(0, usedHeight - 4, panel.canvas.width, 4);
  panel.mesh.scale.y = (panel.mesh.scale.x * usedHeight) / panel.canvas.width;
  panel.texture.needsUpdate = true;
}
