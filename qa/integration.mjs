import { fixture } from './runtime.mjs';
import aedes from 'aedes';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const run = await fixture({ width: 1130, height: 790 });
const p = run.page,
  broker = aedes(),
  server = net.createServer(broker.handle);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const mqttPort = server.address().port;
let wsPort = 0;
let bridge = null;
async function startBridge() {
  bridge = spawn(process.execPath, ['bridge/mqtt.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, MQTT_URL: 'mqtt://127.0.0.1:' + mqttPort, BRIDGE_PORT: String(wsPort) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [[line]] = await Promise.all([once(bridge.stdout, 'data'), once(broker, 'subscribe')]);
  wsPort = Number(line.toString().trim().split(':').at(-1));
}
const send = (topic, payload) =>
  new Promise((ok, fail) =>
    broker.publish(
      { topic: 'plant/P-101/' + topic, payload: JSON.stringify(payload), qos: 0, retain: false },
      (e) => (e ? fail(e) : ok()),
    ),
  );
const by = (name) => p.getByRole('button', { name, exact: true });
const viewport = p.locator('.canvas-host canvas').first();

async function expectFullWindow() {
  const rect = await viewport.boundingBox();
  const { width, height } = p.viewportSize();
  assert.deepEqual(rect, { x: 0, y: 0, width, height });
  assert.equal(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true);
  assert.equal(await by('Next position').count(), 0);
  assert.equal(await by('Walk forward').count(), 0);
}

async function verifyMouseControl() {
  // Capture the camera Three actually used to render the factory, including rotations and position.
  await p.waitForFunction(() => !!window.inspectionCamera);
  const pose = () =>
    p.evaluate(() => ({
      yaw: inspectionCamera.rotation.y,
      x: inspectionCamera.position.x,
      z: inspectionCamera.position.z,
    }));
  const drag = async (button, startX, endX) => {
    await p.mouse.move(startX, 300);
    await p.mouse.down({ button });
    await p.mouse.move(endX, 300, { steps: 4 });
    await p.mouse.up({ button });
  };
  const motor = await p.evaluate(() => {
    const mesh = inspectionScene.getObjectByName('Barrel casting');
    mesh.geometry.computeBoundingSphere();
    const center = mesh
      .localToWorld(mesh.geometry.boundingSphere.center.clone())
      .project(inspectionCamera);
    return { x: ((1 + center.x) * innerWidth) / 2, y: ((1 - center.y) * innerHeight) / 2 };
  });
  assert.equal(
    await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, motor),
    'CANVAS',
  );
  await p.mouse.click(motor.x, motor.y);
  await p.locator('[data-anchor] .readings').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('[data-anchor] .readings').waitFor({ state: 'detached' });
  const origin = await pose();
  assert.equal(await p.evaluate(() => document.elementFromPoint(100, 300)?.tagName), 'CANVAS');
  await drag('left', 100, 180);
  await p.waitForFunction((yaw) => Math.abs(inspectionCamera.rotation.y - yaw) > 0.05, origin.yaw);
  assert.equal(await p.locator('[data-anchor] .readings').count(), 0);
  await drag('left', 180, 100);
  await p.waitForFunction((yaw) => Math.abs(inspectionCamera.rotation.y - yaw) < 0.02, origin.yaw);
  await p.mouse.wheel(0, -150);
  const moved = (a) =>
    Math.hypot(inspectionCamera.position.x - a.x, inspectionCamera.position.z - a.z) > 0.03;
  await p.waitForFunction(moved, origin);
  const afterWheel = await pose();
  await drag('right', 100, 170);
  await p.waitForFunction(moved, afterWheel);
  console.log('Factory covers the window; mouse drag, wheel and right drag change the camera pose');
}

const risk = p.getByRole('region', { name: 'Failure risk', exact: true });

async function waitForRisk(level, timeout = 30000) {
  await risk.and(p.locator('[data-risk="' + level + '"]')).waitFor({ timeout });
}

async function waitForHighlights(stations, level, surface) {
  await p.waitForFunction(
    ({ stations, level, surface }) => {
      if (!window.inspectionScene) return false;
      const highlighted = [];
      for (const id of ['M1', 'M2', 'P1', 'P2']) {
        const region = inspectionScene.getObjectByName(id + ' ' + surface + ' inspection region');
        if (!region) return false;
        region.traverse((object) => {
          const materials = [object.material].flat().filter(Boolean);
          for (const material of materials) {
            const active = material.userData.riskLevel;
            if (active) highlighted.push([id, active]);
          }
        });
      }
      return (
        stations.every((id) => highlighted.some(([actual]) => actual === id)) &&
        highlighted.every(([id, active]) => stations.includes(id) && active === level)
      );
    },
    { stations, level, surface },
  );
}

async function showFeedOptions() {
  const options = by('View options');
  if ((await options.getAttribute('aria-expanded')) !== 'true') await options.click();
  const summary = p.locator('summary').filter({ hasText: 'Telemetry source' });
  if (!(await summary.evaluate((s) => s.parentElement.open))) await summary.click();
}

async function verifySimulatedRisk() {
  await waitForRisk('low');
  assert.equal(await risk.locator('[data-risk-forecast]').count(), 0);
  await showFeedOptions();
  await p.getByLabel('Operating condition').selectOption('Rising vibration');
  await p.keyboard.press('Escape');
  await waitForRisk('medium');
  await risk.locator('[data-risk-station="P1"]').waitFor();
  await waitForHighlights(['P1'], 'medium', 'housing');
  await waitForRisk('high', 45000);
  await waitForHighlights(['P1'], 'high', 'housing');
  const forecast = risk.locator('[data-risk-forecast]');
  await forecast.waitFor();
  assert.match(await forecast.innerText(), /simulat/i);
  assert.match(await forecast.locator('strong').innerText(), /^\d+(?:–\d+)? (?:min|s)$/);

  await by('Inspect in exploded view').click();
  const fault = p.locator('[data-fault-station="P1"]');
  await fault.waitFor();
  assert.match(await fault.innerText(), /pump drive.end bearing/i);
  assert.match(await fault.innerText(), /\d+(?:\.\d+)?\s*mm\/s/);
  await waitForHighlights(['P1'], 'high', 'internal');
  await p.locator('[data-fault-link="P1"] .pin-ring').waitFor();
  const followsBearing = () => {
    const ring = document.querySelector('[data-fault-link="P1"] .pin-ring');
    const anchor = inspectionScene.getObjectByName('P1 internal inspection anchor');
    const world = anchor.getWorldPosition(anchor.position.clone()).project(inspectionCamera);
    const x = ((1 + world.x) * innerWidth) / 2;
    const y = ((1 - world.y) * innerHeight) / 2;
    return Math.hypot(x - Number(ring.getAttribute('cx')), y - Number(ring.getAttribute('cy'))) < 2;
  };
  await p.waitForFunction(followsBearing);
  const oldYaw = await p.evaluate(() => inspectionCamera.rotation.y);
  const floor = await p.evaluate(() => {
    for (let y = innerHeight - 50; y > innerHeight / 2; y -= 25) {
      for (let x = innerWidth - 100; x > 40; x -= 50) {
        if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') return { x, y };
      }
    }
    throw Error('No unobstructed factory floor for mouse navigation');
  });
  await p.mouse.move(floor.x, floor.y);
  await p.mouse.down();
  await p.mouse.move(floor.x + 12, floor.y, { steps: 2 });
  await p.mouse.up();
  await p.waitForFunction((yaw) => Math.abs(inspectionCamera.rotation.y - yaw) > 0.03, oldYaw);
  await p.waitForFunction(followsBearing);
  await by('View options').click();
  await by('Solid').click();
  await p.keyboard.press('Escape');
  await fault.waitFor({ state: 'detached' });
  await waitForRisk('high');
  await p.locator('[data-anchor="P1"] .compact-caption').waitFor();
  await waitForHighlights(['P1'], 'high', 'housing');
  await waitForHighlights([], null, 'internal');
  console.log(
    'Simulated risk progressed from low to medium to high, with a demo forecast and a station-specific exploded locator',
  );
}

try {
  await startBridge();
  await p.addInitScript(() => {
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: scene }) => {
      if (!scene.isScene) return;
      const render = scene.onBeforeRender;
      scene.onBeforeRender = function (renderer, drawing, camera, ...rest) {
        if (camera.isPerspectiveCamera && this.getObjectByName('Process-water pump bay')) {
          window.inspectionCamera = camera;
          window.inspectionScene = this;
        }
        return render.call(this, renderer, drawing, camera, ...rest);
      };
    });
  });
  await p.goto(run.url);
  const bearing = by('M1 Motor non-drive end bearing');
  await bearing.waitFor();
  await expectFullWindow();
  await bearing.click();
  await p.locator('[data-anchor=M1] .readings').waitFor();
  await p.keyboard.press('Escape');
  await bearing.waitFor();
  await verifyMouseControl();
  await p.reload();
  await bearing.waitFor();

  const options = by('View options');
  await options.click();
  for (const name of ['Thermal', 'Exploded', 'X-ray', 'Solid']) {
    await by(name).click();
    assert.equal(await by(name).getAttribute('aria-pressed'), 'true');
  }
  const filter = p.getByLabel('Sensor filter');
  for (const [value, count] of [
    ['Temperature', 7],
    ['All sensors', 12],
    ['Hidden', 0],
    ['Bearing stations', 4],
  ]) {
    await filter.selectOption(value);
    assert.equal(await p.locator('[data-anchor]').count(), count);
  }
  await p.getByLabel('Amplified vibration').check();
  await p.getByText('Vibration exaggerated ×1,350').waitFor();
  await verifySimulatedRisk();
  await showFeedOptions();
  assert.equal(await p.getByLabel('Operating condition').inputValue(), 'Rising vibration');
  await p.locator('summary').filter({ hasText: 'Operating measurements' }).click();
  await by('Stop simulation motor').click();
  await p.locator('.operating.stopped').waitFor({ timeout: 20000 });
  assert.equal((await p.locator('[data-value=rpm]').innerText()).trim(), '0 RPM');
  await p.getByLabel('Live WebSocket endpoint').fill('ws://localhost:' + wsPort);
  await by('Connect live feed').click();
  await p.locator('.ws-form').getByText('Online', { exact: true }).waitFor();
  assert.equal((await p.locator('[data-value=rpm]').innerText()).trim(), 'N/A');
  await waitForRisk('unknown');
  assert.equal(await risk.locator('[data-risk-forecast]').count(), 0);

  const stamp = () => new Date().toISOString();
  const payload = { timestamp: stamp(), vibrationH: 3.44, temperature: 61.2 };
  await send('P1', payload);
  await p.waitForFunction(() =>
    document.querySelector('[data-anchor="P1"]')?.textContent.includes('3.44'),
  );
  assert.ok((await p.locator('[data-anchor="P2"]').innerText()).includes('N/A'));
  await send('RPM1', { timestamp: stamp(), rpm: 1432 });
  await p.waitForFunction(() =>
    document.querySelector('[data-value=rpm]')?.textContent.includes('1,432'),
  );
  await send('P1', { timestamp: new Date(Date.now() - 35000).toISOString(), vibrationH: 9 });
  assert.ok((await p.locator('[data-anchor="P1"]').innerText()).includes('3.44'));
  await p.waitForFunction(
    () => document.querySelector('[data-anchor="P1"]')?.textContent.includes('N/A'),
    {},
    { timeout: 15000 },
  );
  await waitForRisk('unknown');
  await send('M2', { timestamp: stamp(), vibrationH: 8.75 });
  await waitForRisk('high');
  const motorAlert = risk.locator('[data-risk-station="M2"]');
  assert.match(await motorAlert.innerText(), /8\.75\s*mm\/s/);
  assert.match(await motorAlert.innerText(), /motor drive.end bearing/i);
  assert.equal(await risk.locator('[data-risk-forecast] strong').innerText(), 'Unavailable');
  await waitForHighlights(['M2'], 'high', 'housing');
  const model = 'Bearing model v2';
  await send('M2', {
    timestamp: stamp(),
    vibrationH: 8.75,
    failureForecast: { metric: 'vibrationH', model, minSeconds: 120, maxSeconds: 300 },
  });
  const liveForecast = risk.locator('[data-risk-forecast]');
  await liveForecast.getByText(model, { exact: false }).waitFor();
  assert.match(await liveForecast.locator('strong').innerText(), /^\d+–5 min$/);
  await send('M2', { timestamp: stamp(), vibrationH: 8.75, failureForecast: null });
  await liveForecast.getByText('Unavailable', { exact: true }).waitFor();
  await waitForRisk('unknown', 18000);
  assert.equal(await risk.locator('[data-risk-forecast]').count(), 0);
  await waitForHighlights([], null, 'housing');
  console.log(
    'Live MQTT data identifies the motor bearing; missing or stale data clears risk, with no demo forecast',
  );

  bridge.kill();
  await once(bridge, 'exit');
  await p.waitForTimeout(450);
  await startBridge();
  await p.locator('.ws-form').getByText('Online', { exact: true }).waitFor({ timeout: 15000 });
  await send('M1', { timestamp: stamp(), vibrationH: 1.55 });
  await p.waitForFunction(() =>
    document.querySelector('[data-anchor="M1"]')?.textContent.includes('1.55'),
  );
  await by('Local simulation').click();
  await p.getByLabel('Operating condition').waitFor();
  await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 390, height: 750 });
  await p.waitForFunction(() => document.querySelector('.canvas-host canvas')?.clientWidth === 390);
  await expectFullWindow();
  await options.click();
  await p.getByLabel('Sensor filter').waitFor();
  await p.keyboard.press('Escape');
  const cdp = await p.context().newCDPSession(p);
  try {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const touch = (type, points) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    const start = await p.evaluate(() => inspectionCamera.rotation.y);
    await touch('touchStart', [{ x: 30, y: 350, id: 1 }]);
    await touch('touchMove', [{ x: 85, y: 350, id: 1 }]);
    await touch('touchEnd', []);
    await p.waitForFunction((yaw) => Math.abs(inspectionCamera.rotation.y - yaw) > 0.05, start);
    const before = await p.evaluate(() => inspectionCamera.position.toArray());
    await touch('touchStart', [
      { x: 28, y: 350, id: 1 },
      { x: 45, y: 350, id: 2 },
    ]);
    await touch('touchMove', [
      { x: 28, y: 310, id: 1 },
      { x: 45, y: 310, id: 2 },
    ]);
    await touch('touchEnd', []);
    await p.waitForFunction(
      ([x, , z]) =>
        Math.hypot(inspectionCamera.position.x - x, inspectionCamera.position.z - z) > 0.02,
      before,
    );
  } finally {
    await cdp.detach();
  }
  console.log('WebSocket reconnection, portrait layout, one- and two-finger gestures passed');
} finally {
  if (bridge) bridge.kill();
  await run.close();
  await new Promise((r) => broker.close(r));
  server.close();
}
