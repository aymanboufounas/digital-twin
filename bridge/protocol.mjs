export const topicRoot = 'plant/P-101';
const groups = new Set([
  'M1',
  'M2',
  'P1',
  'P2',
  'PT1',
  'PT2',
  'FT1',
  'CT1',
  'VT1',
  'WT1',
  'RPM1',
  'ST1',
  'motor',
  'pump',
]);
export function adapt(topic, payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  if (topic === topicRoot + '/telemetry')
    return payload.machineId === 'P-101' &&
      payload.source === 'live' &&
      typeof payload.timestamp === 'string' &&
      payload.sensors &&
      typeof payload.sensors === 'object'
      ? payload
      : null;
  const id = topic.slice(topicRoot.length + 1);
  if (
    !topic.startsWith(topicRoot + '/') ||
    !groups.has(id) ||
    typeof payload.timestamp !== 'string' ||
    (payload.source !== undefined && payload.source !== 'live')
  )
    return null;
  const { timestamp, source, ...values } = payload;
  return { machineId: 'P-101', source: 'live', timestamp, sensors: { [id]: values } };
}
