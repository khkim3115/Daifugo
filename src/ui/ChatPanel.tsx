// 온라인 채팅(대기실, 게임). 접었다 펼 수 있고 안 읽은 수를 보여 줌
import { useEffect, useRef, useState } from 'react';
import { CHAT_MAX_LEN } from '../lib/chat';
import { useMultiplayerStore } from '../store/multiplayerStore';

export function ChatPanel({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const messages = useMultiplayerStore((s) => s.messages);
  const unread = useMultiplayerStore((s) => s.chatCount - s.chatSeen);
  const myUserId = useMultiplayerStore((s) => s.myUserId);
  const { sendChat, markChatSeen } = useMultiplayerStore.getState();
  const [open, setOpen] = useState(defaultOpen);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    markChatSeen();
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [open, messages, markChatSeen]);

  return (
    <section className={`chat ${open ? 'open' : ''}`}>
      <button type="button" className="chat-toggle" onClick={() => setOpen((o) => !o)}>
        채팅{!open && unread > 0 ? ` (${unread})` : ''}
      </button>
      {open && (
        <>
          <div className="chat-list" ref={listRef}>
            {messages.length === 0 && <div className="dim">아직 메시지가 없습니다.</div>}
            {messages.map((m) => (
              <div key={m.id} className={m.user_id === myUserId ? 'mine' : ''}>
                <strong>{m.nickname}</strong> {m.body}
              </div>
            ))}
          </div>
          <form
            className="chat-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const sent = text;
              // 보내는 중에는 다시 보내지 않음(엔터 두 번)
              if (sendingRef.current || !sent.trim()) return;
              sendingRef.current = true;
              setText('');
              try {
                // 실패하면 그사이 새로 친 글이 없을 때만 되돌림
                if (!(await sendChat(sent))) setText((cur) => cur || sent);
              } finally {
                sendingRef.current = false;
              }
            }}
          >
            <input value={text} maxLength={CHAT_MAX_LEN} placeholder="메시지" aria-label="채팅 메시지" onChange={(e) => setText(e.target.value)} />
            <button type="submit" disabled={!text.trim()}>
              보내기
            </button>
          </form>
        </>
      )}
    </section>
  );
}
