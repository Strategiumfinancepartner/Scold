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
    lock_passwd: true
write_files:
  - path: /etc/systemd/system/getty@tty1.service.d/autologin.conf
    content: |
      [Service]
      ExecStart=
      ExecStart=-/sbin/agetty --autologin sara --noclear --noissue %I linux
  # A plain text screen, without start-up messages, is easier to read in a recording.
  - path: /etc/modprobe.d/plain-screen.conf
    content: |
      blacklist vmwgfx
      blacklist vboxvideo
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
& $vbox setextradata $Name GUI/ShowMiniToolBar false
foreach ($bar in 'MenuBar', 'StatusBar') { & $vbox setextradata $Name "GUI/$bar/Enabled" false }
if ($Boot) {
  # Start it once and save it, so it opens at its prompt during the recording.
  & $vbox startvm $Name --type headless
  for ($i = 0; $i -lt 40; $i++) { Start-Sleep 5; if ((Get-Content "$Folder\serial.log" -Raw -ErrorAction SilentlyContinue) -match 'DEMO-READY') { "Ready after $($i * 5) seconds"; break } }
  if ($i -ge 40) { Get-Content "$Folder\serial.log" -Tail 25; & $vbox controlvm $Name screenshotpng work\demo\vm.png; throw 'Ubuntu did not finish starting.' }
  & $vbox controlvm $Name keyboardputstring "clear`n"; Start-Sleep 2
  & $vbox controlvm $Name screenshotpng work\demo\vm.png
  & $vbox controlvm $Name savestate
}
