// AI 워커 창구. 워커가 없는 환경(시험, 옛 브라우저)에서는 같은 함수를 바로 부름
import type { Action } from '../core/round';
import { type AiInput, chooseAction } from './ai';

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { resolve: (a: Action) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!worker) {
    try {
      worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; action?: Action; error?: string }>) => {
        const w = waiting.get(e.data.id);
        if (!w) return;
        waiting.delete(e.data.id);
        if (e.data.action) w.resolve(e.data.action);
        else w.reject(new Error(e.data.error ?? 'ai error'));
      };
      // 워커를 못 불러오거나 죽으면 기다리던 요청을 모두 실패로 돌리고 이후는 메인 스레드에서 계산함
      worker.onerror = () => {
        broken = true;
        worker?.terminate();
        worker = null;
        for (const w of waiting.values()) w.reject(new Error('ai worker error'));
        waiting.clear();
      };
    } catch {
      broken = true;
      worker = null;
    }
  }
  return worker;
}

let broken = false;
const WORKER_TIMEOUT_MS = 8000;

export type AiVia = 'worker' | 'main';

// 어느 경로가 답했는지 함께 돌려줌(워커 대신 메인 스레드로 조용히 넘어갔는지 시험에서 가림)
export function requestActionWithSource(input: AiInput): Promise<{ action: Action; via: AiVia }> {
  const w = broken ? null : getWorker();
  if (!w) return new Promise((resolve) => resolve({ action: chooseAction(input), via: 'main' }));
  const id = nextId++;
  const viaWorker = new Promise<Action>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    w.postMessage({ id, input });
    // 응답이 오지 않으면 실패로 돌림
    setTimeout(() => {
      if (waiting.delete(id)) reject(new Error('ai worker timeout'));
    }, WORKER_TIMEOUT_MS);
  });
  // 워커가 실패하면 같은 계산을 메인 스레드에서 한 번 더 함
  return viaWorker.then(
    (action): { action: Action; via: AiVia } => ({ action, via: 'worker' }),
    () => ({ action: chooseAction(input), via: 'main' }),
  );
}

export function requestAction(input: AiInput): Promise<Action> {
  return requestActionWithSource(input).then((r) => r.action);
}
