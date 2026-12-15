export type TrayTheme = 'dark' | 'light';

// main 이 렌더러에 보내는 화면 상태
export interface TrayViewState {
  pinned: boolean;
  theme: TrayTheme;
  updateRequired: boolean;
}

export interface AppInfo extends TrayViewState {
  version: string;
  electron: string;
  chrome: string;
  platform: string;
}

// preload 가 노출하는 브리지(desktop/lib/channels.cjs 의 DF_DESKTOP_KEYS 와 같은 키)
export interface DfDesktop {
  getAppInfo(): Promise<AppInfo>;
  setInGame(on: boolean): void;
  setPinned(on: boolean): void;
  hide(): void;
  onState(cb: (state: unknown) => void): () => void;
}

declare global {
  interface Window {
    dfDesktop?: DfDesktop;
  }
}

// 브라우저에서는 브리지가 없음
export function getDesktop(): DfDesktop | null {
  return typeof window !== 'undefined' && window.dfDesktop ? window.dfDesktop : null;
}
