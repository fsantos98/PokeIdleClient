/**
 * In-memory log of one account's WebSocket traffic: the newest `capacity` lines, oldest first.
 * Pure (no Electron), so the capture code in socket-capture.ts stays thin.
 */

export type FrameDirection = 'in' | 'out';

export type SocketEvent =
  | { kind: 'open'; url: string }
  | { kind: 'close'; url: string }
  | { kind: 'frame'; direction: FrameDirection; url: string; opcode: number; payload: string }
  | { kind: 'error'; url: string; message: string };

/** Lines kept per account (owner request). */
export const SOCKET_LOG_CAPACITY = 500;

/** Longest payload kept in one line; game-state frames can be large. */
export const MAX_PAYLOAD_LENGTH = 20_000;

/** WebSocket opcode for a binary frame (CDP reports its payload base64-encoded). */
const BINARY_OPCODE = 2;

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}… [${text.length - max} more chars]`;
}

/** One log line: ISO time, a direction marker and the event. Newlines are escaped. */
export function formatSocketEvent(event: SocketEvent, time: Date): string {
  const stamp = time.toISOString();
  switch (event.kind) {
    case 'open':
      return `${stamp} == open ${event.url}`;
    case 'close':
      return `${stamp} == close ${event.url}`;
    case 'error':
      return `${stamp} !! error ${event.url}: ${event.message}`;
    case 'frame': {
      const arrow = event.direction === 'in' ? '<-' : '->';
      const binary = event.opcode === BINARY_OPCODE ? '[binary base64] ' : '';
      const payload = truncate(event.payload, MAX_PAYLOAD_LENGTH).replace(/\r?\n/g, '\\n');
      return `${stamp} ${arrow} ${binary}${payload}`;
    }
  }
}

/** Fixed-size ring of lines. */
export class SocketLog {
  private readonly lines: string[] = [];

  constructor(private readonly capacity = SOCKET_LOG_CAPACITY) {}

  add(line: string): void {
    this.lines.push(line);
    if (this.lines.length > this.capacity) this.lines.splice(0, this.lines.length - this.capacity);
  }

  /** Oldest first. */
  snapshot(): readonly string[] {
    return [...this.lines];
  }
}
