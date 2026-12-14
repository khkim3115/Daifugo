// 서버(plpgsql)와 클라이언트(src/core) 규칙 일치를 로컬 Postgres(PGlite, WASM)로 대조함. DB 와 비밀값 없이 돌아서 CI 가 빠른 모드를 돌림.
// supabase/schema.sql 을 Supabase 와 비슷한 환경(anon, authenticated 롤, auth.uid(), 기본 ACL, pgcrypto)의 빈 DB 에 올려
// 권한, RLS, 방 흐름, 무작위 대국 매 행동을 src/core 와 견줌. supabase/migrations/ 를 차례로 적용한 결과가 schema.sql 과 같은지도 봄.
//
//   npm run test:sql                 # 빠른 모드(설정마다 몇 판)
//   npm run test:sql -- --deep       # 깊은 모드(src/core 나 supabase/ 규칙을 고쳤을 때)
//   npm run test:sql -- --games 5 --seed 2
//   npm run test:sql -- --sql <파일> # schema.sql 대신 쓸 전체 누적본(초안)
//
// ⚠️ PGlite 는 SQL 오류마다 스택이 조금씩 새서 한 인스턴스에서 오류를 많이 내면 'stack depth limit exceeded' 가 남.
// 그래서 대국마다 템플릿의 clone() 으로 새 인스턴스를 씀.

import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { newDeck, shuffle } from '../src/core/cards';
import { type Play, type PlayKind, interpretPlays, legalPlays, resolvePlay } from '../src/core/play';
import { mulberry32 } from '../src/core/rng';
import {
  type GameEvent,
  type RoundState,
  applyAction,
  applyExchange,
  applyPass,
  applyPlay,
  autoActions,
  startRound,
  strongestCards,
  weakestCards,
  weakestSingle,
} from '../src/core/round';
import { type RuleConfig, type RuleOptions, makeConfig } from '../src/core/rules';
import { rerankPlaces, roundPoints } from '../src/core/session';
import type { Difficulty } from '../src/engine/ai';
import { type BotView, botMove, botViewFromRound, moveToAction } from '../src/engine/botTurn';

const USAGE = '사용법: npm run test:sql -- [--deep] [--games N] [--seed S] [--sql <schema.sql 대신 쓸 전체 누적본>]';
function readOptions() {
  try {
    return parseArgs({
      args: process.argv.slice(2),
      strict: true,
      allowPositionals: false,
      options: { deep: { type: 'boolean' }, sql: { type: 'string' }, games: { type: 'string' }, seed: { type: 'string' } },
    }).values;
  } catch (e) {
    console.error(`${(e as Error).message}\n${USAGE}`);
    process.exit(2);
  }
}
const opts = readOptions();
function num(name: 'games' | 'seed', fallback: number): number {
  const v = opts[name];
  if (v === undefined) return fallback;
  if (v.trim() === '' || !Number.isInteger(Number(v))) {
    console.error(`--${name} 값이 정수가 아님: '${v}'\n${USAGE}`);
    process.exit(2);
  }
  return Number(v);
}
const DEEP = opts.deep ?? false;
if (opts.sql !== undefined && opts.sql.trim() === '') {
  console.error(`--sql 에 파일 경로가 없음\n${USAGE}`);
  process.exit(2);
}
const SQL_PATH = opts.sql ? resolve(opts.sql) : fileURLToPath(new URL('../supabase/schema.sql', import.meta.url));
const MIGRATIONS_DIR = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
const GAMES = num('games', DEEP ? 12 : 2);
const SEED = num('seed', 1);

let failures = 0;
let failuresAtLastOk = 0;
let lastOkAt = Date.now();
const ok = (msg: string) => {
  const now = Date.now();
  const failed = failures - failuresAtLastOk;
  console.log(`${failed === 0 ? '✓' : '✗'} ${msg} (${((now - lastOkAt) / 1000).toFixed(1)}초)`);
  failuresAtLastOk = failures;
  lastOkAt = now;
};
const fail = (msg: string) => {
  failures++;
  console.error('❌ ' + msg);
  if (failures > 40) {
    console.error('실패가 너무 많아 중단');
    process.exit(1);
  }
};
const t0 = Date.now();
console.log(`${DEEP ? '깊은' : '빠른'} 모드, 설정마다 ${GAMES}판, 시드 ${SEED}, ${SQL_PATH}`);

/* ── 환경 ─────────────────────────────────────────────────────────────── */

const schemaSql = readFileSync(SQL_PATH, 'utf8');

