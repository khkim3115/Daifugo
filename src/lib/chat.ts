// 채팅 메시지 모양과 합치기(서버 df_chat, df_send_chat 와 값을 맞춤)
export const CHAT_MAX_LEN = 200;
export const CHAT_KEEP = 50;
export const CHAT_COLUMNS = 'id, room_id, user_id, nickname, body, created_at';

export interface ChatMessage {
  id: number;
  room_id: string;
  user_id: string;
  nickname: string;
  body: string;
  created_at: string;
}

export function toChatMessage(row: unknown): ChatMessage | null {
  const r = row as Partial<ChatMessage> | null;
  if (!r || typeof r.id !== 'number' || typeof r.body !== 'string' || typeof r.nickname !== 'string') return null;
  return r as ChatMessage;
}

/** id 로 합치고 오래된 것부터 정렬, 최근 CHAT_KEEP 개만 둠. added 는 새로 들어온 개수 */
export function mergeMessages(
  cur: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
  myUserId: string | null = null,
): { messages: ChatMessage[]; added: number; addedOthers: number } {
  const byId = new Map(cur.map((m) => [m.id, m]));
  let added = 0;
  let addedOthers = 0;
  for (const m of incoming) {
    if (!byId.has(m.id)) {
      added++;
      if (m.user_id !== myUserId) addedOthers++;
    }
    byId.set(m.id, m);
  }
  const messages = [...byId.values()].sort((a, b) => a.id - b.id).slice(-CHAT_KEEP);
  return { messages, added, addedOthers };
}
