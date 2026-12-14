import { describe, expect, it } from 'vitest';
import { CHAT_KEEP, type ChatMessage, mergeMessages, toChatMessage } from './chat';

const m = (id: number): ChatMessage => ({ id, room_id: 'r', user_id: 'u', nickname: 'n', body: `b${id}`, created_at: '' });

describe('채팅 합치기', () => {
  it('id 로 겹침 없이 합치고 순서를 맞춤', () => {
    const { messages, added } = mergeMessages([m(1), m(3)], [m(2), m(3)]);
    expect(messages.map((x) => x.id)).toEqual([1, 2, 3]);
    expect(added).toBe(1);
  });

  it('새로 들어온 것 중 남이 쓴 것만 따로 셈 (내 메시지는 안 읽음에 넣지 않음)', () => {
    const mine = { ...m(5), user_id: 'me' };
    const r = mergeMessages([m(1)], [m(1), m(4), mine], 'me');
    expect(r.added).toBe(2);
    expect(r.addedOthers).toBe(1);
  });

  it('최근 것만 남김', () => {
    const many = Array.from({ length: CHAT_KEEP + 10 }, (_, i) => m(i));
    expect(mergeMessages([], many).messages).toHaveLength(CHAT_KEEP);
  });

  it('모양이 틀린 행은 버림', () => {
    expect(toChatMessage({ id: 'x' })).toBe(null);
    expect(toChatMessage(m(1))?.id).toBe(1);
  });
});
