# Starts a real Ubuntu virtual machine in VirtualBox on a disposable Windows build machine, for the demo recording.
param([string]$Name = 'Ubuntu', [string]$Folder = "$env:RUNNER_TEMP\vm", [switch]$Boot)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Folder, work\demo | Out-Null
choco install virtualbox -y --no-progress | Select-Object -Last 3
$vbox = "$env:ProgramFiles\Oracle\VirtualBox\VBoxManage.exe"
& $vbox --version
$image = "$Folder\ubuntu.img"
curl.exe -fsSL -o $image https://cloud-images.ubuntu.com/minimal/releases/noble/release/ubuntu-24.04-minimal-cloudimg-amd64.img
choco install qemu-img -y --no-progress | Select-Object -Last 2
qemu-img convert -O vdi $image "$Folder\ubuntu.vdi"
& $vbox modifymedium disk "$Folder\ubuntu.vdi" --resize 10000
@'
#cloud-config
hostname: ubuntu
users:
  - name: sara
    shell: /bin/bash
    sudo: ALL=(ALL) NOPASSWD:ALL
    lock_passwd: false
    plain_text_passwd: demo
write_files:
  # A plain text screen, without start-up messages, is easier to read in a recording.
  - path: /etc/modprobe.d/plain-screen.conf
    content: |
      blacklist vmwgfx
      blacklist vboxvideo
  - path: /etc/default/grub.d/99-screen.cfg
    content: |
      GRUB_GFXMODE=640x480
      GRUB_GFXPAYLOAD_LINUX=640x480
  - path: /etc/sysctl.d/99-quiet.conf
    content: |
      kernel.printk = 1 1 1 1
  - path: /etc/systemd/system/demo-ready.service
    content: |
      [Unit]
      After=getty@tty1.service multi-user.target
      ConditionPathExists=/etc/demo-prepared
      [Service]
      Type=oneshot
      ExecStart=/bin/sh -c "sleep 6; echo DEMO-READY > /dev/ttyS0"
      [Install]
      WantedBy=graphical.target
runcmd:
  - update-grub
  - touch /home/sara/.hushlogin /etc/demo-prepared
  - systemctl enable demo-ready.service
  - systemctl disable --now snapd.service snapd.socket unattended-upgrades.service
power_state:
  mode: reboot
'@ -replace "`r", '' | Set-Content -NoNewline "$Folder\user-data"
"instance-id: demo`nlocal-hostname: ubuntu`n" | Set-Content -NoNewline "$Folder\meta-data"
python -m pip install -q pycdlib
@"
import pycdlib, io, sys
iso = pycdlib.PyCdlib(); iso.new(joliet=3, rock_ridge='1.09', vol_ident='cidata')
for short, name in (('USERDATA', 'user-data'), ('METADATA', 'meta-data')):
    data = open(r'$Folder' + '\\' + name, 'rb').read()
    iso.add_fp(io.BytesIO(data), len(data), '/' + short + '.;1', rr_name=name, joliet_path='/' + name)
iso.write(r'$Folder' + '\\seed.iso')
"@ | python -
& $vbox createvm --name $Name --ostype Ubuntu_64 --register
& $vbox modifyvm $Name --memory 2048 --cpus 1 --paravirt-provider kvm --vram 16 --graphicscontroller vmsvga --nic1 nat --audio-enabled off --uart1 0x3F8 4 --uartmode1 file "$Folder\serial.log"
& $vbox storagectl $Name --name IDE --add ide --controller PIIX4
& $vbox storageattach $Name --storagectl IDE --port 0 --device 0 --type hdd --medium "$Folder\ubuntu.vdi"
& $vbox storageattach $Name --storagectl IDE --port 1 --device 0 --type dvddrive --medium "$Folder\seed.iso"
& $vbox setextradata global GUI/SuppressMessages all
& $vbox setextradata global GUI/MaxGuestResolution any
& $vbox setextradata $Name GUI/ShowMiniToolBar false
foreach ($bar in 'MenuBar', 'StatusBar') { & $vbox setextradata $Name "GUI/$bar/Enabled" false }
if ($Boot) {
  # Start it and sign in, as the person would, before the recording begins.
  # The build machine sometimes refuses to create a virtual machine the first time.
  for ($try = 1; $try -le 5; $try++) {
    & $vbox startvm $Name --type $(if ($env:VM_START -eq 'separate') { 'headless' } else { 'gui' }); Start-Sleep 6
    if ((& $vbox showvminfo $Name --machinereadable) -match '^VMState="running"') { break }
    if ($try -eq 5) { throw 'The virtual machine could not start.' }
    Get-Process VirtualBoxVM -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 10
  }
  for ($i = 0; $i -lt 50; $i++) { Start-Sleep 5; if ((Get-Content "$Folder\serial.log" -Raw -ErrorAction SilentlyContinue) -match 'DEMO-READY') { "Ready after $($i * 5) seconds"; break } }
  if ($i -ge 50) { Get-Content "$Folder\serial.log" -Tail 25 }
  foreach ($line in 'sara', 'demo', 'clear') { & $vbox controlvm $Name keyboardputstring "$line`n"; Start-Sleep 5 }
  if ($env:VM_START -eq 'separate') { & $vbox startvm $Name --type separate; Start-Sleep 8 }
  & $vbox controlvm $Name screenshotpng work\demo\vm.png
  Get-Content "$Folder\serial.log" -ErrorAction SilentlyContinue | Select-String 'framebuffer|drm|simple|vesa|Command line' | Select-Object -Last 12
  if ($i -ge 50) { throw 'Ubuntu did not finish starting.' }
}
