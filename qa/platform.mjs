import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture } from './runtime.mjs';
import {
  checkCompressorFault, checkDailyProfitCsv, checkFactoryFlow,
  checkModelFullscreen, checkReducedMotion, editDailyProfitAssumptions,
} from './control-room.mjs';

const run = await fixture({ width: 1512, height: 1060 });
const { page } = run;
page.setDefaultNavigationTimeout(90000);
const errors = [];
let connection;
page.on('pageerror', (error) => errors.push(error.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const tab = (name) => page.getByRole('tab', { name, exact: true });
const mapButton = (id) => page.getByRole('button', { name: new RegExp('^Inspect ' + id + ' ') });
const nav = (route) => page.getByRole('navigation', { name: 'Platform navigation' }).locator('a[href="#/' + route + '"]');
const screenshot = (name) => process.env.FACTORY_QA_CAPTURES
  ? page.screenshot({ path: join(process.env.FACTORY_QA_CAPTURES, name + '.png') })
  : Promise.resolve();

async function waitForModel() {
  const model = page.locator('[data-model-ready="true"]');
  await model.waitFor({ timeout: 90000 });
  assert.ok(await model.locator('canvas').evaluate((canvas) => canvas.width > 0 && canvas.height > 0));
}

async function verifyModesAndComponents(id) {
  await page.getByRole('heading', { level: 1, name: new RegExp(id) }).waitFor();
  await waitForModel();
  const source = await page.locator('.sf-telemetry-source').innerText();
  assert.match(source, id === 'P-101' ? /Simulation/i : /Demo/i);
  const picker = page.getByRole('combobox', { name: 'Inspect component' });
  if (id === 'C-201') {
    await checkCompressorFault(page);
    await checkModelFullscreen(page, true);
    await screenshot('factory-fault-inspection');
    await button('Solid').click();
    await button('Isometric view').click();
    const canvas = page.locator('.mi-stage canvas');
    const bounds = await canvas.boundingBox();
    // The receiver occupies the lower centre of the default compressor view.
    await canvas.click({ position: { x: bounds.width * .5, y: bounds.height * .62 } });
    await page.locator('[data-inspected-part="receiver"]').waitFor();
    assert.equal(await picker.inputValue(), 'receiver');
  }
  const parts = await picker.locator('option').evaluateAll((options) =>
    options.filter((item) => item.value).map((item) => ({ value: item.value, name: item.textContent.trim() })),
  );
  assert.ok(parts.length >= 2, id + ' needs selectable assemblies');
  const next = parts.find((part) => part.value !== parts[0].value);
  await picker.selectOption(next.value);
  const detail = page.locator('[data-inspected-part="' + next.value + '"]');
  await detail.waitFor();
  assert.equal(await picker.locator('option:checked').textContent(), next.name);
  assert.ok((await detail.locator('.mi-detail').innerText()).trim().length > 0);
  await button('Front view').click();
  assert.equal(await button('Front view').getAttribute('aria-pressed'), 'true');
  const modes = id === 'P-101' ? ['Thermal', 'X-ray', 'Exploded'] : ['X-ray', 'Exploded'];
  for (const mode of modes) {
    await button(mode).click();
    assert.equal(await button(mode).getAttribute('aria-pressed'), 'true');
  }
  await button('Isometric view').click();
  if (id === 'C-201') await screenshot('blue-compressor-exploded');
}

async function verifyPlanner() {
  await nav('maintenance').click();
  await page.locator('[data-plan-status="recommended"]').waitFor();
  const days = page.locator('.sf-day-picker button');
  const count = await days.count();
  assert.ok(count >= 6);
  const chart = page.getByRole('group', { name: 'Expected output loss for each repair day' });
  assert.equal(await chart.getByRole('button').count(), count);
  await chart.getByRole('button').nth(1).click();
  assert.equal(await days.nth(1).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.sf-detailed-metrics>div').count(), 8);
  await days.nth(0).click();
  assert.equal(await chart.getByRole('button').nth(0).getAttribute('aria-pressed'), 'true');
  const profitChart = page.getByRole('group', { name: 'Estimated daily profit by repair day' });
  const rows = profitChart.getByRole('button');
  const bestProfit = page.locator('[data-recommended-profit]');
  assert.equal(await rows.count(), count);
  assert.ok(Number(await bestProfit.getAttribute('data-recommended-profit')) > 0);
  await profitChart.scrollIntoViewIfNeeded();
  await screenshot('factory-daily-profit');
  const bestIndex = await days.evaluateAll((list) => list.findIndex((el) => el.classList.contains('best')));
  assert.ok(bestIndex >= 0);
  const rates = { price: 101, variable: 100, fixed: 3000, repair: 500 };
  await editDailyProfitAssumptions(page, rates);
  const values = await rows.evaluateAll((list) => list.map((node) => [node.dataset.profitDate, Number(node.dataset.estimatedProfit)]));
  assert.ok(values.every(([, value]) => value < 0), 'All profit bars should keep their negative sign');
  assert.ok(Math.abs(Number(await bestProfit.getAttribute('data-recommended-profit')) - values[bestIndex][1]) < .01);
  assert.equal(await days.nth(bestIndex).evaluate((el) => el.classList.contains('best')), true);
  await rows.nth(1).click();
  assert.equal(await days.nth(1).getAttribute('aria-pressed'), 'true');
  const downloadEvent = page.waitForEvent('download');
  await button('Export days').click();
  const download = await downloadEvent;
  assert.equal(download.suggestedFilename(), 'P-101-maintenance-days.csv');
  const csv = await readFile(await download.path(), 'utf8');
  assert.equal(csv.trim().split(/\r?\n/).length, count + 1);
  assert.match(csv, /Before deadline/);
  checkDailyProfitCsv(csv, new Map(values), rates);
  await page.evaluate(() => { window.print = () => { window.reportPrinted = true; }; });
  await button('Print report').click();
  assert.ok(await page.evaluate(() => window.reportPrinted));
  await page.emulateMedia({ media: 'print' });
  try {
    assert.equal(await page.locator('.sf-sidebar').isVisible(), false);
    assert.equal(await page.locator('.sf-detailed-metrics').isVisible(), true);
    assert.equal(await profitChart.isVisible(), true);
    assert.equal(await bestProfit.isVisible(), true);
    assert.ok(await page.locator('.sf-shift-panel tbody tr').count() > 0);
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    assert.equal(pdf.toString('ascii', 0, 4), '%PDF');
  } finally { await page.emulateMedia({ media: 'screen' }); }
}

async function verifyLiveAndDemoSources() {
  await nav('factory').click();
  await mapButton('P-101').click();
  await tab('Sensor channels').click();
  await page.locator('summary').filter({ hasText: /source.*simulation/i }).click();
  await button('Connect live feed').click();
  await page.locator('.ws-form').getByText('Online', { exact: true }).waitFor();
  await page.locator('.sf-telemetry-source').filter({ hasText: /live/i }).waitFor();
  const reading = page.locator('.sf-table tbody tr').filter({ hasText: /Horizontal velocity RMS/i });
  assert.match(await reading.innerText(), /N\/A/);
  connection.send(JSON.stringify({ machineId: 'P-101', source: 'live', timestamp: new Date().toISOString(), sensors: { P1: { vibrationH: 3.67 } } }));
  await reading.getByText('3.67', { exact: true }).waitFor();
  // Keep the real test station fresh while the model is created in software WebGL.
  const emitMotorAlarm = () => connection.send(JSON.stringify({
    machineId: 'P-101', source: 'live', timestamp: new Date().toISOString(),
    sensors: { M2: { temperature: 120 } },
  }));
  const refresh = setInterval(emitMotorAlarm, 750);
  try {
    emitMotorAlarm();
    await nav('factory').click();
    await button('Inspect fault on P-101').click();
    await waitForModel();
    await page.locator('[data-fault-station="M2"][data-fault-metric="temperature"]').waitFor();
    await page.locator('[data-inspection-phase="focused"]').waitFor();
  } finally { clearInterval(refresh); }
  await page.locator('[data-fault-station="M2"][data-fault-metric="temperature"]').waitFor({ state: 'detached', timeout: 20000 });
  await nav('factory').click();
  await mapButton('F-501').click();
  await page.locator('.sf-telemetry-source').filter({ hasText: /demo/i }).waitFor();
}

try {
  await page.routeWebSocket('ws://localhost:8787', (socket) => { connection = socket; });
  await page.goto(run.platformUrl);
  await page.getByRole('heading', { level: 1, name: 'Factory control room' }).waitFor();
  await mapButton('P-101').waitFor();
  await checkFactoryFlow(page);
  await button('Power').click();
  assert.equal(await button('Power').getAttribute('aria-pressed'), 'true');
  await button('Condition').click();
  assert.equal(await page.locator('.sf-asset-card').count(), 6);
  await screenshot('blue-overview');
  for (const id of ['P-102', 'C-201', 'M-301', 'CV-401', 'F-501', 'P-101']) {
    await (id === 'C-201' ? button('Inspect fault on C-201') : mapButton(id)).click();
    await verifyModesAndComponents(id);
    if (id !== 'P-101') await nav('factory').click();
  }
  await button('5 min').click();
  assert.equal(await button('5 min').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await page.locator('.sf-signal-stats').first().locator('dt').allTextContents(), ['Min', 'Mean', 'Max']);
  await tab('Sensor channels').click();
  await page.getByRole('button', { name: /^M1 / }).click();
  assert.ok(await page.locator('.sf-table tbody tr').count() > 5);
  await tab('Overview').click();
  await waitForModel();
  await button('Full inspection & VR').click();
  await button('Factory dashboard').click();
  await verifyPlanner();
  await nav('machines').click();
  await page.getByRole('textbox', { name: 'Search machines' }).fill('C-201');
  assert.equal(await page.locator('.sf-asset-card').count(), 1);
  await button('Open C-201 Air compressor digital twin').click();
  await waitForModel();
  await nav('analytics').click();
  await page.getByRole('heading', { name: 'Factory analytics' }).waitFor();
  await verifyLiveAndDemoSources();

  await page.setViewportSize({ width: 390, height: 844 });
  await checkReducedMotion(page, run.platformUrl);
  await mapButton('CV-401').waitFor();
  assert.ok(await page.locator('body').evaluate((body) => body.scrollWidth <= innerWidth + 1));
  await screenshot('blue-mobile-overview');
  await mapButton('CV-401').click();
  await waitForModel();
  const picker = page.getByRole('combobox', { name: 'Inspect component' });
  await picker.selectOption({ index: 1 });
  await checkModelFullscreen(page, false);
  assert.ok(await page.locator('.sf-main').evaluate((main) => main.scrollWidth <= main.clientWidth + 1));
  await screenshot('blue-mobile-model');
  await button('Open navigation').click();
  await nav('maintenance').click();
  await page.locator('[data-plan-status="recommended"]').waitFor();
  await page.waitForFunction(() => document.querySelector('.sf-sidebar').getBoundingClientRect().right <= 0);
  assert.ok(await page.locator('.sf-main').evaluate((main) => main.scrollWidth <= main.clientWidth + 1));
  assert.deepEqual(errors, []);
  console.log('All six models, animated factory flow, fault inspection, native and fallback fullscreen, live telemetry, daily profits, exports, print and reduced-motion mobile navigation passed.');
} finally { await run.close(); }
