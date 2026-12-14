'use strict';
// 스모크 클립보드 검사 앞뒤로 이 PC 의 클립보드를 읽어 두고 되돌림
// clipboard, ClipboardItem 은 main 이 넘겨준 Electron 것(45 는 read, write 가 비동기). 여기서 electron 을 require 하지 않음
// 되돌리는 형식은 글, HTML, RTF, PNG 넷뿐임. OS 원본 형식(DataObject, Ole Private Data 등)은 다른 프로세스 포인터라 되쓰지 않음

const RESTORE_TYPES = Object.freeze(['text/plain', 'text/html', 'text/rtf', 'image/png']);

/**
 * @typedef {Blob | string} ClipboardValue
 * @typedef {Record<string, ClipboardValue>} ClipboardParts
 * @typedef {{ parts: ClipboardParts | null, text: string }} SavedClipboard
 * @typedef {{ readonly types: string[], getType(type: string): Promise<unknown> }} ItemLike
 * @typedef {new (data: ClipboardParts) => ItemLike} ItemClass
 * @typedef {object} ClipboardLike
 * @property {() => Promise<ItemLike[]>} read
 * @property {() => Promise<string>} readText
 * @property {() => void} clear
 * @property {(items: ItemLike[]) => Promise<void>} write
 */

/**
 * 되쓸 부분. 넷 밖 형식과 빈 값은 빼고 같은 형식은 앞의 것만. 남은 것이 없으면 null(비우기만 함)
 * @param {Array<{ type: string, value: unknown }>} entries
 * @returns {ClipboardParts | null}
 */
function pickRestoreParts(entries) {
  /** @type {ClipboardParts} */
  const parts = {};
  for (const { type, value } of entries) {
    if (!RESTORE_TYPES.includes(type) || type in parts) continue;
    if (value instanceof Blob ? value.size > 0 : typeof value === 'string' && value !== '') {
      parts[type] = /** @type {ClipboardValue} */ (value);
    }
  }
  return Object.keys(parts).length === 0 ? null : parts;
}

/**
 * 지금 클립보드를 값까지 읽어 둠(항목의 getType 은 나중에 부르면 바뀐 클립보드를 읽으므로 여기서 다 받음)
 * @param {ClipboardLike} clipboard
 * @returns {Promise<SavedClipboard>}
 */
async function saveClipboard(clipboard) {
  /** @type {Array<{ type: string, value: unknown }>} */
  const entries = [];
  for (const item of await clipboard.read()) {
    for (const type of item.types) {
      if (RESTORE_TYPES.includes(type)) entries.push({ type, value: await item.getType(type) });
    }
  }
  const parts = pickRestoreParts(entries);
  const plain = parts?.['text/plain'];
  const text = plain === undefined ? '' : typeof plain === 'string' ? plain : await plain.text();
  return { parts, text };
}

/**
 * 읽어 둔 내용으로 되돌림. 비운 뒤 남은 부분만 씀. 던지지 않고 결과로 알림.
 * 쓰기가 조용히 실패하는 경우를 보려고 글은 다시 읽어 견줌
 * @param {ClipboardLike} clipboard
 * @param {ItemClass} ClipboardItem
 * @param {SavedClipboard} saved
 * @returns {Promise<{ restored: boolean, error: string | null }>}
 */
async function restoreClipboard(clipboard, ClipboardItem, saved) {
  try {
    clipboard.clear();
    if (saved.parts !== null) await clipboard.write([new ClipboardItem(saved.parts)]);
    if ((await clipboard.readText()) !== saved.text) return { restored: false, error: '되읽은 글이 다름' };
    return { restored: true, error: null };
  } catch (err) {
    return { restored: false, error: err instanceof Error ? err.message : String(err) };
  }
}

module.exports = { RESTORE_TYPES, pickRestoreParts, restoreClipboard, saveClipboard };
