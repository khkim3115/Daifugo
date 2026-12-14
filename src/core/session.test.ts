// RULES.md 6절(계급 이름), 8절(세션 점수), 9절(인원이 바뀌면 계급표를 다시 매김)
import { describe, expect, it } from 'vitest';
import { rerankPlaces, roundPoints, sessionStandings, titleOf } from './session';

describe('6절 계급 이름', () => {
  it.each([
    [3, ['부호', '평민', '빈민']],
    [4, ['대부호', '부호', '빈민', '대빈민']],
    [5, ['대부호', '부호', '평민', '빈민', '대빈민']],
    [6, ['대부호', '부호', '평민', '평민', '빈민', '대빈민']],
  ])('%i명', (n, titles) => {
    expect(Array.from({ length: n }, (_, i) => titleOf(i + 1, n))).toEqual(titles);
  });
});

describe('8절 세션 점수', () => {
  it('1등이 인원 - 1 점, 꼴찌가 0점', () => {
    expect(roundPoints([2, 4, 1, 3])).toEqual([2, 0, 3, 1]);
    expect(roundPoints([1, 2, 3])).toEqual([2, 1, 0]);
  });

  it('합계 순위, 동점이면 마지막 판 순위가 높은 사람이 위', () => {
    // 합계 0번 5, 1번 5, 2번 2 / 마지막 판 순위 0번 3등, 1번 1등
    expect(sessionStandings([5, 5, 2], [3, 1, 2])).toEqual([1, 0, 2]);
    expect(sessionStandings([1, 7, 4], [2, 1, 3])).toEqual([1, 2, 0]);
  });
});

describe('9절 인원이 바뀌면 계급표를 다시 매김', () => {
  it('남은 자리의 지난 순위 차례를 1부터 다시 매김', () => {
    // 4명 중 1번 자리(2등)가 나감 → 남은 0, 2, 3 자리
    expect(rerankPlaces([3, 2, 4, 1], [0, 2, 3])).toEqual([2, 3, 1]);
  });
});
