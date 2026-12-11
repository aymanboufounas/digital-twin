import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Activity,
  Box,
  Boxes,
  Clapperboard,
  Download,
  Factory,
  Glasses,
  Mouse,
  SlidersHorizontal,
  SquareStack,
  Thermometer,
  Unplug,
  X,
} from 'lucide-react';
import {
  byId,
  filters,
  format,
  metrics,
  modes,
  stations,
  type Category,
  type Mode,
  type SensorId,
} from './config/sensors';
import { useFeed } from './data/store';
import { operating, read, stationStatus } from './data/telemetry';
import { SensorOverlay } from './viewer/labels';
import type { Selection } from './viewer/state';
import { xr } from './xr/store';
import { Telemetry } from './ui/Telemetry';
import { FeedControls } from './ui/FeedControls';
import { RiskPanel } from './ui/RiskPanel';
import { MaintenanceDashboard } from './ui/MaintenanceDashboard';
const Scene = lazy(() => import('./viewer/Scene'));
const modeIcons = [Box, SquareStack, Thermometer, Boxes];
class GraphicsBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onFail: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function graphicsUnavailable() {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('webgl2');
    if (!context) return true;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return false;
  } catch {
    return true;
  }
}

function Fallback() {
  const s = useFeed(),
    [id, setId] = useState<SensorId>('M1');
  return (
    <div className="fallback">
      <div>
        <Unplug size={22} />
        <h3>3D graphics unavailable</h3>
        <p>Enable WebGL 2 or inspect the sensor feed below.</p>
      </div>
      <label>
        Sensor{' '}
        <select value={id} onChange={(e) => setId(e.target.value as SensorId)}>
          {stations.map((st) => (
            <option value={st.id} key={st.id}>
              {st.id} · {st.name}
            </option>
          ))}
        </select>
      </label>
      <dl className="readings">
        {byId[id].keys.map((k) => {
          const v = read(s, id, k);
          return (
            <div key={k}>
              <dt>{metrics[k].name}</dt>
              <dd>
                {format(k, v)} {v !== undefined && metrics[k].unit}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
function OperatingStatus() {
  const s = useFeed(),
    status = operating(s);
  return (
    <span className={'operating ' + status.toLowerCase()}>
      <i />
      {status}
    </span>
  );
}
function Footer() {
  const s = useFeed(),
    n = stations.filter((st) => stationStatus(s, st.id) !== 'Offline').length;
  return (
    <footer className="page-footer">
      <span>
        <i className={n ? 'connected' : ''} />
        {n} / {stations.length} stations online
      </span>
      <span>
        {s.source === 'simulation' ? 'Simulated measurements' : s.link + ' · Live measurements'}{' '}
        <span className="foot-sep">/</span>{' '}
        {s.last
          ? 'Updated ' + new Date(s.last).toLocaleTimeString('en-GB', { hour12: false })
          : 'Awaiting measurements'}
      </span>
    </footer>
  );
}
function SourceStatus() {
  const s = useFeed();
  return <span>{s.source === 'simulation' ? 'Simulation' : 'Live feed · ' + s.link}</span>;
}

function ProjectFiles() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="file-action" onClick={() => dialog.current?.showModal()}>
        <Download size={16} /> Project files
      </button>
      <dialog
        ref={dialog}
        className="files-dialog"
        aria-labelledby="file-title"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="files-inner">
          <div className="dialog-heading">
            <h2 id="file-title">Project files</h2>
            <button
              autoFocus
              aria-label="Close project files"
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </div>
          <a href="./output/SmartFactory-Twin.zip" download>
            <Download size={19} />
            <span>
              Source code &amp; offline demo
              <small>ZIP · Includes setup guide and sensor bridge</small>
            </span>
          </a>
          <a href="./output/P101-assembly.mp4">
            <Clapperboard size={19} />
            <span>
              Pump assembly walkthrough<small>MP4 · French captions</small>
            </span>
          </a>
          <a href="./output/P101-inspection.mp4">
            <Clapperboard size={19} />
            <span>
              Bearing inspection walkthrough<small>MP4 · French captions</small>
            </span>
          </a>
        </div>
      </dialog>
    </>
  );
}

export default function App({ onDashboard }: { onDashboard?: () => void }) {
  const [mode, setMode] = useState<Mode>('Solid');
  const [filter, setFilter] = useState<Category>('Bearing stations');
  const [selection, setSelection] = useState<Selection>(null);
  const [immersive, setImmersive] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(graphicsUnavailable);
  const [low, setLow] = useState(false);
  const [amplified, setAmplified] = useState(false);
  const [vr, setVR] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [notice, setNotice] = useState('');
  const [options, setOptions] = useState(false);
  const [hint, setHint] = useState(true);
  const [planning, setPlanning] = useState(() => location.hash === '#maintenance');
  const planningVisited = useRef(false);
  const stage = useRef<HTMLElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const optionArea = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const clear = useCallback(() => setSelection(null), []);
  const select = useCallback((id: SensorId, part = byId[id].part) => {
    setSelection((prev) => (prev?.id === id && prev.part === part ? null : { id, part }));
  }, []);
  const sceneReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    const syncRoute = () => setPlanning(location.hash === '#maintenance');
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  useEffect(() => {
    if (!planning && planningVisited.current) {
      const focusTarget = document.querySelector<HTMLElement>(
        '[data-open-planner], .hud-button[aria-label="View options"]',
      );
      focusTarget?.focus({ preventScroll: true });
    }
    planningVisited.current = planning;
    document.title = planning ? 'Maintenance planner · P-101' : 'P-101 · SmartFactory Twin';
  }, [planning]);

  function openPlanner() {
    history.pushState({ ...history.state, openedFromFactory: true }, '', '#maintenance');
    setOptions(false);
    setPlanning(true);
  }
  const backToFactory = useCallback(() => {
    if (history.state?.openedFromFactory) history.back();
    else {
      history.replaceState(history.state, '', location.pathname + location.search);
      setPlanning(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const supported =
          window.isSecureContext && (await navigator.xr?.isSessionSupported('immersive-vr'));
        if (alive) setVR(!!supported);
      } catch {
        if (alive) setVR(false);
      }
    };
    void check();
    navigator.xr?.addEventListener('devicechange', check);
    const unsub = xr.subscribe((s, prev) => {
      if (s.session === prev.session) return;
      setImmersive(!!s.session);
      setOptions(false);
      clear();
    });
    return () => {
      alive = false;
      unsub();
      navigator.xr?.removeEventListener('devicechange', check);
    };
  }, [clear]);

  const enter = useCallback(async () => {
    if (!vr || failed || !ready || requesting || immersive) return;
    setRequesting(true);
    try {
      await xr.enterVR();
      setNotice('');
    } catch {
      setNotice(
        'Couldn’t start VR. Check the headset connection and browser permission, then try again.',
      );
    } finally {
      setRequesting(false);
    }
  }, [vr, failed, ready, requesting, immersive]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.repeat ||
        document.querySelector('dialog[open]')
      )
        return;
      if (planning) {
        if (e.key === 'Escape') backToFactory();
        return;
      }
      if (e.key === 'Escape') {
        if (options) {
          setOptions(false);
          toggle.current?.focus();
        } else clear();
        return;
      }
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('input,select,textarea,[contenteditable=true]')
      )
        return;
      if (e.key.toLowerCase() === 'v') void enter();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [clear, enter, options, planning, backToFactory]);

  useEffect(() => {
    if (!options) return;
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !optionArea.current?.contains(e.target)) setOptions(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [options]);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (document.fullscreenEnabled && stage.current?.requestFullscreen) {
      // An embedded host can deny fullscreen. The factory already fills its viewport.
      void stage.current.requestFullscreen().catch(() => {});
    }
  }

  return (
    <main
      ref={stage}
      className="factory-stage"
      aria-label={planning ? 'Maintenance planning' : 'Factory inspection'}
    >
      <div className={'scene-area' + (planning ? ' behind-planner' : '')} inert={planning}>
        <div
          className="canvas-host"
          onPointerDown={() => setHint(false)}
          onWheel={() => setHint(false)}
          onDoubleClick={toggleFullscreen}
        >
          {failed ? (
            <Fallback />
          ) : (
            <GraphicsBoundary onFail={() => setFailed(true)} fallback={<Fallback />}>
              <Suspense fallback={<div className="loading">Loading the factory…</div>}>
                <Scene
                  paused={planning && !immersive}
                  mode={mode}
                  setMode={setMode}
                  selection={selection}
                  select={select}
                  labels={labels}
                  low={low}
                  amplified={amplified}
                  clear={clear}
                  onReady={sceneReady}
                />
              </Suspense>
            </GraphicsBoundary>
          )}
        </div>
        {ready && !failed && !immersive && (
          <SensorOverlay
            mode={mode}
            root={labels}
            filter={filter}
            selection={selection}
            onSelect={select}
            onClose={clear}
          />
        )}
        {!immersive && (
          <>
            <header className="factory-hud">
              <div className="inspection-panel">
                <div className="asset-plate">
                  <div className="plant-label">
                    <Factory size={15} aria-hidden="true" /> COSUMAR <i /> PROCESS WATER
                  </div>
                  <h1>
                    <span>P-101</span> Centrifugal pump
                  </h1>
                  <div className="asset-status">
                    <OperatingStatus />
                    <SourceStatus />
                  </div>
                </div>
                <RiskPanel
                  onPlan={openPlanner}
                  mode={mode}
                  onExplode={
                    failed || !ready
                      ? undefined
                      : () => {
                          setMode('Exploded');
                          clear();
                          setOptions(false);
                          setHint(false);
                        }
                  }
                />
              </div>
              <div className="hud-actions" ref={optionArea}>
                {onDashboard && <button className="hud-button" onClick={onDashboard}><Factory size={17} /> Factory dashboard</button>}
                {vr && !failed && (
                  <button
                    className="hud-button vr-button"
                    disabled={!ready || requesting}
                    onClick={enter}
                  >
                    <Glasses size={17} /> {requesting ? 'Entering…' : 'Enter VR'}
                  </button>
                )}
                <button
                  ref={toggle}
                  type="button"
                  className="hud-button"
                  aria-label="View options"
                  aria-expanded={options}
                  aria-controls="view-options"
                  onClick={() => setOptions(!options)}
                >
                  {options ? <X size={17} /> : <SlidersHorizontal size={17} />}{' '}
                  <span>View options</span>
                </button>
                {options && (
                  <aside className="options-panel" id="view-options" aria-label="View options">
                    {!failed && (
                      <>
                        <fieldset className="mode-field">
                          <legend>Visualization</legend>
                          <div className="mode-tabs">
                            {modes.map((m, i) => {
                              const Icon = modeIcons[i];
                              return (
                                <button
                                  key={m}
                                  aria-pressed={mode === m}
                                  onClick={() => setMode(m)}
                                >
                                  <Icon size={16} />
                                  {m}
                                </button>
                              );
                            })}
                          </div>
                        </fieldset>
                        <div className="filter-row">
                          <label htmlFor="filter">Sensor filter</label>
                          <select
                            id="filter"
                            value={filter}
                            onChange={(e) => {
                              setFilter(e.target.value as Category);
                              clear();
                            }}
                          >
                            {filters.map((f) => (
                              <option key={f} value={f}>
                                {f === 'Hidden' ? 'Hide labels' : f}
                              </option>
                            ))}
                          </select>
                        </div>
                        <label className="check-row">
                          <input
                            type="checkbox"
                            checked={amplified}
                            onChange={(e) => setAmplified(e.target.checked)}
                          />{' '}
                          Amplified vibration
                        </label>
                        <label className="check-row">
                          <input
                            type="checkbox"
                            checked={low}
                            onChange={(e) => setLow(e.target.checked)}
                          />{' '}
                          Lower rendering quality
                        </label>
                      </>
                    )}
                    <details>
                      <summary>Telemetry source</summary>
                      <FeedControls />
                    </details>
                    <details>
                      <summary>Operating measurements</summary>
                      <Telemetry />
                      <Footer />
                    </details>
                    {!failed && (
                      <details>
                        <summary>Controls</summary>
                        <dl className="bindings">
                          <dt>Mouse</dt>
                          <dd>
                            Drag to look, scroll to walk, right-drag to move. Click equipment to
                            inspect it. Double-click the scene to toggle browser fullscreen where
                            available.
                          </dd>
                          <dt>Touch</dt>
                          <dd>
                            Drag with one finger to look or two to move. Tap equipment to inspect
                            it.
                          </dd>
                          <dt>VR</dt>
                          <dd>
                            Use Enter VR or press V with a connected headset. Move with the left
                            stick and turn with the right. Point and trigger or pinch to inspect
                            equipment or teleport to the floor. Press A or X, or point upward into
                            empty space and select, to open the tablet.
                          </dd>
                        </dl>
                      </details>
                    )}
                    {import.meta.env.VITE_PROJECT_DOWNLOADS === '1' && <ProjectFiles />}
                  </aside>
                )}
              </div>
            </header>
            {!failed && (
              <div className="scene-legend">
                {mode === 'Thermal' && (
                  <div className="thermal-key">
                    <span>Surface estimate</span>
                    <div />
                    <span>
                      20 °C <b>90 °C</b>
                    </span>
                  </div>
                )}
                {amplified && (
                  <div className="amplified">
                    <Activity size={14} /> Vibration exaggerated ×1,350
                  </div>
                )}
              </div>
            )}
            {ready && !failed && hint && !options && (
              <div className="gesture-hint">
                <Mouse size={15} aria-hidden="true" />
                <span className="mouse-copy">
                  Drag to look <i>·</i> Scroll to walk <i>·</i> Right-drag to move <i>·</i> Click to
                  inspect
                </span>
                <span className="touch-copy">
                  Drag to look <i>·</i> Two fingers to move <i>·</i> Tap to inspect
                </span>
              </div>
            )}
            {notice && (
              <div className="toast" role="status">
                {notice}
              </div>
            )}
          </>
        )}
      </div>
      {planning && <MaintenanceDashboard onBack={backToFactory} />}
    </main>
  );
}
