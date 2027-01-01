import sys,glob,subprocess,numpy as np
def load(f,sr=44100):
    r=subprocess.run(["ffmpeg","-v","error","-i",f,"-f","f32le","-ac","2","-ar",str(sr),"-"],capture_output=True).stdout
    return np.frombuffer(r,np.float32).reshape(-1,2).copy()
def show(f):
    a=load(f); m=np.abs(a).max(1); n=2205; e=[m[i:i+n].max() for i in range(0,len(m)-n+1,n)]; pk=m.max(); on=np.argmax(m>pk*.1)/44100
    ho=[i*.05 for i in range(1,len(e)) if e[i]>.25*pk and e[i]>1.9*e[i-1]]
    x=a.mean(1); s=np.abs(np.fft.rfft(x)); fr=np.fft.rfftfreq(len(x),1/44100); c=(s*fr).sum()/s.sum(); E=s**2; lo=E[fr<150].sum()/E.sum(); hi=E[fr>3000].sum()/E.sum()
    print(f"{f[-26:]:27s} 長さ{len(a)/44100:.2f} 出だし{on*1000:.0f}ms 立上り{ho} 重心{c:.0f}Hz 低{lo:.2f} 高{hi:.2f}", ''.join("▁▂▃▄▅▆▇█"[min(7,int(v/pk*7.99))] for v in e[:60]))
if __name__=="__main__":
    for f in sys.argv[1:]: show(f)
