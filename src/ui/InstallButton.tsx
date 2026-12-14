// 앱 설치 버튼. beforeinstallprompt 는 모듈에서 한 번 받아 두고 버튼이 나눠 씀
import { useEffect, useState } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

export function InstallButton() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  if (!deferred) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        const e = deferred;
        if (!e) return;
        await e.prompt();
        await e.userChoice;
        deferred = null;
        listeners.forEach((l) => l());
      }}
    >
      ⬇ 앱 설치
    </button>
  );
}
