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
    } catch {
      worker = null;
    }
  }
  return worker;
}

export function requestAction(input: AiInput): Promise<Action> {
  const w = getWorker();
  if (!w) return Promise.resolve(chooseAction(input));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    w.postMessage({ id, input });
  });
}