/** Supabase 흉내를 낸 빈 DB 에 SQL 을 차례로 올림 */
async function makeDb(sqls: string[] = [schemaSql]): Promise<PGlite> {
  const pg = await PGlite.create({ extensions: { pgcrypto } });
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
    -- 이 프로젝트의 기본 ACL: postgres 가 public 에 만드는 객체에 anon, authenticated 전 권한
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    create publication supabase_realtime;
  `);
  for (const sql of sqls) await pg.exec(sql);
  return pg;
}

const SQL_LABEL = opts.sql ? `--sql ${opts.sql}` : 'schema.sql';
let template: PGlite;
try {
  template = await makeDb();
} catch (e) {
  console.error(`❌ ${SQL_LABEL} 을 흉내 DB 에 올리지 못함: ${(e as Error).message}`);
  process.exit(1);
}
let db: PGlite = template;
ok(`${SQL_LABEL} 적용`);
{
  const again = (await template.clone()) as PGlite;
  try {
    await again.exec(schemaSql);
    ok(`${SQL_LABEL} 재적용(멱등)`);
  } catch (e) {
    fail(`${SQL_LABEL} 재적용 실패: ${(e as Error).message}`);
  } finally {
    await again.close();
  }
}

/** 템플릿을 복제한 새 인스턴스로 바꿈(오류가 많이 쌓이는 대국마다) */
async function freshDb() {
  if (db !== template) await db.close();
  db = (await template.clone()) as PGlite;
}

/* ── 도우미 ───────────────────────────────────────────────────────────── */

type Role = 'anon' | 'authenticated' | 'service_role';
type Row = Record<string, any>;
const uid = () => randomUUID();
const same = (a: unknown, b: unknown) => canon(a) === canon(b);
/** 키 순서와 상관없는 JSON */
function canon(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v as object).sort().map((k) => JSON.stringify(k) + ':' + canon((v as Row)[k])).join(',') + '}';
  }
  return JSON.stringify(v ?? null);
}
const arr = (xs: readonly number[]) => `{${xs.join(',')}}`;

async function su<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

async function asUser<T>(u: string | null, role: Role, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [u ?? '']);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

async function rpc<T = unknown>(u: string | null, fn: string, args: Record<string, unknown>, role: Role = 'authenticated'): Promise<T> {
  const names = Object.keys(args);
  const sql = `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`;
  return asUser(u, role, async () => (await db.query<{ r: T }>(sql, names.map((n) => args[n]))).rows[0]?.r as T);
}

async function rpcErr(u: string | null, fn: string, args: Record<string, unknown>, role: Role = 'authenticated') {
  try {
    await rpc(u, fn, args, role);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

async function expectErr(ctx: string, u: string | null, fn: string, args: Record<string, unknown>, needle: string, role: Role = 'authenticated') {
  const e = await rpcErr(u, fn, args, role);
  if (e === null) fail(`${ctx}: 거부돼야 하는데 통과`);
  else if (!e.includes(needle)) fail(`${ctx}: 예상 '${needle}' / 실제 '${e}'`);
}

/** 사용자 u 가 RLS 로 보는 행 */
async function visible<T = Row>(u: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return asUser(u, 'authenticated', async () => (await db.query<T>(sql, params)).rows);
}

interface Entered {
  room_id: string;
  code: string;
  seat: number;
}

interface Room {
  id: string;
  code: string;
  users: string[];
}

/** 방 만들기 + n-1명 참가. users[i] 가 자리 i */
async function newRoom(n: number, mode: 'easy' | 'daifugo', options: Partial<RuleOptions>, rounds = 4): Promise<Room> {
  const users = Array.from({ length: n }, uid);
  const c = await rpc<Entered>(users[0], 'df_create_room', {
    p_nickname: '방장',
    p_mode: mode,
    p_options: JSON.stringify(options),
    p_rounds: rounds,
    p_turn_seconds: 20,
  });
  for (let i = 1; i < n; i++) await rpc(users[i], 'df_join_room', { p_code: c.code, p_nickname: `참가${i}` });
  return { id: c.room_id, code: c.code, users };
}

async function roomRow(id: string): Promise<Row> {
  return (await su('select * from public.df_rooms where id = $1', [id]))[0];
}

async function handsOf(id: string): Promise<number[][]> {
  const rows = await su<{ seat: number; cards: number[] }>('select seat, cards from public.df_hands where room_id = $1 order by seat', [id]);
  return rows.map((r) => r.cards);
}

const STATUS_OF: Record<RoundState['phase'], string[]> = {
  exchange: ['exchange'],
  play: ['playing'],
  done: ['round_end', 'finished'],
};

/** 서버 상태와 로컬 판 상태를 견줌 */
async function compare(ctx: string, id: string, s: RoundState) {
  const r = await roomRow(id);
  const hands = await handsOf(id);
  const want: Row = {
    turn: s.turn < 0 ? null : s.turn,
    floor_cards: s.floor ? s.floor.cards : null,
    floor_kind: s.floor ? s.floor.kind : null,
    floor_rank: s.floor ? s.floor.rank : null,
    floor_suits: s.floor ? s.floor.suits : null,
    floor_owner: s.floorOwner < 0 ? null : s.floorOwner,
    passed: s.passed,
    places: s.places.map((p) => p ?? 0),
    top_next: s.topNext,
    bottom_next: s.bottomNext,
    revolution: s.revolution,
    jback: s.jBack,
    lock_suits: s.lock,
    prev_places: s.prevPlaces,
    hand_counts: s.hands.map((h) => h.length),
    n_seats: s.n,
    round_no: s.roundNo,
  };
  if (!STATUS_OF[s.phase].includes(r.status)) fail(`${ctx}: 상태 서버 ${r.status} / 로컬 ${s.phase}`);
  for (const [k, v] of Object.entries(want)) {
    if (!same(r[k], v)) fail(`${ctx}: ${k} 서버 ${canon(r[k])} / 로컬 ${canon(v)}`);
  }
  if (!same(hands, s.hands)) fail(`${ctx}: 손패(순서 포함) 서버 ${canon(hands)} / 로컬 ${canon(s.hands)}`);
  const ex = await su<{ rich_seat: number; poor_seat: number; cnt: number; given: number[]; returned: number[] | null }>(
    'select rich_seat, poor_seat, cnt, given, returned from public.df_exchanges where room_id = $1 order by idx',
    [id],
  );
  const wantEx = s.exchanges.map((e) => ({ rich_seat: e.rich, poor_seat: e.poor, cnt: e.count, given: e.given, returned: e.returned }));
  if (!same(ex, wantEx)) fail(`${ctx}: 교환 서버 ${canon(ex)} / 로컬 ${canon(wantEx)}`);
}

/** 로컬 사건을 서버 모양으로 */
function eventsJson(evs: GameEvent[]): Row[] {
  return evs.map((e) => (e.type === 'play' ? { type: 'play', seat: e.seat, kind: e.play.kind, cards: e.play.cards, rank: e.play.rank } : { ...e }));
}

const SERVER_ONLY = new Set(['deal', 'exchange', 'leave', 'sessionEnd']);
async function compareEvents(ctx: string, id: string, evs: GameEvent[]) {
  const r = await roomRow(id);
  const got = (r.last_events as Row[]).filter((e) => !SERVER_ONLY.has(e.type));
  const want = eventsJson(evs);
  if (!same(got, want)) fail(`${ctx}: 사건 서버 ${canon(got)} / 로컬 ${canon(want)}`);
}

/* ── 1. 권한 매트릭스, 공개 RPC 시그니처 ──────────────────────────────── */

/** 클라이언트가 부르는 RPC. 이름, 인자, 반환은 옛 클라이언트와의 계약. 인자는 기본값을 붙여 뒤에만 더함 */
const PUBLIC_RPCS: Record<string, { args: string[]; returns: string }> = {
  df_create_room: {
    args: ['p_nickname text', 'p_mode text', 'p_options jsonb', 'p_rounds integer', 'p_turn_seconds integer'],
    returns: 'jsonb',
  },
  df_update_rules: {
    args: ['p_room uuid', 'p_mode text', 'p_options jsonb', 'p_rounds integer', 'p_turn_seconds integer'],
    returns: 'void',
  },
  df_join_room: { args: ['p_code text', 'p_nickname text'], returns: 'jsonb' },
  df_start_game: { args: ['p_room uuid'], returns: 'void' },
  df_exchange: { args: ['p_room uuid', 'p_cards smallint[]'], returns: 'void' },
  df_play: { args: ['p_room uuid', 'p_cards smallint[]', 'p_kind text', 'p_low integer'], returns: 'void' },
  df_pass: { args: ['p_room uuid'], returns: 'void' },
  df_timeout: { args: ['p_room uuid'], returns: 'boolean' },
  df_leave_room: { args: ['p_room uuid'], returns: 'void' },
  df_send_chat: { args: ['p_room uuid', 'p_body text'], returns: 'void' },
  df_add_bot: { args: ['p_room uuid', 'p_level text'], returns: 'void' },
  df_remove_bot: { args: ['p_room uuid', 'p_seat integer'], returns: 'void' },
};

/** Edge Function df-ai 만 부르는 RPC(service_role 전용). 이름, 인자, 반환은 df-ai 와의 계약 */
const SERVICE_RPCS: Record<string, { args: string[]; returns: string }> = {
  df_bot_view: { args: ['p_room uuid'], returns: 'jsonb' },
  df_bot_act: {
    args: ['p_room uuid', 'p_version integer', 'p_seat integer', 'p_type text', 'p_cards smallint[]', 'p_kind text', 'p_low integer'],
    returns: 'boolean',
  },
};

/** df_ 테이블에서 anon, authenticated, PUBLIC 에 남겨 둘 권한. 여기 없는 것은 모두 회수돼 있어야 함 */
const TABLE_GRANTS: Record<string, string[]> = {
  df_rooms: ['authenticated:SELECT'],
  df_room_players: ['authenticated:SELECT'],
  df_hands: ['authenticated:SELECT'],
  df_exchanges: ['authenticated:SELECT'],
  df_chat: ['authenticated:SELECT'],
};
const REALTIME_TABLES = ['df_chat', 'df_room_players', 'df_rooms'];

{
  const AUTH_FNS = new Set([...Object.keys(PUBLIC_RPCS), 'df_is_member']);
  const SERVICE_FNS = new Set(Object.keys(SERVICE_RPCS));
  const fns = await su<{ name: string; args: string; returns: string; nargs: number; ndefaults: number; definer: boolean; anon: boolean; auth: boolean; svc: boolean; pub: boolean; cfg: string }>(`
    select p.proname as name, pg_get_function_identity_arguments(p.oid) as args, pg_get_function_result(p.oid) as returns,
      p.pronargs as nargs, p.pronargdefaults as ndefaults, p.prosecdef as definer,
      has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
      has_function_privilege('service_role', p.oid, 'EXECUTE') as svc,
      exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub,
      coalesce(array_to_string(p.proconfig, ';'), '') as cfg
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and left(p.proname, 3) = 'df_' order by 1`);
  console.log(`df_ 함수 ${fns.length}개`);
  for (const f of fns) {
    if (f.pub) fail(`PUBLIC 이 ${f.name} 실행 가능`);
    if (f.auth !== AUTH_FNS.has(f.name)) fail(`authenticated 실행권 ${f.name}: ${f.auth}`);
    if (f.anon) fail(`anon 실행권 ${f.name}`);
    if (!f.cfg.startsWith('search_path=public')) fail(`${f.name} search_path 없음: ${f.cfg}`);
    if (f.definer !== (AUTH_FNS.has(f.name) || SERVICE_FNS.has(f.name))) fail(`${f.name} SECURITY DEFINER 여부 ${f.definer}`);
    if (SERVICE_FNS.has(f.name) && !f.svc) fail(`service_role 실행권 없음 ${f.name}`);
  }
  const rels = await su<{ relname: string; relkind: string; rls: boolean; ident: string; grants: string[] }>(`
    select c.relname, c.relkind, c.relrowsecurity as rls, c.relreplident as ident,
      coalesce((select array_agg(g order by g) from (
        select (case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end) || ':' || a.privilege_type as g
        from aclexplode(coalesce(c.relacl, acldefault((case when c.relkind = 'S' then 's' else 'r' end)::"char", c.relowner))) a
        where a.grantee in (0::oid, 'anon'::regrole::oid, 'authenticated'::regrole::oid)) s), '{}') as grants
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and left(c.relname, 3) = 'df_' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
    order by 1`);
  console.log(`  df_ 테이블 ${rels.length}개: ${rels.map((r) => r.relname).join(', ')}`);
  for (const r of rels) {
    const want = TABLE_GRANTS[r.relname] ?? [];
    if (!same([...r.grants].sort(), [...want].sort())) fail(`${r.relname} 권한 ${JSON.stringify(r.grants)} / 허용 ${JSON.stringify(want)}`);
    if ((r.relkind === 'r' || r.relkind === 'p') && !r.rls) fail(`RLS 꺼짐: ${r.relname}`);
    if (r.relkind === 'r' && r.ident !== 'd') fail(`${r.relname} replica identity 가 기본값이 아님: ${r.ident}`);
  }
  const pubs = await su<{ tablename: string }>(
    `select tablename from pg_publication_tables where pubname = 'supabase_realtime' and left(tablename, 3) = 'df_' order by 1`,
  );
  if (!same(pubs.map((p) => p.tablename), REALTIME_TABLES)) fail(`Realtime 대상 ${canon(pubs)} / 허용 ${canon(REALTIME_TABLES)}`);
  ok('권한 매트릭스, RLS, Realtime 대상 확인');

  for (const [name, want] of Object.entries(SERVICE_RPCS)) {
    const found = fns.filter((f) => f.name === name);
    if (found.length !== 1 || found[0].args !== want.args.join(', ') || found[0].returns !== want.returns) {
      fail(`서비스 RPC ${name} 시그니처: ${canon(found.map((f) => `(${f.args}) → ${f.returns}`))}`);
    }
  }
  for (const [name, want] of Object.entries(PUBLIC_RPCS)) {
    const found = fns.filter((f) => f.name === name);
    if (found.length !== 1) {
      fail(`공개 RPC ${name}: ${found.length === 0 ? '없음' : `오버로드 ${found.length}개`}`);
      continue;
    }
    const f = found[0];
    const wantArgs = want.args.join(', ');
    const prefixOk = f.args === wantArgs || f.args.startsWith(wantArgs + ', ');
    if (!prefixOk || f.nargs - want.args.length > f.ndefaults || f.returns !== want.returns) {
      fail(`공개 RPC ${name} 시그니처가 바뀜: 서버 (${f.args}) → ${f.returns} / 계약 (${wantArgs}) → ${want.returns}`);
    }
  }
  ok(`공개 RPC ${Object.keys(PUBLIC_RPCS).length}개 시그니처`);

  const u = uid();
  await expectErr('anon 이 방 만들기', u, 'df_create_room', { p_nickname: 'x' }, 'permission denied', 'anon');
  await expectErr('authenticated 가 df__deal', u, 'df__deal', { p_room: u, p_deck: '{}', p_first: 0 }, 'permission denied');
  await expectErr('authenticated 가 df__cleanup_rooms', u, 'df__cleanup_rooms', {}, 'permission denied');
  await expectErr('authenticated 가 df_bot_view', u, 'df_bot_view', { p_room: u }, 'permission denied');
  await expectErr('authenticated 가 df_bot_act', u, 'df_bot_act', { p_room: u, p_version: 0, p_seat: 0, p_type: 'pass' }, 'permission denied');
  await expectErr('anon 이 df_bot_view', u, 'df_bot_view', { p_room: u }, 'permission denied', 'anon');
  await expectErr('anon 이 df_add_bot', u, 'df_add_bot', { p_room: u }, 'permission denied', 'anon');
  for (const stmt of [
    `insert into public.df_rooms(code, host_id) values ('ZZZZZZ', '${u}')`,
    `update public.df_rooms set status = 'finished'`,
    `delete from public.df_rooms`,
    `truncate public.df_rooms`,
    `insert into public.df_room_players(room_id, user_id, seat, nickname) values ('${u}', '${u}', 0, 'x')`,
    `update public.df_hands set cards = '{}'`,
    `insert into public.df_hands(room_id, user_id, seat, cards) values ('${u}', '${u}', 0, '{}')`,
    `delete from public.df_exchanges`,
    `insert into public.df_chat(room_id, user_id, nickname, body) values ('${u}', '${u}', 'x', 'x')`,
    `update public.df_chat set body = 'x'`,
    `delete from public.df_chat`,
  ]) {
    for (const role of ['anon', 'authenticated'] as const) {
      try {
        await asUser(u, role, () => db.query(stmt));
        fail(`${role} 직접 실행 통과: ${stmt}`);
      } catch (e) {
        if (!(e as Error).message.includes('permission denied')) fail(`${role} '${stmt}': ${(e as Error).message}`);
      }
    }
  }
  ok('직접 쓰기 거부');
}

/* ── 1-2. schema.sql = migrations/ 를 차례로 적용한 결과(실서버) ───────── */

async function catalog(pg: PGlite): Promise<Map<string, Record<string, unknown>>> {
  const acl = (col: string, kind: string, owner: string) => `(select array_agg(g order by g) from (
      select (case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end) || ':' || a.privilege_type as g
      from aclexplode(coalesce(${col}, acldefault(${kind}, ${owner}))) a) s)`;
  const list = (sql: string) => `(select array_agg(x order by x) from (${sql}) s)`;
  const fns = await pg.query<{ k: string; v: Record<string, unknown> }>(`
    select '함수 ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as k, json_build_object(
      '인자', pg_get_function_arguments(p.oid), '반환', pg_get_function_result(p.oid), '언어', l.lanname,
      'security definer', p.prosecdef, 'volatility', p.provolatile, '설정', p.proconfig,
      '권한', ${acl('p.proacl', `'f'`, 'p.proowner')}, '본문', btrim(regexp_replace(p.prosrc, '\\s+', ' ', 'g'))) as v
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
    where n.nspname = 'public' and left(p.proname, 3) = 'df_'`);
  const rels = await pg.query<{ k: string; v: Record<string, unknown> }>(`
    select '테이블 ' || c.relname as k, json_build_object(
      '종류', c.relkind, 'RLS', c.relrowsecurity, 'replica identity', c.relreplident,
      '권한', ${acl('c.relacl', `(case when c.relkind = 'S' then 's' else 'r' end)::"char"`, 'c.relowner')},
      '열', ${list(`select a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end
          || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '') as x
        from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped`)},
      '제약', ${list(`select conname || ' ' || pg_get_constraintdef(oid) as x from pg_constraint where conrelid = c.oid`)},
      '인덱스', ${list(`select pg_get_indexdef(indexrelid) as x from pg_index where indrelid = c.oid`)},
      '정책', ${list(`select polname || ' ' || polcmd::text || ' using ' || coalesce(pg_get_expr(polqual, polrelid), '-') as x
        from pg_policy where polrelid = c.oid`)},
      '트리거', ${list(`select pg_get_triggerdef(t.oid) as x from pg_trigger t where t.tgrelid = c.oid and not t.tgisinternal`)},
      'Realtime', exists (select 1 from pg_publication_tables pt
        where pt.pubname = 'supabase_realtime' and pt.schemaname = 'public' and pt.tablename = c.relname)) as v
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and left(c.relname, 3) = 'df_' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')`);
  return new Map([...fns.rows, ...rels.rows].map((r) => [r.k, r.v]));
}

