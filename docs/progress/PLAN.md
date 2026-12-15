# 진행 계획

> 두 PC(업무, 집)에서 이어 가는 계획. 상태가 바뀌면 이 표와 LEDGER.md 를 함께 고침.
> 진행 방식(2026-12-14 사용자 결정): 이슈마다 vitest 시험을 먼저 쓰고 구현한 뒤, 이슈가 끝날 때 리뷰를 한 번 돌림.

## 이슈

| 순서 | 이슈 | 범위 | 상태 |
|---|---|---|---|
| ① | #1 | 레포 골격: Vite, React, TS, Zustand, vitest, CI, CLAUDE.md, 표기 가드 | 완료 |
| ② | #2 | src/core 규칙 엔진: 두 방 규칙, 7절 추가 룰 전부, 세션 점수 | 완료 |
| ③ | #3 | Supabase: df_ 테이블, SECURITY DEFINER RPC, 손패 RLS, plpgsql 규칙, PGlite 대조 | 완료 (서버 적용, main 머지) |
| ④ | #4 | 온라인 화면: 홈, 대기실, 게임, 교환, 판 결과, 세션 결과, 방 규칙 표시 | 완료 (실서버 시험 통과, main 머지) |
| ⑤ | #5 | GitHub Pages 배포 (deploy.yml, repo Variables, Pages 설정) | 완료 (Variables, Pages 설정, 배포본에서 방 만들기와 Realtime 연결 확인) |
| ⑥ | #6 | 혼자 하기: 사람 1명과 AI 2~5명, Web Worker. 온라인 빈자리 AI 는 설계안을 보이고 물음 | 완료 (온라인 AI 자리: 마이그레이션 3 서버 적용, df-ai 배포, 실서버 시험 통과, main 머지, 이슈 닫음) |
| ⑦ | #7 | 채팅 (df_chat 테이블, df_send_chat RPC) | 완료 (서버 적용, main 머지) |
| ⑧ | #8 | PWA, 보드게임 허브 등록 (허브 레포 khkim3115.github.io) | 완료 (PWA main 머지, 허브 카드 등록과 배포 확인, 홈 '보드게임 모음' 링크, main 머지, 이슈 닫음) |
| ⑨ | #9 | 트레이 앱 본체 (Electron, desktop/, app:// 출처, CSP, 보안 기본선, 창과 트레이 메뉴, 스모크, df-ai 허용 출처) | 완료 (계획 13단계, 브랜치 전체 리뷰와 수정, df-ai version 2 배포, 트레이 앱 온라인 AI 방 한 판 확인, main 머지(b84c464)와 Pages 배포, 이슈 닫음) |
| ⑩ | #10 | 트레이 앱 배포 (눈에 안 띄는 트레이 화면, 설치 파일, 자동 업데이트, 호환 신호, 릴리스 워크플로, 첫 릴리스, 웹 받기 링크, 허브 태그) | 진행 중 (브랜치 feat/10-tray-release. 계획 `docs/superpowers/plans/2026-12-15-tray-release.md` 14단계 구현과 검토 끝, 릴리스 워크플로 드라이런 통과. 남은 것: 최종 확인점(손 확인, main 머지, tray-v0.1.0 릴리스, 허브 태그, #10 닫기)) |

2026-12-14 ③④⑥⑧⑦ 을 이 순서로 main 에 squash 머지함(⑥, ⑧ 은 남은 일이 있어 이슈를 열어 둠). 작업 브랜치는 원격에 남김

## 결정 기록

