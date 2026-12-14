// 창 숨김 규칙 시험
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  BLUR_GRACE_MS,
  CLICK_RACE_MS,
  DOUBLE_CLICK_MS,
  RELOAD_MIN_INTERVAL_MS,
  shouldReloadAfterCrash,
  shouldHideOnBlur,
  deferredBlurAction,
  trayClickAction,
  trayDoubleClickAction,
} = require('./windowPolicy.cjs');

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
  it('상수: 더블클릭 간격 500ms', () => {
    expect(DOUBLE_CLICK_MS).toBe(500);
  });
  it('트레이로 보인 뒤 499ms 의 클릭은 ignore, 500ms 면 hide', () => {
    expect(trayClickAction({ now: 1499, visible: true, lastBlurHideAt: -Infinity, lastTrayShowAt: 1000 })).toBe('ignore');
    expect(trayClickAction({ now: 1500, visible: true, lastBlurHideAt: -Infinity, lastTrayShowAt: 1000 })).toBe('hide');
  });
  it('트레이 보임 기록은 숨은 창의 판정을 바꾸지 않음(blur 경합은 그대로)', () => {
    expect(trayClickAction({ now: 1100, visible: false, lastBlurHideAt: 1000, lastTrayShowAt: 1050 })).toBe('ignore');
    expect(trayClickAction({ now: 1300, visible: false, lastBlurHideAt: 1000, lastTrayShowAt: 1250 })).toBe('show');
  });
});

describe('trayDoubleClickAction', () => {
  it('숨어 있으면 show, 보이면 keep', () => {
    expect(trayDoubleClickAction({ visible: false })).toBe('show');
    expect(trayDoubleClickAction({ visible: true })).toBe('keep');
  });
});

// main.js 의 연결을 흉내 낸 더블클릭 차례 시험(click 과 double-click 이 어느 차례로 와도 보인 채 남는지)
describe('트레이 더블클릭 차례', () => {
  function simulate(events: Array<[number, 'click' | 'double-click']>) {
    let visible = false;
    let lastTrayShowAt = -Infinity;
    const lastBlurHideAt = -Infinity;
    for (const [now, kind] of events) {
      const action = kind === 'click' ? trayClickAction({ now, visible, lastBlurHideAt, lastTrayShowAt }) : trayDoubleClickAction({ visible });
      if (action === 'show') {
        visible = true;
        lastTrayShowAt = now;
      } else if (action === 'hide') {
        visible = false;
      }
    }
    return visible;
  }
  it('click, click(둘째 클릭도 click 으로 옴)', () => {
    expect(simulate([[1000, 'click'], [1200, 'click']])).toBe(true);
  });
  it('click, double-click', () => {
    expect(simulate([[1000, 'click'], [1200, 'double-click']])).toBe(true);
  });
  it('click, click, double-click', () => {
    expect(simulate([[1000, 'click'], [1150, 'click'], [1160, 'double-click']])).toBe(true);
  });
  it('double-click, click', () => {
    expect(simulate([[1000, 'double-click'], [1010, 'click']])).toBe(true);
  });
  it('간격을 두고 두 번 누르면 전처럼 열고 닫음', () => {
    expect(simulate([[1000, 'click'], [2000, 'click']])).toBe(false);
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
