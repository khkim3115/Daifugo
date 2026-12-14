# 진행 계획

> 두 PC(업무, 집)에서 이어 가는 계획. 상태가 바뀌면 이 표와 LEDGER.md 를 함께 고침.
> 진행 방식(2026-12-14 사용자 결정): 이슈마다 vitest 시험을 먼저 쓰고 구현한 뒤, 이슈가 끝날 때 리뷰를 한 번 돌림.

## 이슈

| 순서 | 이슈 | 범위 | 상태 |
|---|---|---|---|
| ① | #1 | 레포 골격: Vite, React, TS, Zustand, vitest, CI, CLAUDE.md, 표기 가드 | 완료 |
| ② | #2 | src/core 규칙 엔진: 두 방 규칙, 7절 추가 룰 전부, 세션 점수 | 완료 |
| ③ | #3 | Supabase: df_ 테이블, SECURITY DEFINER RPC, 손패 RLS, plpgsql 규칙, PGlite 대조 | 서버 적용, 머지 전 (feat/3-supabase) |
| ④ | #4 | 온라인 화면: 홈, 대기실, 게임, 교환, 판 결과, 세션 결과, 방 규칙 표시 | 구현, 실서버 시험 통과, 머지 전 (feat/4-online-ui) |
| ⑤ | #5 | GitHub Pages 배포 (deploy.yml, repo Variables, Pages 설정) | 설정 완료(2026-12-14), main 배포 확인. 나머지 이슈 머지 뒤 다시 확인 |
| ⑥ | #6 | 혼자 하기: 사람 1명과 AI 2~5명, Web Worker. 온라인 빈자리 AI 는 설계안을 보이고 물음 | 혼자 하기 구현 (feat/6-solo). 온라인 AI 자리 남음 |
| ⑦ | #7 | 채팅 (df_chat 테이블, df_send_chat RPC) | 서버 적용, 머지 전 (feat/7-chat) |
| ⑧ | #8 | PWA, 보드게임 허브 등록 (허브 레포 khkim3115) | PWA 구현 (feat/8-pwa). 허브 등록 남음 |
| ⑨ | #9 | 트레이 앱 (Electron, desktop/) | 대기 |

작업 브랜치는 main, feat/3-supabase, feat/4-online-ui, feat/6-solo, feat/8-pwa, feat/7-chat 순으로 앞 브랜치 위에 쌓여 있음. 머지도 이 순서로 함

## 결정 기록

- 2026-12-14 손패 RLS 설계 승인: df_hands 는 본인 행만 select, Realtime 에 싣지 않고 방 version 이 바뀔 때 다시 읽음. df_exchanges 는 주고받은 두 사람만. Realtime 표 두 개(df_rooms, df_room_players)는 replica identity 기본값
- 2026-12-14 온라인 AI 자리: 방장이 대기실에서 AI 자리와 난이도(쉬움, 보통, 어려움)를 추가함. AI 는 Supabase Edge Function `df-ai` 가 서버 안에서 손패를 읽어 둠(혼자 하기와 같은 TS AI). 손패는 아무에게도 안 보임. AI 가 멈추면 시간 초과 자동 처리로 이어 감. 배포와 SQL 추가는 승인 뒤
- 2026-12-14 스키마 적용: MCP apply_migration 은 파괴적 문장 확인 창을 이 세션이 못 띄워 자동 거절됨. 사용자가 대시보드 SQL Editor 에 직접 붙여 넣어 적용하기로 함
- 2026-12-14 서버 적용 완료: 마이그레이션 1(`20261214120000_df_schema`), 2(`20261214130000_df_chat`)를 사용자가 승인 뒤 대시보드로 실행함. df_ 밖 스냅샷 4종 그대로, df_ 권한 매트릭스(함수 41, 테이블 5, 정책 5, Realtime 3) 허용 목록과 같음, `df-defs.sql` 해시 7종이 로컬과 같음

## 확인받을 일 (사용자 몫)

- GitHub: 레포 생성(공개), 이슈 9개, push 는 2026-12-14 승인됨. Pages 설정과 repo Variables 는 2026-12-14 승인 뒤 완료. 허브 레포 수정은 그때 따로 물음
- Supabase: 손패 RLS 설계를 SQL 전에 보임. 적용 전 SQL 전문 승인
- 혼자 하기: 온라인 빈자리를 AI 로 채울지 설계안을 보이고 물음
