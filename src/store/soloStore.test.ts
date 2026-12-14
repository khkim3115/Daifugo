// 혼자 하기 스토어 계약: AI 가 제 차례를 두고, 사람 행동은 규칙대로만 받고, 판이 끝나면 점수를 더함
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { legalPlays } from '../core/play';
import { DAIFUGO, EASY } from '../core/rules';
import { useSoloStore } from './soloStore';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  useSoloStore.getState().quit();
  vi.useRealTimers();
});

/** 사람 차례가 오거나 판이 끝날 때까지 시간을 흘림 */
async function untilMine() {
  for (let i = 0; i < 400; i++) {
    const s = useSoloStore.getState().round!;
    if (s.phase === 'done') return;
    if (s.phase === 'play' && s.turn === 0) return;
    if (s.phase === 'exchange' && s.exchanges.some((e) => e.rich === 0 && e.returned === null)) return;
    await vi.advanceTimersByTimeAsync(700);
  }
  throw new Error('사람 차례가 오지 않음');
}

describe('혼자 하기 스토어', () => {
  it('AI 2명과 한 판을 끝까지 두고 점수를 더함', async () => {
    const st = useSoloStore.getState();
    st.start({ config: EASY, aiCount: 2, difficulty: 'easy', rounds: 3 });
    for (let guard = 0; guard < 200; guard++) {
      await untilMine();
      const s = useSoloStore.getState().round!;
      if (s.phase === 'done') break;
      const plays = legalPlays(s.hands[0], s, s.config);
      if (s.floor && plays.length === 0) useSoloStore.getState().pass();
      else useSoloStore.getState().play(plays[0].cards, plays[0].kind, plays[0].kind === 'stair' ? plays[0].rank : null);
    }
    const after = useSoloStore.getState();
    expect(after.round!.phase).toBe('done');
    expect(after.history.map((h) => h.length)).toEqual([1, 1, 1]);
    expect([...after.totals].sort()).toEqual([0, 1, 2]);
  });

  it('둘째 판은 교환부터 하고, 사람이 부자면 돌려줄 카드를 기다림', async () => {
    const st = useSoloStore.getState();
    st.start({ config: DAIFUGO, aiCount: 3, difficulty: 'normal', rounds: 3 });
    // 첫 판은 사람이 계속 패스하거나 가장 약한 패를 냄
    for (let guard = 0; guard < 300; guard++) {
      await untilMine();
      const s = useSoloStore.getState().round!;
      if (s.phase === 'done') break;
      const plays = legalPlays(s.hands[0], s, s.config);
      if (s.floor) useSoloStore.getState().pass();
      else useSoloStore.getState().play(plays[0].cards, plays[0].kind, plays[0].kind === 'stair' ? plays[0].rank : null);
    }
    useSoloStore.getState().nextRound();
    await untilMine();
    const s = useSoloStore.getState().round!;
    expect(s.roundNo).toBe(2);
    expect(s.exchanges.length).toBe(2);
    const mine = s.exchanges.find((e) => e.rich === 0 && e.returned === null);
    if (mine) {
      expect(s.phase).toBe('exchange');
      useSoloStore.getState().exchange(s.hands[0].slice(0, mine.count));
      await untilMine();
      expect(useSoloStore.getState().round!.phase).not.toBe('exchange');
    }
  });

  it('낼 수 없는 패는 거절하고 상태를 바꾸지 않음', async () => {
    useSoloStore.getState().start({ config: EASY, aiCount: 2, difficulty: 'easy', rounds: 3 });
    await untilMine();
    const before = useSoloStore.getState().round;
    if (before && before.phase === 'play' && before.turn === 0) {
      useSoloStore.getState().play([before.hands[0][0], before.hands[0][1]], 'stair', null);
      expect(useSoloStore.getState().error).toBeTruthy();
      expect(useSoloStore.getState().round).toBe(before);
    }
  });
});
