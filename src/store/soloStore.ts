// 혼자 하기 스토어: 사람 1명(자리 0)과 AI 2~5명. 규칙은 src/core 그대로, AI 는 워커(engine/aiClient)
import { create } from 'zustand';
import { newDeck, shuffle } from '../core/cards';
import { type PlayKind, resolvePlay } from '../core/play';
import { type Action, type GameEvent, type RoundState, RuleError, applyAction, autoActions, startRound } from '../core/round';
import type { RuleConfig } from '../core/rules';
import { roundPoints } from '../core/session';
import { describeEvent } from '../core/view';
import { type Difficulty, chooseAction } from '../engine/ai';
import { requestAction } from '../engine/aiClient';

const AI_DELAY_MS = 650;

export interface SoloSetup {
  config: RuleConfig;
  aiCount: number;
  difficulty: Difficulty;
  rounds: number;
}

interface SoloState {
  active: boolean;
  config: RuleConfig | null;
  names: string[];
  levels: (Difficulty | null)[];
  rounds: number;
  round: RoundState | null;
  played: number[];
  totals: number[];
  history: number[][];
  log: string[];
  error: string | null;
  thinking: boolean;
  start(setup: SoloSetup): void;
  play(cards: number[], kind: PlayKind, low: number | null): void;
  pass(): void;
  exchange(cards: number[]): void;
  nextRound(): void;
  quit(): void;
}

const ME = 0;
let generation = 0;

export const useSoloStore = create<SoloState>((set, get) => {
  function logEvents(events: GameEvent[]) {
    const names = get().names;
    const lines = events.map((e) => describeEvent(e, names)).filter(Boolean);
    if (lines.length) set((s) => ({ log: [...s.log, ...lines].slice(-30) }));
  }

  /** 행동을 적용하고 판이 끝났으면 점수를 더함 */
  function apply(action: Action) {
    const s = get().round!;
    const res = applyAction(s, action);
    const played = action.type === 'play' ? [...get().played, ...action.play.cards] : get().played;
    set({ round: res.state, played, error: null });
    logEvents(res.events);
    if (res.state.phase === 'done') {
      const places = res.state.places as number[];
      const pts = roundPoints(places);
      set((st) => ({
        totals: st.totals.map((t, i) => t + pts[i]),
        history: st.history.map((h, i) => [...h, places[i]]),
      }));
    }
  }

  /** AI 차례면 생각한 뒤 둠. 사람 차례나 판 끝이면 멈춤 */
  function drive() {
    const gen = generation;
    const s = get().round;
    if (!s || s.phase === 'done') return;
    if (s.phase === 'exchange') {
      // AI 부자는 바로 돌려줌. 사람이 돌려줄 차례면 기다림
      const pending = s.exchanges.find((e) => e.returned === null && e.rich !== ME);
      if (pending) {
        const lvl = get().levels[pending.rich] ?? 'normal';
        let a: Action;
        try {
          a = chooseAction({ state: s, seat: pending.rich, difficulty: lvl, played: get().played, seed: Date.now() & 0xffff });
          applyAction(s, a);
        } catch {
          // AI 가 실패하면 가장 약한 카드를 돌려줌(시간 초과와 같음)
          a = autoActions(s).find((x) => x.seat === pending.rich)!;
        }
        apply(a);
        drive();
      }
      return;
    }
    if (s.turn === ME) return;
    set({ thinking: true });
    const seat = s.turn;
    setTimeout(() => {
      if (gen !== generation) return;
      void requestAction({
        state: s,
        seat,
        difficulty: get().levels[seat] ?? 'normal',
        played: get().played,
        seed: (Date.now() ^ (seat << 16)) >>> 0,
      })
        // AI 가 실패하면 시간 초과와 같은 자동 행동으로 이어 감
        .catch(() => autoActions(s)[0])
        .then((a) => {
          if (gen !== generation || get().round !== s) return;
          set({ thinking: false });
          try {
            apply(a);
          } catch {
            apply(autoActions(s)[0]);
          }
          drive();
        })
        .catch((e: unknown) => {
          if (gen === generation) set({ thinking: false, error: (e as Error).message });
        });
    }, AI_DELAY_MS);
  }

  function newRound() {
    const st = get();
    const n = st.names.length;
    const roundNo = st.history[0].length + 1;
    const prev = roundNo > 1 ? st.history.map((h) => h[h.length - 1]) : null;
    const round = startRound({
      config: st.config!,
      n,
      roundNo,
      deck: shuffle(newDeck(), Math.random),
      firstSeat: Math.floor(Math.random() * n),
      prevPlaces: prev,
    });
    set({ round, played: [], log: [`${roundNo}판 시작`], error: null, thinking: false });
    drive();
  }

  function human(action: Action) {
    try {
      apply(action);
      drive();
    } catch (e) {
      set({ error: e instanceof RuleError ? '지금 낼 수 없는 패입니다.' : (e as Error).message });
    }
  }

  return {
    active: false,
    config: null,
    names: [],
    levels: [],
    rounds: 4,
    round: null,
    played: [],
    totals: [],
    history: [],
    log: [],
    error: null,
    thinking: false,

    start: ({ config, aiCount, difficulty, rounds }) => {
      generation++;
      const n = aiCount + 1;
      set({
        active: true,
        config,
        names: ['나', ...Array.from({ length: aiCount }, (_, i) => `AI ${i + 1}`)],
        levels: [null, ...Array.from({ length: aiCount }, () => difficulty)],
        rounds,
        totals: Array(n).fill(0),
        history: Array.from({ length: n }, () => []),
      });
      newRound();
    },
    play: (cards, kind, low) => {
      const s = get().round;
      if (!s || s.phase !== 'play' || s.turn !== ME) return;
      const p = resolvePlay(cards, kind, low, s, s.config);
      if (!p) return set({ error: '지금 낼 수 없는 패입니다.' });
      human({ type: 'play', seat: ME, play: p });
    },
    pass: () => {
      const s = get().round;
      if (!s || s.phase !== 'play' || s.turn !== ME) return;
      human({ type: 'pass', seat: ME });
    },
    exchange: (cards) => human({ type: 'exchange', seat: ME, cards }),
    nextRound: () => {
      const st = get();
      if (!st.round || st.round.phase !== 'done' || st.history[0].length >= st.rounds) return;
      newRound();
    },
    quit: () => {
      generation++;
      set({ active: false, round: null, log: [], error: null, thinking: false });
    },
  };
});
