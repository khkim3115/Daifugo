// RULES.md 3절(세기), 4.1(패 모양), 4.2(이기는 조건), 7절 중 패 하나로 정해지는 부분(무늬 묶기, J 백, 스페이드 3 반격)
import { describe, expect, it } from 'vitest';
import { JOKER_RANK, RANK_J } from './cards';
import {
  type Field,
  type Play,
  canBeat,
  formablePlays,
  interpretPlays,
  isReversed,
  legalPlays,
  lockAfter,
  resolvePlay,
} from './play';
import { DAIFUGO, DAIFUGO_ALL, EASY } from './rules';
import { cards } from './testkit';

const R = (label: string) => ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'].indexOf(label);

function one(text: string, kind: Play['kind'], config = DAIFUGO): Play {
  const ps = interpretPlays(cards(text), kind, config);
  expect(ps).toHaveLength(1);
  return ps[0];
}

const empty: Field = { floor: null, revolution: false, jBack: false, lock: null };
const on = (floor: Play, extra: Partial<Field> = {}): Field => ({ ...empty, floor, ...extra });

describe('4.1 패 모양', () => {
  it('낱장: 카드 1장, 조커 낱장은 JOKER_RANK', () => {
    expect(one('H5', 'single')).toMatchObject({ kind: 'single', rank: R('5'), size: 1 });
    expect(one('X', 'single')).toMatchObject({ rank: JOKER_RANK, suits: 0 });
    expect(interpretPlays(cards('H5 S5'), 'single', DAIFUGO)).toEqual([]);
  });

  it('묶음: 같은 숫자 2장 이상, 조커로 아무 숫자', () => {
    expect(one('H5 S5', 'group')).toMatchObject({ kind: 'group', rank: R('5'), size: 2 });
    expect(one('H5 X', 'group')).toMatchObject({ rank: R('5'), size: 2 });
    expect(one('C9 D9 H9 S9 X X', 'group')).toMatchObject({ rank: R('9'), size: 6 });
    expect(interpretPlays(cards('H5 S6'), 'group', DAIFUGO)).toEqual([]);
    expect(interpretPlays(cards('H5'), 'group', DAIFUGO)).toEqual([]);
  });

  it('조커만으로 된 묶음(조커 2장)은 가장 센 짝 [구현 결정]', () => {
    expect(one('X X', 'group')).toMatchObject({ rank: JOKER_RANK, size: 2 });
  });

  it('묶음의 suits 는 실제 카드 무늬 비트', () => {
    expect(one('C5 S5 X', 'group').suits).toBe(0b1001);
  });

  it('계단: 같은 무늬로 이어지는 3장 이상 (대부호 규칙만)', () => {
    expect(one('H5 H6 H7', 'stair')).toMatchObject({ kind: 'stair', rank: R('5'), size: 3, suits: 0b0100 });
    expect(interpretPlays(cards('H5 H6 H7'), 'stair', EASY)).toEqual([]);
    expect(interpretPlays(cards('H5 H6 S7'), 'stair', DAIFUGO)).toEqual([]);
    expect(interpretPlays(cards('H5 H6'), 'stair', DAIFUGO)).toEqual([]);
    expect(interpretPlays(cards('H5 H6 H8'), 'stair', DAIFUGO)).toEqual([]);
  });

  it('계단의 빈칸을 조커로 채움', () => {
    expect(one('H5 X H7', 'stair')).toMatchObject({ rank: R('5'), size: 3 });
    // 끝을 채우는 조커는 위아래 두 가지가 됨
    const both = interpretPlays(cards('H5 H6 X'), 'stair', DAIFUGO).map((p) => p.rank);
    expect(both.sort((a, b) => a - b)).toEqual([R('4'), R('5')]);
  });

  it('J Q K, Q K A, K A 2 는 되고 2 와 3 은 이어지지 않음 [구현 결정]', () => {
    expect(one('SJ SQ SK', 'stair').rank).toBe(R('J'));
    expect(one('SQ SK SA', 'stair').rank).toBe(R('Q'));
    expect(one('SK SA S2', 'stair').rank).toBe(R('K'));
    expect(interpretPlays(cards('SA S2 S3'), 'stair', DAIFUGO)).toEqual([]);
    // 2 끝에 붙은 조커는 아래로만 감
    expect(interpretPlays(cards('SA S2 X'), 'stair', DAIFUGO).map((p) => p.rank)).toEqual([R('K')]);
  });

  it('카드 번호는 오름차순으로 정리됨', () => {
    expect(one('X H7 H5', 'stair').cards).toEqual(cards('H5 H7 X'));
  });
});

