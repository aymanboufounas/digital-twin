import mqtt from 'mqtt';
import { WebSocketServer, WebSocket } from 'ws';
import { adapt, topicRoot } from './protocol.mjs';
const url = process.env.MQTT_URL;
if (!url) {
  console.error('Set MQTT_URL to your broker, for example mqtt://localhost:1883.');
  process.exit(1);
}
const host = process.env.BRIDGE_HOST || '127.0.0.1',
  port = Number(process.env.BRIDGE_PORT || 8787);
const allowed = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const wss = new WebSocketServer({
  host,
  port,
  maxPayload: 65536,
  verifyClient: ({ origin }) => {
    if (!origin) return true;
    try {
      return allowed.length
        ? allowed.includes(origin)
        : ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname);
    } catch {
      return false;
    }
  },
});
const client = mqtt.connect(url, {
  username: process.env.MQTT_USERNAME,
  password: process.env.MQTT_PASSWORD,
  reconnectPeriod: 2000,
});
client.on('connect', () => client.subscribe(topicRoot + '/#', { qos: 1 }));
client.on('error', (e) => console.error('MQTT connection:', e.message));
client.on('message', (topic, bytes) => {
  if (bytes.length > 65536) return;
  let packet;
  try {
    packet = adapt(topic, JSON.parse(bytes.toString('utf8')));
  } catch {
    return;
  }
  if (!packet) return;
  const text = JSON.stringify(packet);
  for (const browser of wss.clients)
    if (browser.readyState === WebSocket.OPEN && browser.bufferedAmount < 131072)
      browser.send(text);
});
wss.on('listening', () =>
  console.log('Read-only telemetry bridge at ws://' + host + ':' + wss.address().port),
);
process.once('SIGINT', () => {
  client.end(true);
  for (const s of wss.clients) s.terminate();
  wss.close();
});
