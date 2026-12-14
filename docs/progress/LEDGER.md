# 장부

세션마다 한 절. 무엇을 했고, 어디서 멈췄고, 다음에 무엇을 할지 적음. 최신이 위.

## 2026-12-14 업무 PC (⑧ 보드게임 허브 등록)

- 허브 레포는 `khkim3115/khkim3115.github.io` 임을 확인(지시서의 `D:\project\khkim3115` 는 프로필 README 레포). `D:\project\khkim3115.github.io` 에 clone, 로컬 git 설정(noreply 작성자, gh 자격 증명)
- 허브 이슈 #13, PR #14(squash 머지 ac9b20f): `games.ts` 끝에 daifugo 카드(live, 태그 '솔로 AI', '온라인 멀티'), `public/games/daifugo.svg`(게임 레포 `public/icon.svg` 와 blob 동일 55a9857), README 와 `theme.ts` 주석 접두사 목록에 `df_`. 항목만 넣어 아이콘 시험 2개 실패를 본 뒤 아이콘 복사, typecheck, test 25개, build 통과
- 허브 preview 확인: 다크, 라이트, 2열(다섯 카드 236x456)과 1열(375px, 가로 넘침 없음). 배포(Pages run 성공) 뒤 https://khkim3115.github.io/ 에서 카드, 아이콘, 소개, 태그 확인, 플레이가 같은 탭으로 /Daifugo/ 로 감, 콘솔 오류 없음. 배포본 아이콘 blob 도 같음
- Daifugo feat/8-hub-link: 홈 제목 위 '← 보드게임 모음' 링크(`src/lib/display.ts` 의 HUB_URL, isStandalone 시험 5개, `useStandalone` 훅). 설치한 앱에서는 숨김. 홈에만 둠(판 도중 이탈 방지)
- 리뷰 1회(code-review medium, 브랜치 전체): 확정 버그 없음. 고친 것: 방 만들기와 참가 요청 중에는 링크를 막음(aria-disabled). 설치한 앱에서 숨는지는 시험으로만 확인함(이 브라우저에서 display-mode 를 바꿔 볼 수 없음)
- main squash 머지(Pages 배포), 사용자 확인 뒤 이슈 #8 닫음
- 다음: ⑨ 트레이 앱(Electron, desktop/). 트레이 앱을 내면 허브 카드 tags 에 '트레이 앱' 추가

## 2026-12-14 업무 PC (⑥ 온라인 AI 자리)

- 설계 승인 뒤 feat/6-online-ai 에서 구현: 봇 view 변환과 수 고르기(src/engine/botTurn.ts), df-ai 처리기와 진입점(botHandler.ts, supabase/functions/df-ai), 마이그레이션 3(`20261214150000_df_bots`: bot_level, df_add_bot, df_remove_bot, df_bot_view, df_bot_act, 사람만 세는 df_leave_room, df_send_chat advisory lock), 대기실 AI 추가와 빼기, 봇 차례 df-ai 호출, 자리 AI 표시
- 시험: vitest(봇 수가 실제 판에서 규칙에 맞음, df-ai 처리 분기, 묶음을 가짜 Deno 로 돌려 키 헤더와 CORS 확인, 호출 시점), test:sql(봇 넣고 빼기, 봇 손패 RLS, 사람과 봇이 섞인 세션 매 행동 대조, 늦은 version 무시, 나가기와 방장 승계, 권한 매트릭스)
- 어려움 AI 한 수 계산은 최대 약 0.2초(이 PC). Edge Function CPU 한도 2초 안. 그래도 첫 실행 대비로 굴리기 시간 예산 600ms 를 둠
- 리뷰 1회(code-review medium, 브랜치 전체): 확정 버그 없음. 고친 것: 어려움 AI 시간 예산, 실패한 df-ai 호출을 같은 version 에서 최대 3번 다시 부름. 남긴 작은 것 5건: bot_level 이 undefined 면 봇으로 봄(마이그레이션 뒤 머지라 안 걸림), 교환 중 봇이 이미 돌려줬어도 version 마다 df-ai 를 한 번 부름, df-ai 500 응답에 PostgREST 오류 문구가 그대로 감, 회원 확인 오류가 403 으로만 보여 로그가 안 남음, 봇 닉네임 'AI k' 가 같은 닉네임의 사람과 겹칠 수 있음
- 서버 적용: 마이그레이션 3 을 사용자가 대시보드로 실행함. df_ 밖 스냅샷 4종 그대로(rels 50, fns 68, policies 8, publication 7), `df-defs.sql` 해시 7종이 로컬 `sql:defs` 와 같음(fns 45, cols 67, cons 26), df_bot_view, df_bot_act 는 service_role 만 실행
- df-ai 배포(version 1, verify_jwt true): `dist/index.js` sha256 c9eb298a 를 올리고 get_edge_function 으로 받은 내용이 바이트까지 같음을 확인. 등록한 비밀값 없음
- 실서버 시험(로컬 dev 서버와 Chrome, 사람 1명과 AI 보통, 어려움): 대부호 규칙 10초 3판 끝까지. df-ai 31번 모두 200(첫 호출 1.7초, 뒤로 125~525ms), 봇끼리의 교환과 봇 부자의 돌려주기가 2초 안에 끝남, 자리와 결과표 AI 표시, 대기실 AI 빼기 반영, 봇만 남은 대기실은 방장이 나가면 삭제, 함수 로그에 오류 없음
- CI 참고: d5c0c69 의 test:sql 이 Node 24 V8 내부 오류(`jit_page_->allocations_.erase`, PGlite WASM 실행 중)로 한 번 죽음. 코드와 무관, 다음 실행은 통과. 다시 나면 Node 버전이나 재시도를 볼 것
- main squash 머지(2ae70ac, Pages 배포 성공), 사용자 확인 뒤 이슈 #6 닫음
- 다음: ⑧ 허브 등록, ⑨ 트레이 앱

