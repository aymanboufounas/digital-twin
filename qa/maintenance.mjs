import assert from 'node:assert/strict';
import { fixture } from './runtime.mjs';
import { editDailyProfitAssumptions } from './control-room.mjs';

const run = await fixture({ width: 1120, height: 780 });
const { page } = run;
page.setDefaultTimeout(30000);
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const planAction = button('Plan maintenance');
const risk = page.getByRole('region', { name: 'Failure risk' });
const dashboard = page.locator('.maintenance-dashboard');

async function watchCamera() {
  await page.addInitScript(() => {
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: scene }) => {
      if (!scene.isScene) return;
      const beforeRender = scene.onBeforeRender;
      scene.onBeforeRender = function (renderer, current, camera, target) {
        if (camera.isPerspectiveCamera && this.getObjectByName('Process-water pump bay')) {
          window.testCamera = camera;
          window.cameraFrames = (window.cameraFrames || 0) + 1;
        }
        return beforeRender.call(this, renderer, current, camera, target);
      };
    });
  });
}
const cameraPose = () =>
  page.evaluate(() => [...testCamera.position.toArray(), ...testCamera.quaternion.toArray()]);

async function changeViewpoint() {
  await page.waitForFunction(() => Boolean(window.testCamera));
  const initial = await cameraPose();
  const point = await page.evaluate(() => {
    for (let x = innerWidth - 100; x > 80; x -= 60) {
      const y = innerHeight - 80;
      if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') return { x, y };
    }
    throw Error('Factory floor is covered');
  });
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 30, point.y + 14, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(
    (pose) => Math.hypot(testCamera.position.x - pose[0], testCamera.position.z - pose[2]) > 0.02,
    initial,
  );
  return cameraPose();
}

async function expectRisk(level) {
  await risk.and(page.locator('[data-risk="' + level + '"]')).waitFor();
}

async function openPlan() {
  await planAction.click();
  await dashboard.waitFor();
  await page.getByRole('heading', { name: 'Maintenance planner', exact: true }).waitFor();
  assert.equal(new URL(page.url()).hash, '#maintenance');
  assert.equal(await risk.isVisible(), false);
}

async function expectPlan(status) {
  await dashboard.and(page.locator('[data-plan-status="' + status + '"]')).waitFor();
}

async function checkRecommendation() {
  await expectPlan('recommended');
  const result = await dashboard.evaluate((root) => {
    function value(name) {
      return Number(root.querySelector('[data-' + name + ']').getAttribute('data-' + name));
    }
    const candidates = [...root.querySelectorAll('[data-window-start][data-feasible="true"]')].map(
      (row) => ({
        start: Number(row.dataset.windowStart),
        end: Number(row.dataset.windowEnd),
        loss: Number(row.dataset.loss),
        yield: Number(row.dataset.yield),
      }),
    );
    return {
      start: value('recommended-start'),
      loss: value('expected-loss'),
      yield: value('yield-percent'),
      deadline: value('deadline'),
      minutes: value('repair-minutes'),
      candidates,
    };
  });
  assert.ok(result.minutes > 0 && result.candidates.length > 0);
  const selected = result.candidates.find((row) => row.start === result.start);
  assert.ok(selected, 'The recommendation must be one of the compared feasible windows');
  assert.ok(result.start >= Date.now() - 2000);
  assert.ok(result.start + result.minutes * 60000 <= result.deadline);
  assert.ok(selected.end <= result.deadline);
  assert.equal(result.loss, Math.min(...result.candidates.map((row) => row.loss)));
  assert.equal(result.loss, selected.loss);
  assert.equal(result.yield, selected.yield);
  assert.ok(result.yield >= 0 && result.yield <= 100);
  return result;
}

let socket;
let sensors;
let productionPlan;
let connection;
function emit() {
  if (socket && sensors) {
    socket.send(
      JSON.stringify({
        machineId: 'P-101',
        source: 'live',
        timestamp: new Date().toISOString(),
        sensors,
        productionPlan,
      }),
    );
  }
}