{
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  const replay = await makeDb([]);
  try {
    let replayed = true;
    for (const f of files) {
      try {
        await replay.exec(readFileSync(join(MIGRATIONS_DIR, f), 'utf8'));
      } catch (e) {
        fail(`migrations/${f} 를 차례로 적용하지 못함: ${(e as Error).message}`);
        replayed = false;
        break;
      }
    }
    if (replayed) {
      const want = await catalog(template);
      const got = await catalog(replay);
      const diffs: string[] = [];
      for (const k of [...new Set([...want.keys(), ...got.keys()])].sort()) {
        const a = want.get(k);
        const b = got.get(k);
        if (!a || !b) diffs.push(`${k}: ${a ? 'migrations/ 에 없음' : 'migrations/ 에만 있음'}`);
        else for (const field of Object.keys(a)) if (!same(a[field], b[field])) diffs.push(`${k} 의 ${field}`);
      }
      for (const d of diffs.slice(0, 10)) fail(`${SQL_LABEL} ≠ migrations/: ${d}`);
      if (diffs.length > 10) fail(`그 밖에 ${diffs.length - 10}건`);
      ok(`${SQL_LABEL} = migrations/ ${files.length}개 차례 적용 결과(함수, 테이블 ${want.size}개)`);
    } else ok('migrations/ 차례 적용');
  } finally {
    await replay.close();
  }
}

