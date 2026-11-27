import type { Cookie, CookiesSetDetails, Session } from 'electron';

/**
 * Setting and clearing one account's cookies (P3). Cookie values are credentials:
 * never log them, and never put them in error messages.
 */

/** Cookies set without a known expiry last this long, so they survive restarts (Chrome's cap). */
const DEFAULT_LIFETIME_SECONDS = 400 * 24 * 60 * 60;

export interface CookiePair {
  name: string;
  value: string;
}

/**
 * Parses a `Cookie:` request header value (`name=value; name2=value2`), as copied from a
 * browser's DevTools. A leading `Cookie:` is accepted. Throws on anything else.
 */
export function parseCookieString(raw: string): CookiePair[] {
  const text = raw.trim().replace(/^cookie:\s*/i, '');
  const pairs = text
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => pair !== '');
  if (pairs.length === 0) throw new Error('Paste a Cookie string: name=value; name2=value2');

  return pairs.map((pair) => {
    const eq = pair.indexOf('=');
    const name = eq === -1 ? '' : pair.slice(0, eq).trim();
    if (name === '') throw new Error('Each cookie must look like name=value');
    return { name, value: pair.slice(eq + 1).trim() };
  });
}

/**
 * What to set for one pasted cookie. An existing cookie of the same name keeps its attributes
 * (only the value changes); a new one is a secure cookie for the game's domain. Both get an
 * expiry, because a cookie without one is dropped on restart.
 */
export function cookieDetails(
  url: string,
  pair: CookiePair,
  existing: Cookie | undefined,
  nowMs: number,
): CookiesSetDetails {
  const defaultExpiry = Math.floor(nowMs / 1000) + DEFAULT_LIFETIME_SECONDS;
  if (!existing) {
    return {
      url,
      ...pair,
      domain: new URL(url).hostname,
      path: '/',
      secure: true,
      expirationDate: defaultExpiry,
    };
  }
  return {
    url,
    ...pair,
    ...(existing.hostOnly ? {} : { domain: existing.domain }),
    path: existing.path,
    secure: existing.secure,
    httpOnly: existing.httpOnly,
    sameSite: existing.sameSite,
    expirationDate: existing.expirationDate ?? defaultExpiry,
  };
}

/** Sets every cookie in a pasted Cookie string on one account's session; returns how many. */
export async function setCookieString(
  session: Session,
  url: string,
  raw: string,
  nowMs: number,
): Promise<number> {
  const pairs = parseCookieString(raw);
  for (const pair of pairs) {
    const [existing] = await session.cookies.get({ url, name: pair.name });
    await session.cookies.set(cookieDetails(url, pair, existing, nowMs));
  }
  await session.cookies.flushStore();
  return pairs.length;
}

/** The inverse of {@link parseCookieString}: `name=value; name2=value2`. */
export function formatCookieString(cookies: readonly CookiePair[]): string {
  return cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
}

/** One account's cookies for the game, as a Cookie string ready to paste into another app. */
export async function getCookieString(
  session: Session,
  url: string,
): Promise<{ count: number; text: string }> {
  const cookies = await session.cookies.get({ url });
  return { count: cookies.length, text: formatCookieString(cookies) };
}

/** Removes every cookie of one account's session (logs the account out). */
export async function clearCookies(session: Session): Promise<void> {
  await session.clearStorageData({ storages: ['cookies'] });
  await session.cookies.flushStore();
}