- 2026-12-15 트레이 앱은 옆 사람이 게임 중인 걸 모를 정도로 눈에 띄지 않아야 함(사용자). 창은 요트다이스 수준(약 280x400), 무채색, 라이트 테마와 투명도 조절을 넣고, 웹과 같은 화면 컴포넌트에 트레이 전용 CSS 를 입힘. ⑩ 첫 릴리스 전에 넣음. 설계 `docs/superpowers/specs/2026-12-15-tray-stealth-design.md` 사용자 승인(내 판단 일곱 가지 그대로)
- 2026-12-15 트레이 앱 이름은 보이는 글자만 숨김(사용자 선택): 제목 줄은 버전만, 홈 제목 숨김, 창 제목은 `DF`, 툴팁과 트레이 메뉴 첫 줄은 `DF 버전`. 설치 파일, productName `Daifugo`(설정 폴더), 시작 메뉴 이름, 받기 링크, 허브 안내는 그대로
- 2026-12-14 트레이 앱 설계 승인(`docs/superpowers/specs/2026-12-14-tray-app-design.md`, 계획 `docs/superpowers/plans/2026-12-14-tray-app.md`): 웹 화면 재사용(트레이 빌드 `dist-tray/` 를 `app://daifugo/tray.html` 로 엶), 혼자 하기와 온라인 둘 다, 이슈 둘(#9 본체, #10 배포), Windows 설치 파일과 macOS dmg. 출처 `app://daifugo`, appId `com.khkim.daifugo` 는 동결 계약. 진행은 단계마다 새 에이전트가 구현하고 다른 에이전트가 검토(사용자 선택)
- 2026-12-14 Origin 측정: app:// 페이지의 fetch 가 보내는 `Origin` 은 `app://daifugo`(사전 요청, 본 요청 모두). df-ai `ALLOWED_ORIGINS` 에 그대로 더함
- 2026-12-14 df-ai 허용 출처에 트레이 앱 출처 `app://daifugo` 추가(c54d480, `botHandler.test.ts` 로 고정). 웹 사용자에게는 영향 없음. 재배포가 필요하고 사용자 승인 대기(build:ai sha256 은 LEDGER). 배포 전에는 트레이 앱의 봇 차례 호출이 CORS 로 실패하고 시간 초과 처리로 이어 감
- 2026-12-14 허브 등록: 허브는 `khkim3115/khkim3115.github.io`(로컬 `D:\project\khkim3115.github.io`, `D:\project\khkim3115` 는 프로필 README 레포). 십이장기와 같은 방식(허브 이슈, 브랜치, PR, squash 머지)으로 카드 추가. 소개 문구 "같은 숫자를 더 세게 내거나 패스하며 먼저 손패를 비우는 트럼프 계급 카드놀이. 난이도별 AI와 3~6명 온라인 대전", 태그 '솔로 AI', '온라인 멀티'. 트레이 앱(⑨)을 내면 '트레이 앱' 태그를 더함
- 2026-12-14 '← 보드게임 모음' 링크는 홈 제목 위에만 둠(대기실, 게임 화면에서 누르면 확인 없이 방을 떠나게 됨). 설치한 앱에서는 숨김, 방 만들기와 참가 요청 중에는 막음
- 2026-12-14 손패 RLS 설계 승인: df_hands 는 본인 행만 select, Realtime 에 싣지 않고 방 version 이 바뀔 때 다시 읽음. df_exchanges 는 주고받은 두 사람만. Realtime 표 두 개(df_rooms, df_room_players)는 replica identity 기본값
- 2026-12-14 온라인 AI 자리: 방장이 대기실에서 AI 자리와 난이도(쉬움, 보통, 어려움)를 추가함. AI 는 Supabase Edge Function `df-ai` 가 서버 안에서 손패를 읽어 둠(혼자 하기와 같은 TS AI). 손패는 아무에게도 안 보임. AI 가 멈추면 시간 초과 자동 처리로 이어 감. 배포와 SQL 추가는 승인 뒤
- 2026-12-14 스키마 적용: MCP apply_migration 은 파괴적 문장 확인 창을 이 세션이 못 띄워 자동 거절됨. 사용자가 대시보드 SQL Editor 에 직접 붙여 넣어 적용하기로 함
- 2026-12-14 온라인 AI 자리 설계 승인(`docs/superpowers/specs/2026-12-14-online-ai-design.md`): 봇은 `df_room_players.bot_level`, 브라우저가 봇 차례에 Edge Function df-ai 를 부름(pg_net, pg_cron 이 없어 DB 가 부를 수 없음), df-ai 만 service_role 전용 df_bot_view, df_bot_act 를 씀. 같은 마이그레이션(3)에 df_send_chat 사용자별 advisory lock
- 2026-12-14 마이그레이션 3(`20261214150000_df_bots`) 사용자가 대시보드로 적용, df-ai 배포(version 1). 스냅샷, 정의 해시, 배포본 내용 대조 끝
- 2026-12-14 서버 적용 완료: 마이그레이션 1(`20261214120000_df_schema`), 2(`20261214130000_df_chat`)를 사용자가 승인 뒤 대시보드로 실행함. df_ 밖 스냅샷 4종 그대로, df_ 권한 매트릭스(함수 41, 테이블 5, 정책 5, Realtime 3) 허용 목록과 같음, `df-defs.sql` 해시 7종이 로컬과 같음

## 확인받을 일 (사용자 몫)

- GitHub: 레포 생성(공개), 이슈 9개, push 는 2026-12-14 승인됨. Pages 설정과 repo Variables 는 2026-12-14 승인 뒤 완료. 허브 레포 수정은 2026-12-14 승인 뒤 완료(허브 PR #14)
- Supabase: 손패 RLS 설계를 SQL 전에 보임. 적용 전 SQL 전문 승인
- 혼자 하기: 온라인 빈자리를 AI 로 채울지 설계안을 보이고 물음
- 트레이 앱(#9): df-ai 재배포 승인, 실제 값으로 빌드한 트레이 앱으로 AI 만 넣은 방에서 한 판(사용자가 누름), 트레이 아이콘 더블클릭 확인, main 머지, #9 닫기 여부
- 트레이 앱 배포(#10): 눈에 안 띄는 화면 설계 승인(2026-12-15 완료), 이슈 #10 본문 범위 추가, ⑩ 계획 승인, 릴리스 발행, 허브 레포 수정, main 머지, #10 닫기
