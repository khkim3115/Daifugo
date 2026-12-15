import { useEffect, useState } from 'react';
import { getDesktop, type TrayViewState } from './desktop';
import { applyTheme, DEFAULT_TRAY_STATE, normalizeTrayState } from './trayState';

// 화면 상태와 앱 버전. getAppInfo 한 번과 onState 구독, 테마는 html 요소에 적용
export function useTrayState(): { state: TrayViewState; version: string | null } {
  const [state, setState] = useState<TrayViewState>(DEFAULT_TRAY_STATE);
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    const d = getDesktop();
    if (!d) return;
    let alive = true;
    d.getAppInfo()
      .then((info) => {
        if (!alive) return;
        setVersion(typeof info.version === 'string' ? info.version : null);
        setState(normalizeTrayState(info));
      })
      .catch(() => {});
    const off = d.onState((raw) => setState(normalizeTrayState(raw)));
    return () => {
      alive = false;
      off();
    };
  }, []);

  useEffect(() => {
    applyTheme(state.theme, document.documentElement);
  }, [state.theme]);

  return { state, version };
}
