// 아이콘 파일 생성: node desktop/scripts/make-icons.cjs
const fs = require('node:fs');
const path = require('node:path');
const { iconPixels, encodePng, ICON_FILES } = require('../lib/iconArt.cjs');

for (const { file, size } of ICON_FILES) {
  const target = path.join(__dirname, '..', file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, encodePng(size, size, iconPixels(size)));
  console.log(`wrote ${file} (${size}x${size})`);
}
