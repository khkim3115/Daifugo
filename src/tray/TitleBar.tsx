import { useEffect, useState } from 'react';
import { getDesktop } from './desktop';

export function TitleBar() {
  const [version, setVersion] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const d = getDesktop();
    if (!d) return;
    let alive = true;
    d.getAppInfo()
      .then((info) => {
        if (!alive) return;
        setVersion(info.version);
        setPinned(info.pinned);
      })
      .catch(() => {});
    const off = d.onPinned((on) => setPinned(on));
    return () => {
      alive = false;
      off();
    };
  }, []);

  return (
    <header className="tapp-bar">
      <span className="tapp-title">대부호</span>
      {version && <span className="tapp-version">v{version}</span>}
      <span className="tapp-spacer" />
      <button
        type="button"
        className="tapp-btn tapp-pin"
        aria-pressed={pinned}
        title={pinned ? '고정 해제' : '항상 위에 고정'}
        onClick={() => getDesktop()?.setPinned(!pinned)}
      >
        📌
      </button>
      <button type="button" className="tapp-btn tapp-close" title="숨기기 (Esc)" aria-label="숨기기" onClick={() => getDesktop()?.hide()}>
        ✕
      </button>
    </header>
  );
}
