import type { WebContents } from 'electron';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AccountIndex } from './layout';
import { formatSocketEvent, SocketLog, type SocketEvent } from './socket-log';

/** How long to wait after a frame before rewriting the account's log file. */
const FLUSH_DELAY_MS = 1000;

/** The log file of one account inside `dir`, numbered 1–4 like the UI. */
export function socketLogPath(dir: string, account: AccountIndex): string {
  return path.join(dir, `account-${account + 1}.log`);
}

interface WebSocketFrame {
  opcode: number;
  payloadData: string;
}

/**
 * Records one account's WebSocket traffic through the Chrome DevTools Protocol (read-only:
 * nothing is injected into the page and no frame is changed). The newest lines are kept in
 * memory and mirrored to `<dir>/account-<n>.log`, which stays in this instance's own data
 * directory. Every event is also passed to `onEvent`. DevTools can still be opened alongside.
 */
export function startSocketCapture(
  contents: WebContents,
  account: AccountIndex,
  dir: string,
  onEvent: (event: SocketEvent) => void,
): void {
  const log = new SocketLog();
  const file = socketLogPath(dir, account);
  const urls = new Map<string, string>();
  const label = `Account ${account + 1}`;

  let flushTimer: NodeJS.Timeout | undefined;
  let writing = Promise.resolve();
  const scheduleFlush = (): void => {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = undefined;
      const text = `${log.snapshot().join('\n')}\n`;
      writing = writing
        .then(() => mkdir(dir, { recursive: true }))
        .then(() => writeFile(file, text, 'utf8'))
        .catch((error: unknown) => {
          console.error(`${label}: failed to write the socket log:`, error);
        });
    }, FLUSH_DELAY_MS);
  };

  const record = (event: SocketEvent): void => {
    log.add(formatSocketEvent(event, new Date()));
    scheduleFlush();
    try {
      onEvent(event);
    } catch (error: unknown) {
      console.error(`${label}: failed to read a socket event:`, error);
    }
  };

  const dbg = contents.debugger;
  dbg.on('message', (_event, method, params: Record<string, unknown>) => {
    const requestId = String(params.requestId);
    const url = urls.get(requestId) ?? '?';
    switch (method) {
      case 'Network.webSocketCreated':
        urls.set(requestId, String(params.url));
        record({ kind: 'open', url: String(params.url) });
        return;
      case 'Network.webSocketClosed':
        urls.delete(requestId);
        record({ kind: 'close', url });
        return;
      case 'Network.webSocketFrameError':
        record({ kind: 'error', url, message: String(params.errorMessage) });
        return;
      case 'Network.webSocketFrameReceived':
      case 'Network.webSocketFrameSent': {
        const { opcode, payloadData } = params.response as WebSocketFrame;
        const direction = method === 'Network.webSocketFrameReceived' ? 'in' : 'out';
        record({ kind: 'frame', direction, url, opcode, payload: payloadData });
        return;
      }
    }
  });

  const attach = (): void => {
    if (dbg.isAttached()) return;
    try {
      dbg.attach('1.3');
    } catch (error: unknown) {
      console.error(`${label}: failed to attach the socket capture:`, error);
      return;
    }
    dbg.sendCommand('Network.enable').catch((error: unknown) => {
      console.error(`${label}: failed to enable the socket capture:`, error);
    });
  };

  // The debugger detaches if the renderer crashes or is replaced; attach again on the next load.
  dbg.on('detach', (_event, reason) => {
    console.warn(`${label}: socket capture detached (${reason})`);
  });
  contents.on('did-start-loading', attach);
  attach();
}
