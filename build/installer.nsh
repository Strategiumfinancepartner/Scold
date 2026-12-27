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
