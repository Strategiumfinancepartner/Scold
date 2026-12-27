# Installs the Store package with a throwaway certificate, starts it, and removes it again.
# Meant for a disposable Windows machine: it needs administrator rights.
$ErrorActionPreference = 'Stop'
$package = Resolve-Path 'dist/store/Scold-Store.appx'
$kit = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" | Sort-Object FullName | Select-Object -Last 1
if (-not $kit) { throw 'signtool.exe was not found.' }
$certificate = New-SelfSignedCertificate -Type Custom -Subject 'CN=Scold Test' -KeyUsage DigitalSignature -CertStoreLocation 'Cert:\CurrentUser\My' -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
$file = Join-Path $env:TEMP 'scold-test.cer'
Export-Certificate -Cert $certificate -FilePath $file | Out-Null
$trusted = Import-Certificate -FilePath $file -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople'
try {
  & $kit.FullName sign /fd SHA256 /sha1 $certificate.Thumbprint $package
  if ($LASTEXITCODE) { throw 'Signing failed.' }
  Add-AppxPackage -Path $package
  $installed = Get-AppxPackage -Name 'Scold.TestBuild'
  if (-not $installed) { throw 'The package did not install.' }
  Write-Host "ok - installs as $($installed.PackageFullName)"
  foreach ($name in 'FluffyDesktop.exe', 'FluffyVoice.exe', 'FluffyOffice.exe', 'FluffyGuard.exe', 'FluffyWatch.exe', 'FluffyCare.exe') {
    if (-not (Get-ChildItem $installed.InstallLocation -Recurse -Filter $name)) { throw "$name is missing from the package." }
  }
  Write-Host 'ok - holds the Windows helpers'
  Start-Process explorer.exe "shell:AppsFolder\$($installed.PackageFamilyName)!Scold"
  $deadline = (Get-Date).AddSeconds(60); $running = @()
  while ((Get-Date) -lt $deadline -and $running.Count -lt 3) {
    Start-Sleep -Milliseconds 500
    $running = @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($installed.InstallLocation) -and $_.ProcessName -eq 'Fluffy Scold' })
  }
  if ($running.Count -lt 3) { throw "The app did not start its windows. Processes: $($running.Count)" }
  Start-Sleep -Seconds 8
  $still = @(Get-Process -Id $running.Id -ErrorAction SilentlyContinue)
  if ($still.Count -lt 3) { throw 'The app closed again soon after it started.' }
  Write-Host "ok - starts from the Start menu entry and keeps running ($($still.Count) processes)"
  Get-Process -Name 'Fluffy Scold' | Where-Object { $_.Path -and $_.Path.StartsWith($installed.InstallLocation) } | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  Remove-AppxPackage -Package $installed.PackageFullName
  if (Get-AppxPackage -Name 'Scold.TestBuild') { throw 'The package did not uninstall.' }
  Write-Host 'ok - uninstalls'
} finally {
  Remove-Item "Cert:\LocalMachine\TrustedPeople\$($trusted.Thumbprint)" -ErrorAction SilentlyContinue
  Remove-Item "Cert:\CurrentUser\My\$($certificate.Thumbprint)" -ErrorAction SilentlyContinue
}