describe('3절 세기와 4.2 이기는 조건', () => {
  it('빈 바닥이면 아무 모양이나 냄', () => {
    expect(canBeat(one('C3', 'single'), empty, DAIFUGO)).toBe(true);
    expect(canBeat(one('H5 H6 H7', 'stair'), empty, DAIFUGO)).toBe(true);
  });

  it('3 < 4 < ... < A < 2, 세기가 같으면 못 냄', () => {
    const f = on(one('HK', 'single'));
    expect(canBeat(one('SA', 'single'), f, DAIFUGO)).toBe(true);
    expect(canBeat(one('S2', 'single'), f, DAIFUGO)).toBe(true);
    expect(canBeat(one('SK', 'single'), f, DAIFUGO)).toBe(false);
    expect(canBeat(one('SQ', 'single'), f, DAIFUGO)).toBe(false);
  });

  it('모양과 장수가 같아야 함', () => {
    const f = on(one('H5 S5', 'group'));
    expect(canBeat(one('S9', 'single'), f, DAIFUGO)).toBe(false);
    expect(canBeat(one('C9 D9 H9', 'group'), f, DAIFUGO)).toBe(false);
    expect(canBeat(one('C9 D9', 'group'), f, DAIFUGO)).toBe(true);
  });

  it('묶음은 조커가 대신한 숫자로 비교', () => {
    const f = on(one('H7 S7', 'group'));
    expect(canBeat(one('C8 X', 'group'), f, DAIFUGO)).toBe(true);
    expect(canBeat(one('C6 X', 'group'), f, DAIFUGO)).toBe(false);
  });

  it('조커 낱장은 모든 카드보다 셈, 조커 낱장은 이길 수 없음', () => {
    expect(canBeat(one('X', 'single'), on(one('S2', 'single')), DAIFUGO)).toBe(true);
    expect(canBeat(one('S2', 'single'), on(one('X', 'single')), DAIFUGO)).toBe(false);
  });

  it('조커 2장 묶음은 어떤 짝도 이기고 아무것도 못 이김', () => {
    expect(canBeat(one('X X', 'group'), on(one('C2 D2', 'group')), DAIFUGO)).toBe(true);
    expect(canBeat(one('C2 D2', 'group'), on(one('X X', 'group')), DAIFUGO)).toBe(false);
  });

  it('계단은 길이가 같고 가장 낮은 칸이 높아야 함', () => {
    const f = on(one('H5 H6 H7', 'stair'));
    expect(canBeat(one('S6 S7 S8', 'stair'), f, DAIFUGO)).toBe(true);
    expect(canBeat(one('S5 S6 S7', 'stair'), f, DAIFUGO)).toBe(false);
    expect(canBeat(one('S6 S7 S8 S9', 'stair'), f, DAIFUGO)).toBe(false);
  });

  it('혁명이나 J 백이면 숫자 세기가 뒤집힘. 둘 다면 원래대로', () => {
    expect(isReversed({ ...empty, revolution: true })).toBe(true);
    expect(isReversed({ ...empty, jBack: true })).toBe(true);
    expect(isReversed({ ...empty, revolution: true, jBack: true })).toBe(false);
    const f = on(one('H5', 'single'), { revolution: true });
    expect(canBeat(one('S4', 'single'), f, DAIFUGO)).toBe(true);
    expect(canBeat(one('S3', 'single'), f, DAIFUGO)).toBe(true);
    expect(canBeat(one('S6', 'single'), f, DAIFUGO)).toBe(false);
    expect(canBeat(one('S2', 'single'), f, DAIFUGO)).toBe(false);
    const both = on(one('H5', 'single'), { revolution: true, jBack: true });
    expect(canBeat(one('S6', 'single'), both, DAIFUGO)).toBe(true);
  });

  it('조커는 혁명의 영향을 받지 않음', () => {
    const f = on(one('S3', 'single'), { revolution: true });
    expect(canBeat(one('X', 'single'), f, DAIFUGO)).toBe(true);
    expect(canBeat(one('X X', 'group'), on(one('C3 D3', 'group'), { revolution: true }), DAIFUGO)).toBe(true);
  });

  it('혁명 중 계단은 가장 낮은 칸이 더 낮아야 함', () => {
    const f = on(one('H5 H6 H7', 'stair'), { revolution: true });
    expect(canBeat(one('S4 S5 S6', 'stair'), f, DAIFUGO)).toBe(true);
    expect(canBeat(one('S6 S7 S8', 'stair'), f, DAIFUGO)).toBe(false);
  });
});

