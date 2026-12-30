"""Read-only Windows MIDI probe. Lists ports by default; --read performs only
universal identity inquiry and current PCM-program dump requests. No sound writes.
Python standard library only. Captures stay under the ignored research folder.
"""
import ctypes as c
from ctypes import wintypes as w
import sys
import time
from pathlib import Path

winmm = c.WinDLL('winmm')
class InCaps(c.Structure):
    _fields_=[('mid',w.WORD),('pid',w.WORD),('version',w.DWORD),('name',w.WCHAR*32),('support',w.DWORD)]
class OutCaps(c.Structure):
    _fields_=[('mid',w.WORD),('pid',w.WORD),('version',w.DWORD),('name',w.WCHAR*32),('technology',w.WORD),('voices',w.WORD),('notes',w.WORD),('channelMask',w.WORD),('support',w.DWORD)]
class Header(c.Structure):
    _fields_=[('data',c.c_void_p),('length',w.DWORD),('recorded',w.DWORD),('user',c.c_size_t),('flags',w.DWORD),('next',c.c_void_p),('reserved',c.c_size_t),('offset',w.DWORD),('reserved2',c.c_size_t*8)]
inputs=[];outputs=[]
for i in range(winmm.midiInGetNumDevs()):
    caps=InCaps();winmm.midiInGetDevCapsW(i,c.byref(caps),c.sizeof(caps));inputs.append((i,caps.name))
for i in range(winmm.midiOutGetNumDevs()):
    caps=OutCaps();winmm.midiOutGetDevCapsW(i,c.byref(caps),c.sizeof(caps));outputs.append((i,caps.name))
print('Inputs:',inputs,flush=True);print('Outputs:',outputs,flush=True)
if '--read' not in sys.argv:sys.exit(0)
matching=lambda ports:[port for port in ports if any(name in port[1].lower() for name in ['behringer','umc'])]
ins=matching(inputs);outs=matching(outputs)
if len(ins)!=1 or len(outs)!=1:sys.exit('No unique Behringer input/output pair; no MIDI messages sent.')
Path('research').mkdir(exist_ok=True)
messages=[];accepting=True
@c.WINFUNCTYPE(None,c.c_void_p,w.UINT,c.c_size_t,c.c_size_t,c.c_size_t)
def callback(handle,msg,user,param1,param2):
    if msg==0x3c4:
        header=c.cast(param1,c.POINTER(Header)).contents
        if header.recorded:messages.append(bytes(c.string_at(header.data,header.recorded)))
        header.recorded=0
        if accepting:winmm.midiInAddBuffer(c.c_void_p(handle),c.byref(header),c.sizeof(Header))
def check(code,label):
    if code:raise RuntimeError(f'{label}: Windows MIDI error {code}')
inp=c.c_void_p();out=c.c_void_p();buffer=c.create_string_buffer(262144);header=Header(data=c.cast(buffer,c.c_void_p),length=len(buffer))
try:
    check(winmm.midiInOpen(c.byref(inp),ins[0][0],callback,0,0x30000),'Open input')
    check(winmm.midiOutOpen(c.byref(out),outs[0][0],0,0,0),'Open output')
    check(winmm.midiInPrepareHeader(inp,c.byref(header),c.sizeof(header)),'Prepare input')
    check(winmm.midiInAddBuffer(inp,c.byref(header),c.sizeof(header)),'Queue input')
    check(winmm.midiInStart(inp),'Start input')
    def send(data):
        buf=c.create_string_buffer(bytes(data));hdr=Header(data=c.cast(buf,c.c_void_p),length=len(data))
        check(winmm.midiOutPrepareHeader(out,c.byref(hdr),c.sizeof(hdr)),'Prepare output')
        check(winmm.midiOutLongMsg(out,c.byref(hdr),c.sizeof(hdr)),'Send read request')
        deadline=time.monotonic()+4
        while not hdr.flags&1 and time.monotonic()<deadline:time.sleep(.01)
        if not hdr.flags&1:winmm.midiOutReset(out)
        winmm.midiOutUnprepareHeader(out,c.byref(hdr),c.sizeof(hdr))
    send([0xf0,0x7e,0x7f,6,1,0xf7]);time.sleep(2)
    identities=[m for m in messages if len(m)>=15 and m[:2]==bytes([0xf0,0x7e]) and m[3:10]==bytes([6,2,0x42,0x3b,0,0x20,0])]
    if not identities:sys.exit('No TR-Rack identity reply. Received: '+str([m[:20].hex(' ') for m in messages]))
    channel=identities[-1][2];print('TR-Rack identified on channel',channel+1,flush=True);messages.clear()
    send([0xf0,0x42,0x30+channel,0x3b,0x10,0,0xf7]);time.sleep(3)
    programs=[m for m in messages if len(m)==502 and m[:6]==bytes([0xf0,0x42,0x30+channel,0x3b,0x40,0]) and m[-1]==0xf7]
    if programs:
        Path('research/hardware-current.syx').write_bytes(programs[-1]);print('Read-only PCM capture saved: research/hardware-current.syx (502 bytes)',flush=True)
    else:print('No complete PCM reply:',[(len(m),m[:20].hex(' ')) for m in messages],flush=True)
    if '--banks' in sys.argv:
        for bank in range(4):
            messages.clear();send([0xf0,0x42,0x30+channel,0x3b,0x1c,0x10|bank,0,0,0xf7]);deadline=time.monotonic()+45
            print(f'Reading bank {"ABCD"[bank]} (read-only)...',flush=True)
            while time.monotonic()<deadline and not any(len(m)==63352 and m[4]==0x4c for m in messages):time.sleep(.1)
            banks=[m for m in messages if len(m)==63352 and m[4]==0x4c and m[6]==0x10|bank and m[-1]==0xf7]
            if not banks:raise RuntimeError(f'Bank {"ABCD"[bank]} did not return a complete dump; stopping reads.')
            Path(f'research/hardware-bank-{"ABCD"[bank]}.syx').write_bytes(banks[-1]);print(f'Bank {"ABCD"[bank]} captured (128 programs).',flush=True)
finally:
    accepting=False
    if inp.value:
        winmm.midiInStop(inp);winmm.midiInReset(inp);winmm.midiInUnprepareHeader(inp,c.byref(header),c.sizeof(header));winmm.midiInClose(inp)
    if out.value:winmm.midiOutReset(out);winmm.midiOutClose(out)
