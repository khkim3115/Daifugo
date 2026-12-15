'use strict';
// 스모크 런처(scripts/smoke.cjs)의 순수 부분. 런처 인자, 패키지 앱 경로, 앱에 넘길 env
// electron 을 require 하지 않음

const path = require('node:path');

const DEFAULT_TIMEOUT_SEC = 60;
const MIN_TIMEOUT_SEC = 10;
const MAX_TIMEOUT_SEC = 90;
const TIMEOUT_RE = /^--timeout=(\d{1,3})$/;
const EXE_PREFIX = '--exe=';

// 앱 env 에서 뺄 변수. Node 로 돌거나(RUN_AS_NODE, NODE_OPTIONS), 경고를 끄거나, DevTools 를 열거나, 패키지인 척하는 것
const STRIPPED_ENV = Object.freeze([
  'ELECTRON_RUN_AS_NODE',
  'ELECTRON_DISABLE_SECURITY_WARNINGS',
  'DF_DEVTOOLS',
  'NODE_OPTIONS',
  'ELECTRON_FORCE_IS_PACKAGED',
]);
// tmpDir 로 덮는 임시 폴더 변수
const TEMP_ENV = Object.freeze(['TMP', 'TEMP']);

/**
 * 런처 인자. '--timeout=<10~90>'(초)과 '--exe=<패키지 앱 실행 파일>' 을 한 번씩 받음.
 * exe 는 받은 글자 그대로 돌려줌(풀기는 packagedTarget). npm 이 가로챈 '--timeout', '--exe' 는 env 로 와서 오류로 알림
 * @param {string[]} argv process.argv.slice(2)
 * @param {Record<string, string | undefined>} env
 * @returns {{ timeoutSec: number, exe: string | null } | { error: string }}
 */
function parseLaunchArgs(argv, env) {
  if (env.npm_config_timeout !== undefined || env.npm_config_exe !== undefined) {
    return { error: 'npm 인자는 -- 뒤에 씀 (npm --prefix desktop run smoke -- --timeout=30 --exe=release/win-unpacked/Daifugo.exe)' };
  }
  let timeoutSec = null;
  /** @type {string | null} */
  let exe = null;
  for (const arg of argv) {
    if (arg.startsWith(EXE_PREFIX)) {
      if (exe !== null) return { error: '--exe 가 두 번 나옴' };
      exe = arg.slice(EXE_PREFIX.length);
      if (exe.length === 0) return { error: '--exe 값이 비었음 (--exe=<실행 파일 경로>)' };
      continue;
    }
    const match = TIMEOUT_RE.exec(arg);
    if (match === null) return { error: `모르는 인자: ${arg} (--timeout=<${MIN_TIMEOUT_SEC}~${MAX_TIMEOUT_SEC}>, --exe=<경로> 만 받음)` };
    if (timeoutSec !== null) return { error: '--timeout 이 두 번 나옴' };
    timeoutSec = Number(match[1]);
    if (timeoutSec < MIN_TIMEOUT_SEC || timeoutSec > MAX_TIMEOUT_SEC) {
      return { error: `--timeout 은 ${MIN_TIMEOUT_SEC}~${MAX_TIMEOUT_SEC} 초 (받은 값 ${timeoutSec})` };
    }
  }
  return { timeoutSec: timeoutSec ?? DEFAULT_TIMEOUT_SEC, exe };
}

/**
 * 패키지 앱 스모크의 실행 파일과 트레이 빌드 확인 경로. exe 는 cwd 기준으로 풂(Windows 배치 기준)
 * @param {string} exe parseLaunchArgs 의 exe
 * @param {string} cwd
 * @returns {{ exe: string, trayBuild: string }}
 */
function packagedTarget(exe, cwd) {
  const file = path.resolve(cwd, exe);
  return { exe: file, trayBuild: path.join(path.dirname(file), 'resources', 'renderer', 'tray-build.json') };
}

/**
 * 앱에 넘길 env. 위험 변수를 빼고 임시 폴더를 tmpDir 로, Electron 보안 경고를 켬.
 * 이름은 대소문자를 가리지 않고 봄(Windows env). 입력은 바꾸지 않음
 * @param {Record<string, string | undefined>} env
 * @param {string} tmpDir
 * @returns {Record<string, string>}
 */
function childEnv(env, tmpDir) {
  const drop = new Set([...STRIPPED_ENV, ...TEMP_ENV, 'ELECTRON_ENABLE_SECURITY_WARNINGS']);
  /** @type {Record<string, string>} */
  const out = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || drop.has(name.toUpperCase())) continue;
    out[name] = value;
  }
  for (const name of TEMP_ENV) out[name] = tmpDir;
  out.ELECTRON_ENABLE_SECURITY_WARNINGS = 'true';
  return out;
}

module.exports = { DEFAULT_TIMEOUT_SEC, parseLaunchArgs, packagedTarget, childEnv };
