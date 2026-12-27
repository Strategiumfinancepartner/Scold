# Starts a real Ubuntu virtual machine in VirtualBox on a disposable Windows build machine, for the demo recording.
param([string]$Name = 'Ubuntu', [string]$Folder = "$env:RUNNER_TEMP\vm")
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Folder | Out-Null
choco install virtualbox -y --no-progress | Select-Object -Last 3
$vbox = "$env:ProgramFiles\Oracle\VirtualBox\VBoxManage.exe"
& $vbox --version
$image = "$Folder\ubuntu.img"
curl.exe -fsSL -o $image https://cloud-images.ubuntu.com/minimal/releases/noble/release/ubuntu-24.04-minimal-cloudimg-amd64.img
choco install qemu-img -y --no-progress | Select-Object -Last 2
qemu-img convert -O vdi $image "$Folder\ubuntu.vdi"
& $vbox modifymedium disk "$Folder\ubuntu.vdi" --resize 6000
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
      ExecStart=-/sbin/agetty --autologin sara --noclear %I linux
runcmd:
  - touch /home/sara/.hushlogin
  - systemctl daemon-reload
  - systemctl restart getty@tty1
  - [ sh, -c, "sleep 3; echo READY > /dev/ttyS0" ]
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
& $vbox modifyvm $Name --memory 2048 --cpus 2 --vram 16 --graphicscontroller vmsvga --nic1 nat --audio-enabled off --uart1 0x3F8 4 --uartmode1 file "$Folder\serial.log"
& $vbox storagectl $Name --name SATA --add sata
& $vbox storageattach $Name --storagectl SATA --port 0 --device 0 --type hdd --medium "$Folder\ubuntu.vdi"
& $vbox storageattach $Name --storagectl SATA --port 1 --device 0 --type dvddrive --medium "$Folder\seed.iso"
& $vbox setextradata global GUI/SuppressMessages all
& $vbox setextradata $Name GUI/ShowMiniToolBar false
