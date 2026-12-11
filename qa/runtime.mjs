import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
export async function fixture(size = { width: 1280, height: 800 }) {
  const server = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: project,
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [line] = await once(server.stdout, 'data');
  const url = line.toString().trim().split(' ').at(-1);
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      args: [
        '--enable-unsafe-swiftshader',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--disable-dev-shm-usage',
      ],
    });
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
    const page = await context.newPage();
    return {
      page,
      context,
      browser,
      url: url + '#inspection',
      platformUrl: url,
      async close() {
        await browser.close();
        server.kill();
      },
    };
  } catch (e) {
    await browser?.close();
    server.kill();
    throw e;
  }
}
