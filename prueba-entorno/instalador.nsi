; Instalador de la prueba de entorno. Instala por usuario, sin preguntar carpeta ni pedir administrador.
Unicode true
!include "MUI2.nsh"

!define NOMBRE "Gálibos (prueba de entorno)"
!define CLAVE "GalibosPrueba"
; VERSION, CARGA (carpeta con node y app) y SALIDA llegan desde construir.sh con -D.
!macro Requiere NOMBRE
  !ifndef ${NOMBRE}
    !error "Falta ${NOMBRE}: construye el kit con construir.sh"
  !endif
!macroend
!insertmacro Requiere VERSION
!insertmacro Requiere CARGA
!insertmacro Requiere SALIDA
!define DESINSTALAR "Software\Microsoft\Windows\CurrentVersion\Uninstall\${CLAVE}"

Name "${NOMBRE}"
OutFile "${SALIDA}/GalibosPrueba-Setup-${VERSION}.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\${CLAVE}"
SetCompressor /SOLID lzma
ShowInstDetails nevershow
BrandingText "${NOMBRE} ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=0 "ProductName" "${NOMBRE}"
VIAddVersionKey /LANG=0 "FileDescription" "Instalador de ${NOMBRE}"
VIAddVersionKey /LANG=0 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "LegalCopyright" "AGPL-3.0"

!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Abrir la prueba ahora"
!define MUI_FINISHPAGE_RUN_FUNCTION Lanzar
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

!macro DetenerServidor
  IfFileExists "$INSTDIR\node\node.exe" 0 +3
    nsExec::Exec '"$INSTDIR\node\node.exe" "$INSTDIR\app\servidor.mjs" --apagar'
    Pop $0
!macroend

Function Lanzar
  ExecShell "" "$INSTDIR\node\node.exe" '"$INSTDIR\app\servidor.mjs"' SW_SHOWMINIMIZED
FunctionEnd

Section "Instalar"
  !insertmacro DetenerServidor
  ; Instalación limpia: no quedan ficheros de versiones anteriores.
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${CARGA}/*"
  WriteUninstaller "$INSTDIR\desinstalar.exe"

  CreateShortCut "$SMPROGRAMS\${NOMBRE}.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\app\servidor.mjs"' \
    "$INSTDIR\node\node.exe" 0 SW_SHOWMINIMIZED
  CreateShortCut "$DESKTOP\${NOMBRE}.lnk" "$INSTDIR\node\node.exe" '"$INSTDIR\app\servidor.mjs"' \
    "$INSTDIR\node\node.exe" 0 SW_SHOWMINIMIZED

  WriteRegStr HKCU "${DESINSTALAR}" "DisplayName" "${NOMBRE}"
  WriteRegStr HKCU "${DESINSTALAR}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${DESINSTALAR}" "Publisher" "free-rail-gauging"
  WriteRegStr HKCU "${DESINSTALAR}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${DESINSTALAR}" "DisplayIcon" "$INSTDIR\node\node.exe"
  WriteRegStr HKCU "${DESINSTALAR}" "UninstallString" '"$INSTDIR\desinstalar.exe"'
  WriteRegDWORD HKCU "${DESINSTALAR}" "NoModify" 1
  WriteRegDWORD HKCU "${DESINSTALAR}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro DetenerServidor
  Delete "$SMPROGRAMS\${NOMBRE}.lnk"
  Delete "$DESKTOP\${NOMBRE}.lnk"
  RMDir /r "$INSTDIR"
  RMDir /r "$LOCALAPPDATA\${CLAVE}"
  DeleteRegKey HKCU "${DESINSTALAR}"
SectionEnd
