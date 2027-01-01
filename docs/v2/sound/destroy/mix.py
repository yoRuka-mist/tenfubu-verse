"""カードが壊れる音（game/public/se/destroy.mp3）を組み直す: python mix.py → out/destroy_A.mp3・destroy_B.mp3
前の音（old.mp3）は 4000Hz より上が 66% で耳に刺さった。200〜4000Hz を足し、上を丸める。
素材: 前の音・Sonniss GDC2026 の音（商用可・クレジット不要）"""
import subprocess
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfiltfilt
H = Path(__file__).resolve().parent; SR = 44100; N = int(1.25 * SR)
G = "F:/Creative/10_Library/Audio/SE・効果音/Sonniss/GDC2026/"
ICE = G + "Epic Stock Media - Tower Defense Game/ICEBrk_Skill Freeze Whoosh Break Impact Layered Movement Shatter 03_ESM_TDG.wav"
WOOD = G + "Epic Stock Media - Board Game - Sound Set Kit for Tabletop and Digital Games/GAMEBoard_Event Board Reset Organic Multiple Pieces Wood Small 02_ESM_BG.wav"
def load(p, semi=0, start=0.0):
    """semi 半音ぶん音程を変えて読む（下げると長くなる）"""
    b = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(start), "-i", str(p), "-af", f"aresample={SR},asetrate={SR * 2 ** (semi / 12):.0f},aresample={SR}", "-ac", "2", "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).reshape(-1, 2).astype(float)
def filt(x, kind, f, o=2): return sosfiltfilt(butter(o, f, kind, fs=SR, output="sos"), x, axis=0)
def put(out, x, at, gain):
    i = int(at * SR); x = x[:N - i]; out[i:i + len(x)] += x * gain / (np.abs(x).max() + 1e-9)
def save(name, out):
    out = filt(out, "high", 35)
    t = np.arange(N) / SR; out *= (np.clip(t / .002, 0, 1) * np.clip((1.05 - t) / .5, 0, 1) ** 1.5)[:, None]
    out = np.tanh(out / np.abs(out).max() * 1.5); out *= .80 / np.abs(out).max()
    (H / "out").mkdir(exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-b:a", "160k", str(H / "out" / name)], input=out.astype(np.float32).tobytes(), check=True)
old = load(H / "old.mp3")
thump = filt(old, "low", 180)
# A: 前と同じ破片を 1 オクターブ強さげ、上を丸める。芯に氷が割れる「バキッ」を足す
a = np.zeros((N, 2)); put(a, thump, 0, .55); put(a, filt(filt(load(H / "old.mp3", -15), "high", 300), "low", 1900), 0, .26)
put(a, filt(filt(load(ICE, 0, .42), "low", 3000), "high", 180), 0, .55)
put(a, filt(filt(load(H / "old.mp3", -7), "high", 1500), "low", 5000), 0, .05)  # こもらないように、きらめきを少しだけ
save("destroy_A.mp3", a)
# B: ガラスをやめて、木の駒が割れて散る音。一番やわらかい
b = np.zeros((N, 2)); put(b, thump, 0, .5); put(b, filt(filt(load(ICE, -3, .42), "low", 2600), "high", 180), 0, .6)
put(b, filt(load(WOOD, -14, .08), "low", 2300), .01, .34); save("destroy_B.mp3", b)
