// supabase/migrations/ 를 차례로 올린 로컬 PGlite 에서 scripts/df-defs.sql 을 돌려 df_ 정의 해시를 냄.
// 서버에서 같은 쿼리를 돌린 결과와 줄마다 같으면 적용본 = 레포 마이그레이션임 (적용 절차 6단계)
//
//   npm run sql:defs

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const MIGRATIONS_DIR = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
const DEFS_SQL = readFileSync(fileURLToPath(new URL('./df-defs.sql', import.meta.url)), 'utf8');

const pg = await PGlite.create({ extensions: { pgcrypto } });
// sql-parity.ts 의 makeDb 와 같은 Supabase 흉내
await pg.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create schema extensions;
  grant usage on schema extensions to anon, authenticated, service_role;
  create extension pgcrypto schema extensions;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  create publication supabase_realtime;
`);
const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
for (const f of files) await pg.exec(readFileSync(MIGRATIONS_DIR + f, 'utf8'));
console.log(`마이그레이션 ${files.length}개: ${files.join(', ')}`);
const res = await pg.query<{ k: string; n: number; h: string }>(DEFS_SQL);
for (const r of res.rows) console.log(`${r.k.padEnd(5)} ${String(r.n).padStart(3)} ${r.h}`);
await pg.close();
