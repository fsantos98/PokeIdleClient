import { describe, expect, it } from 'vitest';
import { formatSocketEvent, MAX_PAYLOAD_LENGTH, SocketLog } from './socket-log';

const time = new Date('2026-11-27T12:00:00.000Z');

describe('formatSocketEvent', () => {
  it('marks direction, binary frames and connection events', () => {
    const frame = { kind: 'frame', url: 'wss://x', opcode: 1, payload: '42["a"]' } as const;
    expect(formatSocketEvent({ ...frame, direction: 'in' }, time)).toBe(
      '2026-11-27T12:00:00.000Z <- 42["a"]',
    );
    expect(
      formatSocketEvent({ ...frame, direction: 'out', opcode: 2, payload: 'AQI=' }, time),
    ).toBe('2026-11-27T12:00:00.000Z -> [binary base64] AQI=');
    expect(formatSocketEvent({ kind: 'open', url: 'wss://x' }, time)).toBe(
      '2026-11-27T12:00:00.000Z == open wss://x',
    );
  });

  it('keeps each event on one line and truncates huge payloads', () => {
    const line = formatSocketEvent(
      {
        kind: 'frame',
        direction: 'in',
        url: 'wss://x',
        opcode: 1,
        payload: `a\nb${'x'.repeat(MAX_PAYLOAD_LENGTH)}`,
      },
      time,
    );
    expect(line).not.toContain('\n');
    expect(line).toContain('a\\nb');
    expect(line.endsWith('… [3 more chars]')).toBe(true);
  });
});

describe('SocketLog', () => {
  it('keeps only the newest lines, oldest first', () => {
    const log = new SocketLog(3);
    for (const line of ['1', '2', '3', '4', '5']) log.add(line);
    expect(log.snapshot()).toEqual(['3', '4', '5']);
  });
});
