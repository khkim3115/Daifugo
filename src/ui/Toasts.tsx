// 혁명, 8 자르기 같은 사건 알림
import { useEffect } from 'react';
import { useMultiplayerStore } from '../store/multiplayerStore';

export function Toasts() {
  const toasts = useMultiplayerStore((s) => s.toasts);
  const dismiss = useMultiplayerStore((s) => s.dismissToast);
  useEffect(() => {
    if (!toasts.length) return;
    const t = setTimeout(() => dismiss(toasts[0].id), 2500);
    return () => clearTimeout(t);
  }, [toasts, dismiss]);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast" onClick={() => dismiss(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
