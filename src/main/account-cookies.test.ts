import type { Cookie } from 'electron';
import { describe, expect, it } from 'vitest';
import { cookieDetails, formatCookieString, parseCookieString } from './account-cookies';

const URL = 'https://pokeidle.io/';
const NOW_MS = 1_800_000_000_000;

describe('parseCookieString', () => {
  it('reads a DevTools Cookie header, with or without the "Cookie:" prefix', () => {
    expect(parseCookieString(' Cookie: sid=abc=; theme=dark ;')).toEqual([
      { name: 'sid', value: 'abc=' },
      { name: 'theme', value: 'dark' },
    ]);
  });

  it('reads back what Copy cookies writes', () => {
    const pairs = [
      { name: 'sid', value: 'a=b' },
      { name: 'theme', value: 'dark' },
    ];
    expect(parseCookieString(formatCookieString(pairs))).toEqual(pairs);
  });

  it('rejects text that is not name=value pairs, without echoing it', () => {
    expect(() => parseCookieString('')).toThrow(/Paste a Cookie string/);
    expect(() => parseCookieString('sid=ok; secret-token')).toThrow(
      'Each cookie must look like name=value',
    );
  });
});

describe('cookieDetails', () => {
  it('creates a new cookie as a persistent secure cookie for the game domain', () => {
    expect(cookieDetails(URL, { name: 'sid', value: 'v' }, undefined, NOW_MS)).toEqual({
      url: URL,
      name: 'sid',
      value: 'v',
      domain: 'pokeidle.io',
      path: '/',
      secure: true,
      expirationDate: 1_800_000_000 + 400 * 24 * 60 * 60,
    });
  });

  it('replaces only the value of an existing cookie, and makes a session cookie persistent', () => {
    const existing: Cookie = {
      name: 'sid',
      value: 'old',
      domain: 'pokeidle.io',
      hostOnly: true,
      path: '/api',
      secure: true,
      httpOnly: true,
      session: true,
      sameSite: 'lax',
    };
    expect(cookieDetails(URL, { name: 'sid', value: 'new' }, existing, NOW_MS)).toEqual({
      url: URL,
      name: 'sid',
      value: 'new',
      path: '/api',
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      expirationDate: 1_800_000_000 + 400 * 24 * 60 * 60,
    });
  });
});
