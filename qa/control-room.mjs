import assert from 'node:assert/strict';

function button(page, name) {
  return page.getByRole('button', { name, exact: true });
}

async function checkFloorArtAndArrows(floor) {
  const photos = floor.locator('[data-asset-id] img');
  assert.equal(await photos.count(), 6);
  assert.equal(await photos.evaluateAll(async images => {
    await Promise.all(images.map(img => img.decode()));
    return images.every(img => img.naturalWidth > 0 && img.naturalHeight > 0);
  }), true);
  const aligned = await floor.evaluate(root => {
    const stops = [...root.querySelectorAll('[data-asset-id]')].map(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return {x:x + width/2, y:y + height/2};
    });
    const route = [...root.querySelectorAll('.route-lines')].find(svg => svg.getBoundingClientRect().width > 0);
    return [...route.querySelectorAll('.route-direction')].map((path, index) => {
      const transform = path.getScreenCTM();
      const start = path.getPointAtLength(0).matrixTransform(transform);
      const end = path.getPointAtLength(path.getTotalLength()).matrixTransform(transform);
      const next = stops[index + 1], previous = stops[index];
      return path.hasAttribute('marker-end') &&
        (end.x - start.x) * (next.x - previous.x) + (end.y - start.y) * (next.y - previous.y) > 0;
    });
  });
  assert.deepEqual(aligned, [true, true, true, true, true], 'Each arrow should point towards the next station');
}

export async function checkFactoryFlow(page) {
  const floor = page.locator('section[data-motion]');
  await floor.waitFor();
  await checkFloorArtAndArrows(floor);
  const station = (id) => floor.locator('[role="button"][data-asset-id="' + id + '"], button[data-asset-id="' + id + '"]');
  assert.equal(await station('P-102').getAttribute('data-condition'), 'Standby');
  assert.equal(await station('C-201').getAttribute('data-condition'), 'Attention');
  const faultLink = button(page, 'Inspect fault on C-201');
  await faultLink.waitFor();
  assert.equal(await button(page, 'Inspect fault on P-102').count(), 0);
  await button(page, 'Pause floor animation').click();
  assert.equal(await floor.getAttribute('data-motion'), 'paused');
  const dash = floor.locator('.route-lines:visible .route-dashes').first();
  await page.waitForFunction((node) => node.getAnimations().every(a => a.playState === 'paused'), await dash.elementHandle());
  const resting = await dash.evaluate(node => getComputedStyle(node).strokeDashoffset);
  await button(page, 'Play floor animation').click();
  assert.equal(await floor.getAttribute('data-motion'), 'playing');
  await page.waitForFunction(([node, offset]) => getComputedStyle(node).strokeDashoffset !== offset, [await dash.elementHandle(), resting]);
}

export async function checkReducedMotion(page, url) {
  // Emulate a first visit after the previous explicit "play" preference.
  await page.evaluate(() => sessionStorage.removeItem('factory-floor-motion'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  const floor = page.locator('section[data-motion]');
  await floor.waitFor();
  await checkFloorArtAndArrows(floor);
  assert.equal(await floor.getAttribute('data-motion'), 'paused');
  assert.equal(await floor.evaluate((root) =>
    root.getAnimations({ subtree: true }).some((a) => a.playState === 'running'),
  ), false, 'Reduced motion must stop moving flow graphics');
  assert.equal(await floor.locator('[data-asset-id]').count(), 6);
  await button(page, 'Inspect fault on C-201').waitFor();
}

export async function checkModelFullscreen(page, native) {
  const enter = button(page, 'Enter fullscreen');
  const exit = button(page, 'Exit fullscreen');
  const selected = page.getByRole('combobox', { name: 'Inspect component' });
  const before = await selected.inputValue();
  if (!native) {
    await page.evaluate(() => {
      window.qaFullscreenDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'requestFullscreen');
      Object.defineProperty(Element.prototype, 'requestFullscreen', {
        configurable: true,
        value: () => Promise.reject(new DOMException('Fullscreen unavailable', 'NotAllowedError')),
      });
    });
  }
  try {
    await enter.click();
    const screen = page.locator('[data-model-fullscreen="true"]');
    await screen.waitFor();
    await exit.waitFor();
    const dimensions = await screen.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { native: Boolean(document.fullscreenElement), width: box.width, height: box.height, viewport: [innerWidth, innerHeight] };
    });
    assert.equal(dimensions.native, native);
    assert.ok(Math.abs(dimensions.width - dimensions.viewport[0]) <= 2);
    assert.ok(Math.abs(dimensions.height - dimensions.viewport[1]) <= 2);
    assert.equal(await selected.inputValue(), before);
    if (native) await exit.click();
    else await page.keyboard.press('Escape');
    await screen.waitFor({ state: 'detached' });
    await enter.waitFor();
    await page.waitForFunction((element) => document.activeElement === element, await enter.elementHandle());
    assert.equal(await selected.inputValue(), before);
  } finally {
    if (!native) {
      await page.evaluate(() => {
        if (window.qaFullscreenDescriptor) Object.defineProperty(Element.prototype, 'requestFullscreen', window.qaFullscreenDescriptor);
        else delete Element.prototype.requestFullscreen;
        delete window.qaFullscreenDescriptor;
      });
    }
  }
}