describe('7절 스페이드 3 반격', () => {
  it('켜면 바닥이 조커 낱장일 때 ♠3 낱장으로 이김', () => {
    const f = on(one('X', 'single'));
    expect(canBeat(one('S3', 'single'), f, DAIFUGO_ALL)).toBe(true);
    expect(canBeat(one('H3', 'single'), f, DAIFUGO_ALL)).toBe(false);
    expect(canBeat(one('S3', 'single'), f, DAIFUGO)).toBe(false);
  });

  it('혁명 중에도 됨, 무늬 묶기와 상관없음 [구현 결정]', () => {
    const f = on(one('X', 'single'), { revolution: true, lock: 0b0100 });
    expect(canBeat(one('S3', 'single'), f, DAIFUGO_ALL)).toBe(true);
  });

  it('조커 2장 묶음에는 해당 없음', () => {
    expect(canBeat(one('S3 H3', 'group'), on(one('X X', 'group')), DAIFUGO_ALL)).toBe(false);
  });
});

describe('7절 무늬 묶기', () => {
  it('바로 앞 패와 무늬 구성이 같으면 묶임', () => {
    const f = on(one('H5', 'single'));
    expect(lockAfter(f, one('H9', 'single'), DAIFUGO_ALL)).toBe(0b0100);
    expect(lockAfter(f, one('S9', 'single'), DAIFUGO_ALL)).toBe(null);
    expect(lockAfter(f, one('H9', 'single'), DAIFUGO)).toBe(null);
  });

  it('묶음은 무늬 집합이 같아야 하고 조커는 아무 무늬', () => {
    const f = on(one('C5 H5', 'group'));
    expect(lockAfter(f, one('C9 H9', 'group'), DAIFUGO_ALL)).toBe(0b0101);
    expect(lockAfter(f, one('C9 S9', 'group'), DAIFUGO_ALL)).toBe(null);
    expect(lockAfter(f, one('S9 X', 'group'), DAIFUGO_ALL)).toBe(null);
    expect(lockAfter(f, one('H9 X', 'group'), DAIFUGO_ALL)).toBe(0b0101);
  });

  it('묶인 뒤에는 그 무늬 구성만 낼 수 있음', () => {
    const f = on(one('H9', 'single'), { lock: 0b0100 });
    expect(canBeat(one('HK', 'single'), f, DAIFUGO_ALL)).toBe(true);
    expect(canBeat(one('SK', 'single'), f, DAIFUGO_ALL)).toBe(false);
    expect(canBeat(one('X', 'single'), f, DAIFUGO_ALL)).toBe(true);
    // 묶인 뒤의 패는 묶음 무늬를 늘리지 않음
    expect(lockAfter(f, one('HK', 'single'), DAIFUGO_ALL)).toBe(0b0100);
  });

  it('조커가 섞여 덜 정해진 묶음 무늬는 다음 패로 채워짐', () => {
    const f = on(one('H9 X', 'group'), { lock: 0b0100 });
    expect(canBeat(one('HK SK', 'group'), f, DAIFUGO_ALL)).toBe(true);
    expect(lockAfter(f, one('HK SK', 'group'), DAIFUGO_ALL)).toBe(0b1100);
  });

  it('계단은 같은 무늬', () => {
    const f = on(one('H5 H6 H7', 'stair'));
    expect(lockAfter(f, one('H8 H9 H10', 'stair'), DAIFUGO_ALL)).toBe(0b0100);
    expect(lockAfter(f, one('S8 S9 S10', 'stair'), DAIFUGO_ALL)).toBe(null);
  });
});

