-- df_ 객체 정의 해시 (서버 적용본과 레포 마이그레이션 비교용, 읽기 전용)
-- 서버: Supabase SQL Editor 나 MCP execute_sql 로 실행. 로컬: npm run sql:defs (마이그레이션을 차례로 올린 PGlite 에서 같은 쿼리)
-- 함수 본문은 CR 을 빼고 비교함(대시보드에 붙여 넣으면 줄 끝이 CRLF 가 됨). NOT NULL 제약은 빼고 비교함(PGlite 18 은 pg_constraint 에 따로 둠)
with fns as (
  select p.proname::text || '(' || pg_get_function_identity_arguments(p.oid) || '):' || pg_get_function_result(p.oid) || ':'
    || p.prosecdef::text || ':' || p.provolatile::text || ':' || coalesce(array_to_string(p.proconfig, ';'), '-') || ':'
    || md5(replace(p.prosrc, E'\r', '')) as x
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and left(p.proname, 3) = 'df_'
), cols as (
  select c.relname::text || '.' || a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text || ':'
    || a.attidentity::text || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-') as x
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where n.nspname = 'public' and left(c.relname, 3) = 'df_' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
), cons as (
  select c.relname::text || ':' || co.conname::text || ':' || pg_get_constraintdef(co.oid) || ':' || co.condeferrable::text || ':' || co.condeferred::text as x
  from pg_constraint co join pg_class c on c.oid = co.conrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and left(c.relname, 3) = 'df_' and co.contype <> 'n'
), idx as (
  select indexname::text || ':' || indexdef as x from pg_indexes where schemaname = 'public' and left(tablename, 3) = 'df_'
), trg as (
  select t.tgname::text || ':' || pg_get_triggerdef(t.oid) as x
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and left(c.relname, 3) = 'df_' and not t.tgisinternal
), pols as (
  select tablename::text || ':' || policyname::text || ':' || cmd::text || ':' || permissive::text || ':' || array_to_string(roles, ',') || ':'
    || coalesce(qual, '-') || ':' || coalesce(with_check, '-') as x
  from pg_policies where schemaname = 'public' and left(tablename, 3) = 'df_'
), pub as (
  select tablename::text as x from pg_publication_tables where pubname = 'supabase_realtime' and left(tablename, 3) = 'df_'
)
select 'fns' k, count(*) n, md5(string_agg(x, '|' order by x)) h from fns
union all select 'cols', count(*), md5(string_agg(x, '|' order by x)) from cols
union all select 'cons', count(*), md5(string_agg(x, '|' order by x)) from cons
union all select 'idx', count(*), md5(string_agg(x, '|' order by x)) from idx
union all select 'trg', count(*), md5(string_agg(x, '|' order by x)) from trg
union all select 'pols', count(*), md5(string_agg(x, '|' order by x)) from pols
union all select 'pub', count(*), md5(string_agg(x, '|' order by x)) from pub;
