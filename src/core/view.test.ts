// 화면 도우미: 낼 수 있는 조합만 고르게 하기, 패 이름, 사건 문구
import { describe, expect, it } from 'vitest';
import { type Field, legalPlays } from './play';
import { DAIFUGO, EASY } from './rules';
import { cards } from './testkit';
import { describeEvent, playLabel, playsForSelection, selectableCards } from './view';

const empty: Field = { floor: null, revolution: false, jBack: false, lock: null };

describe('낼 수 있는 조합만 고르기', () => {
  const hand = cards('H5 H6 H7 S7 C9 X');
  const plays = legalPlays(hand, empty, DAIFUGO);

  it('아무것도 안 골랐으면 낼 수 있는 패에 든 카드 모두', () => {
    expect([...selectableCards(hand, [], plays)].sort((a, b) => a - b)).toEqual([...hand].sort((a, b) => a - b));
  });

  it('고른 카드와 함께 낼 수 있는 카드만 남음', () => {
    const sel = cards('C9');
    // C9 는 조커와 묶음만 됨
    expect([...selectableCards(hand, sel, plays)].sort((a, b) => a - b)).toEqual(cards('C9 X'));
  });

  it('바닥이 있으면 이기는 패에 든 카드만', () => {
    const floorPlay = legalPlays(cards('D6 S6'), empty, DAIFUGO).find((p) => p.kind === 'group')!;
    const ps = legalPlays(hand, { ...empty, floor: floorPlay }, DAIFUGO);
    expect([...selectableCards(hand, [], ps)].sort((a, b) => a - b)).toEqual(cards('H7 S7 C9 X'));
  });

  it('고른 카드로 낼 수 있는 해석 목록(묶음, 계단, 조커 위치)', () => {
    const h = cards('H5 H6 X');
    const ps = legalPlays(h, empty, DAIFUGO);
    const got = playsForSelection(cards('H5 H6 X'), ps).map((p) => `${p.kind}:${p.rank}`);
    expect(got.sort()).toEqual(['stair:1', 'stair:2']);
    expect(playsForSelection(cards('H5'), ps).map((p) => p.kind)).toEqual(['single']);
    expect(playsForSelection([], ps)).toEqual([]);
  });

  it('조커 두 장은 어느 쪽을 골라도 같음', () => {
    const h = cards('H5 X X');
    const ps = legalPlays(h, empty, EASY);
    // 둘째 조커(53)만 골라도 낱장 조커로 읽음
    expect(playsForSelection([53], ps).map((p) => p.kind)).toEqual(['single']);
    expect([...selectableCards(h, [53], ps)].sort((a, b) => a - b)).toEqual([...h].sort((a, b) => a - b));
  });
});

describe('문구', () => {
  it('패 이름', () => {
    const ps = legalPlays(cards('H5 H6 H7 S7'), empty, DAIFUGO);
    const stair = ps.find((p) => p.kind === 'stair')!;
    expect(playLabel(stair)).toBe('♥5 ♥6 ♥7 계단');
    const pair = ps.find((p) => p.kind === 'group')!;
    expect(playLabel(pair)).toBe('♥7 ♠7 묶음');
  });

  it('사건 문구', () => {
    const names = ['가', '나', '다'];
    expect(describeEvent({ type: 'pass', seat: 1 }, names)).toBe('나 패스');
    expect(describeEvent({ type: 'revolution', on: true }, names)).toBe('혁명! 숫자 세기가 뒤집힘');
    expect(describeEvent({ type: 'clear', leader: 2, reason: 'eight' }, names)).toBe('8 자르기, 다 부터 다시 시작');
    expect(describeEvent({ type: 'out', seat: 0, place: 3, foul: true }, names)).toBe('가 반칙 마무리, 3등');
  });
});
