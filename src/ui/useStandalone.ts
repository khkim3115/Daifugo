// 설치한 앱(독립 창)으로 열었는지. 탭에서 설치해 창이 바뀌면 display-mode 변화를 받아 다시 그림
import { useSyncExternalStore } from 'react';
import { isStandalone } from '../lib/display';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia('(display-mode: standalone)');
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

export function useStandalone(): boolean {
  return useSyncExternalStore(subscribe, () => isStandalone(), () => false);
}
