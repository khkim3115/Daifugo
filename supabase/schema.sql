-- ============================================================================
-- 대부호 온라인 백엔드 (Supabase / Postgres). 진실원본(누적본)
--
-- 적용 대상: 요트다이스, 십이장기, 나인 멘스 모리스와 공유하는 Supabase 프로젝트. 이 파일의 객체는 모두 df_ 접두사를
-- 쓰고 다른 게임 객체(rooms, room_players, leaderboard, feedback, room_status, nmm_*, tj_*)를 건드리지 않음.
--
-- ⚠️ 권한은 df_ 객체 이름을 하나씩 적어서만 바꿈. `on all ... in schema`, `alter default privileges`, `create extension`
--    같은 전역 문은 넣지 않음(다른 게임 권한이 통째로 바뀜). pgcrypto 는 이미 extensions 스키마에 있음.
--
-- 설계: 서버 권위. 섞기, 나누기, 판정을 모두 서버가 하고 클라이언트 직접 쓰기는 revoke 와 RLS 로 막음.
--       규칙은 src/core(cards.ts, play.ts, round.ts, session.ts)와 같아야 함. 고치면 `npm run test:sql -- --deep` 로 대조함.
-- 손패: df_hands 에 두고 본인 행만 select(RLS). Realtime 에 싣지 않음. 클라이언트는 방 행 version 이 바뀔 때 다시 읽음.
-- 카드 번호(동결 계약): id = rank * 4 + suit (0~51), 조커 52, 53. rank 0~12 = 3~2, 조커만인 패의 rank 는 13.
-- 배열은 SQL 이 1부터라 자리 s 의 값은 arr[s + 1].
-- ============================================================================

-- ── 스키마 ───────────────────────────────────────────────────────────────
-- 상태값은 enum 대신 text + CHECK (다른 게임 enum 과 얽히지 않게).
create table if not exists public.df_rooms (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,
  status          text not null default 'lobby'
                    check (status in ('lobby','exchange','playing','round_end','finished','abandoned')),
  host_id         uuid not null,

  -- 방 규칙(RULES.md 0절). 쉬운 규칙이면 추가 룰은 모두 끔(CHECK)
  rule_mode       text not null default 'easy' check (rule_mode in ('easy','daifugo')),
  opt_suit_lock   boolean not null default false,
  opt_jback       boolean not null default false,
  opt_spade3      boolean not null default false,
  opt_fall        boolean not null default false,
  opt_foul        boolean not null default false,
  rounds_total    smallint not null default 4 check (rounds_total between 3 and 6),
  turn_seconds    smallint not null default 20 check (turn_seconds between 10 and 60),

  -- 판 상태(src/core/round.ts RoundState 와 같은 뜻). 자리는 0부터
  round_no        smallint not null default 0,
  n_seats         smallint not null default 0,
  turn            smallint,
  floor_cards     smallint[],
  floor_kind      text check (floor_kind in ('single','group','stair')),
  floor_rank      smallint,
  floor_suits     smallint,
  floor_owner     smallint,
  passed          boolean[] not null default '{}',
  -- 이번 판 순위(자리별, 0 = 아직)
  places          smallint[] not null default '{}',
  top_next        smallint not null default 1,
  bottom_next     smallint not null default 0,
  revolution      boolean not null default false,
  jback           boolean not null default false,
  lock_suits      smallint,
  -- 지난 판 순위(자리별, 다시 매긴 값). 첫 판은 null
  prev_places     smallint[],
  -- 사람별 손패 장수(공개)
  hand_counts     smallint[] not null default '{}',
  -- 차례, 교환, 판 결과의 마감. 지나면 아무 회원이나 df_timeout 으로 처리
  deadline        timestamptz,
  -- 마지막 호출(트랜잭션)에서 일어난 사건. 화면 알림용
  last_events     jsonb not null default '[]'::jsonb,
  events_txid     bigint,
  event_seq       int not null default 0,

  -- 행이 바뀔 때마다 1씩 오름(트리거). 늦게 온 스냅샷을 버리는 기준
  version         int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint df_rooms_easy_no_options check (
    rule_mode = 'daifugo' or not (opt_suit_lock or opt_jback or opt_spade3 or opt_fall or opt_foul)),
  constraint df_rooms_floor check (
    (floor_cards is null and floor_kind is null and floor_rank is null and floor_suits is null and floor_owner is null)
    or (floor_cards is not null and floor_kind is not null and floor_rank is not null and floor_suits is not null
        and floor_owner is not null))
);
create index if not exists df_rooms_status_idx on public.df_rooms (status, updated_at);

create table if not exists public.df_room_players (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid not null references public.df_rooms(id) on delete cascade,
  user_id       uuid not null,
  -- 자리(0부터, 화면 순서 = 차례 순서). 판 도중에 나간 사람은 다음 판에 null 이 되고 남은 자리를 당김
  seat          smallint check (seat between 0 and 5),
  nickname      text not null check (char_length(nickname) between 1 and 16),
  is_host       boolean not null default false,
  left_at       timestamptz,
  score         int not null default 0,
  -- 판별 순위 기록
  history       smallint[] not null default '{}',
  joined_at     timestamptz not null default now(),
  -- 봇 난이도. null 이면 사람. 봇의 user_id 는 로그인 사용자가 아닌 무작위 uuid 라 손패 RLS(본인만)로 아무도 못 읽음
  bot_level     text,
  unique (room_id, user_id),
  constraint df_room_players_seat unique (room_id, seat) deferrable initially deferred,
  constraint df_room_players_bot_level check (bot_level in ('easy', 'normal', 'hard'))
);

-- 손패. 본인 행만 읽음(RLS). 카드 순서는 받은 순서(교환 동점 고르기에 씀)
create table if not exists public.df_hands (
  room_id   uuid not null references public.df_rooms(id) on delete cascade,
  user_id   uuid not null,
  seat      smallint not null check (seat between 0 and 5),
  cards     smallint[] not null default '{}',
  primary key (room_id, user_id)
);

-- 교환 기록. 주고받은 두 사람만 읽음(RLS)
create table if not exists public.df_exchanges (
  room_id    uuid not null references public.df_rooms(id) on delete cascade,
  round_no   smallint not null,
  idx        smallint not null,
  rich_seat  smallint not null,
  poor_seat  smallint not null,
  rich_id    uuid not null,
  poor_id    uuid not null,
  cnt        smallint not null check (cnt in (1, 2)),
  given      smallint[] not null,
  returned   smallint[],
  primary key (room_id, round_no, idx)
);

create or replace function public.df_touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end $$;

drop trigger if exists df_rooms_touch on public.df_rooms;
create trigger df_rooms_touch before update on public.df_rooms
  for each row execute function public.df_touch_updated_at();

-- ── 순수 규칙 (src/core/play.ts, round.ts 를 옮김) ───────────────────────

-- 4비트 무늬 집합의 개수
create or replace function public.df__bits(p int) returns int
language sql immutable set search_path = public as $$
  select (p & 1) + ((p >> 1) & 1) + ((p >> 2) & 1) + ((p >> 3) & 1);
$$;

-- 실제 카드 무늬 비트 집합(조커 뺌)
create or replace function public.df__suits(p_cards smallint[]) returns int
language sql immutable set search_path = public as $$
  select coalesce(bit_or(1 << (c % 4)::int), 0)::int from unnest(p_cards) c where c < 52;
$$;

-- 실제 카드 중 그 숫자가 있는지
create or replace function public.df__has_rank(p_cards smallint[], p_rank int) returns boolean
language sql immutable set search_path = public as $$
  select exists (select 1 from unnest(p_cards) c where c < 52 and c / 4 = p_rank);
$$;

-- 교환과 자동 처리의 세기(조커 13, 나머지 rank)
create or replace function public.df__xstr(c int) returns int
language sql immutable set search_path = public as $$
  select case when c >= 52 then 13 else c / 4 end;
