// AI 워커: 화면이 멈추지 않게 어려움의 굴리기를 여기서 함
import { type AiInput, chooseAction } from './ai';

self.onmessage = (e: MessageEvent<{ id: number; input: AiInput }>) => {
  const { id, input } = e.data;
  try {
    self.postMessage({ id, action: chooseAction(input) });
  } catch (err) {
    self.postMessage({ id, error: (err as Error).message });
  }
};
