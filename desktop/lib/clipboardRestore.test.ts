import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { RESTORE_TYPES, pickRestoreParts, restoreClipboard, saveClipboard } = require('./clipboardRestore.cjs') as typeof import('./clipboardRestore.cjs');

type Data = Record<string, Blob>;

// Electron ClipboardItem 흉내. 만들 때 준 형식을 types 로, getType 은 그 값
class FakeItem {
  readonly types: string[];
  constructor(readonly data: Data) {
    if (Object.keys(data).length === 0) throw new TypeError('at least one MIME type is required');
    this.types = Object.keys(data);
  }
  getType(type: string) {
    return Promise.resolve(this.data[type]);
  }
}

// Electron 45 clipboard(비동기 read, write) 흉내. write 는 준 형식만 남김(실제와 같음)
function fakeClipboard(initial: Data, options: { failWrite?: boolean; throwOn?: 'clear' | 'write' } = {}) {
  let state: Data = { ...initial };
  const calls: string[] = [];
  return {
    calls,
    state: () => state,
    read: async () => [new FakeItemOrEmpty(state)],
    readText: async () => (state['text/plain'] ? await state['text/plain'].text() : ''),
    clear: () => {
      calls.push('clear');
      if (options.throwOn === 'clear') throw new Error('clear 실패');
      state = {};
    },
    write: async (items: FakeItem[]) => {
      calls.push(`write:${items.map((item) => [...item.types].sort().join(',')).join('|')}`);
      if (options.throwOn === 'write') throw new Error('write 실패');
      if (!options.failWrite) state = Object.assign({}, ...items.map((item) => item.data));
    },
  };
}

// 빈 클립보드의 read() 는 형식 없는 항목 하나를 돌려줌
class FakeItemOrEmpty {
  readonly types: string[];
  constructor(readonly data: Data) {
    this.types = Object.keys(data);
  }
  getType(type: string) {
    return Promise.resolve(this.data[type]);
  }
}

const text = (value: string, type = 'text/plain') => new Blob([value], { type });
const RAW = 'electron application/osclipboard;format="DataObject"';

describe('pickRestoreParts', () => {
  it('되돌리는 형식은 글, HTML, RTF, PNG 넷', () => {
    expect(RESTORE_TYPES).toEqual(['text/plain', 'text/html', 'text/rtf', 'image/png']);
  });

  it('넷 밖 형식과 빈 값은 빼고, 남은 것이 없으면 null', () => {
    expect(pickRestoreParts([])).toBeNull();
    expect(pickRestoreParts([{ type: RAW, value: text('raw') }, { type: 'text/plain', value: text('') }])).toBeNull();
  });

  it('같은 형식이 둘이면 앞의 것', () => {
    const first = text('a');
    const parts = pickRestoreParts([
      { type: 'text/plain', value: first },
      { type: 'text/plain', value: text('b') },
      { type: 'text/html', value: text('<b>a</b>', 'text/html') },
    ]);
    expect(parts).not.toBeNull();
    expect(Object.keys(parts ?? {})).toEqual(['text/plain', 'text/html']);
    expect(parts?.['text/plain']).toBe(first);
  });
});

describe('saveClipboard', () => {
  it('넷 형식만 값까지 읽어 두고 글을 따로 둠', async () => {
    const clipboard = fakeClipboard({ 'text/plain': text('원래 글'), 'text/html': text('<p>원래</p>', 'text/html'), [RAW]: text('raw') });
    const saved = await saveClipboard(clipboard as never);
    expect(Object.keys(saved.parts ?? {})).toEqual(['text/plain', 'text/html']);
    expect(saved.text).toBe('원래 글');
  });

  it('빈 클립보드는 parts null, 글은 빈 문자열', async () => {
    const saved = await saveClipboard(fakeClipboard({}) as never);
    expect(saved).toEqual({ parts: null, text: '' });
  });
});

describe('restoreClipboard', () => {
  it('글이 있던 클립보드를 그대로 되돌림', async () => {
    const clipboard = fakeClipboard({ 'text/plain': text('원래 글'), 'text/rtf': text('{\\rtf1 a}', 'text/rtf') });
    const saved = await saveClipboard(clipboard as never);
    await clipboard.write([new FakeItem({ 'text/plain': text('x') })]);
    clipboard.calls.length = 0;
    expect(await restoreClipboard(clipboard as never, FakeItem as never, saved)).toEqual({ restored: true, error: null });
    expect(clipboard.calls).toEqual(['clear', 'write:text/plain,text/rtf']);
    expect(await clipboard.readText()).toBe('원래 글');
  });

  it('비어 있던 클립보드는 비우기만 함', async () => {
    const clipboard = fakeClipboard({});
    const saved = await saveClipboard(clipboard as never);
    await clipboard.write([new FakeItem({ 'text/plain': text('x') })]);
    clipboard.calls.length = 0;
    expect(await restoreClipboard(clipboard as never, FakeItem as never, saved)).toEqual({ restored: true, error: null });
    expect(clipboard.calls).toEqual(['clear']);
    expect(clipboard.state()).toEqual({});
  });

  it('그림만 있던 클립보드는 그림을 되씀', async () => {
    const png = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const clipboard = fakeClipboard({ 'image/png': png });
    const saved = await saveClipboard(clipboard as never);
    expect(await restoreClipboard(clipboard as never, FakeItem as never, saved)).toEqual({ restored: true, error: null });
    expect(clipboard.calls).toEqual(['clear', 'write:image/png']);
    expect(clipboard.state()['image/png']).toBe(png);
  });

  it('던지면 restored false 와 오류 문구(던지지 않음)', async () => {
    const clipboard = fakeClipboard({ 'text/plain': text('a') }, { throwOn: 'write' });
    const saved = await saveClipboard(clipboard as never);
    const result = await restoreClipboard(clipboard as never, FakeItem as never, saved);
    expect(result.restored).toBe(false);
    expect(result.error).toContain('write 실패');
  });

  it('쓰기가 조용히 실패해 글이 다르면 restored false', async () => {
    const clipboard = fakeClipboard({ 'text/plain': text('a') }, { failWrite: true });
    const saved = await saveClipboard(clipboard as never);
    const result = await restoreClipboard(clipboard as never, FakeItem as never, saved);
    expect(result.restored).toBe(false);
    expect(result.error).toContain('되읽은 글이 다름');
  });
});