/* ── 2. 순수 함수 대조 ────────────────────────────────────────────────── */
{
  const rand = mulberry32(SEED * 7919);
  const kinds: PlayKind[] = ['single', 'group', 'stair'];
  const cases: { c: number[]; k: PlayKind; s: boolean }[] = [];
  for (let i = 0; i < (DEEP ? 20000 : 4000); i++) {
    const size = 1 + Math.floor(rand() * 6);
    // 같은 무늬, 가까운 숫자, 조커가 자주 나오게 섞어 만듦
    const deck = rand() < 0.5 ? newDeck() : [...Array.from({ length: 13 }, (_, r) => r * 4 + Math.floor(rand() * 4)), 52, 53];
    const c = shuffle(deck, rand).slice(0, size);
    if (rand() < 0.03) c.push(c[0]);
    cases.push({ c, k: kinds[Math.floor(rand() * 3)], s: rand() < 0.8 });
  }
  const rows = await su<{ i: number; r: number[] }>(
    `select (t.i - 1)::int as i, public.df__interpret(array(select jsonb_array_elements_text(t.x->'c')::smallint), t.x->>'k', (t.x->>'s')::boolean) as r
     from jsonb_array_elements($1::jsonb) with ordinality t(x, i)`,
    [JSON.stringify(cases)],
  );
  for (const row of rows) {
    const cs = cases[row.i];
    const want = interpretPlays(cs.c, cs.k, makeConfig(cs.s ? 'daifugo' : 'easy')).map((p) => p.rank);
    if (!same(row.r, want)) fail(`df__interpret(${canon(cs)}) 서버 ${canon(row.r)} / 로컬 ${canon(want)}`);
  }
  ok(`df__interpret ${cases.length}가지 = interpretPlays`);

  const hands: number[][] = [];
  for (let i = 0; i < 2000; i++) hands.push(shuffle(newDeck(), rand).slice(0, 1 + Math.floor(rand() * 14)));
  const hr = await su<{ i: number; s1: number[]; s2: number[]; w1: number[]; w2: number[]; ws: number; wr: number }>(
    `select (t.i - 1)::int as i,
       public.df__strongest(h, 1) s1, public.df__strongest(h, 2) s2, public.df__weakest(h, 1) w1, public.df__weakest(h, 2) w2,
       public.df__weakest_single(h, false) ws, public.df__weakest_single(h, true) wr
     from jsonb_array_elements($1::jsonb) with ordinality t(x, i),
       lateral (select array(select jsonb_array_elements_text(t.x)::smallint) as h) hh`,
    [JSON.stringify(hands)],
  );
  const noField = { floor: null, revolution: false, jBack: false, lock: null };
  for (const r of hr) {
    const h = hands[r.i];
    const want = {
      s1: strongestCards(h, 1),
      s2: strongestCards(h, 2),
      w1: weakestCards(h, 1),
      w2: weakestCards(h, 2),
      ws: weakestSingle(h, noField),
      wr: weakestSingle(h, { ...noField, revolution: true }),
    };
    const got = { s1: r.s1, s2: r.s2, w1: r.w1, w2: r.w2, ws: r.ws, wr: r.wr };
    if (!same(got, want)) fail(`교환, 자동 고르기(${canon(h)}) 서버 ${canon(got)} / 로컬 ${canon(want)}`);
  }
  ok(`df__strongest, df__weakest, df__weakest_single ${hands.length}가지`);
}

/* ── 3. 방 흐름, RLS ──────────────────────────────────────────────────── */
{
  await freshDb();
  const [a, b, c, d, e, f, g, x] = Array.from({ length: 8 }, uid);
  await expectErr('빈 닉네임', a, 'df_create_room', { p_nickname: '  ' }, 'nickname required');
  await expectErr('판 수 범위', a, 'df_create_room', { p_nickname: 'a', p_mode: 'easy', p_options: '{}', p_rounds: 7 }, 'bad rules');
  await expectErr('제한 시간 범위', a, 'df_create_room', { p_nickname: 'a', p_mode: 'easy', p_options: '{}', p_rounds: 4, p_turn_seconds: 5 }, 'bad rules');
  await expectErr('방 규칙 이름', a, 'df_create_room', { p_nickname: 'a', p_mode: 'hard' }, 'bad rules');
  const room = await rpc<Entered>(a, 'df_create_room', { p_nickname: '  가나다라마바사아자차카타파하가나다  ', p_mode: 'easy', p_options: '{"suitLock":true}' });
  let r = await roomRow(room.room_id);
  if (r.opt_suit_lock) fail('쉬운 규칙인데 추가 룰이 켜짐');
  if (r.rounds_total !== 4 || r.turn_seconds !== 20) fail('기본 판 수, 제한 시간이 다름');
  const me = (await su('select nickname from public.df_room_players where room_id = $1', [room.room_id]))[0];
  if (me.nickname !== '가나다라마바사아자차카타파하가나') fail(`닉네임 다듬기: ${me.nickname}`);

  await rpc(a, 'df_update_rules', { p_room: room.room_id, p_mode: 'daifugo', p_options: '{"jBack":true,"fall":true}', p_rounds: 5, p_turn_seconds: 30 });
  r = await roomRow(room.room_id);
  if (r.rule_mode !== 'daifugo' || !r.opt_jback || !r.opt_fall || r.opt_spade3 || r.rounds_total !== 5 || r.turn_seconds !== 30) {
    fail('방 규칙 바꾸기 결과가 다름');
  }
  await expectErr('방장 아닌 사람이 규칙 바꾸기', b, 'df_update_rules', { p_room: room.room_id, p_mode: 'easy', p_options: '{}', p_rounds: 4, p_turn_seconds: 20 }, 'only host');
  await expectErr('없는 코드', b, 'df_join_room', { p_code: 'ZZZZZZ', p_nickname: 'b' }, 'room not found');
  const jb = await rpc<Entered>(b, 'df_join_room', { p_code: room.code.toLowerCase(), p_nickname: 'b' });
  if (jb.seat !== 1) fail(`둘째 자리 ${jb.seat}`);
  const again = await rpc<Entered>(b, 'df_join_room', { p_code: room.code, p_nickname: 'b2' });
  if (again.seat !== 1) fail('다시 붙기 자리가 바뀜');
  await expectErr('2명 시작', a, 'df_start_game', { p_room: room.room_id }, 'need 3 players');
  for (const [u, n] of [[c, 'c'], [d, 'd'], [e, 'e'], [f, 'f']] as const) await rpc(u, 'df_join_room', { p_code: room.code, p_nickname: n });
  await expectErr('7명째', g, 'df_join_room', { p_code: room.code, p_nickname: 'g' }, 'room is full');

  // RLS: 비회원은 방, 자리, 손패를 못 봄
  if ((await visible(x, 'select * from public.df_rooms')).length !== 0) fail('비회원이 방을 봄');
  if ((await visible(x, 'select * from public.df_room_players')).length !== 0) fail('비회원이 자리를 봄');
  // 대기실에서 f 가 나가고 g 가 들어옴
  await rpc(f, 'df_leave_room', { p_room: room.room_id });
  await rpc(g, 'df_join_room', { p_code: room.code, p_nickname: 'g' });
  await expectErr('방장 아닌 사람이 시작', b, 'df_start_game', { p_room: room.room_id }, 'only host');
  await rpc(a, 'df_start_game', { p_room: room.room_id });
  r = await roomRow(room.room_id);
  const hands = await handsOf(room.room_id);
  if (r.status !== 'playing' || r.round_no !== 1 || r.n_seats !== 6) fail(`시작 상태 ${r.status} ${r.round_no} ${r.n_seats}`);
  if (!same(hands.flat().sort((p, q) => p - q), newDeck())) fail('나눈 카드가 54장이 아님');
  if (!same(hands.map((h) => h.length), [9, 9, 9, 9, 9, 9])) fail(`6명 장수 ${canon(hands.map((h) => h.length))}`);
  if (!hands[r.turn].includes(1)) fail('첫 차례가 ♦3 가진 사람이 아님');
  await expectErr('시작 뒤 참가', x, 'df_join_room', { p_code: room.code, p_nickname: 'x' }, 'game already started');
  await expectErr('시작 뒤 규칙 바꾸기', a, 'df_update_rules', { p_room: room.room_id, p_mode: 'easy', p_options: '{}', p_rounds: 4, p_turn_seconds: 20 }, 'not in lobby');

  // RLS: 손패는 본인 것만, 장수는 방 행으로 공개
  const seen = await visible<{ user_id: string }>(b, 'select user_id from public.df_hands where room_id = $1', [room.room_id]);
  if (seen.length !== 1 || seen[0].user_id !== b) fail(`손패 RLS: b 가 본 행 ${canon(seen)}`);
  if ((await visible(x, 'select * from public.df_hands')).length !== 0) fail('비회원이 손패를 봄');
  const seenRoom = await visible<Row>(b, 'select hand_counts from public.df_rooms where id = $1', [room.room_id]);
  if (!same(seenRoom[0]?.hand_counts, [9, 9, 9, 9, 9, 9])) fail('회원이 장수를 못 봄');

  // 차례가 아닌 사람, 비회원
  const notTurn = [a, b, c, d, e, g].find((_, i) => i !== r.turn)!;
  await expectErr('차례 아닌 사람이 패스', notTurn, 'df_pass', { p_room: room.room_id }, 'not your turn');
  await expectErr('비회원이 패스', x, 'df_pass', { p_room: room.room_id }, 'not a member');
  const turnUser = [a, b, c, d, e, g][r.turn];
  await expectErr('빈 바닥 패스', turnUser, 'df_pass', { p_room: room.room_id }, 'cannot pass');
  await expectErr('손패에 없는 카드', turnUser, 'df_play', { p_room: room.room_id, p_cards: arr([hands[(r.turn + 1) % 6][0]]), p_kind: 'single' }, 'not in hand');
  const tooEarly = await rpc<boolean>(a, 'df_timeout', { p_room: room.room_id });
  if (tooEarly !== false) fail('마감 전 df_timeout 이 처리함');
  await expectErr('비회원 df_timeout', x, 'df_timeout', { p_room: room.room_id }, 'not a member');

  // 마감이 지나면 가장 약한 낱장을 냄
  await su(`update public.df_rooms set deadline = now() - interval '1 second' where id = $1`, [room.room_id]);
  if ((await rpc<boolean>(b, 'df_timeout', { p_room: room.room_id })) !== true) fail('마감 뒤 df_timeout 이 처리하지 않음');
  r = await roomRow(room.room_id);
  if (!r.floor_cards || r.floor_cards.length !== 1) fail('시간 초과 자동 내기가 없음');

  // 방장이 판 도중에 나가면 방장이 넘어가고, 나간 사람은 회원 읽기를 잃음
  await rpc(a, 'df_leave_room', { p_room: room.room_id });
  r = await roomRow(room.room_id);
  if (r.host_id === a) fail('방장이 넘어가지 않음');
  if ((await visible(a, 'select * from public.df_rooms')).length !== 0) fail('나간 사람이 방을 봄');
  await expectErr('나간 사람이 다시 참가', a, 'df_join_room', { p_code: room.code, p_nickname: 'a' }, 'room closed');

  // 대기실에서 마지막 사람이 나가면 방이 지워짐
  const solo = await rpc<Entered>(x, 'df_create_room', { p_nickname: 'x' });
  await rpc(x, 'df_leave_room', { p_room: solo.room_id });
  if ((await su('select 1 from public.df_rooms where id = $1', [solo.room_id])).length !== 0) fail('빈 대기실이 남음');

  // 방 만들기 제한(5분에 10개)
  const spam = uid();
  for (let i = 0; i < 10; i++) await rpc(spam, 'df_create_room', { p_nickname: 's' });
  await expectErr('11번째 방', spam, 'df_create_room', { p_nickname: 's' }, 'too many rooms');
  ok('방 흐름, 오류 문구, RLS, 시간 초과, 나가기');
}