try {
  await watchCamera();
  await page.routeWebSocket('ws://localhost:8787', (ws) => {
    socket = ws;
  });
  await page.goto(run.url);
  await expectRisk('low');
  assert.equal(await planAction.count(), 0);
  const factoryUrl = page.url();
  const pose = await changeViewpoint();

  await button('Simulate bearing wear').click();
  await expectRisk('medium');
  await openPlan();
  assert.notEqual(page.url(), factoryUrl);
  await checkRecommendation();
  const lastFrame = await page.evaluate(() => window.cameraFrames);
  await page.goBack();
  await planAction.waitFor();
  assert.equal(page.url(), factoryUrl);
  await page.waitForFunction((count) => window.cameraFrames > count, lastFrame);
  const restored = await cameraPose();
  assert.ok(
    restored.every((v, i) => Math.abs(v - pose[i]) < 0.001),
    'Browser Back must restore the inspected viewpoint',
  );
  await expectRisk('high');
  await openPlan();
  await checkRecommendation();
  await button('Back to factory').click();
  await expectRisk('high');

  console.log(
    'Medium/high simulation opens a feasible two-hour plan and browser Back preserves the camera',
  );

  await button('View options').click();
  await page.locator('summary').filter({ hasText: 'Telemetry source' }).click();
  await button('Connect live feed').click();
  await page.locator('.ws-form').getByText('Online', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await expectRisk('unknown');
  assert.equal(await planAction.count(), 0);
  // Keep live readings fresh as a plant gateway would while the operator explores the page.
  sensors = { M2: { vibrationH: 8 } };
  connection = setInterval(emit, 1000);
  emit();
  await expectRisk('high');
  await openPlan();

  await expectPlan('missing-forecast');
  sensors.M2.failureForecast = {
    metric: 'vibrationH',
    model: 'Maintenance test model',
    minSeconds: 120,
    maxSeconds: 300,
  };
  emit();
  await expectPlan('missing-production');
  const hour = 3600000;
  const now = Date.now();
  const iso = (offsetHours) => new Date(now + offsetHours * hour).toISOString();
  productionPlan = {
    name: 'Sugar output',
    unit: 't',
    ratedOutputPerHour: 100,
    repairMinutes: 120,
    publishedAt: iso(0),
    validUntil: iso(96),
    periods: [
      { start: iso(2), end: iso(5), rate: 80 },
      { start: iso(30), end: iso(33), rate: 20 },
      { start: iso(70), end: iso(73), rate: 0 },
    ],
  };
  emit();
  await expectPlan('no-window');
  assert.equal(await dashboard.locator('[data-recommended-start]').count(), 0);
  sensors.M2.failureForecast = {
    metric: 'vibrationH',
    model: 'Maintenance test model',
    minSeconds: 48 * 3600,
    maxSeconds: 72 * 3600,
  };
  emit();
  const result = await checkRecommendation();
  assert.equal(result.start, Date.parse(iso(30)));
  assert.equal(result.loss, 40);
  assert.equal(result.yield, 20);
  assert.equal(result.minutes, 120);
  const cheapLateWindow = dashboard.locator('[data-window-start="' + Date.parse(iso(70)) + '"]');
  assert.equal(await cheapLateWindow.getAttribute('data-feasible'), 'false');
  assert.match(await dashboard.innerText(), /Sugar output/);
  await editDailyProfitAssumptions(page, { price: 100, variable: 50, fixed: 200, repair: 300 });
  const partialProfits = dashboard.locator('[data-profit-date]');
  assert.ok(await partialProfits.count() > 0);
  assert.ok(await partialProfits.evaluateAll((rows) => rows.every((row) =>
    row.getAttribute('data-estimated-profit') === '' && row.textContent.includes('N/A'),
  )), 'Partial live calendars must leave full-day profit unavailable');
  assert.equal(await dashboard.locator('[data-recommended-profit]').getAttribute('data-recommended-profit'), '');
  console.log(
    'Live planner chooses the lowest loss before the earliest failure; excludes zero output after the deadline',
  );
  await page.setViewportSize({ width: 390, height: 750 });
  await dashboard.waitFor();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    'Maintenance dashboard must fit a portrait viewport',
  );
  await button('Back to factory').click();
  await expectRisk('high');
  clearInterval(connection);
  await page.goto('about:blank');
  await page.goto(factoryUrl.split('#')[0] + '#maintenance');
  await expectPlan('inactive');
  await button('Back to factory').click();
  await expectRisk('low');
  assert.equal(new URL(page.url()).hash, '');
  assert.deepEqual(pageErrors, []);
  console.log('Planning route, factory camera, alert eligibility and portrait navigation passed');
} finally {
  clearInterval(connection);
  await run.close();
}
