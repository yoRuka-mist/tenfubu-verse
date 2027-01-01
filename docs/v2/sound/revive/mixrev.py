import numpy as np,subprocess,sys
sys.path.insert(0,"C:/Users/yoRuka/AppData/Local/Temp/claude/s/584074905965/scratchpad")
from env import load,show
SR=44100; O="D:/Dev/tools/audio-studio-mcp/outputs/"; L=int(2.7*SR); D="D:/Dev/_wt/claude-cardgame-cardvoice/docs/v2/sound/revive/"; B=.56
import os; os.makedirs(D,exist_ok=True)
def nz(a): return a/np.abs(a).max()
def put(o,a,at,g): i=int(at*SR); n=min(len(a),L-i); o[i:i+n]+=a[:n]*g
o=np.zeros((L,2))
s=load(O+"revive_suck_v3.wav"); e=int(1.28*SR); s=nz(s[e-int((B+.02)*SR):e]); s*=(np.linspace(.12,1,len(s))**1.3)[:,None]; s[-int(.025*SR):]*=np.linspace(1,0,int(.025*SR))[:,None]; put(o,s,0,.62)
b=load(O+"revive_burst_v2.wav"); b=nz(b[int(.010*SR):]); b=.75*b+.25*np.tanh(b*4); b[-int(.6*SR):]*=np.linspace(1,0,int(.6*SR))[:,None]**1.5; put(o,b,B,.85)
t=load(O+"title_taiko_v3.wav"); m=np.abs(t).max(1); t=nz(t[max(0,int(np.argmax(m>m.max()*.1))-40):]); t=.65*t+.35*np.tanh(t*5); put(o,t[:int(1.2*SR)]*np.linspace(1,0,int(1.2*SR))[:,None]**1.4,B,.75)
g=load(O+"title_bell_v3.wav"); m=np.abs(g).max(1); g=nz(g[max(0,int(np.argmax(m>m.max()*.1))-40):]); idx=np.arange(0,len(g)-1,.5); g=np.stack([np.interp(idx,np.arange(len(g)),g[:,c]) for c in (0,1)],1); g=g[:int(1.9*SR)]; g[-int(.9*SR):]*=np.linspace(1,0,int(.9*SR))[:,None]; put(o,g,B+.10,.20)
o=np.tanh(o*1.2); o=o/np.abs(o).max()*10**(-1.5/20)
f="D:/Dev/_wt/claude-cardgame-cardvoice/game/public/se/revive.mp3"; subprocess.run(["ffmpeg","-v","error","-y","-f","f32le","-ar",str(SR),"-ac","2","-i","-","-b:a","160k",f],input=o.astype(np.float32).tobytes(),check=True); show(f)
