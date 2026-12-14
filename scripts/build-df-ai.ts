// df-ai(Edge Function)를 한 파일로 묶음. src/core, src/engine 이 확장자 없는 import 라 Deno 가 바로 못 읽으므로 묶어서 배포함
//   npm run build:ai   → supabase/functions/df-ai/dist/index.js (git 에서 뺌)
// 배포: MCP deploy_edge_function(name df-ai, entrypoint index.js, verify_jwt true)에 이 파일 하나를 올림.
// 배포 뒤 get_edge_function 으로 받은 내용의 sha256 이 여기서 찍은 값과 같은지 봄
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const entry = fileURLToPath(new URL('../supabase/functions/df-ai/index.ts', import.meta.url));
const outfile = fileURLToPath(new URL('../supabase/functions/df-ai/dist/index.js', import.meta.url));

await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'none',
  banner: { js: '// 생성 파일(npm run build:ai). 원본: supabase/functions/df-ai/index.ts, src/engine, src/core' },
});

const out = readFileSync(outfile);
console.log(`dist/index.js ${(out.length / 1024).toFixed(1)} KiB sha256 ${createHash('sha256').update(out).digest('hex')}`);
