// 시험 전용 카드 표기. 'D3 H10 SJ X' 처럼 무늬(C D H S) + 숫자(3~10, J Q K A 2), 조커는 X (첫 X 는 52, 둘째는 53)
import { JOKER_A, RANK_LABELS, cardId } from './cards';

const SUITS = 'CDHS';

export function cards(text: string): number[] {
  const out: number[] = [];
  let jokers = 0;
  for (const tok of text.trim().split(/\s+/).filter(Boolean)) {
    if (tok === 'X') {
      out.push(JOKER_A + jokers++);
      continue;
    }
    const suit = SUITS.indexOf(tok[0]);
    const rank = RANK_LABELS.indexOf(tok.slice(1) as (typeof RANK_LABELS)[number]);
    if (suit < 0 || rank < 0) throw new Error(`알 수 없는 카드 표기: ${tok}`);
    out.push(cardId(rank, suit));
  }
  return out;
}

export function card(text: string): number {
  return cards(text)[0];
}
