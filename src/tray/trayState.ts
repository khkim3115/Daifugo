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

export const UPDATE_REQUIRED_TEXT =
  '새 버전이 나와 온라인 방은 업데이트 뒤에 쓸 수 있습니다. 트레이 메뉴에서 업데이트를 설치하세요. 혼자 하기는 그대로 됩니다.';

// 업데이트가 필요하면 홈의 온라인 안내 문구, 아니면 null
export function onlineBlockOf(state: TrayViewState): string | null {
  return state.updateRequired ? UPDATE_REQUIRED_TEXT : null;
}