$$;

-- play.ts interpretPlays: 그 모양으로 읽을 수 있는 rank 목록(계단은 조커 위치에 따라 여러 개)
create or replace function public.df__interpret(p_cards smallint[], p_kind text, p_stairs boolean) returns int[]
language plpgsql immutable set search_path = public as $$
declare
  n int := coalesce(cardinality(p_cards), 0);
  reals int[];
  nr int;
  lo int;
  hi int;
  low int;
  out int[] := '{}';
begin
  if n = 0 or coalesce(array_ndims(p_cards), 0) <> 1 then return out; end if;
  if exists (select 1 from unnest(p_cards) c where c is null or c < 0 or c > 53) then return out; end if;
  if (select count(distinct c) from unnest(p_cards) c) <> n then return out; end if;
  reals := array(select c::int from unnest(p_cards) c where c < 52);
  nr := coalesce(cardinality(reals), 0);
  if p_kind = 'single' then
    if n = 1 then return array[public.df__xstr(p_cards[array_lower(p_cards, 1)])]; end if;
    return out;
  elsif p_kind = 'group' then
    if n < 2 then return out; end if;
    if nr = 0 then return array[13]; end if;
    if (select count(distinct c / 4) from unnest(reals) c) <> 1 then return out; end if;
    return array[reals[1] / 4];
  elsif p_kind = 'stair' then
    if not p_stairs or n < 3 or nr = 0 then return out; end if;
    if (select count(distinct c % 4) from unnest(reals) c) <> 1 then return out; end if;
    if (select count(distinct c / 4) from unnest(reals) c) <> nr then return out; end if;
    select min(c / 4), max(c / 4) into lo, hi from unnest(reals) c;
    if hi - lo + 1 > n then return out; end if;
    for low in greatest(0, hi - n + 1) .. least(lo, 13 - n) loop
      out := out || low;
    end loop;
    return out;
  end if;
  return out;
end $$;

-- play.ts canBeat: 지금 바닥(r)에 낼 수 있는지. p_cards 는 오름차순
create or replace function public.df__can_beat(r public.df_rooms, p_kind text, p_cards smallint[], p_rank int, p_suits int)
returns boolean language plpgsql immutable set search_path = public as $$
begin
  if r.floor_cards is null then return true; end if;
  if p_kind <> r.floor_kind or cardinality(p_cards) <> cardinality(r.floor_cards) then return false; end if;
  -- 조커만인 바닥은 스페이드 3 반격만. 반격은 무늬 묶기와 상관없음
  if r.floor_rank = 13 then
    return r.opt_spade3 and r.floor_kind = 'single' and p_kind = 'single' and p_cards[1] = 3;
  end if;
  if r.lock_suits is not null
     and public.df__bits(r.lock_suits | p_suits) > (case when p_kind = 'group' then cardinality(p_cards) else 1 end) then
    return false;
  end if;
  if p_rank = 13 then return true; end if;
  if r.revolution <> r.jback then return p_rank < r.floor_rank; end if;
  return p_rank > r.floor_rank;
end $$;

-- play.ts lockAfter: 이 패를 낸 뒤의 무늬 묶기(없으면 null)
create or replace function public.df__lock_after(r public.df_rooms, p_kind text, p_size int, p_suits int)
returns int language plpgsql immutable set search_path = public as $$
declare u int;
begin
  if not r.opt_suit_lock or r.floor_cards is null then return null; end if;
  if r.lock_suits is not null then return r.lock_suits | p_suits; end if;
  u := r.floor_suits | p_suits;
  if public.df__bits(u) <= (case when p_kind = 'group' then p_size else 1 end) then return u; end if;
  return null;
end $$;

-- 손패에서 카드를 빼고 남은 순서는 그대로
create or replace function public.df__remove(p_hand smallint[], p_cards smallint[]) returns smallint[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(c order by i), '{}')
  from unnest(p_hand) with ordinality u(c, i) where not (c = any(p_cards));
$$;

-- round.ts strongestCards: 가장 센 카드 cnt 장(센 순서), 같으면 손패 앞쪽
create or replace function public.df__strongest(p_hand smallint[], p_cnt int) returns smallint[]
language plpgsql immutable set search_path = public as $$
declare rest smallint[] := p_hand; out smallint[] := '{}'; best int; i int; k int;
begin
  for k in 1..p_cnt loop
    exit when coalesce(cardinality(rest), 0) = 0;
    best := 1;
    for i in 2..cardinality(rest) loop
      if public.df__xstr(rest[i]) > public.df__xstr(rest[best]) then best := i; end if;
    end loop;
    out := out || rest[best];
    rest := rest[1:best - 1] || rest[best + 1:];
  end loop;
  return out;
end $$;

-- round.ts weakestCards: 가장 약한 카드 cnt 장(오름차순), 같으면 손패 앞쪽
create or replace function public.df__weakest(p_hand smallint[], p_cnt int) returns smallint[]
language plpgsql immutable set search_path = public as $$
declare rest smallint[] := p_hand; out smallint[] := '{}'; best int; i int; k int;
begin
  for k in 1..p_cnt loop
    exit when coalesce(cardinality(rest), 0) = 0;
    best := 1;
    for i in 2..cardinality(rest) loop
      if public.df__xstr(rest[i]) < public.df__xstr(rest[best]) then best := i; end if;
    end loop;
    out := out || rest[best];
    rest := rest[1:best - 1] || rest[best + 1:];
  end loop;
  return array(select c from unnest(out) c order by c);
end $$;

-- round.ts weakestSingle: 가장 약한 낱장(지금 세기, 조커는 마지막), 같으면 손패 앞쪽
create or replace function public.df__weakest_single(p_hand smallint[], p_reversed boolean) returns smallint
language plpgsql immutable set search_path = public as $$
declare best smallint := p_hand[1]; c smallint; kc int; kb int;
begin
  foreach c in array p_hand loop
    kc := case when c >= 52 then 100 when p_reversed then 12 - c / 4 else c / 4 end;
    kb := case when best >= 52 then 100 when p_reversed then 12 - best / 4 else best / 4 end;
    if kc < kb then best := c; end if;
  end loop;
  return best;
end $$;

-- from 다음 자리부터 남은 사람 중 패스하지 않은 첫 자리
create or replace function public.df__next_eligible(p_places smallint[], p_passed boolean[], p_from int) returns int
language plpgsql immutable set search_path = public as $$
declare n int := cardinality(p_places); k int; i int;
begin
  for k in 1..n loop
    i := (p_from + k) % n;
    if p_places[i + 1] = 0 and not p_passed[i + 1] then return i; end if;
  end loop;
  return null;
end $$;

-- 바닥 정리 뒤 시작할 자리: 그 자리가 남았으면 그 자리, 나갔으면 다음 남은 자리
create or replace function public.df__leader_from(p_places smallint[], p_seat int) returns int
language plpgsql immutable set search_path = public as $$
declare n int := cardinality(p_places); k int; i int;
begin
  for k in 0..n - 1 loop
    i := (p_seat + k) % n;
    if p_places[i + 1] = 0 then return i; end if;
  end loop;
  return null;
end $$;

-- 바닥 패를 낸 사람을 뺀 남은 사람 모두가 패스했는지
create or replace function public.df__all_others_passed(p_places smallint[], p_passed boolean[], p_owner int) returns boolean
language plpgsql immutable set search_path = public as $$
declare i int;
begin
  for i in 0..cardinality(p_places) - 1 loop
    if i is distinct from p_owner and p_places[i + 1] = 0 and not p_passed[i + 1] then return false; end if;
  end loop;
  return true;
end $$;

-- 이번 호출(트랜잭션)의 사건 목록에 이어 붙임
create or replace function public.df__events(r public.df_rooms, p_ev jsonb) returns jsonb
language sql volatile set search_path = public as $$
  select case when r.events_txid = txid_current() then r.last_events || p_ev else p_ev end;