export async function checkCompressorFault(page) {
  const picker = page.getByRole('combobox', { name: 'Inspect component' });
  await page.locator('[data-inspected-part="bearing"]').waitFor();
  await page.locator('[data-inspection-phase="focused"]').waitFor();
  assert.equal(await picker.inputValue(), 'bearing');
  const fault = page.locator('[data-fault-station][data-fault-metric]').first();
  await fault.waitFor();
  assert.match(await fault.innerText(), /bearing|vibration/i);
  await button(page, 'Clear selection').click();
  assert.equal(await picker.inputValue(), '');
  await button(page, 'Locate fault').click();
  assert.equal(await picker.inputValue(), 'bearing');
  await button(page, 'Replay inspection').click();
  await page.locator('[data-inspection-phase="focused"]').waitFor();
}

export async function editDailyProfitAssumptions(page, rates) {
  await page.getByRole('spinbutton', { name: 'Selling price (MAD/t)' }).fill(String(rates.price));
  await page.getByRole('spinbutton', { name: 'Variable cost (MAD/t)' }).fill(String(rates.variable));
  await page.getByRole('spinbutton', { name: 'Daily fixed cost (MAD/day)' }).fill(String(rates.fixed));
  await page.getByRole('spinbutton', { name: 'Repair cost (MAD/repair)' }).fill(String(rates.repair));
  await button(page, 'Apply assumptions').click();
}

// CSV exports wrap each field in quotes and double any embedded quote.
function csvFields(line) {
  return [...line.matchAll(/"((?:[^"]|"")*)"(?=,|$)/g)].map(([, field]) => field.replace(/""/g, '"'));
}

export function checkDailyProfitCsv(csv, displayed, rates) {
  const [first, ...lines] = csv.trim().split(/\r?\n/);
  const columns = csvFields(first);
  const index = (name) => {
    const i = columns.indexOf(name);
    assert.notEqual(i, -1, 'Missing CSV column ' + name);
    return i;
  };
  const date = index('Day');
  const retained = columns.findIndex((c) => c.startsWith('Retained day production ('));
  assert.notEqual(retained, -1);
  const profit = index('Estimated daily profit (MAD)');
  for (const line of lines) {
    const cells = csvFields(line);
    const expected = Number(cells[retained]) * (rates.price - rates.variable) - rates.fixed - rates.repair;
    assert.ok(Math.abs(Number(cells[profit]) - expected) < .01, 'Exported profit for ' + cells[date]);
    assert.ok(Math.abs(displayed.get(cells[date]) - expected) < .01, 'Plotted profit for ' + cells[date]);
    assert.equal(Number(cells[index('Selling price (MAD/t)')]), rates.price);
    assert.equal(Number(cells[index('Variable cost (MAD/t)')]), rates.variable);
    assert.equal(Number(cells[index('Daily fixed cost (MAD)')]), rates.fixed);
    assert.equal(Number(cells[index('Repair cost (MAD)')]), rates.repair);
  }
}
