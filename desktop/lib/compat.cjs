'use strict';
// 버전 비교와 웹 호환 신호(tray-compat.json) 판정, 원격 글 읽기. electron 을 require 하지 않음. fetch 는 인자로 받음

const COMPAT_URL = 'https://khkim3115.github.io/Daifugo/tray-compat.json';
const COMPAT_TIMEOUT_MS = 30000;
const COMPAT_MAX_BYTES = 65536;
/** 시작 뒤 첫 확인까지 */
const COMPAT_FIRST_DELAY_MS = 10000;
/** 성공 뒤 다음 확인까지(24시간) */
const COMPAT_OK_DELAY_MS = 86400000;
/** 실패 뒤 다시 확인까지(1시간) */
const COMPAT_RETRY_DELAY_MS = 3600000;

const VERSION_RE = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/;

/**
 * 'X.Y.Z' 숫자 세 마디만 받음. 접두어, 공백, 꼬리표는 null
 * @param {unknown} v
 * @returns {[number, number, number] | null}
 */
function parseVersion(v) {
  if (typeof v !== 'string') return null;
  const m = VERSION_RE.exec(v);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * 숫자로 비교. 하나라도 틀리면 null
 * @param {string} a
 * @param {string} b
 * @returns {-1 | 0 | 1 | null}
 */
function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

/**
 * 호환 신호 글을 해석함. 모르는 키는 무시
 * @param {string} text
 * @returns {{ ok: true, minTrayVersion: string } | { ok: false, error: string }}
 */
function parseCompat(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON 이 아님' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ok: false, error: '객체가 아님' };
  const min = /** @type {Record<string, unknown>} */ (data).minTrayVersion;
  if (parseVersion(min) === null) return { ok: false, error: 'minTrayVersion 이 없거나 형식이 틀림' };
  return { ok: true, minTrayVersion: /** @type {string} */ (min) };
}

/**
 * 현재 버전이 최소 버전보다 낮으면 true. 비교 불가면 false
 * @param {string} current
 * @param {string} min
 * @returns {boolean}
 */
function isUpdateRequired(current, min) {
  return compareVersions(current, min) === -1;
}

/**
 * 다음 확인까지 기다릴 시간(ms)
 * @param {boolean} ok
 * @returns {number}
 */
function nextCompatDelay(ok) {
  return ok ? COMPAT_OK_DELAY_MS : COMPAT_RETRY_DELAY_MS;
}

/**
 * 원격 글 읽기. throw 와 reject 없음. 200 만 받고, 본문을 읽으며 maxBytes 를 넘으면 중단, timeoutMs 뒤 중단
 * @param {(url: string, init: { signal: AbortSignal }) => Promise<any>} fetchFn WHATWG fetch 모양
 * @param {string} url
 * @param {{ timeoutMs: number, maxBytes: number }} opts
 * @returns {Promise<{ ok: true, text: string } | { ok: false, error: string }>}
 */
async function readRemoteText(fetchFn, url, opts) {
  const controller = new AbortController();
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ ok: false, error: '시간 초과' });
    }, opts.timeoutMs);
  });
  /** @type {any} */
  let reader = null;
  const work = (async () => {
    const res = await fetchFn(url, { signal: controller.signal });
    if (!res || res.status !== 200) return { ok: false, error: `응답 상태 ${res ? res.status : '없음'}` };
    if (!res.body) return { ok: true, text: '' };
    reader = res.body.getReader();
    /** @type {Uint8Array[]} */
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > opts.maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, error: '본문이 너무 큼' };
      }
      chunks.push(value);
    }
    const all = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.byteLength;
    }
    return { ok: true, text: new TextDecoder('utf-8').decode(all) };
  })().catch((e) => ({ ok: false, error: e instanceof Error ? e.message : '읽기 실패' }));
  try {
    return /** @type {any} */ (await Promise.race([work, timeout]));
  } finally {
    clearTimeout(timer);
    // 시간 초과 때 남은 읽기를 정리함
    if (reader) Promise.resolve().then(() => reader.cancel()).catch(() => {});
  }
}

module.exports = {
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
};