$$;

-- ── 판 진행 (round.ts 를 옮김. 순서가 같아야 함) ────────────────────────

-- 새 섞은 덱(54장)
create or replace function public.df__new_deck() returns smallint[]
language sql volatile set search_path = public as $$
  select array_agg(i::smallint order by gen_random_uuid()) from generate_series(0, 53) i;
$$;

-- 판 결과를 점수에 더하고 다음 상태로(세션 끝이면 finished)
create or replace function public.df__finish_round(p_room uuid) returns void
language plpgsql set search_path = public as $$
declare r public.df_rooms;
begin
  select * into r from public.df_rooms where id = p_room for update;
  update public.df_room_players p
    set score = p.score + (r.n_seats - r.places[p.seat + 1]), history = p.history || r.places[p.seat + 1]
    where p.room_id = p_room and p.seat is not null;
  if r.round_no >= r.rounds_total then
    update public.df_rooms set status = 'finished', deadline = null where id = p_room;
  else
    update public.df_rooms set status = 'round_end', deadline = now() + interval '12 seconds' where id = p_room;
  end if;
end $$;

-- round.ts startRound: 나간 사람 자리를 당기고 계급표를 다시 매긴 뒤 덱을 나눔. 둘째 판부터 가장 센 카드를 자동으로 넘김
-- p_deck 은 섞인 덱, p_first 는 1장 더 받는 첫 자리(인원으로 나눈 나머지를 씀)
create or replace function public.df__deal(p_room uuid, p_deck smallint[], p_first int) returns void
language plpgsql set search_path = public as $$
declare
  r public.df_rooms;
  k int;
  first_seat int;
  prev smallint[];
  pairs int[][];
  pr int[];
  idx int := 0;
  poor_hand smallint[];
  given smallint[];
  ev jsonb;
  start_turn int;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;

  -- 나간 사람을 빼고 자리를 0부터 다시 매김(순서는 그대로)
  update public.df_room_players set seat = null
    where room_id = p_room and left_at is not null and seat is not null;
  with o as (
    select id, (row_number() over (order by seat) - 1)::smallint as ns
    from public.df_room_players where room_id = p_room and seat is not null)
  update public.df_room_players p set seat = o.ns from o where p.id = o.id and p.seat is distinct from o.ns;
  select count(*) into k from public.df_room_players where room_id = p_room and seat is not null;

  delete from public.df_exchanges where room_id = p_room;
  if k < 3 then
    delete from public.df_hands where room_id = p_room;
    update public.df_rooms set status = 'finished', turn = null, deadline = null,
      floor_cards = null, floor_kind = null, floor_rank = null, floor_suits = null, floor_owner = null,
      last_events = public.df__events(r, jsonb_build_array(jsonb_build_object('type', 'sessionEnd', 'reason', 'players'))),
      events_txid = txid_current(),
      event_seq = r.event_seq + (case when r.events_txid = txid_current() then 0 else 1 end)
      where id = p_room;
    return;
  end if;

  -- 지난 판 순위를 남은 사람끼리 다시 매김(session.ts rerankPlaces)
  if r.round_no >= 1 then
    prev := array(
      select t.rnk::smallint from (
        select seat, row_number() over (order by history[cardinality(history)]) as rnk
        from public.df_room_players where room_id = p_room and seat is not null) t
      order by t.seat);
  else
    prev := null;
  end if;

  first_seat := ((p_first % k) + k) % k;
  delete from public.df_hands where room_id = p_room;
  insert into public.df_hands(room_id, user_id, seat, cards)
    select p_room, p.user_id, p.seat,
      coalesce((select array_agg(d.c order by d.j) from unnest(p_deck) with ordinality d(c, j)
                where ((first_seat + d.j - 1) % k) = p.seat), '{}')
    from public.df_room_players p where p.room_id = p_room and p.seat is not null;

  ev := jsonb_build_array(jsonb_build_object('type', 'deal', 'round', r.round_no + 1));

  if prev is not null then
    -- 교환 짝(round.ts exchangePairs): 4명 이상은 1등과 꼴찌 2장, 2등과 끝에서 둘째 1장. 3명은 1등과 3등 1장
    if k = 3 then
      pairs := array[array[array_position(prev, 1::smallint) - 1, array_position(prev, 3::smallint) - 1, 1]];
    else
      pairs := array[
        array[array_position(prev, 1::smallint) - 1, array_position(prev, k::smallint) - 1, 2],
        array[array_position(prev, 2::smallint) - 1, array_position(prev, (k - 1)::smallint) - 1, 1]];
    end if;
    foreach pr slice 1 in array pairs loop
      select cards into poor_hand from public.df_hands where room_id = p_room and seat = pr[2];
      given := public.df__strongest(poor_hand, pr[3]);
      update public.df_hands set cards = public.df__remove(cards, given) where room_id = p_room and seat = pr[2];
      update public.df_hands set cards = cards || given where room_id = p_room and seat = pr[1];
      insert into public.df_exchanges(room_id, round_no, idx, rich_seat, poor_seat, rich_id, poor_id, cnt, given, returned)
        values (p_room, r.round_no + 1, idx, pr[1], pr[2],
          (select user_id from public.df_room_players where room_id = p_room and seat = pr[1]),
          (select user_id from public.df_room_players where room_id = p_room and seat = pr[2]),
          pr[3], given, null);
      idx := idx + 1;
    end loop;
    start_turn := null;
  else
    -- 첫 판은 ♦3(1번 카드)을 가진 사람이 시작
    select seat into start_turn from public.df_hands where room_id = p_room and 1 = any(cards);
    start_turn := coalesce(start_turn, 0);
  end if;

  update public.df_rooms set
    status = case when prev is not null then 'exchange' else 'playing' end,
    round_no = r.round_no + 1,
    n_seats = k,
    turn = start_turn,
    floor_cards = null, floor_kind = null, floor_rank = null, floor_suits = null, floor_owner = null,
    passed = array_fill(false, array[k]),
    places = array_fill(0::smallint, array[k]),
    top_next = 1,
    bottom_next = k,
    revolution = false,
    jback = false,
    lock_suits = null,
    prev_places = prev,
    hand_counts = array(select coalesce(cardinality(h.cards), 0)::smallint from public.df_hands h
                        where h.room_id = p_room order by h.seat),
    deadline = now() + (case when prev is not null then interval '30 seconds'
                             else make_interval(secs => r.turn_seconds) end),
    last_events = public.df__events(r, ev),
    events_txid = txid_current(),
    event_seq = r.event_seq + (case when r.events_txid = txid_current() then 0 else 1 end)
  where id = p_room;
end $$;

-- round.ts applyExchange: 부자가 돌려줄 카드를 냄. 모두 돌려주면 대빈민부터 시작
create or replace function public.df__exchange(p_room uuid, p_seat int, p_cards smallint[]) returns void
language plpgsql set search_path = public as $$
declare
  r public.df_rooms;
  e public.df_exchanges;
  hand smallint[];
  back smallint[];
  done boolean;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;
  if r.status <> 'exchange' then raise exception 'bad phase'; end if;
  select * into e from public.df_exchanges
    where room_id = p_room and round_no = r.round_no and rich_seat = p_seat and returned is null
    order by idx limit 1;
  if not found then raise exception 'bad exchange'; end if;
  select cards into hand from public.df_hands where room_id = p_room and seat = p_seat;
  if p_cards is null or coalesce(array_ndims(p_cards), 0) <> 1 or cardinality(p_cards) <> e.cnt
     or (select count(distinct c) from unnest(p_cards) c) <> e.cnt
     or exists (select 1 from unnest(p_cards) c where c is null or not (c = any(hand))) then
    raise exception 'bad exchange';
  end if;
  back := array(select c from unnest(p_cards) c order by c);
  update public.df_hands set cards = public.df__remove(cards, back) where room_id = p_room and seat = p_seat;
  update public.df_hands set cards = cards || back where room_id = p_room and seat = e.poor_seat;
  update public.df_exchanges set returned = back where room_id = p_room and round_no = e.round_no and idx = e.idx;
  done := not exists (select 1 from public.df_exchanges where room_id = p_room and round_no = r.round_no and returned is null);
  update public.df_rooms set
    status = case when done then 'playing' else 'exchange' end,
    turn = case when done then (array_position(r.prev_places, r.n_seats) - 1)::smallint else null end,
    deadline = case when done then now() + make_interval(secs => r.turn_seconds) else r.deadline end,
    hand_counts = array(select coalesce(cardinality(h.cards), 0)::smallint from public.df_hands h
                        where h.room_id = p_room order by h.seat),
    last_events = public.df__events(r, jsonb_build_array(jsonb_build_object('type', 'exchange', 'seat', p_seat))),
    events_txid = txid_current(),
    event_seq = r.event_seq + (case when r.events_txid = txid_current() then 0 else 1 end)
  where id = p_room;
