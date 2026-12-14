import { afterEach, describe, expect, it, vi } from 'vitest';
import { newDeck, shuffle } from '../core/cards';
import { mulberry32 } from '../core/rng';
import { applyAction, startRound } from '../core/round';
import { DAIFUGO_ALL } from '../core/rules';
import { type AiInput, chooseAction } from './ai';

function makeInput(): AiInput {
  const state = startRound({
    config: DAIFUGO_ALL,
    n: 4,
    roundNo: 1,
    deck: shuffle(newDeck(), mulberry32(7)),
    firstSeat: 0,
    prevPlaces: null,
  });
  return { state, seat: state.turn, difficulty: 'easy', played: [], seed: 1 };
}

class FakeWorker {
  onmessage: ((e: unknown) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_url: unknown, _opts: unknown) {}
  postMessage(msg: { id: number; input: AiInput }) {
    queueMicrotask(() => this.onmessage?.({ data: { id: msg.id, action: chooseAction(msg.input) } }));
  }
  terminate() {}
}

class ErrorWorker extends FakeWorker {
  postMessage() {
    queueMicrotask(() => this.onerror?.());
  }
}

async function load() {
  vi.resetModules();
  return import('./aiClient');
}

describe('requestActionWithSource', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('Worker 가 없으면 메인 스레드에서 계산함', async () => {
    const { requestActionWithSource } = await load();
    const input = makeInput();
    const r = await requestActionWithSource(input);
    expect(r.via).toBe('main');
    expect(() => applyAction(input.state, r.action)).not.toThrow();
  });

  it('워커가 답하면 via 가 worker', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { requestActionWithSource } = await load();
    const input = makeInput();
    const r = await requestActionWithSource(input);
    expect(r.via).toBe('worker');
    expect(() => applyAction(input.state, r.action)).not.toThrow();
  });

  it('워커가 오류를 내면 메인 스레드로 이어 감', async () => {
    vi.stubGlobal('Worker', ErrorWorker);
    const { requestActionWithSource } = await load();
    const input = makeInput();
    const r = await requestActionWithSource(input);
    expect(r.via).toBe('main');
    expect(() => applyAction(input.state, r.action)).not.toThrow();
  });
});
