// 방 규칙(RULES.md 0절). 쉬운 규칙과 대부호 규칙을 규칙 설정 하나(RuleConfig)로 다룸

export type RoomMode = 'easy' | 'daifugo';

/** 대부호 규칙에서 방장이 하나씩 켜는 추가 룰 (기본 끔) */
export interface RuleOptions {
  suitLock: boolean;
  jBack: boolean;
  spade3: boolean;
  fall: boolean;
  foulFinish: boolean;
}

export interface RuleConfig extends RuleOptions {
  mode: RoomMode;
  /** 계단을 낼 수 있음 */
  stairs: boolean;
  /** 패스하면 바닥 정리까지 못 냄 */
  passLock: boolean;
  revolution: boolean;
  eightCut: boolean;
}

export const NO_OPTIONS: RuleOptions = {
  suitLock: false,
  jBack: false,
  spade3: false,
  fall: false,
  foulFinish: false,
};

export const OPTION_KEYS = ['suitLock', 'jBack', 'spade3', 'fall', 'foulFinish'] as const satisfies readonly (keyof RuleOptions)[];

/** 방 규칙과 추가 룰로 설정을 만듦. 쉬운 규칙은 추가 룰을 모두 끔 */
export function makeConfig(mode: RoomMode, options: Partial<RuleOptions> = {}): RuleConfig {
  if (mode === 'easy') {
    return { mode, stairs: false, passLock: false, revolution: false, eightCut: false, ...NO_OPTIONS };
  }
  return { mode, stairs: true, passLock: true, revolution: true, eightCut: true, ...NO_OPTIONS, ...options };
}

export const EASY = makeConfig('easy');
export const DAIFUGO = makeConfig('daifugo');
export const DAIFUGO_ALL = makeConfig('daifugo', {
  suitLock: true,
  jBack: true,
  spade3: true,
  fall: true,
  foulFinish: true,
});

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;

// 8절 세션, 9절 온라인 [구현 결정]
export const DEFAULT_ROUNDS = 4;
export const MIN_ROUNDS = 3;
export const MAX_ROUNDS = 6;
export const DEFAULT_TURN_SECONDS = 20;
export const MIN_TURN_SECONDS = 10;
export const MAX_TURN_SECONDS = 60;
export const EXCHANGE_SECONDS = 30;

/** 화면 표시용 방 규칙 이름 */
export const MODE_LABELS: Record<RoomMode, string> = { easy: '쉬운 규칙', daifugo: '대부호 규칙' };

export const OPTION_LABELS: Record<keyof RuleOptions, string> = {
  suitLock: '무늬 묶기',
  jBack: 'J 백',
  spade3: '스페이드 3 반격',
  fall: '대부호 몰락',
  foulFinish: '반칙 마무리',
};

/** 지금 켜진 룰 이름 목록(화면의 방 규칙 표시) */
export function ruleSummary(config: RuleConfig): string[] {
  const out: string[] = [MODE_LABELS[config.mode]];
  if (config.stairs) out.push('계단');
  if (config.passLock) out.push('패스 잠김');
  if (config.revolution) out.push('혁명');
  if (config.eightCut) out.push('8 자르기');
  for (const k of OPTION_KEYS) if (config[k]) out.push(OPTION_LABELS[k]);
  return out;
}
