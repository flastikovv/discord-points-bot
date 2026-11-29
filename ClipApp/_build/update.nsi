; Обновление ClipApp: заменяет файлы программы (app\*.py и app\ui\*) в уже установленном ClipApp.
; Настройки, пресеты, баннеры, runtime и ключи не трогаются.
Unicode true
SetCompressor /SOLID lzma
!include "MUI2.nsh"

!ifndef VERSION
  !define VERSION "1.1"
!endif

Name "Обновление ClipApp ${VERSION}"
OutFile "..\ClipApp-Update-${VERSION}.exe"
RequestExecutionLevel user
InstallDir "E:\ClipApp"
InstallDirRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ClipApp" "InstallLocation"
BrandingText "ClipApp ${VERSION}"

!define MUI_ICON "update.ico"
!define MUI_DIRECTORYPAGE_TEXT_TOP "Папка, куда установлен ClipApp (в ней есть ClipApp.exe и папка app). Обычно это E:\ClipApp."
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\ClipApp.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить ClipApp"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "Russian"

Function .onVerifyInstDir
  IfFileExists "$INSTDIR\app\server.py" ok
    Abort
  ok:
FunctionEnd

Section "Update"
  ; файлы .py не блокируются запущенным ClipApp — после обновления его достаточно перезапустить
  ; резервная копия старых файлов
  CreateDirectory "$INSTDIR\app\_backup_update"
  CopyFiles /SILENT "$INSTDIR\app\*.py" "$INSTDIR\app\_backup_update"
  CreateDirectory "$INSTDIR\app\_backup_update\ui"
  CopyFiles /SILENT "$INSTDIR\app\ui\*.*" "$INSTDIR\app\_backup_update\ui"
  SetOutPath "$INSTDIR\app"
  File "..\app\engine.py"
  File "..\app\server.py"
  File "..\app\llm.py"
  File "..\app\make_test_banner.py"
  SetOutPath "$INSTDIR\app\ui"
  File "..\app\ui\index.html"
  File "..\app\ui\app.js"
  File "..\app\ui\layout.js"
  File "..\app\ui\simple.js"
  File "..\app\ui\videos.js"
  File "..\app\ui\streamers.js"
  File "..\app\ui\trim.js"
  File "..\app\ui\style.css"
SectionEnd
