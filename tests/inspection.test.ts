import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshStandardMaterial, Object3D, Raycaster, Vector3 } from 'three';
import { createAssembly } from '../src/model/assembly';
import { empty } from '../src/data/telemetry';
import { factoryEntrance } from '../src/viewer/state';

test('coexisting alerts color their own housing or insert and clear on stale telemetry', (t) => {
  // Only the two printed nameplates use canvas when constructing this scene.
  const ctx = { fillRect() {}, strokeRect() {}, fillText() {} };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => ctx }) },
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'document'));

  const asset = createAssembly();
  t.after(() => asset.dispose());
  const snapshot = empty('simulation', 1000);
  const sample = (value: number) => ({ value, time: snapshot.now });
  snapshot.readings = {
    P1: { vibrationH: sample(5.5) },
    P2: { temperature: sample(80) },
    WT1: { windingTemperature: sample(120) },
    ST1: { sealTemperature: sample(75) },
    PT1: { suctionPressure: sample(7) },
  };
  function levels(region: Object3D) {
    const found = new Set<string | undefined>();
    region.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) {
        found.add(o.material.userData.riskLevel);
      }
    });
    return [...found];
  }
  function checkSightLines(mode: 'Solid' | 'Exploded') {
    asset.root.updateMatrixWorld(true);
    const [x, z] = factoryEntrance;
    const eye = new Vector3(x, 1.48, z);
    for (const id of ['M1', 'M2', 'P1', 'P2', 'WT1', 'ST1'] as const) {
      const anchor = asset.faultAnchor(id, mode);
      const direction = anchor.getWorldPosition(new Vector3()).sub(eye).normalize();
      const ray = new Raycaster(eye, direction);
      const visible = ray.intersectObject(asset.root, true).find(({ object }) => {
        return object instanceof Mesh && object.material.visible && !object.material.transparent;
      });
      assert.ok(visible && anchor.parent!.getObjectById(visible.object.id), mode + ' ' + id);
    }
  }
  const p1 = asset.faultAnchor('P1', 'Exploded');
  const assembled = p1.getWorldPosition(new Vector3());
  asset.appearance('Solid', 'bearings', snapshot);
  checkSightLines('Solid');
  const conditions = { P1: 'high', P2: 'medium', WT1: 'high', ST1: 'medium' } as const;
  for (const station of Object.keys(conditions) as (keyof typeof conditions)[]) {
    assert.deepEqual(levels(asset.faultAnchor(station, 'Solid').parent!), [conditions[station]]);
    assert.deepEqual(levels(asset.faultAnchor(station, 'Exploded').parent!), [undefined]);
  }
  assert.equal(asset.faultAnchor('PT1', 'Exploded'), asset.anchors.PT1);

  for (let n = 0; n < 90; n++) asset.tick(1 / 60, snapshot, 'Exploded', false);
  asset.appearance('Exploded', 'bearings', snapshot);
  checkSightLines('Exploded');
  assert.ok(p1.getWorldPosition(new Vector3()).distanceTo(assembled) > 0.3);
  for (const station of Object.keys(conditions) as (keyof typeof conditions)[]) {
    assert.deepEqual(levels(asset.faultAnchor(station, 'Solid').parent!), [undefined]);
    const region = asset.faultAnchor(station, 'Exploded').parent!;
    assert.deepEqual(levels(region), [conditions[station]]);
    const mesh = region.children.find((o) => o instanceof Mesh)!;
    assert.equal(asset.resolve(mesh, new Vector3())?.id, station);
  }
  asset.appearance('Exploded', null, { ...snapshot, now: 20000 });
  assert.deepEqual(levels(asset.groups.bearings), [undefined]);
  assert.deepEqual(levels(asset.groups.volute), [undefined]);
  assert.deepEqual(levels(asset.groups.motor), [undefined]);
});
