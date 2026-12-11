import { createXRStore } from '@react-three/xr';
// Input rays use WebXR targetRaySpace for both controller triggers and hand pinches.
// The small local layout keeps controller discovery independent of third-party CDNs.
export const xr = createXRStore({
  emulate: false,
  offerSession: false,
  enterGrantedSession: false,
  controller: false,
  hand: false,
  gaze: false,
  screenInput: false,
  transientPointer: false,
  handTracking: true,
  domOverlay: false,
  foveation: 0.7,
  frameBufferScaling: 'mid',
  frameRate: (r) =>
    Array.from(r)
      .filter((v) => v <= 90)
      .sort((a, b) => b - a)[0] ?? false,
  baseAssetPath: new URL('./xr-profiles/', document.baseURI).href,
});