/* ── 4. 무작위 대국 매 행동 대조 ──────────────────────────────────────── */

const CONFIGS: { name: string; mode: 'easy' | 'daifugo'; options: Partial<RuleOptions> }[] = [
  { name: '쉬운 규칙', mode: 'easy', options: {} },
  { name: '대부호 규칙', mode: 'daifugo', options: {} },
  { name: '추가 룰 전부', mode: 'daifugo', options: { suitLock: true, jBack: true, spade3: true, fall: true, foulFinish: true } },
  { name: '무늬 묶기, 스페이드 3', mode: 'daifugo', options: { suitLock: true, spade3: true } },
];

const stats: Record<string, number> = {};
const bump = (k: string) => (stats[k] = (stats[k] ?? 0) + 1);

async function playSession(cfg: (typeof CONFIGS)[number], n: number, rand: () => number, rounds: number) {
  await freshDb();
  const config: RuleConfig = makeConfig(cfg.mode, cfg.options);
  const room = await newRoom(n, cfg.mode, cfg.options, rounds);
  const { id, users } = room;
  let prev: number[] | null = null;
  const totals = Array(n).fill(0);
  for (let roundNo = 1; roundNo <= rounds; roundNo++) {
    const deck = shuffle(newDeck(), rand);
    const first = Math.floor(rand() * n);
    await su('select public.df__deal($1, $2::smallint[], $3)', [id, arr(deck), first]);
    let s = startRound({ config, n, roundNo, deck, firstSeat: first, prevPlaces: prev });
    const tag = `${cfg.name} ${n}명 ${roundNo}판`;
    await compare(`${tag} 나누기`, id, s);
    let step = 0;
    while (s.phase !== 'done') {
      step++;
      const ctx = `${tag} ${step}번째`;
      if (step > 800) {
        fail(`${ctx}: 판이 끝나지 않음`);
        return;
      }
      // 가끔 마감을 지나게 해 df_timeout 자동 처리를 대조
      if (rand() < 0.04) {
        await su(`update public.df_rooms set deadline = now() - interval '1 second' where id = $1`, [id]);
        const done = await rpc<boolean>(users[Math.floor(rand() * n)], 'df_timeout', { p_room: id });
        if (!done) fail(`${ctx}: 마감 뒤 df_timeout 이 처리하지 않음`);
        const evs: GameEvent[] = [];
        for (const a of autoActions(s)) {
          const res = applyAction(s, a);
          s = res.state;
          evs.push(...res.events);
        }
        await compareEvents(`${ctx} 시간 초과`, id, evs);
        await compare(`${ctx} 시간 초과`, id, s);
        bump('시간 초과');
        continue;
      }
      if (s.phase === 'exchange') {
        const pending = s.exchanges.filter((e) => e.returned === null);
        const e = pending[Math.floor(rand() * pending.length)];
        if (rand() < 0.2) {
          await expectErr(`${ctx} 장수 틀린 교환`, users[e.rich], 'df_exchange', { p_room: id, p_cards: arr(s.hands[e.rich].slice(0, e.count + 1)) }, 'bad exchange');
        }
        const pick = shuffle(s.hands[e.rich], rand).slice(0, e.count);
        await rpc(users[e.rich], 'df_exchange', { p_room: id, p_cards: arr(pick) });
        s = applyExchange(s, e.rich, pick);
        await compare(`${ctx} 교환`, id, s);
        bump('교환');
        continue;
      }
      const seat = s.turn;
      const hand = s.hands[seat];
      // 가끔 틀린 행동: 차례 아닌 사람, 낼 수 없는 패
      if (rand() < 0.1) {
        const other = (seat + 1 + Math.floor(rand() * (n - 1))) % n;
        if (s.places[other] === null) await expectErr(`${ctx} 차례 아님`, users[other], 'df_pass', { p_room: id }, 'not your turn');
      }
      if (rand() < 0.15) {
        const k = (['single', 'group', 'stair'] as const)[Math.floor(rand() * 3)];
        const cards = shuffle(hand, rand).slice(0, 1 + Math.floor(rand() * Math.min(4, hand.length)));
        if (resolvePlay(cards, k, null, s, config) === null) {
          await expectErr(`${ctx} 낼 수 없는 패 ${canon(cards)} ${k}`, users[seat], 'df_play', { p_room: id, p_cards: arr(cards), p_kind: k }, 'illegal play');
          bump('거절');
        }
      }
      const plays = legalPlays(hand, s, config);
      const doPass = s.floor !== null && (plays.length === 0 || rand() < 0.3);
      let res;
      if (doPass) {
        await rpc(users[seat], 'df_pass', { p_room: id });
        res = applyPass(s, seat);
        bump('패스');
      } else {
        // 가끔 가장 큰 패를 골라 혁명, 긴 계단이 자주 나오게 함
        const p: Play =
          rand() < 0.25 ? plays.reduce((x, y) => (y.size > x.size ? y : x)) : plays[Math.floor(rand() * plays.length)];
        const low = p.kind === 'stair' && rand() < 0.6 ? p.rank : null;
        const resolved = resolvePlay(p.cards, p.kind, low, s, config);
        if (!resolved) {
          fail(`${ctx}: 로컬 resolvePlay 가 낼 수 있는 패를 거절 ${canon(p)}`);
          return;
        }
        // 클라이언트가 보내는 순서는 정렬되지 않았을 수 있음
        await rpc(users[seat], 'df_play', { p_room: id, p_cards: arr(shuffle(p.cards, rand)), p_kind: p.kind, p_low: low });
        res = applyPlay(s, seat, resolved);
        bump(p.kind);
      }
      s = res.state;
      for (const ev of res.events) {
        if (ev.type === 'clear') bump(`clear:${ev.reason}`);
        else if (ev.type === 'out' && ev.foul) bump('foul');
        else if (ev.type !== 'play' && ev.type !== 'pass') bump(ev.type);
      }
      await compareEvents(ctx, id, res.events);
      await compare(ctx, id, s);
    }
    const places = s.places as number[];
    roundPoints(places).forEach((p, i) => (totals[i] += p));
    const players = await su<{ seat: number; score: number; history: number[] }>(
      'select seat, score, history from public.df_room_players where room_id = $1 order by seat',
      [id],
    );
    if (!same(players.map((p) => p.score), totals)) fail(`${tag}: 점수 서버 ${canon(players.map((p) => p.score))} / 로컬 ${canon(totals)}`);
    if (!same(players.map((p) => p.history[roundNo - 1]), places)) fail(`${tag}: 순위 기록이 다름`);
    const r = await roomRow(id);
    const wantStatus = roundNo >= rounds ? 'finished' : 'round_end';
    if (r.status !== wantStatus) fail(`${tag}: 판 끝 상태 ${r.status} / ${wantStatus}`);
    prev = places;
  }
}