end $$;

-- round.ts applyPlay (+ play.ts resolvePlay): 패를 냄. p_low 는 계단 조커 위치가 여러 가지일 때 고른 가장 낮은 칸
create or replace function public.df__play(p_room uuid, p_seat int, p_cards smallint[], p_kind text, p_low int)
returns void language plpgsql set search_path = public as $$
declare
  r public.df_rooms;
  daifugo boolean;
  hand smallint[];
  cards smallint[];
  cand int[];
  c int;
  rk int;
  sz int;
  suits int;
  rev boolean;
  rev_before boolean;
  spade3 boolean;
  eight boolean;
  clears boolean;
  new_lock int;
  ev jsonb := '[]'::jsonb;
  v_places smallint[];
  v_passed boolean[];
  v_counts smallint[];
  v_top int;
  v_bottom int;
  v_rev boolean;
  v_jback boolean;
  v_lock int;
  v_turn int;
  v_status text := 'playing';
  v_floor_cards smallint[];
  v_floor_kind text;
  v_floor_rank int;
  v_floor_suits int;
  v_floor_owner int;
  foul boolean;
  place int;
  top_seat int;
  fall_place int;
  leader int;
  ended boolean := false;
  i int;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;
  if r.status <> 'playing' then raise exception 'bad phase'; end if;
  if r.turn is distinct from p_seat then raise exception 'not your turn'; end if;
  daifugo := r.rule_mode = 'daifugo';
  select h.cards into hand from public.df_hands h where h.room_id = p_room and h.seat = p_seat;
  if p_cards is null or coalesce(cardinality(p_cards), 0) = 0 or coalesce(array_ndims(p_cards), 0) <> 1
     or exists (select 1 from unnest(p_cards) x where x is null or not (x = any(hand))) then
    raise exception 'not in hand';
  end if;
  cards := array(select x from unnest(p_cards) x order by x);
  sz := cardinality(cards);
  suits := public.df__suits(cards);
  rev := r.revolution <> r.jback;
  cand := public.df__interpret(cards, p_kind, daifugo);
  rk := null;
  foreach c in array cand loop
    if public.df__can_beat(r, p_kind, cards, c, suits) then
      if p_kind = 'stair' and p_low is not null then
        if c = p_low then rk := c; end if;
      elsif rk is null or (rev and c < rk) or (not rev and c > rk) then
        rk := c;
      end if;
    end if;
  end loop;
  if rk is null then raise exception 'illegal play'; end if;

  v_places := r.places;
  v_passed := r.passed;
  v_counts := r.hand_counts;
  v_top := r.top_next;
  v_bottom := r.bottom_next;
  v_rev := r.revolution;
  v_jback := r.jback;
  v_lock := r.lock_suits;
  rev_before := r.revolution;
  spade3 := r.opt_spade3 and r.floor_cards is not null and r.floor_kind = 'single' and r.floor_rank = 13
            and p_kind = 'single' and cards[1] = 3;
  eight := daifugo and public.df__has_rank(cards, 5);
  clears := spade3 or eight;

  ev := ev || jsonb_build_object('type', 'play', 'seat', p_seat, 'kind', p_kind, 'cards', to_jsonb(cards), 'rank', rk);
  hand := public.df__remove(hand, cards);
  update public.df_hands set cards = hand where room_id = p_room and seat = p_seat;
  v_counts[p_seat + 1] := cardinality(hand);

  if not clears then
    new_lock := public.df__lock_after(r, p_kind, sz, suits);
    if new_lock is not null and r.lock_suits is null then
      ev := ev || jsonb_build_object('type', 'lock', 'suits', new_lock);
    end if;
    v_lock := new_lock;
  end if;
  if daifugo and p_kind = 'group' and sz >= 4 then
    v_rev := not v_rev;
    ev := ev || jsonb_build_object('type', 'revolution', 'on', v_rev);
  end if;
  if not clears and r.opt_jback and not v_jback and public.df__has_rank(cards, 8) then
    v_jback := true;
    ev := ev || jsonb_build_object('type', 'jBack');
  end if;
  v_floor_cards := cards;
  v_floor_kind := p_kind;
  v_floor_rank := rk;
  v_floor_suits := suits;
  v_floor_owner := p_seat;
  if not daifugo then v_passed := array_fill(false, array[r.n_seats]); end if;
  v_turn := r.turn;

  if cardinality(hand) = 0 then
    foul := r.opt_foul and (exists (select 1 from unnest(cards) x where x >= 52)
                            or public.df__has_rank(cards, case when rev_before then 0 else 12 end)
                            or (daifugo and public.df__has_rank(cards, 5)));
    if foul then
      place := v_bottom; v_bottom := v_bottom - 1;
    else
      place := v_top; v_top := v_top + 1;
    end if;
    v_places[p_seat + 1] := place;
    ev := ev || jsonb_build_object('type', 'out', 'seat', p_seat, 'place', place, 'foul', foul);
    if place = 1 and r.opt_fall and r.prev_places is not null then
      top_seat := array_position(r.prev_places, 1::smallint) - 1;
      if top_seat is not null and top_seat <> p_seat and v_places[top_seat + 1] = 0 then
        fall_place := v_bottom; v_bottom := v_bottom - 1;
        v_places[top_seat + 1] := fall_place;
        update public.df_hands set cards = '{}' where room_id = p_room and seat = top_seat;
        v_counts[top_seat + 1] := 0;
        ev := ev || jsonb_build_object('type', 'fall', 'seat', top_seat, 'place', fall_place);
      end if;
    end if;
    -- 남은 사람이 1명 이하면 판 끝(round.ts maybeEndRound)
    if (select count(*) from unnest(v_places) x where x = 0) <= 1 then
      for i in 1..r.n_seats loop
        if v_places[i] = 0 then v_places[i] := v_top; v_top := v_top + 1; end if;
      end loop;
      v_status := 'round_end';
      v_turn := null;
      v_floor_cards := null; v_floor_kind := null; v_floor_rank := null; v_floor_suits := null; v_floor_owner := null;
      v_lock := null;
      v_jback := false;
      ev := ev || jsonb_build_object('type', 'roundEnd', 'places', to_jsonb(v_places));
      ended := true;
    end if;
  end if;

  if not ended then
    if clears or public.df__all_others_passed(v_places, v_passed, p_seat) then
      leader := public.df__leader_from(v_places, p_seat);
      v_floor_cards := null; v_floor_kind := null; v_floor_rank := null; v_floor_suits := null; v_floor_owner := null;
      v_lock := null;
      v_jback := false;
      v_passed := array_fill(false, array[r.n_seats]);
      v_turn := leader;
      ev := ev || jsonb_build_object('type', 'clear', 'leader', leader,
                                     'reason', case when spade3 then 'spade3' when eight then 'eight' else 'pass' end);
    else
      v_turn := public.df__next_eligible(v_places, v_passed, p_seat);
    end if;
  end if;

  update public.df_rooms set
    status = v_status,
    turn = v_turn,
    floor_cards = v_floor_cards, floor_kind = v_floor_kind, floor_rank = v_floor_rank,
    floor_suits = v_floor_suits, floor_owner = v_floor_owner,
    passed = v_passed,
    places = v_places,
    top_next = v_top,
    bottom_next = v_bottom,
    revolution = v_rev,
    jback = v_jback,
    lock_suits = v_lock,
    hand_counts = v_counts,
    deadline = case when ended then null else now() + make_interval(secs => r.turn_seconds) end,
    last_events = public.df__events(r, ev),
    events_txid = txid_current(),
    event_seq = r.event_seq + (case when r.events_txid = txid_current() then 0 else 1 end)
  where id = p_room;
  if ended then perform public.df__finish_round(p_room); end if;
