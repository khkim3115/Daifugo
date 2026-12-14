// 방 규칙 고르기(방 만들기, 대기실의 방장)
import {
  MAX_ROUNDS,
  MAX_TURN_SECONDS,
  MIN_ROUNDS,
  MIN_TURN_SECONDS,
  MODE_LABELS,
  OPTION_KEYS,
  OPTION_LABELS,
  type RoomMode,
} from '../core/rules';
import type { RoomRules } from '../store/multiplayerStore';

const OPTION_HINTS: Record<(typeof OPTION_KEYS)[number], string> = {
  suitLock: '앞 패와 무늬가 같으면 바닥 정리까지 그 무늬만',
  jBack: 'J 가 든 패를 내면 바닥 정리까지 세기가 뒤집힘',
  spade3: '조커 낱장을 ♠3 낱장으로 이김',
  fall: '대부호가 1등을 못 하면 바로 꼴찌',
  foulFinish: '조커, 2, 8 로 끝내면 꼴찌 쪽 순위',
};

const MODE_HINTS: Record<RoomMode, string> = {
  easy: '같은 숫자를 같은 장수로 더 세게 내거나 패스. 패스해도 다음 차례에 다시 냄',
  daifugo: '계단, 혁명, 8 자르기를 더하고 패스하면 바닥 정리까지 못 냄',
};

interface Props {
  value: RoomRules;
  onChange: (next: RoomRules) => void;
  disabled?: boolean;
}

export function RulesForm({ value, onChange, disabled }: Props) {
  const setMode = (mode: RoomMode) => onChange({ ...value, mode, options: mode === 'easy' ? {} : value.options });
  return (
    <fieldset className="rules-form" disabled={disabled}>
      <legend>방 규칙</legend>
      <div className="mode-row">
        {(['easy', 'daifugo'] as const).map((m) => (
          <label key={m} className={`mode-choice ${value.mode === m ? 'on' : ''}`}>
            <input type="radio" name="mode" checked={value.mode === m} onChange={() => setMode(m)} />
            <strong>{MODE_LABELS[m]}</strong>
            <small>{MODE_HINTS[m]}</small>
          </label>
        ))}
      </div>
      {value.mode === 'daifugo' && (
        <div className="options">
          <span className="options-title">추가 룰</span>
          {OPTION_KEYS.map((k) => (
            <label key={k} className="option">
              <input
                type="checkbox"
                checked={Boolean(value.options[k])}
                onChange={(e) => onChange({ ...value, options: { ...value.options, [k]: e.target.checked } })}
              />
              <span>{OPTION_LABELS[k]}</span>
              <small>{OPTION_HINTS[k]}</small>
            </label>
          ))}
        </div>
      )}
      <div className="number-row">
        <label>
          판 수
          <select value={value.rounds} onChange={(e) => onChange({ ...value, rounds: Number(e.target.value) })}>
            {Array.from({ length: MAX_ROUNDS - MIN_ROUNDS + 1 }, (_, i) => MIN_ROUNDS + i).map((n) => (
              <option key={n} value={n}>
                {n}판
              </option>
            ))}
          </select>
        </label>
        <label>
          제한 시간
          <select value={value.turnSeconds} onChange={(e) => onChange({ ...value, turnSeconds: Number(e.target.value) })}>
            {[10, 15, 20, 30, 45, 60].filter((s) => s >= MIN_TURN_SECONDS && s <= MAX_TURN_SECONDS).map((s) => (
              <option key={s} value={s}>
                {s}초
              </option>
            ))}
          </select>
        </label>
      </div>
    </fieldset>
  );
}
