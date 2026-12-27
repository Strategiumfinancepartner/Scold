; Removes what Scold's Windows settings may have added for this user.
; An update runs the old uninstaller too, and must keep these.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Fluffy Scold"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Fluffy Scold"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.txt\shell\Scold"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.md\shell\Scold"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.csv\shell\Scold"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.json\shell\Scold"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.docx\shell\Scold"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\Scold"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xlsx\shell\Scold"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pptx\shell\Scold"
  ${endIf}
!macroend

; Leaves one Scold on the PC. An older copy "for all users" used to stay installed, and stay open,
; when a new one was installed for one user, so people kept seeing the old version.
!macro customInstall
  ; The new files are in place and not started yet, so any Scold still open is another copy.
  nsExec::Exec `"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}" /FI "USERNAME eq %USERNAME%"`
  Pop $0

  ${if} $installMode != "all"
    ReadRegStr $R7 HKLM "${UNINSTALL_REGISTRY_KEY}" UninstallString
    ReadRegStr $R8 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${if} $R7 != ""
    ${andIf} $R8 != ""
    ${andIf} $R8 != $INSTDIR
    ${andIf} ${FileExists} "$R8\${APP_EXECUTABLE_FILENAME}"
      MessageBox MB_YESNO|MB_ICONQUESTION "An older Fluffy Scold is also installed on this PC, for all users:$\r$\n$R8$\r$\n$\r$\nRemove it, so that the new version opens? Your chats, keys and settings stay. Windows will ask for permission." /SD IDYES IDNO scoldOldCopyDone
      !insertmacro GetInQuotes $R9 "$R7"
      !insertmacro copyFile "$R9" "$PLUGINSDIR\old-all-users.exe"
      ClearErrors
      ExecShellWait "runas" "$PLUGINSDIR\old-all-users.exe" "/S /KEEP_APP_DATA /allusers --updated _?=$R8"
      ${if} ${FileExists} "$R8\${APP_EXECUTABLE_FILENAME}"
        MessageBox MB_OK|MB_ICONEXCLAMATION "The older Fluffy Scold is still installed. You can remove it in Windows Settings, under Installed apps." /SD IDOK
      ${endIf}
      scoldOldCopyDone:
    ${endIf}
  ${endIf}
!macroend
