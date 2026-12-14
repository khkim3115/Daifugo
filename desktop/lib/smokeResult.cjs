'use strict';
// 스모크 판정. 필수 검사 목록, 런처의 판정(judgeSmoke), 스모크 네트워크 가드가 지나보낼 로컬 요청 판정(isLocalRequest)
// - 판정은 result.json 과 실행 결과(exit, 신호, 시간 초과, 새 임시 폴더)만 봄. 앱이 스스로 낸 ok 를 믿되 빠진 검사는 실패
// electron 을 require 하지 않음

const path = require('node:path');
const { fileURLToPath } = require('node:url');

/** 필수 검사(설계 6절 표). 하나라도 빠지거나 ok 가 아니면 실패 */
const REQUIRED_CHECKS = Object.freeze([
  'boot',
  'webPreferences',
  'sandboxEffective',
  'bridge',
  'cspMeta',
  'cspHeader',
  'protocol',
  'ai',
  'navigation',
  'permissions',
  'securityWarnings',
  'consoleErrors',
  'noNetwork',
  'tray',
  'loginItem',
  'screenshot',
]);

// 가드가 지나보내는 스킴. app: 은 앱 처리기가 답함(다른 호스트도 처리기가 404)
const LOCAL_SCHEMES = Object.freeze(['app:', 'devtools:', 'data:']);

const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 스모크 판정. 사유는 모두 모음(첫 사유에서 멈추지 않음)
 * @param {{ result: unknown, nonce: string, exitCode: number | null, signal: string | null, timedOut: boolean, tempNew: string[] }} run
 * @returns {{ verdict: 'ok' | 'fail', reasons: string[] }}
 */
function judgeSmoke({ result, nonce, exitCode, signal, timedOut, tempNew }) {
  /** @type {string[]} */
  const reasons = [];
  if (timedOut) reasons.push('시간 초과(런처가 앱을 끔)');
  if (signal !== null) reasons.push(`신호 종료 (${signal})`);
  else if (exitCode !== 0) reasons.push(`앱 exit ${exitCode === null ? '코드 없음' : exitCode}`);
  if (!isRecord(result)) {
    reasons.push('result.json 없음 또는 JSON 객체가 아님');
  } else {
    if (result.nonce !== nonce) reasons.push('result.json 의 nonce 가 런처 것과 다름');
    reasons.push(...checkReasons(result.checks));
  }
  if (tempNew.length > 0) reasons.push(`실행 뒤 새 임시 폴더 남음: ${tempNew.join(', ')}`);
  return { verdict: reasons.length === 0 ? 'ok' : 'fail', reasons };
}

/**
 * 검사 목록의 실패 사유. 필수 검사가 빠지면 이름을, ok 가 true 가 아니면 이름과 detail 을 적음
 * @param {unknown} checks
 * @returns {string[]}
 */
function checkReasons(checks) {
  if (!Array.isArray(checks)) return ['result.json 의 checks 가 배열이 아님'];
  /** @type {string[]} */
  const reasons = [];
  const names = new Set();
  for (const check of checks) {
    if (!isRecord(check) || typeof check.name !== 'string') {
      reasons.push('검사 항목 모양이 틀림');
      continue;
    }
    names.add(check.name);
    if (check.ok !== true) reasons.push(`검사 실패: ${check.name} (${String(check.detail)})`);
  }
  for (const name of REQUIRED_CHECKS) {
    if (!names.has(name)) reasons.push(`검사 빠짐: ${name}`);
  }
  return reasons;
}

/**
 * 스모크 네트워크 가드가 지나보낼 요청인가. app:, devtools:, data: 와 렌더러 루트 안의 file:(app:// 처리기가 net.fetch 로 읽는 파일)
 * @param {unknown} url
 * @param {string} rendererRoot
 * @returns {boolean}
 */
function isLocalRequest(url, rendererRoot) {
  if (typeof url !== 'string') return false;
  if (LOCAL_SCHEMES.some((scheme) => url.startsWith(scheme))) return true;
  if (!url.startsWith('file:')) return false;
  let filePath;
  try {
    filePath = fileURLToPath(url);
  } catch {
    return false;
  }
  const rel = path.relative(path.resolve(rendererRoot), filePath);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

module.exports = { REQUIRED_CHECKS, judgeSmoke, isLocalRequest };
