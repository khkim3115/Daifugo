// 혼자 하기: AI 워커가 실패해도 멈추지 않고 자동 행동(시간 초과와 같은 행동)으로 이어 감
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { legalPlays } from '../core/play';
import { EASY } from '../core/rules';
import { useSoloStore } from './soloStore';

vi.mock('../engine/aiClient', () => ({
  requestAction: vi.fn(() => Promise.reject(new Error('worker down'))),
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  useSoloStore.getState().quit();
  vi.useRealTimers();
});

async function untilMine() {
  for (let i = 0; i < 200; i++) {
    const s = useSoloStore.getState().round!;
    if (s.phase === 'done') return;
    if (s.phase === 'play' && s.turn === 0) return;
    await vi.advanceTimersByTimeAsync(700);
  }
  throw new Error('사람 차례가 오지 않음');
}

describe('혼자 하기 AI 실패', () => {
  it('워커가 계속 실패해도 AI 차례가 자동 행동으로 넘어감', async () => {
    useSoloStore.getState().start({ config: EASY, aiCount: 2, difficulty: 'normal', rounds: 3 });
    for (let k = 0; k < 4; k++) {
      await untilMine();
      const s = useSoloStore.getState().round!;
      if (s.phase === 'done') break;
      const plays = legalPlays(s.hands[0], s, s.config);
      if (s.floor && plays.length === 0) useSoloStore.getState().pass();
      else useSoloStore.getState().play(plays[0].cards, plays[0].kind, plays[0].kind === 'stair' ? plays[0].rank : null);
    }
    await untilMine();
    expect(useSoloStore.getState().thinking).toBe(false);
  });
});
