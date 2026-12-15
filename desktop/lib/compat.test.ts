// 버전 비교와 호환 신호 읽기 시험
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const {
  COMPAT_URL,
  COMPAT_TIMEOUT_MS,
  COMPAT_MAX_BYTES,
  COMPAT_FIRST_DELAY_MS,
  COMPAT_OK_DELAY_MS,
  COMPAT_RETRY_DELAY_MS,
  parseVersion,
  compareVersions,
  parseCompat,
  isUpdateRequired,
  readRemoteText,
  nextCompatDelay,
} = require('./compat.cjs');

const enc = new TextEncoder();

/** 조각 목록을 주는 가짜 응답 */
function fakeResponse(status: number, chunks: Uint8Array[]) {
  let i = 0;
  let cancelled = false;
  return {
    ok: status >= 200 && status < 300,
    status,
    cancelled: () => cancelled,
    body: {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }),
        cancel: async () => {
          cancelled = true;
        },
      }),
    },
  };
}

afterEach(() => vi.useRealTimers());

describe('상수', () => {
  it('값이 설계와 같음', () => {
    expect(COMPAT_URL).toBe('https://khkim3115.github.io/Daifugo/tray-compat.json');
    expect(COMPAT_TIMEOUT_MS).toBe(30000);
    expect(COMPAT_MAX_BYTES).toBe(65536);
    expect(COMPAT_FIRST_DELAY_MS).toBe(10000);
    expect(COMPAT_OK_DELAY_MS).toBe(86400000);
    expect(COMPAT_RETRY_DELAY_MS).toBe(3600000);
  });
  it('nextCompatDelay', () => {
    expect(nextCompatDelay(true)).toBe(86400000);
    expect(nextCompatDelay(false)).toBe(3600000);
  });
});

describe('parseVersion, compareVersions', () => {
  it('정상 버전', () => {
    expect(parseVersion('0.1.0')).toEqual([0, 1, 0]);
    expect(parseVersion('12.345.6789')).toEqual([12, 345, 6789]);
  });
  it.each(['v0.1.0', '0.1', '0.1.0-beta', ' 0.1.0', '0.1.0 ', '0.1.0.0', '', '12345.0.0', 1, null, undefined, {}])('틀린 값 %j 는 null', (v) => {
    expect(parseVersion(v)).toBeNull();
  });
  it('숫자로 비교함', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBe(1);
    expect(compareVersions('0.9.9', '0.10.0')).toBe(-1);
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('1.0.0', '0.99.99')).toBe(1);
  });
  it('하나라도 틀리면 null', () => {
    expect(compareVersions('x', '0.1.0')).toBeNull();
    expect(compareVersions('0.1.0', 'v1.0.0')).toBeNull();
  });
});

describe('isUpdateRequired', () => {
  it('현재가 최소보다 낮을 때만 true', () => {
    expect(isUpdateRequired('0.1.0', '0.2.0')).toBe(true);
    expect(isUpdateRequired('0.2.0', '0.2.0')).toBe(false);
    expect(isUpdateRequired('0.3.0', '0.2.0')).toBe(false);
  });
  it('비교 불가면 false', () => {
    expect(isUpdateRequired('dev', '0.2.0')).toBe(false);
    expect(isUpdateRequired('0.1.0', 'abc')).toBe(false);
  });
});

describe('parseCompat', () => {
  it('정상', () => {
    expect(parseCompat('{ "minTrayVersion": "0.1.0" }')).toEqual({ ok: true, minTrayVersion: '0.1.0' });
  });
  it('모르는 키는 무시', () => {
    expect(parseCompat('{ "minTrayVersion": "1.2.3", "extra": [1] }')).toEqual({ ok: true, minTrayVersion: '1.2.3' });
  });
  it.each([
    ['키 없음', '{}'],
    ['버전 틀림', '{ "minTrayVersion": "v1" }'],
    ['숫자', '{ "minTrayVersion": 1 }'],
    ['배열', '[{ "minTrayVersion": "0.1.0" }]'],
    ['null', 'null'],
    ['HTML 글', '<!DOCTYPE html><html><body>404</body></html>'],
    ['빈 글', ''],
  ])('%s 는 ok false', (_n, text) => {
    const r = parseCompat(text);
    expect(r.ok).toBe(false);
    expect(typeof r.error).toBe('string');
  });
});

