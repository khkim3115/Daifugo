'use strict';
// 로그인 항목(자동 실행) 인자와 판별. 플랫폼은 값으로 받음. electron 을 require 하지 않음
// Windows 의 openAtLogin 은 등록 때와 같은 args 로 물어야 true 가 나옴(loginItemQuery)

/** AUMID 와 같은 값 */
const AUTOSTART_NAME = 'com.khkim.daifugo';
/** 로그인으로 시작했을 때 창 없이 트레이에만 뜨게 하는 인자 */
const HIDDEN_ARG = '--hidden';

/**
 * argv 에 정확히 '--hidden' 인 원소가 있는가
 * @param {readonly string[]} argv
 * @returns {boolean}
 */
function hasHiddenArg(argv) {
  return argv.includes(HIDDEN_ARG);
}

/**
 * app.getLoginItemSettings 에 넘길 질의
 * @param {string} platform
 * @returns {{ args?: string[] }}
 */
function loginItemQuery(platform) {
  return platform === 'win32' ? { args: [HIDDEN_ARG] } : {};
}

/**
 * app.setLoginItemSettings 에 넘길 인자. linux 와 그 밖은 null
 * @param {string} platform
 * @param {boolean} on
 * @returns {{ openAtLogin: boolean, args?: string[] } | null}
 */
function loginItemSettings(platform, on) {
  if (platform === 'win32') return { openAtLogin: on, args: [HIDDEN_ARG] };
  if (platform === 'darwin') return { openAtLogin: on };
  return null;
}

/**
 * 메뉴 '자동 실행' 체크 상태. win32 는 OS 가 원본, darwin 은 설정값(확인 안 함)
 * @param {{ platform: string, loginItem: { openAtLogin?: boolean, executableWillLaunchAtLogin?: boolean }, settings: { macAutostart: boolean } }} input
 * @returns {boolean}
 */
function autostartChecked({ platform, loginItem, settings }) {
  if (platform === 'win32') return loginItem.openAtLogin === true && loginItem.executableWillLaunchAtLogin === true;
  if (platform === 'darwin') return settings.macAutostart === true;
  return false;
}

/**
 * 첫 실행에 자동 실행을 켜는가(win32 만)
 * @param {string} platform
 * @returns {boolean}
 */
function firstRunAutostart(platform) {
  return platform === 'win32';
}

/**
 * 로그인 항목을 관리해도 되는가. 패키지이고, 스모크가 아니고, win32 또는 darwin
 * @param {{ isPackaged: boolean, smoke: boolean, platform: string }} input
 * @returns {boolean}
 */
function canManageLoginItems({ isPackaged, smoke, platform }) {
  if (!isPackaged || smoke) return false;
  return platform === 'win32' || platform === 'darwin';
}

/**
 * 로그인으로 시작돼 창을 숨긴 채 떠야 하는가
 * @param {{ platform: string, argv: readonly string[], loginItem: { wasOpenedAtLogin?: boolean } }} input
 * @returns {boolean}
 */
function launchedHidden({ platform, argv, loginItem }) {
  if (platform === 'win32') return hasHiddenArg(argv);
  if (platform === 'darwin') return loginItem.wasOpenedAtLogin === true;
  return false;
}

/**
 * 두 번째 실행이 오면 창을 보이는가. '--hidden' 이면 로그인 자동 실행이라 무시함
 * @param {readonly string[]} argv
 * @returns {'show' | 'ignore'}
 */
function secondInstanceAction(argv) {
  return hasHiddenArg(argv) ? 'ignore' : 'show';
}

module.exports = {
  AUTOSTART_NAME,
  HIDDEN_ARG,
  hasHiddenArg,
  loginItemQuery,
  loginItemSettings,
  autostartChecked,
  firstRunAutostart,
  canManageLoginItems,
  launchedHidden,
  secondInstanceAction,
};
