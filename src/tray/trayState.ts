import type { TrayTheme, TrayViewState } from './desktop';

export const DEFAULT_TRAY_STATE: TrayViewState = { pinned: false, theme: 'dark', updateRequired: false };

// main 이 보낸 값을 엄격히 읽음. 맞지 않는 필드는 기본값
export function normalizeTrayState(raw: unknown): TrayViewState {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    pinned: o.pinned === true,
    theme: o.theme === 'light' ? 'light' : 'dark',
    updateRequired: o.updateRequired === true,
  };
}

export function applyTheme(theme: TrayTheme, root: { dataset: Record<string, string | undefined> }): void {
  root.dataset.theme = theme;
}
