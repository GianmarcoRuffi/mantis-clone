#!/usr/bin/env python3
"""Offline QEMU laboratory. See docs/windows-lab.md."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import struct
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / '.legacy-local/windows-lab'
SOURCE = ROOT.parent / 'Mantis'
ISO_NAME = '19044.1288.211006-0501.21h2_release_svc_refresh_CLIENT_LTSC_EVAL_x86FRE_en-us.iso'
URL = 'https://software-download.microsoft.com/download/db/444969d5-f34g-4e03-ac9d-1f9786c69161/' + ISO_NAME
SHA = 'aa72ffc89fa544f2f6f6771c85478eeb7b59bfe6cbdeaa05493042d4a0a856d6'
ENV = dict(os.environ)
ENV['LD_LIBRARY_PATH'] = str(LAB / 'tools/usr/lib/x86_64-linux-gnu')
ENV['PATH'] = str(LAB / 'tools/usr/bin') + ':' + ENV['PATH']

def run(*args):
    subprocess.run([str(x) for x in args], check=True, env=ENV)

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()

def hashes():
    return {str(p.relative_to(SOURCE)): digest(p) for p in sorted(SOURCE.rglob('*')) if p.is_file()}

def idle():
    if (LAB / 'monitor.sock').exists():
        raise RuntimeError('VM attiva o socket residuo: arrestare la VM prima di continuare.')

def monitor(command):
    with socket.socket(socket.AF_UNIX) as s:
        s.settimeout(5)
        s.connect(str(LAB / 'monitor.sock'))
        s.recv(4096)
        s.sendall((command + '\n').encode())
        time.sleep(.2)
        s.recv(4096)

def prepare(iso):
    idle()
    target = LAB / 'windows.iso'
    if not target.exists():
        temp = LAB / 'windows.iso.partial'
        if iso:
            shutil.copyfile(iso, temp)
        else:
            print('Download ISO Microsoft (3.2 GiB)…', flush=True)
            urllib.request.urlretrieve(URL, temp)
        if digest(temp) != SHA:
            raise RuntimeError('SHA-256 ISO non valido; file parziale conservato per diagnosi.')
        temp.rename(target)
    if digest(target) != SHA:
        raise RuntimeError('ISO modificata o non valida.')
    if not (LAB / 'setup.qcow2').exists() and not (LAB / 'base.qcow2').exists():
        run('qemu-img', 'create', '-f', 'qcow2', LAB / 'setup.qcow2', '40G')
    print('ISO verificata. Avviare: python3 scripts/legacy-vm.py start --setup')

def start(setup):
    idle()
    if setup:
        if (LAB / 'base.qcow2').exists():
            raise RuntimeError('Base sigillata: preparazione con rete vietata.')
        disk = LAB / 'setup.qcow2'
    else:
        if not (LAB / 'base.qcow2').exists():
            raise RuntimeError('Prima completare Windows, spegnere e usare prepare --seal.')
        disk = LAB / 'session.qcow2'
        if not disk.exists():
            run('qemu-img', 'create', '-f', 'qcow2', '-F', 'qcow2', '-b', LAB / 'base.qcow2', disk)
        if not (LAB / 'input.iso').exists():
            raise RuntimeError('Manca input.iso: usare prepare --seal.')
        if not (LAB / 'exports.img').exists():
            with (LAB / 'exports.img').open('wb') as f:
                f.truncate(1024**3)
                mbr = bytearray(512)
                mbr[446:462] = struct.pack('<B3sB3sII', 0, b'\xfe\xff\xff', 0x0c, b'\xfe\xff\xff', 2048, 2097152 - 2048)
                mbr[510:512] = b'\x55\xaa'
                f.seek(0)
                f.write(mbr)
            run('mkfs.vfat', '--offset=2048', '-n', 'EXPORTS', LAB / 'exports.img')
    args = ['qemu-system-x86_64', '-enable-kvm', '-machine', 'pc', '-cpu', 'host', '-smp', '2', '-m', '3072', '-display', 'sdl', '-vga', 'std', '-drive', f'file={disk},format=qcow2,if=ide,index=0', '-monitor', f'unix:{LAB}/monitor.sock,server=on,wait=off', '-pidfile', str(LAB / 'qemu.pid'), '-daemonize']
    if setup:
        args += ['-nic', 'user', '-cdrom', str(LAB / 'windows.iso'), '-boot', 'order=dc']
    else:
        args += ['-nic', 'none', '-drive', f'file={LAB}/input.iso,media=cdrom,readonly=on,if=ide,index=2', '-drive', f'file={LAB}/exports.img,format=raw,if=ide,index=1']
    run(*args)

def seal():
    idle()
    if (LAB / 'base.qcow2').exists():
        raise RuntimeError('Base già sigillata; non verrà sovrascritta.')
    before = hashes()
    stage = LAB / 'input'
    if stage.exists():
        shutil.rmtree(stage)
    shutil.copytree(SOURCE, stage / 'Mantis')
    (stage / 'source-manifest.json').write_text(json.dumps(before, indent=2))
    run('xorriso', '-as', 'mkisofs', '-J', '-r', '-o', LAB / 'input.iso', stage)
    if before != hashes():
        raise RuntimeError('Sorgenti cambiati durante la copia.')
    (LAB / 'source-manifest.json').write_text(json.dumps(before, indent=2))
    (LAB / 'setup.qcow2').rename(LAB / 'base.qcow2')
    (LAB / 'base.qcow2').chmod(0o444)
    print('Base sigillata. I prossimi avvii saranno privi di rete.')

def collect():
    idle()
    if hashes() != json.loads((LAB / 'source-manifest.json').read_text()):
        raise RuntimeError('I file sorgente originali sono cambiati.')
    dest = LAB / 'collected' / time.strftime('%Y%m%d-%H%M%S')
    dest.mkdir(parents=True, exist_ok=False, mode=0o700)
    run('mcopy', '-s', '-i', str(LAB / 'exports.img') + '@@1048576', '::*', dest)
    entries = {str(p.relative_to(dest)): digest(p) for p in dest.rglob('*') if p.is_file()}
    (dest / 'manifest.json').write_text(json.dumps({'files': entries, 'isoSHA256': SHA, 'sourceUnchanged': True}, indent=2))
    print(dest)

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('command', choices=['doctor', 'prepare', 'start', 'stop', 'reset', 'collect'])
    p.add_argument('--iso', type=Path)
    p.add_argument('--setup', action='store_true')
    p.add_argument('--seal', action='store_true')
    a = p.parse_args()
    LAB.mkdir(parents=True, exist_ok=True, mode=0o700)
    LAB.chmod(0o700)
    if a.command == 'doctor':
        missing = [x for x in ['qemu-system-x86_64', 'qemu-img', 'xorriso', 'mcopy', 'mkfs.vfat'] if not shutil.which(x, path=ENV['PATH'])]
        if not os.access('/dev/kvm', os.R_OK | os.W_OK):
            missing.append('/dev/kvm accessibile')
        print('Prerequisiti mancanti: ' + ', '.join(missing) if missing else 'Prerequisiti OK')
        return bool(missing)
    if a.command == 'prepare':
        seal() if a.seal else prepare(a.iso)
    elif a.command == 'start':
        start(a.setup)
    elif a.command == 'stop':
        monitor('system_powerdown')
        print('Spegnimento richiesto. Attendere la chiusura della finestra.')
    elif a.command == 'reset':
        idle()
        (LAB / 'session.qcow2').unlink(missing_ok=True)
        print('Sessione rimossa; export conservati.')
    else:
        collect()
    return 0

if __name__ == '__main__':
    try:
        sys.exit(main())
    except (RuntimeError, OSError, subprocess.CalledProcessError) as e:
        print(str(e), file=sys.stderr)
        sys.exit(1)
