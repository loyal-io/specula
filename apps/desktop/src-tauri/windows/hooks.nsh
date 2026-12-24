; Ganchos do instalador NSIS (docs/specs/004-instalador.md).
; Põe a pasta do Specula no PATH do usuário (para o comando `specula`) e a tira ao desinstalar.
; Só mexe na própria entrada; o resto do PATH fica como está.

Var SpPath
Var SpDir
Var SpHay
Var SpNeedle
Var SpNeedleLen
Var SpHayLen
Var SpPos
Var SpTmp
Var SpLeft
Var SpRight

!macro SPECULA_PATH_FUNCTIONS UN
  ; Procura `;pasta;` em `;Path;`. Entra: $SpPath e $SpDir. Sai: $SpPos (-1 se não tem) e $SpHay.
  Function ${UN}SpeculaFind
    StrCpy $SpHay ";$SpPath;"
    StrCpy $SpNeedle ";$SpDir;"
    StrLen $SpNeedleLen $SpNeedle
    StrLen $SpHayLen $SpHay
    StrCpy $SpPos 0
    loop:
      IntOp $SpTmp $SpPos + $SpNeedleLen
      IntCmp $SpTmp $SpHayLen 0 0 notfound
      StrCpy $SpTmp $SpHay $SpNeedleLen $SpPos
      StrCmp $SpTmp $SpNeedle found
      IntOp $SpPos $SpPos + 1
      Goto loop
    notfound:
      StrCpy $SpPos -1
    found:
  FunctionEnd
!macroend

!insertmacro SPECULA_PATH_FUNCTIONS ""
!insertmacro SPECULA_PATH_FUNCTIONS "un."

Function SpeculaAddPath
  StrCpy $SpDir "$INSTDIR"
  ReadRegStr $SpPath HKCU "Environment" "Path"
  Call SpeculaFind
  ; Já está no PATH (reinstalar por cima): não duplica.
  IntCmp $SpPos -1 add done done
  add:
    StrCmp $SpPath "" empty 0
    StrCpy $SpTmp $SpPath 1 -1
    StrCmp $SpTmp ";" 0 +3
      StrCpy $SpPath "$SpPath$SpDir"
      Goto write
    StrCpy $SpPath "$SpPath;$SpDir"
    Goto write
  empty:
    StrCpy $SpPath "$SpDir"
  write:
    WriteRegExpandStr HKCU "Environment" "Path" "$SpPath"
    SendMessage 0xFFFF 0x1A 0 "STR:Environment" /TIMEOUT=5000
  done:
FunctionEnd

Function un.SpeculaRemovePath
  StrCpy $SpDir "$INSTDIR"
  ReadRegStr $SpPath HKCU "Environment" "Path"
  Call un.SpeculaFind
  IntCmp $SpPos -1 done 0 0
  ; Tira `;pasta;` e deixa um `;` no lugar; depois descarta o `;` do começo e o do fim.
  StrCpy $SpLeft $SpHay $SpPos
  IntOp $SpTmp $SpPos + $SpNeedleLen
  StrCpy $SpRight $SpHay "" $SpTmp
  StrCpy $SpPath "$SpLeft;$SpRight"
  StrCpy $SpPath $SpPath "" 1
  StrCpy $SpTmp $SpPath 1 -1
  StrCmp $SpTmp ";" 0 +2
    StrCpy $SpPath $SpPath -1
  StrCmp $SpPath "" 0 write
    DeleteRegValue HKCU "Environment" "Path"
    Goto notify
  write:
    WriteRegExpandStr HKCU "Environment" "Path" "$SpPath"
  notify:
    SendMessage 0xFFFF 0x1A 0 "STR:Environment" /TIMEOUT=5000
  done:
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Call SpeculaAddPath
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  Call un.SpeculaRemovePath
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
!macroend
