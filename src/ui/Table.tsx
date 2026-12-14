// 게임 판 화면(표현만). 온라인과 혼자 하기가 같은 모양의 값(TableView)을 넘김
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { sortedHand } from '../core/cards';
import { type Field, type Play, type PlayKind, legalPlays } from '../core/play';
import type { RuleConfig } from '../core/rules';
import { sessionStandings, titleOf } from '../core/session';
import { kindLabel, playsForSelection, selectableCards, suitsLabel } from '../core/view';
import { Card, CardBack } from './Card';
import { RuleBadges } from './RuleBadges';

export interface SeatView {
  seat: number;
  name: string;
  count: number;
  /** 지난 판 순위로 정한 계급(첫 판은 없음) */
  title: string | null;
  passed: boolean;
  place: number | null;
  isTurn: boolean;
  isMe: boolean;
  left: boolean;
  /** 온라인 AI 자리 */
  isBot?: boolean;
  score: number;
  history: number[];
}

export interface ExchangeView {
  role: 'rich' | 'poor';
  count: number;
  given: number[];
  returned: number[] | null;
  partner: string;
}

export interface TableView {
  config: RuleConfig;
  phase: 'exchange' | 'playing' | 'round_end' | 'finished' | 'abandoned';
  roundNo: number;
  roundsTotal: number;
  turnSeconds: number;
  seats: SeatView[];
  mySeat: number;
  field: Field;
  floorOwner: number | null;
  turn: number | null;
  hand: number[];
  secondsLeft: number | null;
  exchanges: ExchangeView[];
  sending: boolean;
  error: string | null;
  log: string[];
}

interface Props {
  view: TableView;
  onPlay: (cards: number[], kind: PlayKind, low: number | null) => void;
  onPass: () => void;
  onExchange: (cards: number[]) => void;
  onLeave: () => void;
  onNext?: () => void;
  leaveLabel?: string;
  /** 게임 중 나가기를 누르면 보이는 확인 문구 */
  leaveNote?: string;
  /** 온라인이면 채팅 패널 */
  extra?: ReactNode;
}

