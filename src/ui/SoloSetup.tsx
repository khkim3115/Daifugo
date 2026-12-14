// 혼자 하기 준비: 방 규칙, AI 인원, 난이도
import { useState } from 'react';
import { makeConfig } from '../core/rules';
import { DIFFICULTY_LABELS, type Difficulty } from '../engine/ai';
import type { RoomRules } from '../store/multiplayerStore';
import { useSoloStore } from '../store/soloStore';
import { RulesForm } from './RulesForm';

export function SoloSetup({ onBack }: { onBack: () => void }) {
  const start = useSoloStore((s) => s.start);
  const [rules, setRules] = useState<RoomRules>({ mode: 'easy', options: {}, rounds: 4, turnSeconds: 20 });
  const [aiCount, setAiCount] = useState(3);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  return (
    <main className="page">
      <header className="room-head">
        <h1>혼자 하기</h1>
        <button type="button" className="ghost" onClick={onBack}>
          뒤로
        </button>
      </header>
      <section className="panel">
        <RulesForm value={rules} onChange={setRules} />
        <div className="number-row">
          <label>
            AI 인원
            <select value={aiCount} onChange={(e) => setAiCount(Number(e.target.value))}>
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}명 (모두 {n + 1}명)
                </option>
              ))}
            </select>
          </label>
          <label>
            난이도
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
              {(['easy', 'normal', 'hard'] as const).map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="note">혼자 하기에는 제한 시간이 없습니다.</p>
        <button
          type="button"
          className="primary"
          onClick={() => start({ config: makeConfig(rules.mode, rules.options), aiCount, difficulty, rounds: rules.rounds })}
        >
          시작
        </button>
      </section>
    </main>
  );
}
