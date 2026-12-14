'use strict';
// 트레이 창 숨김 규칙과 트레이 클릭 판정. 시각은 main 이 단조 시계로 재서 넘김(이 파일은 시계를 읽지 않음). electron 을 require 하지 않음

/** 보인 직후 이 시간(ms) 이하에 온 blur 는 숨기지 않음 */
const BLUR_GRACE_MS = 300;
/** blur 로 숨긴 뒤 이 시간(ms) 안의 트레이 클릭은 무시함 */
const CLICK_RACE_MS = 250;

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
 * 트레이 좌클릭 판정. 보이면 hide, blur 로 숨긴 직후(250ms 미만)면 ignore, 그 밖은 show
 * @param {{ now: number, visible: boolean, lastBlurHideAt: number }} s
 * @returns {'show' | 'hide' | 'ignore'}
 */
function trayClickAction({ now, visible, lastBlurHideAt }) {
  if (visible) return 'hide';
  if (now - lastBlurHideAt < CLICK_RACE_MS) return 'ignore';
  return 'show';
}

module.exports = { BLUR_GRACE_MS, CLICK_RACE_MS, shouldHideOnBlur, deferredBlurAction, trayClickAction };