## 2026-12-14 업무 PC

- ③ Supabase(#3, feat/3-supabase): df_ 테이블 5개, 손패 RLS, 서버 규칙 plpgsql, 공개 RPC, PGlite 대조(`npm run test:sql`, 깊은 모드 약 7.5분 통과). 마이그레이션 1, 2 를 사용자가 대시보드로 적용함. 스냅샷, 권한 매트릭스, 정의 해시(`npm run sql:defs`) 확인 끝
- ④ 온라인 화면(#4, feat/4-online-ui): 홈, 대기실, 게임 판, 교환, 판 결과, 세션 결과, multiplayerStore. 화면 확인용 봇 `scripts/bots.ts`(실서버에 익명 사용자와 방을 만드므로 쓰기 전에 사용자 확인). 실서버 시험 통과
- ⑥ 혼자 하기(#6, feat/6-solo): AI 2~5명, 난이도 3단계, Web Worker. 온라인 빈자리 AI 는 Edge Function `df-ai` 로 하기로 함(PLAN 결정 기록), 아직 안 함
- ⑧ PWA(#8, feat/8-pwa): 서비스 워커(업데이트 알림), 매니페스트, 아이콘, 설치 버튼. 허브 등록 남음
- ⑦ 채팅(#7, feat/7-chat): df_chat, df_send_chat(마이그레이션 2), 채팅 패널
- 실서버 시험(사용자 확인 뒤, 브라우저 1명과 봇 2명, 방 2개): 10초 방은 대부호 규칙과 추가 룰 5개로 3판 끝까지(시간 초과, 8 자르기, 무늬 묶기, 혁명, J 백, 몰락, 반칙 마무리, 판 결과, 자동 다음 판, 세션 결과). 60초 방은 손으로 낱장, 묶음, 패스, 조커 계단 위치 선택(`p_low` 반영 확인), 부호 쪽 교환(돌려줄 카드 고르기), 게임 중 채팅, 게임 중 나가기(남은 2명이면 세션 끝). 브라우저 세션으로 직접 쓰기와 내부 함수 호출이 모두 거절되고 손패, 교환은 본인 것만 보임
- 시험 중 고친 것: 봇이 version 이 그대로일 때 시간 초과를 안 부르던 것, 시계 오차로 남은 시간이 제한 시간보다 크게(61초) 보이던 것
- 게임 중 '나가기', 혼자 하기 '그만하기'는 화면 안에서 한 번 더 물음(브라우저 대화상자 안 씀)
- ⑤ Pages(#5): 사용자 승인 뒤 repo Variables 2개(`gh variable set`, 값은 .env.local 과 같음)와 Pages(소스 GitHub Actions) 설정. main 수동 배포 성공, https://khkim3115.github.io/Daifugo/ 응답 확인
- 리뷰 1회(③④⑥⑧⑦ 전체 diff, code-review medium): 혼자 하기 AI 워커 실패 때 멈춤(자동 행동과 메인 스레드 계산으로 이어 가게 수정), 채팅 엔터 두 번에 두 번 전송(보내는 중 막음), 내 메시지가 안 읽음에 셈(수정), 대기실 퇴장 때 서버만 채팅을 지워 화면이 어긋남(클라이언트도 비우고 다시 읽음)
- 남은 일(다음 SQL 변경 때): df_send_chat 의 10초 10개 제한이 동시 요청에는 새어 나감(FOR KEY SHARE 라 서로 안 막음). 사용자별 advisory lock 으로 바꿀 것
- ③④⑥⑧⑦ main squash 머지 끝(⑥ 은 온라인 AI 자리, ⑧ 은 허브 등록이 남아 이슈 열어 둠)
- 배포본(https://khkim3115.github.io/Daifugo/) 확인: 방 만들기, Realtime 연결, 나가면 방 삭제, 서비스 워커 동작, 콘솔 오류 없음
- 다음: ⑥ 온라인 AI 자리(df-ai), ⑧ 허브 등록, ⑨ 트레이 앱

- ① 레포 골격 완료(#1). git init, 커밋 작성자는 GitHub noreply 주소(레포 로컬 설정). 공개 레포 khkim3115/Daifugo, 이슈 #1~#9 생성
- ② core 규칙 엔진 완료(#2). src/core: cards(카드 번호 동결), rules(방 규칙 설정), play(패 모양, 이기기, 무늬 묶기, 스페이드 3), round(판 진행, 교환, 추가 룰, 시간 초과), session(계급, 점수), rng. 시험 94개(무작위 대국 불변식 포함). 리뷰 1회: 꾸민 Play 객체 거절, prevPlaces 검사, 바로 정리되는 패의 lock/J 백 이벤트 정리
