// 혼자 하기 판이 있거나 방에 들어가 있으면 판 진행 중으로 봄
export function inGameOf(s: { soloActive: boolean; roomStatus: string | undefined }): boolean {
  return s.soloActive || s.roomStatus !== undefined;
}
