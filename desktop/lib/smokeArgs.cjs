'use strict';
// 스모크 실행 인자. 런처(scripts/smoke.cjs)가 formatSmokeArgs 로 만들고 main 이 최상위에서 parseSmokeArgs 로 읽음
// - '--df-' 로 시작하는 인자만 봄(앱 경로, Chromium 스위치, --hidden 은 지나감)
// - 네 인자가 다 있거나 하나도 없어야 함. 모르는 '--df-' 인자, 중복, 빠진 값, 상대 경로, 틀린 nonce 는 오류
// electron 을 require 하지 않음

const path = require('node:path');

const FLAG = '--df-smoke';
// 값 인자 이름과 결과 키
const VALUE_ARGS = Object.freeze({ '--df-smoke-out': 'outDir', '--df-profile': 'profile', '--df-smoke-nonce': 'nonce' });
const NONCE_RE = /^[0-9a-f]{16,64}$/;
const OFF = Object.freeze({ enabled: false, error: null });

const fail = (error) => ({ enabled: false, error });

/**
 * 스모크 인자를 읽음. throw 하지 않음
 * @param {string[]} argv process.argv 그대로
 * @param {{ isAbsolute: (p: string) => boolean }} [pathImpl] 경로 판정(시험에서 win32, posix 를 고름)
 * @returns {{ enabled: false, error: null } | { enabled: true, error: null, outDir: string, profile: string, nonce: string } | { enabled: false, error: string }}
 */
function parseSmokeArgs(argv, pathImpl = path) {
  let flag = false;
  /** @type {Record<string, string>} */
  const values = {};
  let seen = false;
  for (const arg of argv) {
    if (typeof arg !== 'string' || !arg.startsWith('--df-')) continue;
    seen = true;
    if (arg === FLAG) {
      if (flag) return fail(`${FLAG}: 두 번 나옴`);
      flag = true;
      continue;
    }
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (!Object.hasOwn(VALUE_ARGS, name)) return fail(`${name}: 모르는 인자`);
    if (eq === -1 || eq === arg.length - 1) return fail(`${name}: 값이 없음`);
    const key = VALUE_ARGS[name];
    if (Object.hasOwn(values, key)) return fail(`${name}: 두 번 나옴`);
    values[key] = arg.slice(eq + 1);
  }
  if (!seen) return OFF;
  if (!flag) return fail(`${FLAG}: 없음(값 인자만 있음)`);
  for (const [name, key] of Object.entries(VALUE_ARGS)) {
    if (!Object.hasOwn(values, key)) return fail(`${name}: 없음`);
  }
  if (!pathImpl.isAbsolute(values.outDir)) return fail('--df-smoke-out: 절대 경로가 아님');
  if (!pathImpl.isAbsolute(values.profile)) return fail('--df-profile: 절대 경로가 아님');
  if (!NONCE_RE.test(values.nonce)) return fail('--df-smoke-nonce: 16~64자 소문자 hex 가 아님');
  return { enabled: true, error: null, outDir: values.outDir, profile: values.profile, nonce: values.nonce };
}

/**
 * 런처가 앱에 넘길 스모크 인자
 * @param {{ outDir: string, profile: string, nonce: string }} values
 * @returns {string[]}
 */
function formatSmokeArgs({ outDir, profile, nonce }) {
  return [FLAG, `--df-smoke-out=${outDir}`, `--df-profile=${profile}`, `--df-smoke-nonce=${nonce}`];
}

module.exports = { parseSmokeArgs, formatSmokeArgs };
