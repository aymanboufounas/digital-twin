import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
const here = dirname(fileURLToPath(import.meta.url)),
  dest = resolve(process.argv[2] || 'rendered'),
  ids = process.argv[3] ? [Number(process.argv[3])] : [0, 1];
const scratch = await mkdtemp(join(tmpdir(), 'p101-film-'));
await mkdir(dest, { recursive: true });
const js = join(scratch, 'film.js');
await build({
  entryPoints: [join(here, 'scene.ts')],
  outfile: js,
  bundle: true,
  format: 'iife',
  minify: true,
  loader: { '.tsx': 'tsx' },
  jsx: 'automatic',
  logLevel: 'silent',
});
const path = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const browser = await chromium.launch({
  executablePath: path,
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--use-gl=angle',
    '--disable-dev-shm-usage',
  ],
});
const fonts = await Promise.all(
  [
    ['Barlow', 'barlow', 500],
    ['Barlow', 'barlow', 600],
    ['Barlow', 'barlow', 700],
    ['Plex', 'ibm-plex-mono', 400],
    ['Plex', 'ibm-plex-mono', 500],
  ].map(async ([name, pkg, weight]) => {
    const bytes = await readFile(
      join(
        here,
        '../node_modules/@fontsource',
        pkg,
        'files',
        pkg + '-latin-' + weight + '-normal.woff2',
      ),
    );
    return { name, weight: String(weight), data: bytes.toString('base64') };
  }),
);
try {
  for (const id of ids) {
    if (id !== 0 && id !== 1) throw Error('Film index must be 0 or 1');
    const shots = JSON.parse(await readFile(join(here, 'film' + id + '.json'), 'utf8')),
      n = Math.ceil(shots.at(-1).end * 24);
    const page = await browser.newPage();
    await page.setContent('<title>SmartFactory Twin film render</title>');
    await page.evaluate(async (list) => {
      for (const f of list) {
        const font = new FontFace(f.name, 'url(data:font/woff2;base64,' + f.data + ')', {
          weight: f.weight,
        });
        await font.load();
        document.fonts.add(font);
      }
    }, fonts);
    await page.addScriptTag({ path: js });
    const movie = join(dest, id ? 'P101-inspection.mp4' : 'P101-assembly.mp4');
    const enc = spawn(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        '24',
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        '-i',
        join(here, 'audio/film' + id + '.wav'),
        '-vf',
        'format=yuv420p',
        '-c:v',
        'libx264',
        '-threads',
        '3',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-af',
        'loudnorm=I=-17:TP=-1.5:LRA=8',
        '-movflags',
        '+faststart',
        '-metadata',
        'title=' + (id ? 'P-101 · Inspection d’un palier' : 'P-101 · Le groupe motopompe'),
        '-metadata',
        'comment=Narration française de synthèse : Piper / SIWIS (CC BY 4.0). Données simulées.',
        movie,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    );
    const ended = once(enc, 'exit');
    for (let i = 0; i < n; i += 4) {
      const frames = await page.evaluate(
        ({ id, shots, i, n }) =>
          Array.from({ length: Math.min(4, n - i) }, (_, j) =>
            window.renderTwinFrame(id, i + j, shots),
          ),
        { id, shots, i, n },
      );
      for (const encoded of frames)
        if (!enc.stdin.write(Buffer.from(encoded, 'base64'))) await once(enc.stdin, 'drain');
      if (i % 120 === 0) console.log('Film', id + 1, '·', i, '/', n);
    }
    enc.stdin.end();
    const [status] = await ended;
    if (status !== 0) throw Error('FFmpeg failed with ' + status);
    await page.close();
    console.log('Wrote', movie);
  }
} finally {
  await browser.close();
  await rm(scratch, { recursive: true, force: true });
}
