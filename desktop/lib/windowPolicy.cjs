'use strict';
// 트레이 창 숨김 규칙과 트레이 클릭 판정. 시각은 main 이 단조 시계로 재서 넘김(이 파일은 시계를 읽지 않음). electron 을 require 하지 않음

/** 보인 직후 이 시간(ms) 이하에 온 blur 는 숨기지 않음 */
const BLUR_GRACE_MS = 300;
/** blur 로 숨긴 뒤 이 시간(ms) 안의 트레이 클릭은 무시함 */
const CLICK_RACE_MS = 250;
/** 트레이 클릭으로 보인 뒤 이 시간(ms) 안의 클릭은 더블클릭의 둘째 클릭으로 보고 무시함(Windows 기본 더블클릭 간격) */
const DOUBLE_CLICK_MS = 500;
/** 자동으로 다시 읽은 뒤 이 시간(ms) 안에 또 죽으면 더 읽지 않음(죽고 읽기 반복 방지) */
const RELOAD_MIN_INTERVAL_MS = 10000;

/**
 * blur 때 숨겨야 하는가. 안 보임, 고정, DevTools, 판 진행 중, 유예 안이면 안 숨김
 * @param {{ now: number, shownAt: number, pinned: boolean, devToolsOpen: boolean, inGame: boolean, visible: boolean }} s
 * @returns {boolean}
 */
function shouldHideOnBlur({ now, shownAt, pinned, devToolsOpen, inGame, visible }) {
  if (!visible || pinned || devToolsOpen || inGame) return false;
  return now - shownAt > BLUR_GRACE_MS;
}

/**
 * 유예 안에서 삼킨 blur 를 유예가 끝난 뒤 한 번 더 볼 때의 판정
 * @param {{ visible: boolean, focused: boolean, pinned: boolean, devToolsOpen: boolean, inGame: boolean }} s
 * @returns {'hide' | 'keep'}
 */
function deferredBlurAction({ visible, focused, pinned, devToolsOpen, inGame }) {
  return visible && !focused && !pinned && !devToolsOpen && !inGame ? 'hide' : 'keep';
}

/**
 * 트레이 좌클릭 판정. 트레이로 보인 직후(500ms 미만)면 ignore(더블클릭의 둘째 클릭), 보이면 hide,
 * blur 로 숨긴 직후(250ms 미만)면 ignore, 그 밖은 show
 * @param {{ now: number, visible: boolean, lastBlurHideAt: number, lastTrayShowAt?: number }} s
 * @returns {'show' | 'hide' | 'ignore'}
 */
function trayClickAction({ now, visible, lastBlurHideAt, lastTrayShowAt = -Infinity }) {
  if (visible && now - lastTrayShowAt < DOUBLE_CLICK_MS) return 'ignore';
  if (visible) return 'hide';
  if (now - lastBlurHideAt < CLICK_RACE_MS) return 'ignore';
  return 'show';
}

/**
 * 트레이 더블클릭 판정. 늘 보이는 쪽으로 감(숨기지 않음). click 과 double-click 이 어느 차례로 와도 창이 보인 채 남음
 * @param {{ visible: boolean }} s
 * @returns {'show' | 'keep'}
 */
function trayDoubleClickAction({ visible }) {
  return visible ? 'keep' : 'show';
}

/**
 * 렌더러가 죽은 뒤 자동으로 다시 읽을 것인가. 정상 종료(clean-exit)면 안 읽고, 마지막 자동 읽기가 10초 안이면 안 읽음
 * @param {{ reason: string, now: number, lastReloadAt: number }} s
 * @returns {boolean}
 */
function shouldReloadAfterCrash({ reason, now, lastReloadAt }) {
  if (reason === 'clean-exit') return false;
  return now - lastReloadAt >= RELOAD_MIN_INTERVAL_MS;
}

module.exports = {
  BLUR_GRACE_MS,
  CLICK_RACE_MS,
  DOUBLE_CLICK_MS,
  RELOAD_MIN_INTERVAL_MS,
  shouldReloadAfterCrash,
  shouldHideOnBlur,
  deferredBlurAction,
  trayClickAction,
  trayDoubleClickAction,
};
