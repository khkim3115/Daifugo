export interface AppInfo {
  version: string;
  electron: string;
  chrome: string;
  platform: string;
  pinned: boolean;
}

// preload 가 노출하는 브리지(Task 9 와 같은 모양)
export interface DfDesktop {
  getAppInfo(): Promise<AppInfo>;
  setInGame(on: boolean): void;
  setPinned(on: boolean): void;
  hide(): void;
  onPinned(cb: (on: boolean) => void): () => void;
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
