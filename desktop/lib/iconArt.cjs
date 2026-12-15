// 무채색 아이콘 그림과 PNG 부호화 (node:zlib 만 씀)
const zlib = require('node:zlib');

const BODY = 0x80; // 몸체 회색
const DOT = 0xee; // 밝은 점
const SS = 4; // 가장자리 부드럽게 하려는 표본 수(한 변)

/** 모양 안 여부: 둥근 사각형(몸체)과 원(점). 좌표는 0~1 */
function inRoundRect(x, y) {
  const m = 0.04;
  const r = 0.22;
  if (x < m || x > 1 - m || y < m || y > 1 - m) return false;
  const cx = Math.min(Math.max(x, m + r), 1 - m - r);
  const cy = Math.min(Math.max(y, m + r), 1 - m - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function inDot(x, y) {
  return (x - 0.5) ** 2 + (y - 0.5) ** 2 <= 0.2 * 0.2;
}

/** RGBA 화소: 모든 화소 r === g === b, 가장자리만 알파가 달라짐 */
function iconPixels(size) {
  const out = new Uint8Array(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let body = 0;
      let dot = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          if (inRoundRect(x, y)) {
            body++;
            if (inDot(x, y)) dot++;
          }
        }
      }
      const i = (py * size + px) * 4;
      if (body === 0) continue;
      const v = Math.round((BODY * (body - dot) + DOT * dot) / body);
      out[i] = out[i + 1] = out[i + 2] = v;
      out[i + 3] = Math.round((255 * body) / (SS * SS));
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** RGBA 8비트 PNG. 압축 수준과 전략을 고정해 결과가 같게 함 */
function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 비트 깊이
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height); // 필터 0
  for (let y = 0; y < height; y++) {
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9, memLevel: 8, strategy: zlib.constants.Z_DEFAULT_STRATEGY });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// desktop 기준 경로와 한 변 길이
const ICON_FILES = [
  { file: 'assets/tray.png', size: 32 },
  { file: 'build/icon.png', size: 512 },
];

module.exports = { iconPixels, encodePng, ICON_FILES };
