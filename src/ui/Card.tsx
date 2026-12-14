// 카드 한 장(표현만)
import { RANK_LABELS, SUIT_SYMBOLS, cardLabel, isJoker, rankOf, suitOf } from '../core/cards';

interface Props {
  card: number;
  selected?: boolean;
  disabled?: boolean;
  small?: boolean;
  onClick?: () => void;
}

export function Card({ card, selected, disabled, small, onClick }: Props) {
  const joker = isJoker(card);
  const red = !joker && (suitOf(card) === 1 || suitOf(card) === 2);
  const cls = ['card', red ? 'red' : 'black', joker ? 'joker' : '', selected ? 'selected' : '', disabled ? 'disabled' : '', small ? 'small' : '']
    .filter(Boolean)
    .join(' ');
  const body = joker ? (
    <span className="card-joker">JOKER</span>
  ) : (
    <>
      <span className="card-rank">{RANK_LABELS[rankOf(card)]}</span>
      <span className="card-suit">{SUIT_SYMBOLS[suitOf(card)]}</span>
    </>
  );
  if (!onClick) {
    return (
      <span className={cls} aria-label={cardLabel(card)}>
        {body}
      </span>
    );
  }
  return (
    <button type="button" className={cls} aria-label={cardLabel(card)} aria-pressed={selected} disabled={disabled} onClick={onClick}>
      {body}
    </button>
  );
}

/** 뒷면(다른 사람 장수 표시용) */
export function CardBack({ count }: { count: number }) {
  return (
    <span className="card-back" aria-label={`${count}장`}>
      <span className="card-back-count">{count}</span>
    </span>
  );
}
