Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID zlib
Name "brine companion"
OutFile "${OUTPUT}"
Icon "brine.ico"
UninstallIcon "brine.ico"
VIProductVersion "1.0.1.0"
VIAddVersionKey "ProductName" "brine companion"
VIAddVersionKey "FileDescription" "brine companion setup for Windows x64"
VIAddVersionKey "FileVersion" "1.0.1"
VIAddVersionKey "LegalCopyright" "brine contributors"
!include "MUI2.nsh"
!include "x64.nsh"
!include "Sections.nsh"
!ifdef TESTHOME
  InstallDir "${TESTHOME}\App"
  !define REG "Software\BrineSetupFixture-${TESTID}"
  !define RUN "${REG}\Startup"
  !define LINK "${TESTHOME}\brine companion.lnk"
!else
  InstallDir "$LOCALAPPDATA\Programs\brine companion"
  !define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\BrineCompanion"
  !define RUN "Software\Microsoft\Windows\CurrentVersion\Run"
  !define LINK "$SMPROGRAMS\brine companion.lnk"
!endif

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Talk to brine in Minecraft"
!define MUI_WELCOMEPAGE_TEXT "Install once for this Windows account. brine looks for its client mod in local Modrinth, CurseForge, Prism and default Minecraft folders.$\r$\n$\r$\nUse chat or hold F8 in private singleplayer. Speech and command processing start locally. Requests and results are saved in your local brine history. Codex is optional and off by default.$\r$\n$\r$\nSetup includes the client jars. You choose which one to put in your pack. Quit any other brine listener before continuing."
!insertmacro MUI_PAGE_WELCOME
!define MUI_COMPONENTSPAGE_TEXT_TOP "Choose how brine starts. You can always launch it from the Start menu."
!define MUI_COMPONENTSPAGE_NODESC
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Brine.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start brine in the system tray"
!define MUI_FINISHPAGE_SHOWREADME "$INSTDIR\Getting started.txt"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Show how to add brine to a pack"
!define MUI_FINISHPAGE_TEXT "Open the brine icon by the clock and choose Open client jars. Copy only the matching jar into your pack's mods folder and launch Minecraft.$\r$\n$\r$\nIn private singleplayer, wait for the greeting and try @brine help."
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro StopTray
  IfFileExists "$INSTDIR\Brine.exe" 0 stopped
  ExecWait '"$INSTDIR\Brine.exe" --stop' $0
  StrCmp $0 0 stopped
  MessageBox MB_ICONSTOP "Quit brine from the system tray, then try again." /SD IDOK
  Abort
  stopped:
!macroend

Section "brine companion and client jars" Core
  SectionIn RO
  IfFileExists "$INSTDIR\Brine.exe" 0 clean
  ReadRegStr $1 HKCU "${REG}" "DisplayIcon"
  StrCmp $1 "$INSTDIR\Brine.exe" verified
  MessageBox MB_ICONSTOP "A different application already uses this folder. Setup cannot continue." /SD IDOK
  Abort
  verified:
  !insertmacro StopTray
  clean:
  SetOutPath "$INSTDIR"
  File /r "payload\*"
  ReadRegStr $1 HKCU "${REG}" "DisplayVersion"
  StrCmp $1 "1.0.0" 0 current
  !include "remove-legacy.nsh"
  current:
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "${LINK}" "$INSTDIR\Brine.exe"
  WriteRegStr HKCU "${REG}" "DisplayName" "brine companion"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "1.0.1"
  WriteRegStr HKCU "${REG}" "Publisher" "brine contributors"
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\Brine.exe"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REG}" "NoModify" 1
  WriteRegDWORD HKCU "${REG}" "NoRepair" 1
  DeleteRegValue HKCU "${RUN}" "BrineCompanion"
SectionEnd

Section "Start brine when I sign in to Windows" Startup
  WriteRegStr HKCU "${RUN}" "BrineCompanion" '"$INSTDIR\Brine.exe" --login'
SectionEnd

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "brine requires 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  ; Preserve the sign-in choice for both silent and interactive upgrades.
  ReadRegStr $1 HKCU "${REG}" "DisplayIcon"
  StrCmp $1 "$INSTDIR\Brine.exe" 0 done
  ReadRegStr $2 HKCU "${RUN}" "BrineCompanion"
  StrCmp $2 "" 0 done
  !insertmacro UnselectSection ${Startup}
  done:
FunctionEnd

Section "Uninstall"
  !insertmacro StopTray
  DeleteRegValue HKCU "${RUN}" "BrineCompanion"
  DeleteRegKey HKCU "${REG}"
  Delete "${LINK}"
  !include "remove-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
