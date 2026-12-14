export interface EscKeyLike {
  key: string;
  keyCode?: number;
  isComposing?: boolean;
  repeat?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}

// 맨 Esc 만 숨김(한글 조합 중, 반복, 조합키는 제외)
export function shouldHideOnEsc(e: EscKeyLike): boolean {
  if (e.key !== 'Escape') return false;
  if (e.isComposing || e.keyCode === 229) return false;
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return false;
  return true;
}
