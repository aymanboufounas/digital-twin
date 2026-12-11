import assert from 'node:assert/strict';
import { fixture } from './runtime.mjs';
const run = await fixture({ width: 470, height: 800 });
try {
  const page = run.page;
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (id, ...rest) {
      return ['webgl', 'webgl2', 'experimental-webgl'].includes(id)
        ? null
        : get.call(this, id, ...rest);
    };
  });
  await page.goto(run.url);
  await page.getByText('3D graphics unavailable').waitFor();
  await page.locator('.fallback select').selectOption('M2');
  assert.ok((await page.locator('.fallback .readings').innerText()).includes('mm/s'));
  assert.equal(
    await page.getByRole('button', { name: 'Enter VR' }).and(page.locator(':enabled')).count(),
    0,
  );
  console.log('WebGL-unavailable fallback retains sensor readings and units');
} finally {
  await run.close();
}
