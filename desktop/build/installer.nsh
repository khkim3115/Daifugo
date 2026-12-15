; electron-builder NSIS 사용자 스크립트(package.json build.nsis.include)
; 제거할 때 로그인 항목(자동 실행) 값을 지움. 업데이트로 다시 설치할 때는 건드리지 않음
; 값 이름은 desktop/lib/autostart.cjs 의 AUTOSTART_NAME(= appId). 시험은 desktop/lib/packConfig.test.ts
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.khkim.daifugo"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.khkim.daifugo"
  ${endIf}
!macroend
