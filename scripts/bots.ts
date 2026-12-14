// 시험용 봇: 초대코드 방에 익명 세션 N개로 들어가 자동으로 둠. 화면 확인(브라우저 1명 + 봇)용
//   npx tsx scripts/bots.ts <코드> [인원=2] [생각 ms=700]
// ⚠️ .env.local 의 실서버(공유 Supabase)에 익명 사용자를 만듦. 사용자 확인 뒤에만 돌림. service_role 키는 쓰지 않음
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { isJoker, rankOf } from '../src/core/cards';
import { legalPlays } from '../src/core/play';
import { weakestCards } from '../src/core/round';
import { type RoomRow, configFromRoom, fieldFromRoom } from '../src/store/mpModel';

function env(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const [code, countArg, thinkArg] = process.argv.slice(2);
if (!code) {
  console.error('사용법: npx tsx scripts/bots.ts <코드> [인원=2] [생각 ms=700]');
  process.exit(2);
}
const count = Number(countArg ?? 2);
const think = Number(thinkArg ?? 700);
const e = env();
if (/service_role/.test(e.VITE_SUPABASE_ANON_KEY ?? '')) throw new Error('service_role 키는 쓰지 않음');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function bot(i: number) {
  const sb = createClient(e.VITE_SUPABASE_URL, e.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: authErr } = await sb.auth.signInAnonymously();
  if (authErr) throw authErr;
  const { data: joined, error } = await sb.rpc('df_join_room', { p_code: code, p_nickname: `봇${i + 1}` });
  if (error) throw error;
  const roomId = (joined as { room_id: string }).room_id;
  const seat = (joined as { seat: number }).seat;
  console.log(`봇${i + 1} 자리 ${seat}`);
  let lastVersion = -1;
  for (;;) {
    await sleep(think);
    const { data: room } = await sb.from('df_rooms').select('*').eq('id', roomId).maybeSingle();
    if (!room) return console.log(`봇${i + 1}: 방이 닫힘`);
    const r = room as RoomRow;
    if (r.status === 'finished' || r.status === 'abandoned') {
      console.log(`봇${i + 1}: 세션 끝`);
      return;
    }
    // 시간 초과 처리는 version 이 그대로여도 함
    if (r.deadline && Date.now() > Date.parse(r.deadline) + 1500 + i * 700) {
      await sb.rpc('df_timeout', { p_room: roomId });
      lastVersion = -1;
      continue;
    }
    if (r.version === lastVersion) continue;
    const { data: me } = await sb.from('df_room_players').select('seat').eq('room_id', roomId).eq('user_id', (await sb.auth.getUser()).data.user!.id).maybeSingle();
    const mySeat = (me?.seat as number | null) ?? -1;
    const { data: h } = await sb.from('df_hands').select('cards').eq('room_id', roomId).maybeSingle();
    const hand = (h?.cards as number[]) ?? [];
    if (r.status === 'exchange') {
      const { data: ex } = await sb.from('df_exchanges').select('*').eq('room_id', roomId).eq('round_no', r.round_no);
      const mine = (ex ?? []).find((x) => x.rich_seat === mySeat && x.returned === null);
      if (mine) {
        await sb.rpc('df_exchange', { p_room: roomId, p_cards: weakestCards(hand, mine.cnt) });
        lastVersion = -1;
        continue;
      }
    }
    if (r.status === 'playing' && r.turn === mySeat) {
      const field = fieldFromRoom(r);
      const plays = legalPlays(hand, field, configFromRoom(r));
      // 가장 약한 패부터(조커, 2 는 아낌). 바닥이 있고 센 패뿐이면 패스
      const score = (p: (typeof plays)[number]) => p.rank + (p.cards.some(isJoker) ? 20 : 0) - p.size * 0.5;
      const sorted = plays.slice().sort((a, b) => (r.revolution !== r.jback ? -1 : 1) * (score(a) - score(b)));
      const pick = sorted[0];
      const strongOnly = pick && pick.cards.every((c) => isJoker(c) || rankOf(c) >= 11) && hand.length > 3;
      if (!pick || (field.floor && (strongOnly || Math.random() < 0.15))) {
        await sb.rpc('df_pass', { p_room: roomId });
      } else {
        const { error: pe } = await sb.rpc('df_play', { p_room: roomId, p_cards: pick.cards, p_kind: pick.kind, p_low: pick.kind === 'stair' ? pick.rank : null });
        if (pe) console.log(`봇${i + 1} 내기 오류: ${pe.message}`);
      }
      lastVersion = -1;
      continue;
    }
    lastVersion = r.version;
  }
}

await Promise.all(Array.from({ length: count }, (_, i) => bot(i).catch((err) => console.error(`봇${i + 1}`, err.message ?? err))));
