# 장부

세션마다 한 절. 무엇을 했고, 어디서 멈췄고, 다음에 무엇을 할지 적음. 최신이 위.

## 2026-12-14 업무 PC

- ③ Supabase(#3, feat/3-supabase): df_ 테이블 5개, 손패 RLS, 서버 규칙 plpgsql, 공개 RPC, PGlite 대조(`npm run test:sql`, 깊은 모드 약 7.5분 통과). 마이그레이션 1, 2 를 사용자가 대시보드로 적용함. 스냅샷, 권한 매트릭스, 정의 해시(`npm run sql:defs`) 확인 끝
- ④ 온라인 화면(#4, feat/4-online-ui): 홈, 대기실, 게임 판, 교환, 판 결과, 세션 결과, multiplayerStore. 화면 확인용 봇 `scripts/bots.ts`(실서버에 익명 사용자와 방을 만드므로 쓰기 전에 사용자 확인). 실서버 시험 전
- ⑥ 혼자 하기(#6, feat/6-solo): AI 2~5명, 난이도 3단계, Web Worker. 온라인 빈자리 AI 는 Edge Function `df-ai` 로 하기로 함(PLAN 결정 기록), 아직 안 함
- ⑧ PWA(#8, feat/8-pwa): 서비스 워커(업데이트 알림), 매니페스트, 아이콘, 설치 버튼. 허브 등록 남음
- ⑦ 채팅(#7, feat/7-chat): df_chat, df_send_chat(마이그레이션 2), 채팅 패널
- 다음: 실서버 시험(사용자 확인 뒤), 이슈마다 리뷰 1회 뒤 main 으로 차례로 squash 머지, ⑤ Pages 설정과 repo Variables(사용자 확인 뒤)

- ① 레포 골격 완료(#1). git init, 커밋 작성자는 GitHub noreply 주소(레포 로컬 설정). 공개 레포 khkim3115/Daifugo, 이슈 #1~#9 생성
- ② core 규칙 엔진 완료(#2). src/core: cards(카드 번호 동결), rules(방 규칙 설정), play(패 모양, 이기기, 무늬 묶기, 스페이드 3), round(판 진행, 교환, 추가 룰, 시간 초과), session(계급, 점수), rng. 시험 94개(무작위 대국 불변식 포함). 리뷰 1회: 꾸민 Play 객체 거절, prevPlaces 검사, 바로 정리되는 패의 lock/J 백 이벤트 정리