end $$;

-- round.ts applyPass: 패스. 빈 바닥에서 시작하는 사람은 못 함
create or replace function public.df__pass(p_room uuid, p_seat int) returns void
language plpgsql set search_path = public as $$
declare
  r public.df_rooms;
  v_passed boolean[];
  v_turn int;
  leader int;
  ev jsonb;
  cleared boolean;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;
  if r.status <> 'playing' then raise exception 'bad phase'; end if;
  if r.turn is distinct from p_seat then raise exception 'not your turn'; end if;
  if r.floor_cards is null then raise exception 'cannot pass'; end if;
  v_passed := r.passed;
  v_passed[p_seat + 1] := true;
  ev := jsonb_build_array(jsonb_build_object('type', 'pass', 'seat', p_seat));
  cleared := public.df__all_others_passed(r.places, v_passed, r.floor_owner);
  if cleared then
    leader := public.df__leader_from(r.places, r.floor_owner);
    ev := ev || jsonb_build_object('type', 'clear', 'leader', leader, 'reason', 'pass');
    update public.df_rooms set
      turn = leader,
      floor_cards = null, floor_kind = null, floor_rank = null, floor_suits = null, floor_owner = null,
      lock_suits = null,
      jback = false,
      passed = array_fill(false, array[r.n_seats]),
      deadline = now() + make_interval(secs => r.turn_seconds),
      last_events = public.df__events(r, ev),
      events_txid = txid_current(),
      event_seq = r.event_seq + (case when r.events_txid = txid_current() then 0 else 1 end)
    where id = p_room;
  else
    v_turn := public.df__next_eligible(r.places, v_passed, p_seat);
    update public.df_rooms set
      turn = v_turn,
      passed = v_passed,
      deadline = now() + make_interval(secs => r.turn_seconds),
      last_events = public.df__events(r, ev),
      events_txid = txid_current(),
      event_seq = r.event_seq + (case when r.events_txid = txid_current() then 0 else 1 end)
    where id = p_room;
  end if;
end $$;

-- round.ts autoActions: 마감이 지난 행동을 대신함. 교환은 아직 안 돌려준 부자마다 가장 약한 카드,
-- 차례는 바닥이 있으면 패스, 비었으면 가장 약한 낱장. 판 결과 단계면 다음 판을 나눔
create or replace function public.df__auto(p_room uuid) returns void
language plpgsql set search_path = public, extensions as $$
declare
  r public.df_rooms;
  e public.df_exchanges;
  hand smallint[];
begin
  select * into r from public.df_rooms where id = p_room for update;
  if r.status = 'exchange' then
    for e in select * from public.df_exchanges
             where room_id = p_room and round_no = r.round_no and returned is null order by idx loop
      select cards into hand from public.df_hands where room_id = p_room and seat = e.rich_seat;
      perform public.df__exchange(p_room, e.rich_seat, public.df__weakest(hand, e.cnt));
    end loop;
  elsif r.status = 'playing' then
    if r.floor_cards is null then
      select cards into hand from public.df_hands where room_id = p_room and seat = r.turn;
      perform public.df__play(p_room, r.turn, array[public.df__weakest_single(hand, r.revolution <> r.jback)], 'single', null);
    else
      perform public.df__pass(p_room, r.turn);
    end if;
  elsif r.status = 'round_end' then
    perform public.df__deal(p_room, public.df__new_deck(), get_byte(gen_random_bytes(1), 0));
  end if;
end $$;

-- 판 도중에 나간 사람의 차례와 교환은 바로 자동 처리(RULES.md 9절)
create or replace function public.df__settle(p_room uuid) returns void
language plpgsql set search_path = public as $$
declare
  r public.df_rooms;
  e public.df_exchanges;
  hand smallint[];
  guard int;
begin
  for guard in 1..500 loop
    select * into r from public.df_rooms where id = p_room;
    if r.status = 'playing' and exists (
         select 1 from public.df_room_players
         where room_id = p_room and seat = r.turn and left_at is not null) then
      perform public.df__auto(p_room);
      continue;
    elsif r.status = 'exchange' then
      select x.* into e from public.df_exchanges x
        join public.df_room_players p on p.room_id = x.room_id and p.seat = x.rich_seat
        where x.room_id = p_room and x.round_no = r.round_no and x.returned is null and p.left_at is not null
        order by x.idx limit 1;
      if found then
        select cards into hand from public.df_hands where room_id = p_room and seat = e.rich_seat;
        perform public.df__exchange(p_room, e.rich_seat, public.df__weakest(hand, e.cnt));
        continue;
      end if;
    end if;
    exit;
  end loop;
end $$;

-- ── 방, 코드, 회원 ───────────────────────────────────────────────────────

create or replace function public.df__generate_code() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; gen_code text; i int; attempts int := 0;
begin
  loop
    gen_code := '';
    for i in 1..6 loop
      gen_code := gen_code || substr(alphabet, (get_byte(gen_random_bytes(1), 0) % length(alphabet)) + 1, 1);
    end loop;
    if not exists (select 1 from public.df_rooms where code = gen_code) then return gen_code; end if;
    attempts := attempts + 1;
    if attempts > 20 then raise exception 'could not allocate room code'; end if;
  end loop;
end $$;

-- 대기실 활동(참가, 나가기)은 방 행을 건드려 version 을 올림(정리 기준 updated_at 도)
create or replace function public.df__touch(p_room uuid) returns void
language sql set search_path = public as $$
  update public.df_rooms set updated_at = now() where id = p_room;
$$;

-- 지금 회원(나가지 않음)의 자리. 아니면 예외
create or replace function public.df__my_seat(p_room uuid) returns int
language plpgsql stable set search_path = public as $$
declare s smallint;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select seat into s from public.df_room_players
    where room_id = p_room and user_id = auth.uid() and left_at is null and seat is not null;
  if not found then raise exception 'not a member'; end if;
  return s;
end $$;

-- 닉네임 다듬기(앞뒤 공백 제거, 비면 예외, 16자까지)
create or replace function public.df__nickname(p text) returns text
language plpgsql immutable set search_path = public as $$
declare name text := regexp_replace(coalesce(p, ''), '^\s+|\s+$', '', 'g');
begin
  if char_length(name) = 0 then raise exception 'nickname required'; end if;
  return left(name, 16);
end $$;

-- 방 규칙 검사 후 기록(방장, 대기실)
create or replace function public.df__set_rules(p_room uuid, p_mode text, p_options jsonb, p_rounds int, p_turn_seconds int)
returns void language plpgsql set search_path = public as $$
declare d boolean;
begin
  if p_mode is null or p_mode not in ('easy', 'daifugo') then raise exception 'bad rules'; end if;
  if p_rounds is null or p_rounds not between 3 and 6 then raise exception 'bad rules'; end if;
  if p_turn_seconds is null or p_turn_seconds not between 10 and 60 then raise exception 'bad rules'; end if;
  if p_options is not null and jsonb_typeof(p_options) <> 'object' then raise exception 'bad rules'; end if;
  d := p_mode = 'daifugo';
  update public.df_rooms set
    rule_mode = p_mode,
    opt_suit_lock = d and coalesce((p_options->>'suitLock')::boolean, false),
    opt_jback = d and coalesce((p_options->>'jBack')::boolean, false),
    opt_spade3 = d and coalesce((p_options->>'spade3')::boolean, false),
    opt_fall = d and coalesce((p_options->>'fall')::boolean, false),
    opt_foul = d and coalesce((p_options->>'foulFinish')::boolean, false),
    rounds_total = p_rounds,
    turn_seconds = p_turn_seconds
  where id = p_room;
