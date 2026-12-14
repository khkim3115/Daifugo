'use strict';
// tray-build.json 검증(scripts/trayBuild.ts 의 TrayBuildInfo 모양). electron 을 require 하지 않음
// 하나라도 어긋나면 { ok: false }. 값을 고치거나 기본값을 넣지 않음

const FRAME_ANCESTORS = "; frame-ancestors 'none'";
const DEFAULT_SRC_NONE = "default-src 'none'";
// 응답 헤더에 실릴 값이라 출력 가능한 ASCII 만 받음
const HEADER_SAFE_RE = /^[\x20-\x7e]+$/;
const WORKER_SCRIPT_RE = /^assets\/[^/\\]+\.js$/;
// https 출처, 또는 로컬(localhost, 127.0.0.1)의 http 출처(buildTrayCsp 가 허용하는 범위)
const ORIGIN_RE = /^(?:https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*|http:\/\/(?:localhost|127\.0\.0\.1))(?::\d+)?$/;

const fail = (error) => ({ ok: false, error });
const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;

/** tray-build.json 본문을 검증해 { ok: true, info } 또는 { ok: false, error } 로 돌려줌. throw 하지 않음 */
function parseTrayBuild(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('JSON 이 아님');
  }
  if (!isRecord(data)) return fail('최상위가 객체가 아님');
  const { csp, supabaseOrigin, workerScript, builtAt } = data;
  if (!isRecord(csp)) return fail('csp 가 객체가 아님');
  const { meta, header } = csp;
  if (!isNonEmptyString(meta) || !isNonEmptyString(header)) return fail('csp.meta, csp.header 가 문자열이 아님');
  if (!HEADER_SAFE_RE.test(meta) || !HEADER_SAFE_RE.test(header)) return fail('csp 에 출력 가능한 ASCII 밖 글자가 있음');
  if (!meta.startsWith(DEFAULT_SRC_NONE)) return fail(`csp.meta 가 ${DEFAULT_SRC_NONE} 로 시작하지 않음`);
  if (header !== meta + FRAME_ANCESTORS) return fail('csp.header 가 csp.meta + frame-ancestors 와 다름');
  if (supabaseOrigin !== null && !(typeof supabaseOrigin === 'string' && ORIGIN_RE.test(supabaseOrigin))) {
    return fail('supabaseOrigin 이 null 도 허용 출처도 아님');
  }
  if (workerScript !== null && !(typeof workerScript === 'string' && WORKER_SCRIPT_RE.test(workerScript))) {
    return fail('workerScript 가 null 도 assets/<이름>.js 도 아님');
  }
  if (!isNonEmptyString(builtAt)) return fail('builtAt 이 문자열이 아님');
  return { ok: true, info: { csp: { meta, header }, supabaseOrigin, workerScript, builtAt } };
}

module.exports = { parseTrayBuild };
