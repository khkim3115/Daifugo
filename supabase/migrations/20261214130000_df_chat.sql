-- 대부호 채팅(⑦): df_chat 테이블, df_send_chat RPC, 대기실에서 나가면 채팅을 지우는 df_leave_room
-- schema.sql 누적본과 같은 내용의 차이분. 권한은 df_ 객체 이름을 하나씩 적어서만 바꿈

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

alter table public.df_chat enable row level security;

-- 채팅은 지금 회원만
drop policy if exists df_chat_select_member on public.df_chat;
create policy df_chat_select_member on public.df_chat
  for select to authenticated using (public.df_is_member(room_id));

revoke all on table public.df_chat from public, anon, authenticated;
revoke all on sequence public.df_chat_id_seq from public, anon, authenticated;
grant select on table public.df_chat to authenticated;

-- 나가기. 대기실이면 자리를 지우고, 진행 중이면 판이 끝날 때까지 자동 처리 뒤 다음 판부터 빠짐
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

  if not exists (select 1 from public.df_room_players where room_id = p_room and left_at is null) then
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
      where room_id = p_room and left_at is null order by joined_at, seat limit 1;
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

revoke execute on function public.df_send_chat(uuid, text) from public, anon, authenticated;
grant execute on function public.df_send_chat(uuid, text) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'df_chat'
  ) then
    alter publication supabase_realtime add table public.df_chat;
  end if;
end $$;
