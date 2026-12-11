import { fixture } from './runtime.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const run = await fixture({ width: 540, height: 420 });
try {
  const p = run.page;
  await p.addInitScript({
    content:
      fs.readFileSync('node_modules/iwer/build/iwer.min.js', 'utf8') +
      `
 window.testHeadset=new IWER.XRDevice(IWER.metaQuest3,{stereoEnabled:false});testHeadset.installRuntime();
 window.observed=[];window.__THREE_DEVTOOLS__=new EventTarget();__THREE_DEVTOOLS__.addEventListener('observe',e=>observed.push(e.detail));
 `,
  });
  await p.addInitScript(() => {
    window.writtenText = new WeakMap();
    window.planningTiers = new Set();
    const { fillRect, fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {
      if (x === 0 && y === 0 && w === this.canvas.width && h === this.canvas.height)
        writtenText.set(this.canvas, []);
      return fillRect.call(this, x, y, w, h);
    };
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      const lines = writtenText.get(this.canvas);
      lines?.push(args[0]);
      if (args[0] === 'Plan maintenance' && lines?.includes('P-101   /   FAILURE RISK')) {
        for (const tier of ['Low', 'Medium', 'High', 'Unknown']) {
          if (lines.includes(tier)) planningTiers.add(tier);
        }
      }
      return fillText.apply(this, args);
    };
  });
  await p.goto(run.url);
  const enter = p.getByRole('button', { name: 'Enter VR', exact: true });
  await enter.click();
  await p.waitForFunction(
    () => observed.some((o) => o.isScene && o.getObjectByName('VR factory inspection')),
    {},
    { timeout: 30000 },
  );
  await p.evaluate(() => {
    const scene = observed.find((s) => s.isScene && s.getObjectByName('VR factory inspection'));
    const renderer = observed.find((o) => o.isWebGLRenderer);
    window.cameraTest = renderer.xr.getCamera();
    window.rigTest = cameraTest.parent;
    window.worldTest = scene.getObjectByName('VR factory inspection');
    window.slateTest = worldTest.getObjectByName('Inspection tablet');
    window.riskCard = worldTest.getObjectByName('P-101 failure risk');
    window.faultCard = worldTest.getObjectByName('Fault location');
    window.planningBoard = worldTest.getObjectByName('Maintenance dashboard');
    window.panelText = (mesh) => writtenText.get(mesh.material.map.image);
    window.modeColor = (action) => {
      const s = slateTest.userData.sign,
        b = s.buttons.find((b) => b.action === action);
      return Array.from(s.ctx.getImageData(b.x + 2, b.y + 2, 1, 1).data);
    };
    window.headTest = () => cameraTest.getWorldPosition(rigTest.position.clone()).toArray();
    window.aimTest = (kind, value) => {
      let target = rigTest.position.clone();
      if (kind === 'sensor') {
        const mesh = worldTest.children.find((o) => o.userData.sensor === value && o.visible);
        mesh.getWorldPosition(target);
      } else if (['mode', 'risk', 'planner'].includes(kind)) {
        const mesh = kind === 'mode' ? slateTest : kind === 'risk' ? riskCard : planningBoard;
        const sign = mesh.userData.sign;
        // The risk panel displays a cropped canvas whose visible height changes with severity.
        const visibleHeight = sign.canvas.height * mesh.material.map.repeat.y;
        const b = value && sign.buttons.find((button) => button.action === value);
        if (value && !b) throw new Error('Missing XR action ' + value);
        // The top-left margin is a noninteractive point on the board.
        const x = b ? b.x + b.w / 2 : 8;
        const y = b ? b.y + b.h / 2 : 8;
        target.set(x / sign.canvas.width - 0.5, 0.5 - y / visibleHeight, 0);
        mesh.localToWorld(target);
      } else {
        target.fromArray(value);
      }
      rigTest.worldToLocal(target);
      const d =
        kind === 'sky' ? target.clone().set(0, -0.22, 0) : target.clone().set(0.035, 0.17, 0.12);
      const origin = target.clone().add(d);
      const c =
        testHeadset.primaryInputMode === 'hand'
          ? testHeadset.hands.right
          : testHeadset.controllers.right;
      c.position.set(origin.x, origin.y, origin.z);
      const direction = d.multiplyScalar(-1).normalize();
      const q = rigTest.quaternion
        .clone()
        .setFromUnitVectors(target.clone().set(0, 0, -1), direction);
      c.quaternion.set(q.x, q.y, q.z, q.w);
    };
  });
  async function frames(n) {
    await p.evaluate(
      (n) =>
        new Promise((done) => {
          function f() {
            if (--n <= 0) done();
            else testHeadset.activeSession.requestAnimationFrame(f);
          }
          testHeadset.activeSession.requestAnimationFrame(f);
        }),
      n,
    );
  }
  async function press(name) {
    for (const value of [1, 0]) {
      await p.evaluate(
        ([n, v]) => {
          if (n === 'pinch') testHeadset.hands.right.updatePinchValue(v);
          else testHeadset.controllers.right.updateButtonValue(n, v);
        },
        [name, value],
      );
      await frames(3);
    }
  }
  async function stick(which, x, y) {
    await p.evaluate(
      ([w, x, y]) => testHeadset.controllers[w].updateAxes('thumbstick', x, y),
      [which, x, y],
    );
  }
  const head = () => p.evaluate(() => headTest());
  const yaw = () => p.evaluate(() => rigTest.rotation.y);
  const horizontalDistance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  await frames(4);
  assert.ok(
    await p.evaluate(() => {
      const pos = cameraTest.worldToLocal(riskCard.position.clone());
      return (
        pos.x < -0.4 &&
        pos.z < -0.75 &&
        panelText(riskCard).includes('Low') &&
        !panelText(riskCard).includes('Plan maintenance') &&
        !faultCard.visible &&
        !panelText(riskCard).some((t) => t.includes('threshold'))
      );
    }),
  );
  console.log('Left-side machine risk reads Low on nominal telemetry');
  const activeColor = await p.evaluate(() => modeColor('mode:0'));
  assert.equal(await p.evaluate(() => slateTest.visible), false);
  assert.equal(
    await p.evaluate(() =>
      worldTest.children.some(
        (o) => o.userData.sign?.canvas.height === 149 || o.userData.action?.startsWith('visit'),
      ),
    ),
    false,
  );
  await p.evaluate(() => aimTest('sensor', 'P1'));
  await press('trigger');
  assert.ok(
    await p.evaluate(() =>
      worldTest.children.some((o) => o.visible && o.userData.sensor === 'P1' && o.scale.x > 0.45),
    ),
  );
  console.log('Right trigger opens P1 bearing measurements without a navigation dock');

  await press('a-button');
  assert.ok(await p.evaluate(() => slateTest.visible));
  await p.evaluate(() => aimTest('mode', 'mode:1'));
  await press('trigger');
  assert.deepEqual(await p.evaluate(() => modeColor('mode:1')), activeColor);
  await press('squeeze');
  assert.deepEqual(await p.evaluate(() => modeColor('mode:2')), activeColor);
  await p.evaluate(() => aimTest('mode', 'Rising vibration'));
  await press('trigger');
  assert.deepEqual(await p.evaluate(() => modeColor('Rising vibration')), activeColor);
  await p.evaluate(() => aimTest('mode', 'mode:3'));
  await press('trigger');
  await p.waitForFunction(() => panelText(riskCard)?.includes('High') && faultCard.visible, null, {
    timeout: 45000,
  });
  assert.ok(
    await p.evaluate(() => {
      const risk = panelText(riskCard),
        fault = panelText(faultCard);
      const leader = worldTest.getObjectByName('Fault location leader');
      const scene = observed.find((s) => s.isScene && s.getObjectByName('VR factory inspection'));
      const anchor = scene.getObjectByName('P1 internal inspection anchor');
      const start = rigTest.position
        .clone()
        .fromBufferAttribute(leader.geometry.attributes.position, 0);
      return (
        risk.some((s) => s.includes('modeled failure threshold')) &&
        risk.some((s) => /[0-9].*–.*[0-9]|Threshold reached/.test(s)) &&
        fault.some((s) => s.includes('P1') && /bearing/i.test(s)) &&
        fault.some((s) => s.includes('Horizontal velocity RMS') && s.includes('mm/s')) &&
        anchor &&
        anchor.getWorldPosition(rigTest.position.clone()).distanceTo(start) < 0.003
      );
    }),
  );
  console.log(
    'VR tablet creates High simulated risk, a modeled time window and a measured callout at the exploded P1 bearing',
  );
  assert.ok(await p.evaluate(() => planningTiers.has('Medium') && planningTiers.has('High')));
  const planningOrigin = await head();
  await p.evaluate(() => aimTest('risk', 'maintenance-open'));
  await press('trigger');
  assert.equal(await p.evaluate(() => planningBoard.visible), true);
  const urgentPlan = await p.evaluate(() => panelText(planningBoard).join(' '));
  assert.match(urgentPlan, /No feasible repair window/);
  assert.match(urgentPlan, /P1/);
  assert.match(urgentPlan, /Africa\/Casablanca/);
  assert.match(urgentPlan, /Finish before/);
  await p.evaluate(() => aimTest('planner', 'maintenance-back'));
  await press('trigger');
  if (!(await p.evaluate(() => slateTest.visible))) await press('a-button');
  await p.evaluate(() => aimTest('mode', 'Progressive bearing wear'));
  await press('trigger');
  assert.deepEqual(await p.evaluate(() => modeColor('Progressive bearing wear')), activeColor);
  await p.waitForFunction(() => panelText(riskCard)?.includes('High'), null, { timeout: 45000 });
  await p.evaluate(() => aimTest('risk', 'maintenance-open'));
  await press('trigger');
  await p.waitForFunction(
    () =>
      planningBoard.visible && panelText(planningBoard)?.some((s) => /recommended repair/i.test(s)),
  );
  const planText = await p.evaluate(() => panelText(planningBoard).join(' '));
  assert.match(planText, /maintenance planning/i);
  assert.match(planText, /P1/);
  assert.match(planText, /finish before|deadline/i);
  assert.match(planText, /Expected yield/);
  assert.match(planText, /Africa\/Casablanca/);
  assert.match(planText, /of rated output/);
  assert.match(planText, /lost output/i);
  assert.match(planText, /compare repair dates|alternative/i);
  assert.match(planText, /\d[\d.,]*\s*%/);
  assert.match(planText, /\d{2} [A-Z][a-z]{2} \d{4},? \d{2}:\d{2}/);
  assert.match(planText, /Feasibility/);
  if (await p.evaluate(() => panelText(planningBoard).includes('Later dates'))) {
    await p.evaluate(() => aimTest('planner', 'maintenance-page:1'));
    await press('trigger');
    assert.ok(await p.evaluate(() => panelText(planningBoard).includes('Earlier dates')));
    await p.evaluate(() => aimTest('planner', 'maintenance-page:0'));
    await press('trigger');
    assert.ok(await p.evaluate(() => !panelText(planningBoard).includes('Earlier dates')));
  }
  await p.evaluate(() => aimTest('planner', null));
  await press('trigger');
  await p.evaluate(() => aimTest('floor', [2.6, 0, 2.7]));
  await press('trigger');
  await press('squeeze');
  assert.equal(await p.evaluate(() => planningBoard.visible), true);
  assert.ok(horizontalDistance(planningOrigin, await head()) < 0.025);
  assert.deepEqual(await p.evaluate(() => modeColor('mode:3')), activeColor);

  await p.evaluate(() => {
    testHeadset.primaryInputMode = 'hand';
  });
  await frames(3);
  await p.evaluate(() => aimTest('planner', 'maintenance-back'));
  await press('pinch');
  assert.equal(await p.evaluate(() => planningBoard.visible), false);
  await p.evaluate(() => aimTest('risk', 'maintenance-open'));
  await press('pinch');
  assert.equal(await p.evaluate(() => planningBoard.visible), true);
  await p.evaluate(() => {
    testHeadset.primaryInputMode = 'controller';
  });
  await frames(3);
  await p.evaluate(() => aimTest('planner', 'maintenance-back'));
  await press('trigger');
  assert.equal(await p.evaluate(() => planningBoard.visible), false);
  assert.ok(horizontalDistance(planningOrigin, await head()) < 0.025);
  assert.ok(
    await p.evaluate(() =>
      worldTest.children.some((o) => o.visible && o.userData.sensor === 'P1' && o.scale.x > 0.45),
    ),
  );
  console.log(
    'Controller and hand open and dismiss risk-triggered maintenance planning while preserving the factory pose and inspection',
  );
  if (!(await p.evaluate(() => slateTest.visible))) await press('a-button');
  await p.evaluate(() => aimTest('mode', 'Nominal load'));
  await press('trigger');
  await p.waitForFunction(() => panelText(riskCard)?.includes('Low') && !faultCard.visible, null, {
    timeout: 45000,
  });
  await press('a-button');
  assert.equal(await p.evaluate(() => slateTest.visible), false);
  console.log('Optional tablet selects X-ray, and the controller grip cycles the visualization');

  await p.evaluate(() => aimTest('floor', [2.6, 0, 2.7]));
  await press('trigger');
  let start = await head();
  assert.ok(horizontalDistance(start, [2.6, 0, 2.7]) < 0.03);
  await p.evaluate(() => aimTest('floor', [1.55, 0, 0.7]));
  await press('trigger');
  assert.ok(horizontalDistance(start, await head()) < 0.01);
  console.log(
    'Controller teleports to arbitrary open floor and rejects machine-footprint landings',
  );

  const initialYaw = await yaw();
  await stick('left', 1, 0);
  await frames(7);
  await stick('left', 0, 0);
  await frames(2);
  assert.ok(horizontalDistance(start, await head()) > 0.025);
  assert.ok(Math.abs(initialYaw - (await yaw())) < 0.01);
  start = await head();
  await stick('left', 0, -1);
  await frames(7);
  await stick('left', 0, 0);
  await frames(2);
  assert.ok(horizontalDistance(start, await head()) > 0.025);
  start = await head();
  await stick('right', 1, 0);
  await frames(7);
  assert.ok(Math.abs((await yaw()) - initialYaw + Math.PI / 6) < 0.01);
  assert.ok(horizontalDistance(start, await head()) < 0.025);
  await stick('right', 0, 0);
  await frames(2);
  console.log('Left stick walks and strafes, right stick snap-turns once about the headset');

  await p.evaluate(() => {
    testHeadset.primaryInputMode = 'hand';
  });
  await frames(5);
  await p.evaluate(() => aimTest('sky', [2.5, 3, 2]));
  await press('pinch');
  assert.ok(await p.evaluate(() => slateTest.visible));
  await p.evaluate(() => aimTest('sky', [2.5, 3, 2]));
  await press('pinch');
  assert.equal(await p.evaluate(() => slateTest.visible), false);
  await p.evaluate(() => aimTest('floor', [-2.7, 0, 1.3]));
  await press('pinch');
  assert.ok(horizontalDistance(await head(), [-2.7, 0, 1.3]) < 0.03);
  console.log('Tracked-hand pinches open the tablet and teleport on the factory floor');

  await p.evaluate(() => testHeadset.activeSession.end());
  await p.waitForFunction(() => !testHeadset.activeSession);
  await enter.waitFor();
  console.log('Desktop factory restored after headset exit');
} finally {
  await run.close();
}