describe('readRemoteText', () => {
  const opts = { timeoutMs: 1000, maxBytes: 10 };

  it('200 정상', async () => {
    const fetchFn = vi.fn(async () => fakeResponse(200, [enc.encode('ab'), enc.encode('cd')]));
    const r = await readRemoteText(fetchFn, 'https://x/y', opts);
    expect(r).toEqual({ ok: true, text: 'abcd' });
    expect(fetchFn.mock.calls[0][0]).toBe('https://x/y');
    expect(fetchFn.mock.calls[0][1].signal).toBeDefined();
  });
  it('조각 경계의 UTF-8 한글을 맞게 읽음', async () => {
    const bytes = enc.encode('한');
    const r = await readRemoteText(async () => fakeResponse(200, [bytes.slice(0, 1), bytes.slice(1)]), 'u', opts);
    expect(r).toEqual({ ok: true, text: '한' });
  });
  it('본문 없음(body null)은 빈 글', async () => {
    const r = await readRemoteText(async () => ({ ok: true, status: 200, body: null }), 'u', opts);
    expect(r).toEqual({ ok: true, text: '' });
  });
  it('404 는 실패', async () => {
    const r = await readRemoteText(async () => fakeResponse(404, [enc.encode('nf')]), 'u', opts);
    expect(r.ok).toBe(false);
  });
  it('200 이 아닌 2xx 도 실패', async () => {
    const r = await readRemoteText(async () => fakeResponse(204, []), 'u', opts);
    expect(r.ok).toBe(false);
  });
  it('maxBytes 와 같으면 통과, +1 바이트는 실패하고 읽기를 중단함', async () => {
    const okRes = await readRemoteText(async () => fakeResponse(200, [new Uint8Array(5), new Uint8Array(5)]), 'u', opts);
    expect(okRes.ok).toBe(true);
    const res = fakeResponse(200, [new Uint8Array(4), new Uint8Array(4), new Uint8Array(3), new Uint8Array(1)]);
    const r = await readRemoteText(async () => res, 'u', opts);
    expect(r.ok).toBe(false);
    expect(res.cancelled()).toBe(true);
  });
  it('응답이 안 오면 timeoutMs 뒤 실패하고 타이머가 남지 않음', async () => {
    vi.useFakeTimers();
    const p = readRemoteText(() => new Promise(() => {}), 'u', { timeoutMs: 1000, maxBytes: 10 });
    await vi.advanceTimersByTimeAsync(1000);
    const r = await p;
    expect(r.ok).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('본문이 멈춰도 timeoutMs 뒤 실패함', async () => {
    vi.useFakeTimers();
    const stuck = { ok: true, status: 200, body: { getReader: () => ({ read: () => new Promise(() => {}), cancel: async () => {} }) } };
    const p = readRemoteText(async () => stuck, 'u', { timeoutMs: 1000, maxBytes: 10 });
    await vi.advanceTimersByTimeAsync(1000);
    expect((await p).ok).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('fetch 가 throw 해도 reject 하지 않고 타이머도 남지 않음', async () => {
    vi.useFakeTimers();
    const r1 = await readRemoteText(async () => {
      throw new Error('net');
    }, 'u', opts);
    expect(r1.ok).toBe(false);
    const r2 = await readRemoteText(() => {
      throw new Error('sync');
    }, 'u', opts);
    expect(r2.ok).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('정상 응답 뒤에도 타이머가 남지 않음', async () => {
    vi.useFakeTimers();
    await readRemoteText(async () => fakeResponse(200, [enc.encode('a')]), 'u', opts);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('웹 호환 신호', () => {
  it('웹의 tray-compat.json 은 같은 커밋의 트레이 버전보다 높지 않음', () => {
    const text = readFileSync(new URL('../../public/tray-compat.json', import.meta.url), 'utf8');
    const parsed = parseCompat(text);
    expect(parsed.ok).toBe(true);
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(compareVersions(parsed.minTrayVersion, pkg.version)).toBeLessThanOrEqual(0);
  });
});
