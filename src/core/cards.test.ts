// RULES.md 2절(카드와 나누기), 3절(세기 순서의 바탕)
import { describe, expect, it } from 'vitest';
import {
  DIAMOND_3,
  JOKER_RANK,
  SPADE_3,
  cardLabel,
  dealHands,
  newDeck,
  rankOf,
  shuffle,
  sortedHand,
  suitOf,
} from './cards';
import { card, cards } from './testkit';

describe('카드 번호 (동결 계약)', () => {
  it('id = rank * 4 + suit, 조커 52, 53', () => {
    expect(card('C3')).toBe(0);
    expect(DIAMOND_3).toBe(1);
    expect(card('D3')).toBe(1);
    expect(SPADE_3).toBe(3);
    expect(card('C8')).toBe(20);
    expect(card('CJ')).toBe(32);
    expect(card('S2')).toBe(51);
    expect(cards('X X')).toEqual([52, 53]);
  });

  it('rank 와 suit', () => {
    expect(rankOf(card('H10'))).toBe(7);
    expect(suitOf(card('H10'))).toBe(2);
    expect(rankOf(52)).toBe(JOKER_RANK);
    expect(suitOf(53)).toBe(-1);
  });

  it('표시 이름', () => {
    expect(cardLabel(card('D3'))).toBe('♦3');
    expect(cardLabel(card('H10'))).toBe('♥10');
    expect(cardLabel(card('SA'))).toBe('♠A');
    expect(cardLabel(52)).toBe('조커');
  });
});

describe('2절 덱과 나누기', () => {
  it('트럼프 52장과 조커 2장, 모두 54장', () => {
    const deck = newDeck();
    expect(deck).toHaveLength(54);
    expect(new Set(deck).size).toBe(54);
  });

  it('섞어도 같은 54장', () => {
    let s = 1;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const d = shuffle(newDeck(), rand);
    expect(d).toHaveLength(54);
    expect([...d].sort((a, b) => a - b)).toEqual(newDeck());
    expect(d).not.toEqual(newDeck());
  });

  it.each([
    [3, [18, 18, 18]],
    [4, [14, 14, 13, 13]],
    [5, [11, 11, 11, 11, 10]],
    [6, [9, 9, 9, 9, 9, 9]],
  ])('%i명이면 장수표대로 나눔 (첫 자리부터)', (n, counts) => {
    const hands = dealHands(newDeck(), n, 0);
    expect(hands.map((h) => h.length)).toEqual(counts);
    expect(hands.flat().sort((a, b) => a - b)).toEqual(newDeck());
  });

  it('1장 더 받는 사람은 firstSeat 부터 (무작위는 firstSeat 로 정함)', () => {
    const hands = dealHands(newDeck(), 4, 2);
    expect(hands.map((h) => h.length)).toEqual([13, 13, 14, 14]);
    expect(hands[2][0]).toBe(0);
    expect(hands[3][0]).toBe(1);
  });

  it('손패는 받은 순서를 지키고, 화면 정렬은 따로 함', () => {
    const hands = dealHands([53, 5, 0, 52, 9, 1], 2, 0);
    expect(hands[0]).toEqual([53, 0, 9]);
    expect(sortedHand(hands[0])).toEqual([0, 9, 53]);
  });
});
