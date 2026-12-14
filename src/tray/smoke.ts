import { newDeck, shuffle } from '../core/cards';
import { mulberry32 } from '../core/rng';
import { applyAction, startRound } from '../core/round';
import { DAIFUGO_ALL } from '../core/rules';
import { requestActionWithSource } from '../engine/aiClient';

export interface AiProbeResult {
  via: 'worker' | 'main';
  legal: boolean;
  ms: number;
  error?: string;
}

declare global {
  interface Window {
    __dfSmoke?: { aiProbe(): Promise<AiProbeResult> };
  }
}

// AI 가 트레이 빌드에서 워커로 답하는지 확인하는 스모크 훅
async function aiProbe(): Promise<AiProbeResult> {
  const t0 = performance.now();
  try {
    const state = startRound({
      config: DAIFUGO_ALL,
      n: 4,
      roundNo: 1,
      deck: shuffle(newDeck(), mulberry32(7)),
      firstSeat: 0,
      prevPlaces: null,
    });
    const { action, via } = await requestActionWithSource({
      state,
      seat: state.turn,
      difficulty: 'hard',
      played: [],
      seed: 1,
      budgetMs: 600,
    });
    let legal = true;
    try {
      applyAction(state, action);
    } catch {
      legal = false;
    }
    return { via, legal, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { via: 'main', legal: false, ms: Math.round(performance.now() - t0), error: String(e) };
  }
}

export function installSmokeHooks(): void {
  window.__dfSmoke = { aiProbe };
}