export function Table({
  view,
  onPlay,
  onPass,
  onExchange,
  onLeave,
  onNext,
  leaveLabel = '나가기',
  leaveNote = '나가면 이번 판은 자동으로 두고 다음 판부터 빠집니다.',
  extra,
}: Props) {
  const { config, field, hand, seats, mySeat } = view;
  const [selected, setSelected] = useState<number[]>([]);
  // 게임 중 나가기는 한 번 더 물음(잘못 누름 방지)
  const [confirmLeave, setConfirmLeave] = useState(false);
  const inGame = view.phase === 'playing' || view.phase === 'exchange' || view.phase === 'round_end';
  const sorted = useMemo(() => sortedHand(hand), [hand]);
  const myTurn = view.phase === 'playing' && view.turn === mySeat && !view.sending;
  const plays = useMemo<Play[]>(() => (myTurn ? legalPlays(hand, field, config) : []), [myTurn, hand, field, config]);
  const pendingReturn = view.phase === 'exchange' ? view.exchanges.find((e) => e.role === 'rich' && e.returned === null) : undefined;

  // 손패가 바뀌면 없는 카드는 고른 것에서 뺌. 차례가 끝나면 고른 것을 풂
  useEffect(() => setSelected((s) => s.filter((c) => hand.includes(c))), [hand]);
  useEffect(() => {
    if (!myTurn && !pendingReturn) setSelected([]);
  }, [myTurn, pendingReturn]);

  const selectable = useMemo(() => {
    if (pendingReturn) return new Set(selected.length < pendingReturn.count ? hand : selected);
    if (!myTurn) return new Set<number>();
    return selectableCards(hand, selected, plays);
  }, [pendingReturn, myTurn, hand, selected, plays]);
  const choices = myTurn ? playsForSelection(selected, plays) : [];

  const toggle = (c: number) =>
    setSelected((s) => (s.includes(c) ? s.filter((x) => x !== c) : selectable.has(c) ? [...s, c] : s));

  const others = rotate(seats, mySeat).filter((s) => !s.isMe);
  const me = seats.find((s) => s.isMe);
  const ownerName = view.floorOwner !== null ? seats.find((s) => s.seat === view.floorOwner)?.name : null;
  const turnName = view.turn !== null ? seats.find((s) => s.seat === view.turn)?.name : null;
  const timer = view.secondsLeft !== null ? Math.ceil(view.secondsLeft) : null;
  const reversed = field.revolution !== field.jBack;

  return (
    <main className="page table">
      <header className="room-head">
        <RuleBadges config={config} rounds={{ now: view.roundNo, total: view.roundsTotal }} turnSeconds={view.turnSeconds || undefined} />
        {confirmLeave ? (
          <span className="leave-confirm" role="group" aria-label="나가기 확인">
            <span>{leaveNote}</span>
            <button type="button" className="primary" onClick={onLeave}>
              {leaveLabel}
            </button>
            <button type="button" className="ghost" onClick={() => setConfirmLeave(false)}>
              취소
            </button>
          </span>
        ) : (
          <button type="button" className="ghost" onClick={() => (inGame ? setConfirmLeave(true) : onLeave())}>
            {leaveLabel}
          </button>
        )}
      </header>

      <section className="state-chips" aria-label="지금 상태">
        {field.revolution && <span className="chip hot">혁명 중</span>}
        {field.jBack && <span className="chip hot">J 백</span>}
        {field.lock !== null && <span className="chip">무늬 묶기 {suitsLabel(field.lock)}</span>}
        <span className="chip dim">{reversed ? '3 이 가장 셈, 2 가 가장 약함' : '2 가 가장 셈, 3 이 가장 약함'}</span>
      </section>

      <section className="seats">
        {others.map((s) => (
          <SeatBox key={s.seat} s={s} n={seats.length} timer={s.isTurn ? timer : null} />
        ))}
      </section>

      <section className="floor" aria-label="바닥">
        {field.floor ? (
          <>
            <div className="floor-cards">
              {field.floor.cards.map((c) => (
                <Card key={c} card={c} />
              ))}
            </div>
            <div className="floor-meta">
              {ownerName} 의 {kindLabel(field.floor.kind)} {field.floor.size > 1 ? `${field.floor.size}장` : ''}
            </div>
          </>
        ) : (
          <div className="floor-empty">
            {view.phase === 'playing' ? `바닥이 비었음. ${turnName ?? ''} 이(가) 아무 모양이나 냄` : ''}
          </div>
        )}
      </section>

      {view.phase === 'exchange' && <ExchangePanel view={view} pending={pendingReturn} timer={timer} />}
      {(view.phase === 'round_end' || view.phase === 'finished' || view.phase === 'abandoned') && (
        <ResultPanel view={view} timer={timer} onNext={onNext} onLeave={onLeave} />
      )}

      <section className={`me ${me?.isTurn ? 'turn' : ''}`}>
        <div className="me-head">
          <strong>{me?.name ?? '나'}</strong>
          {me?.title && <span className="tag">{me.title}</span>}
          {me?.place && <span className="tag">{me.place}등</span>}
          {myTurn && <span className="tag hot">내 차례{timer !== null ? ` ${timer}초` : ''}</span>}
          {view.phase === 'playing' && !myTurn && turnName && <span className="dim">{turnName} 차례</span>}
        </div>
        <div className="hand" role="group" aria-label="내 손패">
          {sorted.map((c) => (
            <Card
              key={c}
              card={c}
              selected={selected.includes(c)}
              disabled={!selected.includes(c) && !selectable.has(c)}
              onClick={() => toggle(c)}
            />
          ))}
        </div>
        <div className="actions">
          {pendingReturn ? (
            <button
              type="button"
              className="primary"
              disabled={selected.length !== pendingReturn.count || view.sending}
              onClick={() => {
                onExchange(selected);
                setSelected([]);
              }}
            >
              {pendingReturn.count}장 돌려주기
            </button>
          ) : (
            <>
              {choices.map((p) => (
                <button
                  key={`${p.kind}:${p.rank}`}
                  type="button"
                  className="primary"
                  onClick={() => {
                    onPlay(selected, p.kind, p.kind === 'stair' ? p.rank : null);
                    setSelected([]);
                  }}
                >
                  내기{choices.length > 1 ? ` (${choiceLabel(p)})` : ''}
                </button>
              ))}
              {myTurn && choices.length === 0 && (
                <span className="dim">{plays.length ? '낼 카드를 고르세요' : '낼 수 있는 패가 없음'}</span>
              )}
              <button type="button" disabled={!myTurn || !field.floor} onClick={onPass}>
                패스
              </button>
              {selected.length > 0 && (
                <button type="button" className="ghost" onClick={() => setSelected([])}>
                  선택 해제
                </button>
              )}
            </>
          )}
        </div>
        {view.error && <p className="error" role="alert">{view.error}</p>}
      </section>

      {view.log.length > 0 && (
        <section className="log" aria-label="최근 진행">
          {view.log.slice(-6).map((t, i) => (
            <div key={i}>{t}</div>
          ))}
        </section>
      )}
      {extra}
    </main>
  );
}

function choiceLabel(p: Play): string {
  if (p.kind !== 'stair') return kindLabel(p.kind);
  return `계단 ${['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'][p.rank]}부터`;
}