{
  const rand = mulberry32(SEED);
  for (const cfg of CONFIGS) {
    for (let g = 0; g < GAMES; g++) {
      for (let n = 3; n <= 6; n++) await playSession(cfg, n, rand, DEEP ? 4 : 3);
    }
    ok(`무작위 대국 매 행동 대조: ${cfg.name} (3~6명 x ${GAMES}세션)`);
  }
  console.log('  ' + Object.entries(stats).map(([k, v]) => `${k} ${v}`).join(', '));
  for (const k of ['revolution', 'clear:pass', 'clear:eight', 'out', 'roundEnd', '교환', '시간 초과', 'stair', 'group']) {
    if (!stats[k]) fail(`무작위 대국에서 '${k}' 가 한 번도 나오지 않음(시험 범위 부족)`);
  }
  for (const k of ['lock', 'jBack', 'fall', 'foul', 'clear:spade3']) if (!stats[k]) console.log(`  참고: '${k}' 가 나오지 않음`);
}

/* ── 5. 판 도중에 나간 사람: 자동 처리, 다음 판 자리 당김 ─────────────── */
{
  const rand = mulberry32(SEED + 99);
  await freshDb();
  const config = makeConfig('daifugo');
  const room = await newRoom(4, 'daifugo', {}, 3);
  const { id, users } = room;
  const deck = shuffle(newDeck(), rand);
  await su('select public.df__deal($1, $2::smallint[], $3)', [id, arr(deck), 0]);
  let s = startRound({ config, n: 4, roundNo: 1, deck, firstSeat: 0, prevPlaces: null });
  const leaver = 2;
  let left = false;
  let step = 0;
  /** 나간 사람의 차례를 로컬에서도 자동 처리 */
  const settle = (st: RoundState) => {
    while (left && st.phase === 'play' && st.turn === leaver) st = applyAction(st, autoActions(st)[0]).state;
    return st;
  };
  while (s.phase !== 'done' && step++ < 500) {
    if (!left && step === 3) {
      await rpc(users[leaver], 'df_leave_room', { p_room: id });
      left = true;
      s = settle(s);
      await compare('나가기 직후', id, s);
      continue;
    }
    const seat = s.turn;
    const plays = legalPlays(s.hands[seat], s, config);
    if (s.floor && (plays.length === 0 || rand() < 0.3)) {
      await rpc(users[seat], 'df_pass', { p_room: id });
      s = applyPass(s, seat).state;
    } else {
      const p = plays[0];
      await rpc(users[seat], 'df_play', { p_room: id, p_cards: arr(p.cards), p_kind: p.kind, p_low: p.kind === 'stair' ? p.rank : null });
      s = applyPlay(s, seat, p).state;
    }
    s = settle(s);
    await compare(`나간 뒤 ${step}번째`, id, s);
  }
  // 다음 판: 나간 사람을 빼고 자리를 당기고 계급표를 다시 매김
  const keep = [0, 1, 3];
  const prev = rerankPlaces(s.places as number[], keep);
  const deck2 = shuffle(newDeck(), rand);
  await su('select public.df__deal($1, $2::smallint[], $3)', [id, arr(deck2), 1]);
  const s2 = startRound({ config, n: 3, roundNo: 2, deck: deck2, firstSeat: 1, prevPlaces: prev });
  await compare('자리 당긴 다음 판', id, s2);
  const seats = await su<{ user_id: string; seat: number | null }>('select user_id, seat from public.df_room_players where room_id = $1', [id]);
  const seatOf = (u: string) => seats.find((p) => p.user_id === u)?.seat;
  if (seatOf(users[2]) !== null || seatOf(users[3]) !== 2 || seatOf(users[0]) !== 0) fail(`자리 당김 ${canon(seats)}`);
  // 한 명 더 나가면 3명이 안 돼 세션이 끝남
  await rpc(users[1], 'df_leave_room', { p_room: id });
  await su(`update public.df_rooms set status = 'round_end', deadline = now() - interval '1 second' where id = $1`, [id]);
  await rpc(users[0], 'df_timeout', { p_room: id });
  const r = await roomRow(id);
  if (r.status !== 'finished') fail(`2명 남은 세션 상태 ${r.status}`);
  ok('판 도중 나가기: 자동 처리, 자리 당김, 계급표 다시 매김, 인원 부족 끝');
}

/* ── 6. 교환 기록 RLS ─────────────────────────────────────────────────── */
{
  await freshDb();
  const room = await newRoom(4, 'easy', {}, 3);
  const { id, users } = room;
  await su('select public.df__deal($1, $2::smallint[], $3)', [id, arr(newDeck()), 0]);
  await su(`update public.df_rooms set status = 'round_end', round_no = 1 where id = $1`, [id]);
  await su(`update public.df_room_players set history = array[seat + 1]::smallint[] where room_id = $1`, [id]);
  await su('select public.df__deal($1, $2::smallint[], $3)', [id, arr(newDeck()), 0]);
  // 한 연결의 세션 설정(role, sub)을 쓰므로 차례로 읽음(Promise.all 이면 사용자가 섞임)
  const seen: Row[][] = [];
  for (const u of users) seen.push(await visible<Row>(u, 'select rich_seat, poor_seat from public.df_exchanges where room_id = $1', [id]));
  // 자리 0(1등)과 3(4등), 1(2등)과 2(3등)
  const pairA = [{ rich_seat: 0, poor_seat: 3 }];
  const pairB = [{ rich_seat: 1, poor_seat: 2 }];
  const want = [pairA, pairB, pairB, pairA];
  seen.forEach((rows, i) => {
    if (!same(rows, want[i])) fail(`교환 RLS: 자리 ${i} 가 본 행 ${canon(rows)} / ${canon(want[i])}`);
  });
  ok('교환 기록은 주고받은 두 사람만 봄');
}

