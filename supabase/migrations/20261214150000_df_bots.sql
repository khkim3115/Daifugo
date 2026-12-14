-- 대부호 온라인 빈자리 AI(#6): df_room_players.bot_level, 봇 RPC 넷(df_add_bot, df_remove_bot, df_bot_view, df_bot_act),
-- 사람만 세는 df_leave_room, 사용자별 advisory lock 을 잡는 df_send_chat
-- schema.sql 누적본과 같은 내용의 차이분. 권한은 df_ 객체 이름을 하나씩 적어서만 바꿈

-- ── 봇 자리 ──────────────────────────────────────────────────────────────
-- 봇 난이도. null 이면 사람. 봇의 user_id 는 로그인 사용자가 아닌 무작위 uuid 라 손패 RLS(본인만)로 아무도 못 읽음
alter table public.df_room_players add column if not exists bot_level text;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'df_room_players_bot_level' and conrelid = 'public.df_room_players'::regclass
  ) then
    alter table public.df_room_players
      add constraint df_room_players_bot_level check (bot_level in ('easy', 'normal', 'hard'));
  end if;
end $$;

-- ── 봇 RPC ───────────────────────────────────────────────────────────────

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

-- ── 권한 ─────────────────────────────────────────────────────────────────
-- 새 함수는 PUBLIC 과(기본 ACL 로) anon, authenticated 에 EXECUTE 가 붙으므로 이름을 적어 회수한 뒤 필요한 것만 엶.
-- 봇 손패를 읽고 봇으로 두는 두 함수는 df-ai(비밀 키, service_role)만
revoke execute on function
  public.df_add_bot(uuid, text),
  public.df_remove_bot(uuid, int),
  public.df_bot_view(uuid),
  public.df_bot_act(uuid, int, int, text, smallint[], text, int)
from public, anon, authenticated;
grant execute on function
  public.df_add_bot(uuid, text),
  public.df_remove_bot(uuid, int)
to authenticated;
grant execute on function
  public.df_bot_view(uuid),
  public.df_bot_act(uuid, int, int, text, smallint[], text, int)
to service_role;
