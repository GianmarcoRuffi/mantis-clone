"""Run the installer acceptance test in a fresh offline x64 Windows Evaluation VM."""
import argparse
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import time

source = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('--os-iso', required=True, type=Path)
parser.add_argument('--kit-iso', required=True, type=Path)
parser.add_argument('--work', required=True, type=Path)
args = parser.parse_args()
os_iso, kit_iso, work = (p.resolve() for p in (args.os_iso, args.kit_iso, args.work))
work.mkdir(mode=0o700)  # A new directory prevents overwriting any existing guest.
os.chdir(work)


def run(*command):
    return subprocess.run(command, check=True)


def monitor(command):
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(3)
        sock.connect('monitor')
        sock.recv(4096)
        sock.sendall((command + '\n').encode())
        time.sleep(0.15)


template = (source / 'Autounattend.xml').read_text()
for account in ('USER', 'ADMIN'):
    template = template.replace('__' + account + '_PASSWORD__', secrets.token_urlsafe(28))
Path('Autounattend.xml').write_text(template)
Path('MantisTest.cmd').write_bytes(
    b"@echo off\r\n"
    b"for %%D in (D E F G H I J) do if exist %%D:\\desktop.ps1 "
    b"powershell -NoProfile -ExecutionPolicy Bypass -Command "
    b"\"Start-Process -FilePath powershell.exe -Verb RunAs -Wait "
    b"-ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','%%D:\\desktop.ps1')\"\r\n"
)
with open('answer.img', 'wb') as target:
    target.truncate(64 * 1024**2)
run('mkfs.fat', '-n', 'MANTISQA', 'answer.img')
run('mcopy', '-i', 'answer.img', 'Autounattend.xml', 'MantisTest.cmd', source / 'desktop.ps1', '::/')
Path('Autounattend.xml').unlink()
run('qemu-img', 'create', '-f', 'qcow2', 'os.qcow2', '70G')
ovmf = Path('/usr/share/OVMF')
shutil.copy(ovmf / 'OVMF_VARS_4M.ms.fd', 'uefi.fd')
Path('tpm').mkdir()
tpm = subprocess.Popen(['swtpm', 'socket', '--tpm2', '--tpmstate', 'dir=tpm', '--ctrl', 'type=unixio,path=tpm.sock'])
try:
    while not Path('tpm.sock').exists():
        if tpm.poll() is not None:
            raise RuntimeError('Avvio TPM fallito')
        time.sleep(0.2)
    vm = subprocess.Popen([
        'qemu-system-x86_64', '-machine', 'q35,accel=kvm,smm=on', '-cpu', 'host',
        '-smp', '2,sockets=1,cores=2,threads=1', '-m', '4608', '-nic', 'none', '-display', 'none',
        '-global', 'driver=cfi.pflash01,property=secure,value=on',
        '-drive', f'if=pflash,format=raw,unit=0,readonly=on,file={ovmf}/OVMF_CODE_4M.secboot.fd',
        '-drive', 'if=pflash,format=raw,unit=1,file=uefi.fd',
        '-drive', 'if=none,file=os.qcow2,format=qcow2,id=os', '-device', 'ide-hd,drive=os,bus=ide.0,bootindex=1',
        '-drive', f'if=none,file={os_iso},media=cdrom,readonly=on,id=iso', '-device', 'ide-cd,drive=iso,bus=ide.1,bootindex=2',
        '-drive', f'if=none,file={kit_iso},media=cdrom,readonly=on,id=kit', '-device', 'ide-cd,drive=kit,bus=ide.2',
        '-device', 'qemu-xhci', '-drive', 'if=none,file=answer.img,format=raw,id=answer', '-device', 'usb-storage,drive=answer,removable=on',
        '-chardev', 'socket,id=tpm,path=tpm.sock', '-tpmdev', 'emulator,id=t0,chardev=tpm', '-device', 'tpm-tis,tpmdev=t0',
        '-monitor', 'unix:monitor,server=on,wait=off',
    ])
    try:
        started = time.monotonic()
        while vm.poll() is None:
            elapsed = time.monotonic() - started
            if shutil.disk_usage(work).free < 256 * 1024**2:
                raise RuntimeError('Spazio esaurito sul disco host del collaudo')

            if Path('monitor').exists():
                if elapsed < 22:
                    monitor('sendkey spc')
                monitor('screendump screen.ppm')
            if elapsed > 45 * 60:
                raise TimeoutError('Il guest non ha concluso il collaudo')
            time.sleep(1 if elapsed < 22 else 20)
        if vm.returncode:
            raise RuntimeError(f'QEMU exit {vm.returncode}')
    finally:
        if vm.poll() is None:
            vm.terminate()
            vm.wait()
finally:
    tpm.terminate()
    tpm.wait()
run('mcopy', '-i', 'answer.img', '::/results.txt', 'results.txt')
run('mcopy', '-i', 'answer.img', '::/state.txt', 'state.txt')
print(Path('results.txt').read_text(encoding='utf-8-sig', errors='replace')[-2300:])
if Path('state.txt').read_text().strip() != 'PASS':
    raise RuntimeError('Collaudo desktop fallito')