/* ── 7. 채팅 ──────────────────────────────────────────────────────────── */
{
  await freshDb();
  const room = await newRoom(3, 'easy', {}, 3);
  const { id, users } = room;
  const outsider = uid();
  await rpc(users[1], 'df_send_chat', { p_room: id, p_body: '  안녕하세요  ' });
  const rows = await visible<Row>(users[0], 'select user_id, nickname, body from public.df_chat where room_id = $1', [id]);
  if (rows.length !== 1 || rows[0].body !== '안녕하세요' || rows[0].nickname !== '참가1' || rows[0].user_id !== users[1]) {
    fail(`채팅 읽기 ${canon(rows)}`);
  }
  if ((await visible(outsider, 'select * from public.df_chat')).length !== 0) fail('비회원이 채팅을 봄');
  await expectErr('비회원 채팅', outsider, 'df_send_chat', { p_room: id, p_body: 'x' }, 'not a member');
  await expectErr('빈 채팅', users[0], 'df_send_chat', { p_room: id, p_body: '   ' }, 'empty message');
  await rpc(users[0], 'df_send_chat', { p_room: id, p_body: 'ㄱ'.repeat(300) });
  const long = await su<{ n: number }>('select max(char_length(body))::int as n from public.df_chat where room_id = $1', [id]);
  if (long[0].n !== 200) fail(`긴 채팅 자르기 ${long[0].n}`);
  for (let i = 0; i < 9; i++) await rpc(users[2], 'df_send_chat', { p_room: id, p_body: `m${i}` });
  await rpc(users[2], 'df_send_chat', { p_room: id, p_body: 'm9' });
  await expectErr('도배 제한', users[2], 'df_send_chat', { p_room: id, p_body: 'm10' }, 'too many messages');
  // 대기실에서 누가 나가면 채팅을 지움
  await rpc(users[2], 'df_leave_room', { p_room: id });
  const left = await su<{ n: number }>('select count(*)::int as n from public.df_chat where room_id = $1', [id]);
  if (left[0].n !== 0) fail(`대기실 나가기 뒤 채팅 ${left[0].n}개 남음`);
  // 방마다 200개만 남김
  await su(`insert into public.df_chat(room_id, user_id, nickname, body)
    select $1, $2, 'x', 'm' || g from generate_series(1, 230) g`, [id, users[0]]);
  await rpc(users[1], 'df_send_chat', { p_room: id, p_body: 'last' });
  const kept = await su<{ n: number }>('select count(*)::int as n from public.df_chat where room_id = $1', [id]);
  if (kept[0].n !== 200) fail(`채팅 200개 정리 ${kept[0].n}`);
  ok('채팅: 회원만 읽기, 보낸 사람은 서버가 채움, 자르기, 도배 제한, 대기실 나가기 정리, 200개 정리');
}

/* ── 8. 봇 자리(온라인 AI) ───────────────────────────────────────────── */

const svc = <T = unknown>(fn: string, args: Record<string, unknown>) => rpc<T>(null, fn, args, 'service_role');

async function seatRows(id: string) {
  return su<{ seat: number | null; nickname: string; bot_level: string | null; is_host: boolean; user_id: string }>(
    'select seat, nickname, bot_level, is_host, user_id from public.df_room_players where room_id = $1 order by seat',
    [id],
  );
}

// 8-1. 대기실에서 봇 넣고 빼기, 오류, 봇 손패 RLS
{
  await freshDb();
  const [h, b, x] = [uid(), uid(), uid()];
  const room = await rpc<Entered>(h, 'df_create_room', { p_nickname: '방장' });
  const id = room.room_id;
  await rpc(b, 'df_join_room', { p_code: room.code, p_nickname: 'b' });
  await expectErr('방장 아닌 사람이 봇 추가', b, 'df_add_bot', { p_room: id, p_level: 'easy' }, 'only host');
  await expectErr('비회원이 봇 추가', x, 'df_add_bot', { p_room: id }, 'only host');
  await expectErr('난이도 값', h, 'df_add_bot', { p_room: id, p_level: 'expert' }, 'bad level');
  await expectErr('없는 방에 봇 추가', h, 'df_add_bot', { p_room: uid() }, 'room not found');
  const v0 = (await roomRow(id)).version;
  await rpc(h, 'df_add_bot', { p_room: id });
  await rpc(h, 'df_add_bot', { p_room: id, p_level: 'hard' });
  if ((await roomRow(id)).version <= v0) fail('봇 추가가 방 version 을 올리지 않음');
  let rows = await seatRows(id);
  const shape = (rs: typeof rows) => rs.map((r) => [r.seat, r.nickname, r.bot_level, r.is_host]);
  if (!same(shape(rows), [[0, '방장', null, true], [1, 'b', null, false], [2, 'AI 1', 'normal', false], [3, 'AI 2', 'hard', false]])) {
    fail(`봇 추가 결과 ${canon(shape(rows))}`);
  }
  if (rows.some((r) => r.bot_level && (r.user_id === h || r.user_id === b))) fail('봇 user_id 가 사람과 같음');
  await expectErr('방장 아닌 사람이 봇 빼기', b, 'df_remove_bot', { p_room: id, p_seat: 3 }, 'only host');
  await expectErr('사람 자리 빼기', h, 'df_remove_bot', { p_room: id, p_seat: 1 }, 'not a bot');
  await expectErr('빈 자리 빼기', h, 'df_remove_bot', { p_room: id, p_seat: 5 }, 'not a bot');
  await rpc(h, 'df_remove_bot', { p_room: id, p_seat: 2 });
  // 빈 자리와 빈 번호를 다시 씀
  await rpc(h, 'df_add_bot', { p_room: id, p_level: 'easy' });
  rows = await seatRows(id);
  if (!same(shape(rows).slice(2), [[2, 'AI 1', 'easy', false], [3, 'AI 2', 'hard', false]])) fail(`봇 다시 넣기 ${canon(shape(rows))}`);
  await rpc(h, 'df_add_bot', { p_room: id });
  await rpc(h, 'df_add_bot', { p_room: id });
  await expectErr('7번째 자리 봇', h, 'df_add_bot', { p_room: id }, 'room is full');
  await expectErr('봇으로 가득 찬 방 참가', x, 'df_join_room', { p_code: room.code, p_nickname: 'x' }, 'room is full');
  await rpc(h, 'df_start_game', { p_room: id });
  await expectErr('시작 뒤 봇 추가', h, 'df_add_bot', { p_room: id }, 'not in lobby');
  await expectErr('시작 뒤 봇 빼기', h, 'df_remove_bot', { p_room: id, p_seat: 2 }, 'not in lobby');
  if ((await su('select 1 from public.df_hands where room_id = $1', [id])).length !== 6) fail('봇 손패가 없음');
  for (const u of [h, b]) {
    const seen = await visible<{ user_id: string }>(u, 'select user_id from public.df_hands where room_id = $1', [id]);
    if (seen.length !== 1 || seen[0].user_id !== u) fail(`봇 손패 RLS: 본 행 ${canon(seen)}`);
  }
  // 사람 차례면 할 일 없음, 봇 차례면 그 봇
  const r = await roomRow(id);
  const v = await svc<BotView | null>('df_bot_view', { p_room: id });
  if (r.turn <= 1 ? v !== null : v?.seat !== r.turn) fail(`차례 ${r.turn} 의 df_bot_view ${canon(v)}`);
  // 사람 자리를 봇 자리로 속여 두지 못함
  await expectErr('사람 자리로 df_bot_act', null, 'df_bot_act', { p_room: id, p_version: r.version, p_seat: 1, p_type: 'pass' }, 'not a bot', 'service_role');
  await expectErr('봇 행동 종류', null, 'df_bot_act', { p_room: id, p_version: r.version, p_seat: 2, p_type: 'jump' }, 'bad action', 'service_role');
  ok('봇 자리: 방장만 대기실에서 넣고 뺌, 닉네임과 빈 자리, 가득 참, 봇 손패는 아무도 못 봄, 서비스 RPC 검사');
}