/** 나를 맨 앞으로 두고 자리 순서대로 돌림 */
function rotate(seats: SeatView[], mySeat: number): SeatView[] {
  const i = seats.findIndex((s) => s.seat === mySeat);
  return i < 0 ? seats : [...seats.slice(i), ...seats.slice(0, i)];
}

function SeatBox({ s, n, timer }: { s: SeatView; n: number; timer: number | null }) {
  const cls = ['seat', s.isTurn ? 'turn' : '', s.place ? 'out' : '', s.passed ? 'passed' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls}>
      <div className="seat-name">
        {s.name}
        {s.isBot && <span className="tag bot">AI</span>}
        {s.left && <span className="tag">나감</span>}
      </div>
      <div className="seat-meta">
        {s.title && <span className="tag">{s.title}</span>}
        {s.place ? <span className="tag">{s.place}등 {titleOf(s.place, n)}</span> : <CardBack count={s.count} />}
      </div>
      <div className="seat-status">
        {s.isTurn ? `차례${timer !== null ? ` ${timer}초` : ''}` : s.passed && !s.place ? '패스' : ''}
      </div>
    </div>
  );
}

function ExchangePanel({ view, pending, timer }: { view: TableView; pending: ExchangeView | undefined; timer: number | null }) {
  const mine = view.exchanges;
  return (
    <section className="panel exchange">
      <h2>카드 교환{timer !== null ? ` (${timer}초)` : ''}</h2>
      {mine.length === 0 && <p>대부호와 부호가 카드를 돌려주기를 기다리는 중</p>}
      {mine.map((e, i) =>
        e.role === 'rich' ? (
          <div key={i}>
            <p>
              {e.partner} 에게서 가장 센 카드 {e.count}장을 받았습니다:
            </p>
            <div className="mini-cards">
              {e.given.map((c) => (
                <Card key={c} card={c} small />
              ))}
            </div>
            {e.returned ? (
              <p>돌려준 카드: {e.returned.length}장</p>
            ) : (
              <p className="hot">{pending ? `돌려줄 카드 ${e.count}장을 손패에서 고르세요` : ''}</p>
            )}
          </div>
        ) : (
          <div key={i}>
            <p>
              가장 센 카드 {e.count}장이 {e.partner} 에게 자동으로 넘어갔습니다:
            </p>
            <div className="mini-cards">
              {e.given.map((c) => (
                <Card key={c} card={c} small />
              ))}
            </div>
            {e.returned ? (
              <>
                <p>돌려받은 카드:</p>
                <div className="mini-cards">
                  {e.returned.map((c) => (
                    <Card key={c} card={c} small />
                  ))}
                </div>
              </>
            ) : (
              <p>돌려받기를 기다리는 중</p>
            )}
          </div>
        ),
      )}
    </section>
  );
}

function ResultPanel({ view, timer, onNext, onLeave }: { view: TableView; timer: number | null; onNext?: () => void; onLeave: () => void }) {
  const n = view.seats.length;
  const final = view.phase !== 'round_end';
  const totals = view.seats.map((s) => s.score);
  const last = view.seats.map((s) => s.history[s.history.length - 1] ?? n);
  const order = final ? sessionStandings(totals, last).map((i) => view.seats[i]) : [...view.seats].sort((a, b) => (a.place ?? 9) - (b.place ?? 9));
  return (
    <section className="panel result">
      <h2>{final ? (view.phase === 'abandoned' ? '세션 중단' : '세션 결과') : `${view.roundNo}판 결과`}</h2>
      <table>
        <thead>
          <tr>
            <th>{final ? '순위' : '이번 판'}</th>
            <th>이름</th>
            {!final && <th>계급</th>}
            <th>판별 순위</th>
            <th>합계</th>
          </tr>
        </thead>
        <tbody>
          {order.map((s, i) => (
            <tr key={s.seat} className={s.isMe ? 'me' : ''}>
              <td>{final ? `${i + 1}위` : `${s.place}등`}</td>
              <td>
                {s.name}
                {s.isBot && <span className="tag bot">AI</span>}
              </td>
              {!final && <td>{s.place ? titleOf(s.place, n) : ''}</td>}
              <td>{s.history.join(', ')}</td>
              <td>{s.score}점</td>
            </tr>
          ))}
        </tbody>
      </table>
      {final ? (
        <button type="button" className="primary" onClick={onLeave}>
          홈으로
        </button>
      ) : (
        <div className="button-row">
          <span className="dim">{timer !== null ? `${timer}초 뒤 다음 판` : ''}</span>
          {onNext && (
            <button type="button" className="primary" onClick={onNext}>
              다음 판
            </button>
          )}
        </div>
      )}
    </section>
  );
}