describe('낼 수 있는 패 목록', () => {
  const hand = cards('H5 H6 H7 S7 C9 X');

  it('빈 바닥: 낱장, 묶음, 계단(대부호 규칙)을 모두 냄', () => {
    const ps = formablePlays(hand, DAIFUGO);
    const has = (text: string, kind: Play['kind']) =>
      ps.some((p) => p.kind === kind && p.cards.join() === cards(text).sort((a, b) => a - b).join());
    expect(has('H5', 'single')).toBe(true);
    expect(has('X', 'single')).toBe(true);
    expect(has('H7 S7', 'group')).toBe(true);
    expect(has('H7 S7 X', 'group')).toBe(true);
    expect(has('C9 X', 'group')).toBe(true);
    expect(has('H5 H6 H7', 'stair')).toBe(true);
    expect(has('H5 H6 H7 X', 'stair')).toBe(true);
    expect(formablePlays(hand, EASY).some((p) => p.kind === 'stair')).toBe(false);
  });

  it('조커 2장은 같은 패를 두 번 만들지 않음', () => {
    const ps = formablePlays(cards('H5 X X'), DAIFUGO);
    const singles = ps.filter((p) => p.kind === 'single');
    expect(singles).toHaveLength(2);
    const keys = ps.map((p) => `${p.kind}:${p.rank}:${p.cards.join()}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('바닥이 있으면 이기는 패만', () => {
    const f = on(one('H6 S6', 'group'));
    const ps = legalPlays(hand, f, DAIFUGO);
    expect(ps.every((p) => p.kind === 'group' && p.size === 2)).toBe(true);
    expect(ps.map((p) => p.rank).sort((a, b) => a - b)).toEqual([R('7'), R('7'), R('7'), R('9')]);
  });

  it('J 가 든 패를 찾음', () => {
    expect(formablePlays(cards('HJ SJ'), DAIFUGO).filter((p) => p.cards.some((c) => c >> 2 === RANK_J))).toHaveLength(3);
  });
});

describe('서버 판정용 resolvePlay', () => {
  it('보낸 카드와 모양으로 패를 정하고, 지금 낼 수 없으면 null', () => {
    const f = on(one('H5', 'single'));
    expect(resolvePlay(cards('S9'), 'single', null, f, DAIFUGO)?.rank).toBe(R('9'));
    expect(resolvePlay(cards('S4'), 'single', null, f, DAIFUGO)).toBe(null);
    expect(resolvePlay(cards('S9 H9'), 'single', null, empty, DAIFUGO)).toBe(null);
  });

  it('계단 조커 위치가 여러 가지면 low 로 고르고, 없으면 지금 가장 센 쪽', () => {
    const hand = cards('H5 H6 X');
    expect(resolvePlay(hand, 'stair', R('4'), empty, DAIFUGO)?.rank).toBe(R('4'));
    expect(resolvePlay(hand, 'stair', null, empty, DAIFUGO)?.rank).toBe(R('5'));
    expect(resolvePlay(hand, 'stair', null, { ...empty, revolution: true }, DAIFUGO)?.rank).toBe(R('4'));
    expect(resolvePlay(hand, 'stair', R('7'), empty, DAIFUGO)).toBe(null);
  });

  it('같은 카드가 두 번이면 거절', () => {
    expect(resolvePlay([20, 20], 'group', null, empty, DAIFUGO)).toBe(null);
    expect(resolvePlay([], 'single', null, empty, DAIFUGO)).toBe(null);
    expect(resolvePlay([54], 'single', null, empty, DAIFUGO)).toBe(null);
  });
});
