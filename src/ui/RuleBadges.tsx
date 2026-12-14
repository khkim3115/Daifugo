// 지금 방 규칙 표시(화면에 늘 보임)
import { type RuleConfig, ruleSummary } from '../core/rules';

interface Props {
  config: RuleConfig;
  rounds?: { now: number; total: number };
  turnSeconds?: number;
}

export function RuleBadges({ config, rounds, turnSeconds }: Props) {
  const [mode, ...rest] = ruleSummary(config);
  return (
    <div className="rule-badges" aria-label="지금 방 규칙">
      <span className={`badge mode ${config.mode}`}>{mode}</span>
      {rest.map((r) => (
        <span key={r} className="badge">
          {r}
        </span>
      ))}
      {rounds && (
        <span className="badge dim">
          {rounds.now > 0 ? `${rounds.now}/${rounds.total}판` : `${rounds.total}판`}
        </span>
      )}
      {turnSeconds !== undefined && <span className="badge dim">{turnSeconds}초</span>}
    </div>
  );
}