// 8-2. 사람과 봇이 섞인 세션: 봇 차례는 df_bot_view, TS AI, df_bot_act 로 두며 매 행동 TS 엔진과 대조
async function playBotSession(cfg: (typeof CONFIGS)[number], layout: (Difficulty | null)[], rand: () => number, rounds: number) {
  await freshDb();
  const config = makeConfig(cfg.mode, cfg.options);
  const n = layout.length;
  const users: (string | null)[] = layout.map((l) => (l ? null : uid()));
  const host = users[0]!;
  const c = await rpc<Entered>(host, 'df_create_room', { p_nickname: '방장', p_mode: cfg.mode, p_options: JSON.stringify(cfg.options), p_rounds: rounds });
  const id = c.room_id;
  for (let i = 1; i < n; i++) {
    if (layout[i]) await rpc(host, 'df_add_bot', { p_room: id, p_level: layout[i] });
    else await rpc(users[i], 'df_join_room', { p_code: c.code, p_nickname: `참가${i}` });
  }
  const isBot = (seat: number) => layout[seat] !== null;
  let prev: number[] | null = null;
  for (let roundNo = 1; roundNo <= rounds; roundNo++) {
    const deck = shuffle(newDeck(), rand);
    const first = Math.floor(rand() * n);
    await su('select public.df__deal($1, $2::smallint[], $3)', [id, arr(deck), first]);
    let s = startRound({ config, n, roundNo, deck, firstSeat: first, prevPlaces: prev });
    const tag = `봇 ${cfg.name} ${layout.map((l) => l ?? '사람').join(',')} ${roundNo}판`;
    for (let step = 1; s.phase !== 'done'; step++) {
      const ctx = `${tag} ${step}번째`;
      if (step > 800) return fail(`${ctx}: 판이 끝나지 않음`);
      if (rand() < 0.03) {
        await su(`update public.df_rooms set deadline = now() - interval '1 second' where id = $1`, [id]);
        if (!(await rpc<boolean>(host, 'df_timeout', { p_room: id }))) fail(`${ctx}: 마감 뒤 df_timeout 이 처리하지 않음`);
        for (const a of autoActions(s)) s = applyAction(s, a).state;
        await compare(`${ctx} 시간 초과`, id, s);
        bump('봇방 시간 초과');
        continue;
      }
      const pendingHuman = s.phase === 'exchange' ? s.exchanges.filter((e) => e.returned === null && !isBot(e.rich)) : [];
      const pendingBot = s.phase === 'exchange' ? s.exchanges.some((e) => e.returned === null && isBot(e.rich)) : isBot(s.turn);
      if (pendingBot && (pendingHuman.length === 0 || rand() < 0.5)) {
        const r = await roomRow(id);
        const v = await svc<BotView | null>('df_bot_view', { p_room: id });
        if (!v) return fail(`${ctx}: 봇 차례인데 df_bot_view 가 null`);
        const want = botViewFromRound(s, v.seat, layout[v.seat]!, r.version);
        if (!same(v, want)) return fail(`${ctx}: df_bot_view 서버 ${canon(v)} / 로컬 ${canon(want)}`);
        const m = botMove(v, Math.floor(rand() * 1e9));
        const args = {
          p_room: id,
          p_version: v.version,
          p_seat: v.seat,
          p_type: m.type,
          p_cards: m.type === 'pass' ? null : arr(m.cards),
          p_kind: m.type === 'play' ? m.kind : null,
          p_low: m.type === 'play' ? m.low : null,
        };
        // 늦게 온 중복 호출은 반영하지 않음
        if (rand() < 0.1) {
          if ((await svc<boolean>('df_bot_act', { ...args, p_version: v.version - 1 })) !== false) fail(`${ctx}: 늦은 version 이 반영됨`);
          bump('봇 늦은 호출');
        }
        if ((await svc<boolean>('df_bot_act', args)) !== true) return fail(`${ctx}: df_bot_act 가 false`);
        const res = applyAction(s, moveToAction(m, v.seat, s));
        s = res.state;
        await compareEvents(`${ctx} 봇`, id, res.events);
        await compare(`${ctx} 봇`, id, s);
        bump(`봇 ${m.type}`);
        continue;
      }
      if (rand() < 0.1 && !pendingBot && (await svc('df_bot_view', { p_room: id })) !== null) fail(`${ctx}: 사람 차례인데 df_bot_view 가 있음`);
      if (s.phase === 'exchange') {
        const e = pendingHuman[Math.floor(rand() * pendingHuman.length)];
        const pick = shuffle(s.hands[e.rich], rand).slice(0, e.count);
        await rpc(users[e.rich], 'df_exchange', { p_room: id, p_cards: arr(pick) });
        s = applyExchange(s, e.rich, pick);
        await compare(`${ctx} 교환`, id, s);
        continue;
      }
      const seat = s.turn;
      const plays = legalPlays(s.hands[seat], s, config);
      if (s.floor && (plays.length === 0 || rand() < 0.3)) {
        await rpc(users[seat], 'df_pass', { p_room: id });
        s = applyPass(s, seat).state;
      } else {
        const p = plays[Math.floor(rand() * plays.length)];
        await rpc(users[seat], 'df_play', { p_room: id, p_cards: arr(p.cards), p_kind: p.kind, p_low: p.kind === 'stair' ? p.rank : null });
        s = applyPlay(s, seat, p).state;
      }
      await compare(ctx, id, s);
    }
    const r = await roomRow(id);
    if (r.status !== (roundNo >= rounds ? 'finished' : 'round_end')) fail(`${tag}: 판 끝 상태 ${r.status}`);
    if ((await svc('df_bot_view', { p_room: id })) !== null) fail(`${tag}: 판 끝인데 df_bot_view 가 있음`);
    prev = s.places as number[];
  }
}

{
  const rand = mulberry32(SEED + 7);
  const layouts: (Difficulty | null)[][] = [
    [null, 'easy', 'normal'],
    [null, 'hard', null, 'normal', 'easy'],
    [null, 'normal', 'normal', 'easy', null, 'hard'],
  ];
  for (let g = 0; g < (DEEP ? 3 : 1); g++) {
    for (const [i, layout] of layouts.entries()) await playBotSession(CONFIGS[(i + g) % CONFIGS.length], layout, rand, 3);
  }
  console.log('  ' + ['봇 play', '봇 pass', '봇 exchange', '봇 늦은 호출', '봇방 시간 초과'].map((k) => `${k} ${stats[k] ?? 0}`).join(', '));
  for (const k of ['봇 play', '봇 pass', '봇 exchange', '봇 늦은 호출']) if (!stats[k]) fail(`봇 세션에서 '${k}' 가 한 번도 나오지 않음`);
  ok(`사람과 봇이 섞인 세션: df_bot_view = 로컬 view, df_bot_act 매 행동 대조 (${layouts.length * (DEEP ? 3 : 1)}세션)`);
}

// 8-3. 나가기: 방장은 사람에게, 사람이 다 나가면 정리
{
  await freshDb();
  const [h, b] = [uid(), uid()];
  const room = await rpc<Entered>(h, 'df_create_room', { p_nickname: '방장' });
  const id = room.room_id;
  // 봇이 사람보다 먼저 들어와도 방장은 사람에게 감
  await rpc(h, 'df_add_bot', { p_room: id });
  await rpc(b, 'df_join_room', { p_code: room.code, p_nickname: 'b' });
  await rpc(h, 'df_add_bot', { p_room: id });
  await rpc(h, 'df_start_game', { p_room: id });
  await rpc(h, 'df_leave_room', { p_room: id });
  let r = await roomRow(id);
  const hostRows = (await seatRows(id)).filter((p) => p.is_host);
  if (r.host_id !== b || hostRows.length !== 1 || hostRows[0].user_id !== b) fail(`진행 중 방장 승계 ${r.host_id} ${canon(hostRows)}`);
  await rpc(b, 'df_leave_room', { p_room: id });
  r = await roomRow(id);
  if (r.status !== 'abandoned' || r.deadline !== null) fail(`사람이 다 나간 진행 중 방 ${r.status} ${r.deadline}`);

  // 대기실: 방장이 나가면 봇이 아니라 사람이 방장
  const [h2, c2] = [uid(), uid()];
  const room2 = await rpc<Entered>(h2, 'df_create_room', { p_nickname: '방장' });
  await rpc(h2, 'df_add_bot', { p_room: room2.room_id });
  await rpc(c2, 'df_join_room', { p_code: room2.code, p_nickname: 'c' });
  await rpc(h2, 'df_leave_room', { p_room: room2.room_id });
  if ((await roomRow(room2.room_id)).host_id !== c2) fail('대기실 방장 승계가 사람에게 가지 않음');
  // 대기실: 마지막 사람이 나가면 봇이 남아도 방을 지움
  await rpc(c2, 'df_leave_room', { p_room: room2.room_id });
  if ((await su('select 1 from public.df_rooms where id = $1', [room2.room_id])).length !== 0) fail('봇만 남은 대기실이 남음');
  if ((await su('select 1 from public.df_room_players where room_id = $1', [room2.room_id])).length !== 0) fail('봇 자리가 남음');
  ok('봇 방 나가기: 방장은 사람에게, 사람이 다 나가면 진행 중은 abandoned, 대기실은 삭제');
}

await db.close();
if (db !== template) await template.close();
console.log(`${failures === 0 ? '통과' : `실패 ${failures}건`} (${((Date.now() - t0) / 1000).toFixed(1)}초)`);
process.exit(failures === 0 ? 0 : 1);
