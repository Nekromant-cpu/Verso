"""Rebuild the two small desktop launchers on x86-64 Linux, without npm."""
import os
import re
import struct
import subprocess as sp
from pathlib import Path
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parent.parent
assets = root / 'assets'
lib = os.getenv('MINGW64_LIB', '/usr/x86_64-w64-mingw32/sys-root/mingw/lib')
def run(*args):
    return sp.check_output(args)

def icon_data():
    # PNG representations inside the ICO keep both the launcher and the website small.
    images = []
    for side in [16,24,32,48,64,128,256]:
        png = run('rsvg-convert','-w',str(side),'-h',str(side),assets/'verso.svg')
        images.append((side,png))
    head = struct.pack('<HHH',0,1,len(images))
    ico, group = bytearray(head), bytearray(head)
    offset = 6 + 16 * len(images)
    for index,(side,png) in enumerate(images,1):
        info = struct.pack('<BBBBHHI',side%256,side%256,0,0,1,32,len(png))
        ico.extend(info + struct.pack('<I',offset))
        group.extend(info + struct.pack('<H',index))
        offset += len(png)
    (assets/'verso.png').write_bytes(images[-1][1])
    (assets/'Verso.ico').write_bytes(ico + b''.join(blob for _,blob in images))
    return {3:{i:{0:blob} for i,(_,blob) in enumerate(images,1)},14:{1:{0:group}}}

def resources(tree,base):
    # Windows PE resources are ordered by type, numeric ID and language.
    buf = bytearray()
    def entry(item):
        pos=len(buf)
        if isinstance(item,dict):
            buf.extend(struct.pack('<IIHHHH',0,0,0,0,0,len(item)))
            index=len(buf)
            buf.extend(bytes(8*len(item)))
            for key,child in sorted(item.items()):
                struct.pack_into('<II',buf,index,key,entry(child))
                index+=8
            return pos | 0x80000000
        buf.extend(struct.pack('<IIII',base+pos+16,len(item),0,0))
        buf.extend(item)
        buf.extend(bytes(-len(buf)%4))
        return pos
    entry(tree)
    return buf

with TemporaryDirectory() as work:
    os.chdir(work)
    flags = ['-Wall','-Wextra','-Werror','-Os']
    run('gcc',*flags,'-s','-o','linux',root/'native/linux.c')
    runtime=bytearray(Path('linux').read_bytes())
    runtime[8:11]=b'AI\x02'
    (assets/'linux-launcher.bin').write_bytes(runtime)

    run('gcc',*flags,'-mabi=ms','-mno-red-zone','-fshort-wchar','-fno-asynchronous-unwind-tables',
        '-fno-stack-protector','-fpie','-ffreestanding','-fno-ident','-c',root/'native/windows.c','-o','win.o')
    tree=icon_data()
    base=0
    for attempt in range(2):
        Path('icons').write_bytes(resources(tree,base))
        run('objcopy','-I','binary','-O','pe-x86-64','-B','i386:x86-64','--rename-section',
            '.data=.rsrc,alloc,load,readonly,data,contents','icons','icons.o')
        run('ld','-mi386pep','-e','start','--subsystem','windows:6.0','--no-insert-timestamp',
            '--image-base','0x140000000','--dynamicbase','--nxcompat','--high-entropy-va',
            '-s','-o','win.exe','win.o','icons.o','-L'+lib,
            '-lkernel32','-lshell32','-luser32','-lwinhttp','-lcrypt32','-lole32')
        info=run('objdump','-h','win.exe').decode()
        rva=int(re.search(r'\.rsrc\s+\w+\s+([0-9a-fA-F]+)',info)[1],16)-0x140000000
        if attempt and rva!=base: raise RuntimeError('Resource layout changed')
        base=rva
    extracted=run('wrestool','-x','-t','14','win.exe')
    if not extracted.startswith(b'\x00\x00\x01\x00\x07\x00'):
        raise RuntimeError('Could not read the 7 icon sizes')
    (assets/'windows-launcher.bin').write_bytes(Path('win.exe').read_bytes())
