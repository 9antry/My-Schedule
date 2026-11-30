; 제거할 때 PC를 켤 때 자동 실행(로그인 항목)도 지운다(v0.2 9단계, src/main/login-item.js).
; 값 이름은 앱 ID(com.my-schedule.desktop)다. 업데이트로 다시 설치하는 중(isUpdated)에는 지우지 않는다.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.my-schedule.desktop"
  ${endIf}
!macroend
