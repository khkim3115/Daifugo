// 트레이 창 webPreferences 시험
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { trayWindowPreferences } = require('./windowPrefs.cjs');

describe('trayWindowPreferences', () => {
  it('정확히 네 키', () => {
    const p = trayWindowPreferences('C:/x/preload.js');
    expect(Object.keys(p).sort()).toEqual(['contextIsolation', 'nodeIntegration', 'preload', 'sandbox']);
    expect(p.contextIsolation).toBe(true);
    expect(p.sandbox).toBe(true);
    expect(p.preload).toBe('C:/x/preload.js');
    expect(p.nodeIntegration).toBe(false);
  });
  it('호출마다 새 객체', () => {
    expect(trayWindowPreferences('a')).not.toBe(trayWindowPreferences('a'));
  });
});
