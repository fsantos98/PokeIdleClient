import fs from 'node:fs';
import path from 'node:path';
import { initialTally, parseTally, serialiseTally, type SessionTally } from './session-stats';

/**
 * Saves each account's statistics (session-stats.ts) as JSON in the instance's own folder
 * (`<userData>/stats/account-<n>.json`), so they survive restarts. Files are small, so plain
 * synchronous writes are fine; a temporary file plus rename keeps a crash from leaving half a file.
 */

export function statsFile(dir: string, account: number): string {
  return path.join(dir, `account-${account + 1}.json`);
}

/** The saved tally, or a fresh one when there is none or it cannot be read. */
export function loadTally(file: string): SessionTally {
  try {
    return parseTally(fs.readFileSync(file, 'utf8'));
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`Failed to read ${file}:`, error);
    }
    return initialTally();
  }
}

export function saveTally(file: string, tally: SessionTally): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, serialiseTally(tally));
    fs.renameSync(temp, file);
  } catch (error: unknown) {
    console.error(`Failed to save ${file}:`, error);
  }
}
