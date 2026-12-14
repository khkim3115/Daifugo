// 세션(한 방에서 이어서 하는 여러 판)의 계급 이름과 점수(RULES.md 6절, 8절)

const TITLES: Record<number, string[]> = {
  3: ['부호', '평민', '빈민'],
  4: ['대부호', '부호', '빈민', '대빈민'],
  5: ['대부호', '부호', '평민', '빈민', '대빈민'],
  6: ['대부호', '부호', '평민', '평민', '빈민', '대빈민'],
};

/** 순위(1부터)와 인원으로 계급 이름 */
export function titleOf(place: number, n: number): string {
  return TITLES[n]?.[place - 1] ?? '';
}

/** 판 순위 점수: 1등이 '인원 - 1'점, 꼴찌가 0점 */
export function roundPoints(places: readonly number[]): number[] {
  const n = places.length;
  return places.map((p) => n - p);
}

/** 세션 순위(자리 목록, 1등부터). 합계가 같으면 마지막 판 순위가 높은 사람이 위 */
export function sessionStandings(totals: readonly number[], lastPlaces: readonly number[]): number[] {
  return totals
    .map((_, i) => i)
    .sort((a, b) => totals[b] - totals[a] || lastPlaces[a] - lastPlaces[b] || a - b);
}

/** 남은 자리(옛 자리 번호, 자리 순서)의 지난 순위를 1부터 다시 매김. 결과는 새 자리 순서(= keep 의 순서) */
export function rerankPlaces(places: readonly number[], keep: readonly number[]): number[] {
  const order = keep.slice().sort((a, b) => places[a] - places[b]);
  return keep.map((seat) => order.indexOf(seat) + 1);
}
