'use strict';
// 트레이 창 webPreferences 공장. 실제 창과 스모크가 이 함수 하나에서만 만듦
// 인자는 preload 경로 하나뿐임. electron 을 require 하지 않음

/** 트레이 창의 webPreferences. 호출마다 새 객체 */
function trayWindowPreferences(preloadPath) {
  return { preload: preloadPath, contextIsolation: true, sandbox: true, nodeIntegration: false };
}

module.exports = { trayWindowPreferences };