end $$;

-- ── 채팅 (⑦) ─────────────────────────────────────────────────────────────
-- 보내기는 df_send_chat 하나(보낸 사람과 닉네임은 서버가 df_room_players 에서 채움), 읽기는 회원만(RLS select, Realtime INSERT).
-- 클라이언트 src/lib/chat.ts(CHAT_MAX_LEN)와 값을 맞춤
create table if not exists public.df_chat (
  id          bigint generated always as identity primary key,
  room_id     uuid not null references public.df_rooms(id) on delete cascade,
  user_id     uuid not null,
  nickname    text not null check (char_length(nickname) between 1 and 16),
  body        text not null check (char_length(body) between 1 and 200),
  created_at  timestamptz not null default now()
);
-- 최근 메시지 읽기와 방마다 200개 정리
create index if not exists df_chat_room_idx on public.df_chat (room_id, id);
-- 도배 제한이 세는 범위
create index if not exists df_chat_sender_idx on public.df_chat (room_id, user_id, created_at);

-- ── RLS ──────────────────────────────────────────────────────────────────
create or replace function public.df_is_member(p_room uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.df_room_players where room_id = p_room and user_id = auth.uid() and left_at is null
  );
$$;

alter table public.df_rooms enable row level security;
alter table public.df_room_players enable row level security;
alter table public.df_hands enable row level security;
alter table public.df_exchanges enable row level security;
alter table public.df_chat enable row level security;

drop policy if exists df_rooms_select_member on public.df_rooms;
create policy df_rooms_select_member on public.df_rooms
  for select to authenticated using (public.df_is_member(id));

drop policy if exists df_players_select_member on public.df_room_players;
create policy df_players_select_member on public.df_room_players
  for select to authenticated using (public.df_is_member(room_id));

-- 손패는 본인 것만
drop policy if exists df_hands_select_own on public.df_hands;
create policy df_hands_select_own on public.df_hands
  for select to authenticated using (user_id = auth.uid());

-- 교환 기록은 주고받은 두 사람만
drop policy if exists df_exchanges_select_party on public.df_exchanges;
create policy df_exchanges_select_party on public.df_exchanges
  for select to authenticated using (auth.uid() = rich_id or auth.uid() = poor_id);

-- 채팅은 지금 회원만
drop policy if exists df_chat_select_member on public.df_chat;
create policy df_chat_select_member on public.df_chat
  for select to authenticated using (public.df_is_member(room_id));

-- 이 프로젝트의 기본 ACL 은 새 테이블에 anon, authenticated 전 권한(TRUNCATE 포함)을 줌. 모두 회수하고 읽기(RLS)만 엶
revoke all on table public.df_rooms, public.df_room_players, public.df_hands, public.df_exchanges
  from public, anon, authenticated;
grant select on table public.df_rooms, public.df_room_players, public.df_hands, public.df_exchanges to authenticated;
revoke all on table public.df_chat from public, anon, authenticated;
revoke all on sequence public.df_chat_id_seq from public, anon, authenticated;
grant select on table public.df_chat to authenticated;

-- ── 정리 (pg_cron 이 없어 df_create_room 이 부름) ──────────────────────────
-- df_ 방만 지움. 한 번에 오래된 순으로 20방까지
create or replace function public.df__cleanup_rooms() returns void
language plpgsql set search_path = public as $$
begin
  delete from public.df_rooms where id in (
    select id from public.df_rooms where
         (status = 'lobby'     and updated_at < now() - interval '2 hours')
      or (status = 'finished'  and updated_at < now() - interval '24 hours')
      or (status = 'abandoned' and updated_at < now() - interval '1 hour')
      or (status in ('exchange','playing','round_end') and updated_at < now() - interval '6 hours')
    order by updated_at
    limit 20);
end $$;

-- ── RPC (쓰기 표면 전부) ─────────────────────────────────────────────────

create or replace function public.df_create_room(
  p_nickname text, p_mode text default 'easy', p_options jsonb default '{}'::jsonb,
  p_rounds int default 4, p_turn_seconds int default 20)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  name text;
  new_id uuid;
  new_code text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  name := public.df__nickname(p_nickname);
  -- 세션당 5분에 10개(공유 DB 라 방이 끝없이 쌓이지 않게)
  if (select count(*) from public.df_rooms
        where host_id = uid and created_at > now() - interval '5 minutes') >= 10 then
    raise exception 'too many rooms';
  end if;
  perform public.df__cleanup_rooms();
  new_code := public.df__generate_code();
  insert into public.df_rooms(code, status, host_id) values (new_code, 'lobby', uid) returning id into new_id;
  perform public.df__set_rules(new_id, p_mode, p_options, p_rounds, p_turn_seconds);
  insert into public.df_room_players(room_id, user_id, seat, nickname, is_host) values (new_id, uid, 0, name, true);
  return jsonb_build_object('room_id', new_id, 'code', new_code, 'seat', 0, 'server_now', now());
end $$;

create or replace function public.df_update_rules(
  p_room uuid, p_mode text, p_options jsonb, p_rounds int, p_turn_seconds int)
returns void language plpgsql security definer set search_path = public as $$
declare r public.df_rooms;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;
  if auth.uid() is null or r.host_id <> auth.uid() then raise exception 'only host'; end if;
  if r.status <> 'lobby' then raise exception 'not in lobby'; end if;
  perform public.df__set_rules(p_room, p_mode, p_options, p_rounds, p_turn_seconds);
end $$;

