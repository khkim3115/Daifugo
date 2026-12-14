// 창 숨김 규칙 시험
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { BLUR_GRACE_MS, CLICK_RACE_MS, RELOAD_MIN_INTERVAL_MS, shouldReloadAfterCrash, shouldHideOnBlur, deferredBlurAction, trayClickAction } = require('./windowPolicy.cjs');

const base = { now: 1000, shownAt: 0, pinned: false, devToolsOpen: false, inGame: false, visible: true };

describe('shouldHideOnBlur', () => {
  it('상수', () => {
    expect(BLUR_GRACE_MS).toBe(300);
    expect(CLICK_RACE_MS).toBe(250);
  });
  it('보이고 유예가 지났으면 숨김', () => {
    expect(shouldHideOnBlur(base)).toBe(true);
  });
  it('유예 안(300ms 이하)은 안 숨김', () => {
    expect(shouldHideOnBlur({ ...base, now: 300 })).toBe(false);
    expect(shouldHideOnBlur({ ...base, now: 301 })).toBe(true);
  });
  it('고정이면 안 숨김', () => {
    expect(shouldHideOnBlur({ ...base, pinned: true })).toBe(false);
  });
  it('DevTools 가 열려 있으면 안 숨김', () => {
    expect(shouldHideOnBlur({ ...base, devToolsOpen: true })).toBe(false);
  });
  it('판 진행 중이면 안 숨김', () => {
    expect(shouldHideOnBlur({ ...base, inGame: true })).toBe(false);
  });
  it('안 보이면 안 숨김', () => {
    expect(shouldHideOnBlur({ ...base, visible: false })).toBe(false);
  });
});

describe('deferredBlurAction', () => {
  const s = { visible: true, focused: false, pinned: false, devToolsOpen: false, inGame: false };
  it('보이고 포커스가 없으면 hide', () => {
    expect(deferredBlurAction(s)).toBe('hide');
  });
  it('포커스가 있으면 keep', () => {
    expect(deferredBlurAction({ ...s, focused: true })).toBe('keep');
  });
  it('안 보임, 고정, DevTools, 판 진행 중이면 keep', () => {
    expect(deferredBlurAction({ ...s, visible: false })).toBe('keep');
    expect(deferredBlurAction({ ...s, pinned: true })).toBe('keep');
    expect(deferredBlurAction({ ...s, devToolsOpen: true })).toBe('keep');
    expect(deferredBlurAction({ ...s, inGame: true })).toBe('keep');
  });
});

describe('trayClickAction', () => {
  it('보이면 hide', () => {
    expect(trayClickAction({ now: 5000, visible: true, lastBlurHideAt: 4999 })).toBe('hide');
  });
  it('blur 숨김 뒤 249ms 면 ignore, 250ms 면 show', () => {
    expect(trayClickAction({ now: 1249, visible: false, lastBlurHideAt: 1000 })).toBe('ignore');
    expect(trayClickAction({ now: 1250, visible: false, lastBlurHideAt: 1000 })).toBe('show');
  });
  it('기록이 없으면 show', () => {
    expect(trayClickAction({ now: 10, visible: false, lastBlurHideAt: -Infinity })).toBe('show');
  });
});

describe('shouldReloadAfterCrash', () => {
  const s = { reason: 'crashed', now: 50000, lastReloadAt: -Infinity };
  it('상수', () => {
    expect(RELOAD_MIN_INTERVAL_MS).toBe(10000);
  });
  it('처음 죽으면 다시 읽음', () => {
    expect(shouldReloadAfterCrash(s)).toBe(true);
    expect(shouldReloadAfterCrash({ ...s, reason: 'oom' })).toBe(true);
    expect(shouldReloadAfterCrash({ ...s, reason: 'launch-failed' })).toBe(true);
  });
  it('clean-exit 이면 안 읽음', () => {
    expect(shouldReloadAfterCrash({ ...s, reason: 'clean-exit' })).toBe(false);
  });
  it('마지막 자동 읽기 뒤 10초 미만이면 안 읽고, 10초면 읽음', () => {
    expect(shouldReloadAfterCrash({ ...s, now: 19999, lastReloadAt: 10000 })).toBe(false);
    expect(shouldReloadAfterCrash({ ...s, now: 20000, lastReloadAt: 10000 })).toBe(true);
  });
});
