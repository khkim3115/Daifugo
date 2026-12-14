# 진행 계획

> 두 PC(업무, 집)에서 이어 가는 계획. 상태가 바뀌면 이 표와 LEDGER.md 를 함께 고침.
> 진행 방식(2026-12-14 사용자 결정): 이슈마다 vitest 시험을 먼저 쓰고 구현한 뒤, 이슈가 끝날 때 리뷰를 한 번 돌림.

## 이슈

| 순서 | 이슈 | 범위 | 상태 |
|---|---|---|---|
| ① | #1 | 레포 골격: Vite, React, TS, Zustand, vitest, CI, CLAUDE.md, 표기 가드 | 완료 |
| ② | #2 | src/core 규칙 엔진: 두 방 규칙, 7절 추가 룰 전부, 세션 점수 | 완료 |
| ③ | #3 | Supabase: df_ 테이블, SECURITY DEFINER RPC, 손패 RLS, plpgsql 규칙, PGlite 대조 | 진행 |
| ④ | #4 | 온라인 화면: 홈, 대기실, 게임, 교환, 판 결과, 세션 결과, 방 규칙 표시 | 대기 |
| ⑤ | #5 | GitHub Pages 배포 (deploy.yml, repo Variables, Pages 설정) | 대기 |
| ⑥ | #6 | 혼자 하기: 사람 1명과 AI 2~5명, Web Worker. 온라인 빈자리 AI 는 설계안을 보이고 물음 | 대기 |
| ⑦ | #7 | 채팅 (df_chat 테이블, df_send_chat RPC) | 대기 |
| ⑧ | #8 | PWA, 보드게임 허브 등록 (허브 레포 khkim3115) | 대기 |
| ⑨ | #9 | 트레이 앱 (Electron, desktop/) | 대기 |

## 확인받을 일 (사용자 몫)

- GitHub: 레포 생성(공개), 이슈 9개, push 는 2026-12-14 승인됨. Pages 설정, 허브 레포 수정은 그때 따로 물음
- Supabase: 손패 RLS 설계를 SQL 전에 보임. 적용 전 SQL 전문 승인
- 혼자 하기: 온라인 빈자리를 AI 로 채울지 설계안을 보이고 물음
