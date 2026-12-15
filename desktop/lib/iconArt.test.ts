// 아이콘 생성기 시험
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { iconPixels, encodePng, ICON_FILES } = require('./iconArt.cjs');

describe('iconArt', () => {
  it('모든 화소가 무채색', () => {
    for (const size of [32, 512]) {
      const px: Uint8Array = iconPixels(size);
      expect(px.length).toBe(size * size * 4);
      let bad = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] !== px[i + 1] || px[i + 1] !== px[i + 2]) bad++;
      expect(bad).toBe(0);
    }
  });

  it('PNG 머리와 크기', () => {
    const png: Buffer = encodePng(32, 32, iconPixels(32));
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR');
    expect(png.readUInt32BE(16)).toBe(32);
    expect(png.readUInt32BE(20)).toBe(32);
  });

  it('커밋된 아이콘이 생성기 결과와 같음', () => {
    for (const { file, size } of ICON_FILES) {
      const committed = fs.readFileSync(path.join(__dirname, '..', file));
      expect(committed.equals(encodePng(size, size, iconPixels(size)))).toBe(true);
    }
  });
});
