import { useState } from 'react';
import { Play, Square, Radio, Check } from 'lucide-react';
import { feed, useFeed } from '../data/store';
import { scenarios, type Scenario } from '../data/simulation';
export function FeedControls() {
  const s = useFeed(),
    [endpoint, setEndpoint] = useState(feed.endpoint),
    [error, setError] = useState('');
  function connect() {
    try {
      const u = new URL(endpoint);
      if (!['ws:', 'wss:'].includes(u.protocol) || u.username || u.password) throw Error();
      if (
        location.protocol === 'https:' &&
        u.protocol === 'ws:' &&
        !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
      ) {
        setError('Use wss:// for a remote endpoint on this HTTPS page.');
        return;
      }
      feed.start('live', u.href);
      setError('');
    } catch {
      setError('Enter a WebSocket URL beginning with ws:// or wss://.');
    }
  }
  return (
    <div className="feed-controls">
      <h3>Telemetry source</h3>
      <button
        type="button"
        className="menu-line"
        onClick={() => {
          if (s.source !== 'simulation') feed.start();
          setError('');
        }}
      >
        <span>Local simulation</span>
        {s.source === 'simulation' && <Check size={16} />}
      </button>
      {s.source === 'simulation' && (
        <div className="sim-options">
          <label htmlFor="scenario">Operating condition</label>
          <select
            id="scenario"
            value={feed.scenario}
            onChange={(e) => feed.setScenario(e.target.value as Scenario)}
          >
            {scenarios.map((scenario) => (
              <option key={scenario}>{scenario}</option>
            ))}
          </select>
          <button
            type="button"
            className="small-action"
            onClick={() => feed.setRunning(!feed.commanded)}
          >
            {feed.commanded ? <Square size={13} /> : <Play size={13} />}{' '}
            {feed.commanded ? 'Stop simulation motor' : 'Start simulation motor'}
          </button>
        </div>
      )}
      <div className="ws-form">
        <label htmlFor="endpoint">Live WebSocket endpoint</label>
        <input
          id="endpoint"
          type="url"
          value={endpoint}
          onChange={(e) => setEndpoint(e.target.value)}
          placeholder="wss://gateway.example/telemetry"
        />
        <button type="button" onClick={connect} className="small-action">
          <Radio size={14} />
          {s.source === 'live' ? 'Reconnect' : 'Connect live feed'}
        </button>
        {s.source === 'live' && <p role="status">{s.link}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}
