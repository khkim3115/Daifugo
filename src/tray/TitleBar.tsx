import { getDesktop } from './desktop';

export function TitleBar({ pinned, version }: { pinned: boolean; version: string | null }) {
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