create or replace function public.df_join_room(p_code text, p_nickname text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  name text;
  r public.df_rooms;
  existing public.df_room_players;
  new_seat smallint;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  name := public.df__nickname(p_nickname);
  select * into r from public.df_rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'room not found'; end if;

  select * into existing from public.df_room_players where room_id = r.id and user_id = uid;
  if found then
    if existing.left_at is not null or existing.seat is null then raise exception 'room closed'; end if;
    -- 다시 붙기(새로고침, 잠깐 끊김): 자리를 그대로 둠
    if r.status = 'lobby' then
      update public.df_room_players set nickname = name where id = existing.id;
      perform public.df__touch(r.id);
    end if;
    return jsonb_build_object('room_id', r.id, 'code', r.code, 'seat', existing.seat, 'server_now', now());
  end if;

  if r.status <> 'lobby' then raise exception 'game already started'; end if;
  select min(s)::smallint into new_seat from generate_series(0, 5) s
    where s not in (select seat from public.df_room_players where room_id = r.id and seat is not null);
  if new_seat is null then raise exception 'room is full'; end if;
  insert into public.df_room_players(room_id, user_id, seat, nickname, is_host) values (r.id, uid, new_seat, name, false);
  perform public.df__touch(r.id);
  return jsonb_build_object('room_id', r.id, 'code', r.code, 'seat', new_seat, 'server_now', now());
end $$;

create or replace function public.df_start_game(p_room uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare r public.df_rooms; ncount int;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;
  if auth.uid() is null or r.host_id <> auth.uid() then raise exception 'only host'; end if;
  if r.status <> 'lobby' then raise exception 'not in lobby'; end if;
  select count(*) into ncount from public.df_room_players where room_id = p_room and seat is not null;
  if ncount < 3 then raise exception 'need 3 players'; end if;
  update public.df_room_players set score = 0, history = '{}' where room_id = p_room;
  update public.df_rooms set round_no = 0 where id = p_room;
  perform public.df__deal(p_room, public.df__new_deck(), get_byte(gen_random_bytes(1), 0));
  perform public.df__settle(p_room);
end $$;

create or replace function public.df_exchange(p_room uuid, p_cards smallint[])
returns void language plpgsql security definer set search_path = public as $$
declare s int := public.df__my_seat(p_room);
begin
  perform public.df__exchange(p_room, s, p_cards);
  perform public.df__settle(p_room);
end $$;

create or replace function public.df_play(p_room uuid, p_cards smallint[], p_kind text, p_low int default null)
returns void language plpgsql security definer set search_path = public as $$
declare s int := public.df__my_seat(p_room);
begin
  perform public.df__play(p_room, s, p_cards, p_kind, p_low);
  perform public.df__settle(p_room);
end $$;

create or replace function public.df_pass(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s int := public.df__my_seat(p_room);
begin
  perform public.df__pass(p_room, s);
  perform public.df__settle(p_room);
end $$;

-- 마감이 지났으면 자동 처리(아무 회원이나). 처리했으면 true
create or replace function public.df_timeout(p_room uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare r public.df_rooms;
begin
  perform public.df__my_seat(p_room);
  -- 먼저 잠가 동시에 부른 두 번째 호출이 새 마감을 보게 함
  select * into r from public.df_rooms where id = p_room for update;
  if r.deadline is null or now() < r.deadline then return false; end if;
  if r.status not in ('exchange', 'playing', 'round_end') then return false; end if;
  perform public.df__auto(p_room);
  perform public.df__settle(p_room);
  return true;
end $$;

-- ── 나가기: 사람만 셈 ────────────────────────────────────────────────────
-- 나가기. 대기실이면 자리를 지우고, 진행 중이면 판이 끝날 때까지 자동 처리 뒤 다음 판부터 빠짐.
-- 남은 사람(봇 제외)이 없으면 대기실은 방을 지우고 진행 중이면 abandoned. 방장은 사람에게만 넘어감
create or replace function public.df_leave_room(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  r public.df_rooms;
  me public.df_room_players;
  heir uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into r from public.df_rooms where id = p_room for update;
  if not found then return; end if;
  select * into me from public.df_room_players where room_id = p_room and user_id = uid;
  if not found or me.left_at is not null then return; end if;

  if r.status = 'lobby' then
    delete from public.df_room_players where id = me.id;
    -- 사람이 바뀌었으니 대기실 채팅을 지움. 읽기는 '지금 회원'만 보므로 남겨 두면 다음에 들어오는 사람이 떠난 사람의 대화를 읽음
    delete from public.df_chat where room_id = p_room;
  else
    update public.df_room_players set left_at = now() where id = me.id;
  end if;

  if not exists (
       select 1 from public.df_room_players where room_id = p_room and left_at is null and bot_level is null) then
    if r.status = 'lobby' then
      delete from public.df_rooms where id = p_room;
      return;
    end if;
    update public.df_rooms set status = case when status = 'finished' then status else 'abandoned' end,
      deadline = null where id = p_room;
    return;
  end if;

  if me.is_host then
    select user_id into heir from public.df_room_players
      where room_id = p_room and left_at is null and bot_level is null order by joined_at, seat limit 1;
    update public.df_room_players set is_host = (user_id = heir) where room_id = p_room;
    update public.df_rooms set host_id = heir where id = p_room;
  end if;
  update public.df_rooms set
    last_events = public.df__events(r, jsonb_build_array(jsonb_build_object('type', 'leave', 'seat', me.seat))),
    events_txid = txid_current(),
    event_seq = r.event_seq + (case when r.events_txid = txid_current() then 0 else 1 end)
  where id = p_room;
  perform public.df__settle(p_room);
end $$;

-- ── 채팅 도배 제한: 사용자별 advisory lock ───────────────────────────────
-- 채팅 보내기. 보낸 사람과 닉네임은 서버가 채움
create or replace function public.df_send_chat(p_room uuid, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  name text;
  msg text := regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g');
begin
  if uid is null then raise exception 'not authenticated'; end if;
  -- 방 행을 잠가 df_leave_room(for update)과 줄을 세움. 나가며 대기실 채팅을 지우는 사이에 남는 메시지가 없게
  perform 1 from public.df_rooms where id = p_room for key share;
  select nickname into name from public.df_room_players where room_id = p_room and user_id = uid and left_at is null;
  if name is null then raise exception 'not a member'; end if;
  if char_length(msg) = 0 then raise exception 'empty message'; end if;
  msg := left(msg, 200);
  -- 같은 방, 같은 사용자의 보내기를 줄 세운 뒤 셈(for key share 끼리는 서로 막지 않아 동시 요청이 제한을 넘던 것)
  perform pg_advisory_xact_lock(hashtext('df_chat'), hashtext(p_room::text || ':' || uid::text));
  -- 같은 방, 같은 사용자 10초에 10개(도배 방지)
  if (select count(*) from public.df_chat
        where room_id = p_room and user_id = uid and created_at > now() - interval '10 seconds') >= 10 then
    raise exception 'too many messages';
  end if;
  insert into public.df_chat(room_id, user_id, nickname, body) values (p_room, uid, name, msg);
  -- 방마다 최근 200개만 남김(방이 정리되면 cascade 로 모두 지워짐)
  delete from public.df_chat where room_id = p_room and id <= (
    select id from public.df_chat where room_id = p_room order by id desc offset 200 limit 1);
end $$;

-- ── 봇 자리 (⑥ 온라인 AI) ─────────────────────────────────────────────────
-- 방장이 대기실에서 넣고 뺌. 봇 차례는 Edge Function df-ai 가 df_bot_view 로 읽고 src/engine/ai.ts 로 골라 df_bot_act 로 둠

-- 봇 넣기(방장, 대기실). 빈자리 중 가장 낮은 자리, 닉네임은 봇 닉네임 중 빈 가장 작은 번호
create or replace function public.df_add_bot(p_room uuid, p_level text default 'normal')
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.df_rooms;
  new_seat smallint;
  k int;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;
  if auth.uid() is null or r.host_id <> auth.uid() then raise exception 'only host'; end if;
  if r.status <> 'lobby' then raise exception 'not in lobby'; end if;
  if p_level is null or p_level not in ('easy', 'normal', 'hard') then raise exception 'bad level'; end if;
  select min(s)::smallint into new_seat from generate_series(0, 5) s
    where s not in (select seat from public.df_room_players where room_id = p_room and seat is not null);
  if new_seat is null then raise exception 'room is full'; end if;
  select min(i) into k from generate_series(1, 6) i
    where 'AI ' || i not in (select nickname from public.df_room_players where room_id = p_room and bot_level is not null);
  insert into public.df_room_players(room_id, user_id, seat, nickname, is_host, bot_level)
    values (p_room, gen_random_uuid(), new_seat, 'AI ' || k, false, p_level);
  perform public.df__touch(p_room);
end $$;

-- 봇 빼기(방장, 대기실). 그 자리가 봇일 때만
create or replace function public.df_remove_bot(p_room uuid, p_seat int)
returns void language plpgsql security definer set search_path = public as $$
declare r public.df_rooms;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;
  if auth.uid() is null or r.host_id <> auth.uid() then raise exception 'only host'; end if;
  if r.status <> 'lobby' then raise exception 'not in lobby'; end if;
  delete from public.df_room_players where room_id = p_room and seat = p_seat and bot_level is not null;
  if not found then raise exception 'not a bot'; end if;
  perform public.df__touch(p_room);
end $$;

-- 봇이 지금 할 일(Edge Function df-ai 전용, service_role 만 실행). 없으면 null.
-- 차례가 봇이거나, 교환에서 아직 안 돌려준 봇 부자(idx 순 첫째). 모양은 src/engine/botTurn.ts BotView
create or replace function public.df_bot_view(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r public.df_rooms;
  s int;
  lvl text;
  cnt int;
  hand smallint[];
begin
  select * into r from public.df_rooms where id = p_room;
  if not found then return null; end if;
  if r.status = 'playing' then
    select p.seat, p.bot_level into s, lvl from public.df_room_players p
      where p.room_id = p_room and p.seat = r.turn and p.bot_level is not null;
    if not found then return null; end if;
    cnt := null;
  elsif r.status = 'exchange' then
    select x.rich_seat, p.bot_level, x.cnt into s, lvl, cnt from public.df_exchanges x
      join public.df_room_players p on p.room_id = x.room_id and p.seat = x.rich_seat
      where x.room_id = p_room and x.round_no = r.round_no and x.returned is null and p.bot_level is not null
      order by x.idx limit 1;
    if not found then return null; end if;
  else
    return null;
  end if;
  select h.cards into hand from public.df_hands h where h.room_id = p_room and h.seat = s;
  return jsonb_build_object(
    'version', r.version, 'status', r.status, 'seat', s, 'level', lvl, 'hand', to_jsonb(hand),
    -- 어느 손패에도 없는 카드(어려움의 손패 추정용)
    'gone', to_jsonb(array(
      select g from generate_series(0, 53) g
      where not exists (select 1 from public.df_hands h where h.room_id = p_room and g = any(h.cards))
      order by g)),
    'exchange_count', cnt,
    'rule_mode', r.rule_mode, 'opt_suit_lock', r.opt_suit_lock, 'opt_jback', r.opt_jback, 'opt_spade3', r.opt_spade3,
    'opt_fall', r.opt_fall, 'opt_foul', r.opt_foul,
    'round_no', r.round_no, 'n_seats', r.n_seats, 'turn', r.turn,
    'floor_cards', r.floor_cards, 'floor_kind', r.floor_kind, 'floor_rank', r.floor_rank, 'floor_suits', r.floor_suits,
    'floor_owner', r.floor_owner, 'passed', r.passed, 'places', r.places, 'top_next', r.top_next, 'bottom_next', r.bottom_next,
    'revolution', r.revolution, 'jback', r.jback, 'lock_suits', r.lock_suits, 'prev_places', r.prev_places,
    'hand_counts', r.hand_counts);
end $$;

-- 봇 행동(df-ai 전용, service_role 만 실행). df_bot_view 때의 version 이 그대로일 때만 반영하고 true.
-- 늦게 온 중복 호출(version 이 바뀜)은 false. 규칙 위반은 df__play 등의 오류 그대로
create or replace function public.df_bot_act(
  p_room uuid, p_version int, p_seat int, p_type text,
  p_cards smallint[] default null, p_kind text default null, p_low int default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare r public.df_rooms;
begin
  select * into r from public.df_rooms where id = p_room for update;
  if not found or r.version <> p_version then return false; end if;
  if not exists (
       select 1 from public.df_room_players where room_id = p_room and seat = p_seat and bot_level is not null) then
    raise exception 'not a bot';
  end if;
  if p_type = 'play' then
    perform public.df__play(p_room, p_seat, p_cards, p_kind, p_low);
  elsif p_type = 'pass' then
    perform public.df__pass(p_room, p_seat);
  elsif p_type = 'exchange' then
    perform public.df__exchange(p_room, p_seat, p_cards);
  else
    raise exception 'bad action';
  end if;
  perform public.df__settle(p_room);
  return true;
end $$;

-- ── 함수 권한 ─────────────────────────────────────────────────────────────
-- 함수는 만들 때 PUBLIC 과(이 프로젝트의 기본 ACL 로) anon, authenticated 에 EXECUTE 가 붙음.
-- df_ 함수를 하나씩 적어 셋 모두에서 회수한 뒤 필요한 것만 다시 엶(전역 문 금지).
revoke execute on function
  public.df_touch_updated_at(),
  public.df__bits(int),
  public.df__suits(smallint[]),
  public.df__has_rank(smallint[], int),
  public.df__xstr(int),
  public.df__interpret(smallint[], text, boolean),
  public.df__can_beat(public.df_rooms, text, smallint[], int, int),
  public.df__lock_after(public.df_rooms, text, int, int),
  public.df__remove(smallint[], smallint[]),
  public.df__strongest(smallint[], int),
  public.df__weakest(smallint[], int),
  public.df__weakest_single(smallint[], boolean),
  public.df__next_eligible(smallint[], boolean[], int),
  public.df__leader_from(smallint[], int),
  public.df__all_others_passed(smallint[], boolean[], int),
  public.df__events(public.df_rooms, jsonb),
  public.df__new_deck(),
  public.df__finish_round(uuid),
  public.df__deal(uuid, smallint[], int),
  public.df__exchange(uuid, int, smallint[]),
  public.df__play(uuid, int, smallint[], text, int),
  public.df__pass(uuid, int),
  public.df__auto(uuid),
  public.df__settle(uuid),
  public.df__generate_code(),
  public.df__touch(uuid),
  public.df__my_seat(uuid),
  public.df__nickname(text),
  public.df__set_rules(uuid, text, jsonb, int, int),
  public.df_is_member(uuid),
  public.df__cleanup_rooms(),
  public.df_create_room(text, text, jsonb, int, int),
  public.df_update_rules(uuid, text, jsonb, int, int),
  public.df_join_room(text, text),
  public.df_start_game(uuid),
  public.df_exchange(uuid, smallint[]),
  public.df_play(uuid, smallint[], text, int),
  public.df_pass(uuid),
  public.df_timeout(uuid),
  public.df_leave_room(uuid),
  public.df_send_chat(uuid, text),
  public.df_add_bot(uuid, text),
  public.df_remove_bot(uuid, int),
  public.df_bot_view(uuid),
  public.df_bot_act(uuid, int, int, text, smallint[], text, int)
from public, anon, authenticated;

-- 게임 RPC 는 로그인(익명 세션 포함, 익명 사용자도 authenticated 롤) 사용자만.
-- df_is_member 는 RLS select 정책과 Realtime 인가에서 불리므로 authenticated 가 실행할 수 있어야 함
grant execute on function
  public.df_is_member(uuid),
  public.df_create_room(text, text, jsonb, int, int),
  public.df_update_rules(uuid, text, jsonb, int, int),
  public.df_join_room(text, text),
  public.df_start_game(uuid),
  public.df_exchange(uuid, smallint[]),
  public.df_play(uuid, smallint[], text, int),
  public.df_pass(uuid),
  public.df_timeout(uuid),
  public.df_leave_room(uuid),
  public.df_send_chat(uuid, text),
  public.df_add_bot(uuid, text),
  public.df_remove_bot(uuid, int)
to authenticated;

-- 봇 손패를 읽고 봇으로 두는 두 함수는 df-ai(비밀 키, service_role)만
grant execute on function
  public.df_bot_view(uuid),
  public.df_bot_act(uuid, int, int, text, smallint[], text, int)
to service_role;

-- ── Realtime (Postgres Changes) ──────────────────────────────────────────
-- replica identity 는 기본값(PK)으로 둠. DELETE 사건에는 필터와 RLS 가 걸리지 않아 full 이면 지운 행 전체(닉네임,
-- 사용자 id, 방 코드)가 다른 방 구독자에게도 감. UPDATE, INSERT 의 새 행은 기본값이어도 다 실림.
-- df_hands, df_exchanges 는 싣지 않음(손패는 방 version 이 바뀔 때 다시 읽음). df_chat 은 INSERT 만 받음.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'df_rooms'
  ) then
    alter publication supabase_realtime add table public.df_rooms;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'df_room_players'
  ) then
    alter publication supabase_realtime add table public.df_room_players;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'df_chat'
  ) then
    alter publication supabase_realtime add table public.df_chat;
  end if;
end $$;
