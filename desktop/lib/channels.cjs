'use strict';
// 트레이 창 브리지 키와 IPC 채널 이름. main.js 는 이 파일을 쓰고, sandbox preload 는 다른 파일을 require 하지 못해
// 같은 글자를 직접 적음(channels.test.ts 가 둘을 대조함). electron 을 require 하지 않음

/** window.dfDesktop 의 키(src/tray/desktop.ts 의 DfDesktop 과 같음) */
const DF_DESKTOP_KEYS = Object.freeze(['getAppInfo', 'hide', 'onPinned', 'setInGame', 'setPinned']);

/** IPC 채널. smoke 두 채널은 preload 가 ?smoke 일 때만 보냄 */
const CHANNELS = Object.freeze({
  appInfo: 'df-app-info',
  setInGame: 'df-set-in-game',
  setPinned: 'df-set-pinned',
  hide: 'df-hide',
  pinned: 'df-pinned',
  smokePreload: 'df-smoke-preload',
  smokeCsp: 'df-smoke-csp',
});

module.exports = { DF_DESKTOP_KEYS, CHANNELS };
