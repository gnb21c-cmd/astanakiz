#!/usr/bin/env python3
"""안내 방송 소리 파일 만들기 (사장님 12/11) — prototype/manual/sound/ 에 저장 → 설치본 · 고친 내용 묶음에 같이 들어감

  python3 apps/desk/tools/sound-make.py fx                 띵동(chime) · 종소리(bell) · 빵빠레(fanfare) · 국악 차임(gugak) — 여기서 직접 합성 (저작권 없음)
  python3 apps/desk/tools/sound-make.py voice woman man     GPT 음성(OpenAI TTS)으로 번호 1~45 · '다시 안내드립니다' · 퇴장 멘트 · 골든벨 멘트
  python3 apps/desk/tools/sound-make.py check               만든 목소리를 받아쓰기로 다시 확인만

- 목소리: woman = 여성(nova) · man = 남성(cedar) (사장님 12/11 — 견본3 nova · 견본4 cedar 가 "차라리 괜찮다 · 남자 여자로 (어린이 제외)")
  견본을 만들 때와 같은 말투 지시 그대로 · 번호는 한글로 ('이십칠 번' — 숫자 '27번'은 외국인처럼 읽는 일이 있어서)
- 파일마다 앞뒤 무음을 자르고 크기를 맞춘 mp3 (모노 · 64kbps) · 만든 뒤 받아쓰기(gpt-4o-transcribe)로 멘트와 같은지 보고 다르면 다시 만듦 (3번까지)
- 멘트를 바꾸면 아래 EXIT · AGAIN · GOLDEN 을 고치고 voice 를 다시 (데스크 desk.html 의 ANN_FILE_TEXT 도 같이)
- 퇴장 안내 순서 (사장님 12/11): 띵동 → 번호들 → AGAIN → 번호들 → EXIT
- OpenAI 열쇠는 환경(OPENAI_API_KEY 또는 작업 환경 프록시)에서 — 저장소 · 대화에 쓰지 않음 · 합성(fx)은 numpy 필요(pip install numpy) · ffmpeg(libmp3lame · rubberband)
"""
import base64
import concurrent.futures as cf
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.join(ROOT, "prototype", "manual", "sound")
KEYS = 45
EXIT = "퇴장 시간이 되었습니다. 다음 예약분 입장을 위해 퇴장과 열쇠 반납 바랍니다."
AGAIN = "다시 안내드립니다."
GOLDEN = "지금 시간부터 남아 계신 모든 분들의 이용 시간 제한이 없어집니다. 자유로이 퇴장하시되 열쇠는 꼭 반납해 주세요."

HOW = "한국 키즈카페의 매장 안내 방송입니다. 또렷하고 친절한 아나운서 말투로, 넓은 매장에서도 잘 들리게 조금 천천히, 숫자는 분명하게 읽어 주세요."  # 견본3 · 견본4 그대로
SETS = {
    "woman": {"voice": "nova", "pitch": None, "how": HOW},
    "man": {"voice": "cedar", "pitch": None, "how": HOW},
}
NUM_HOW = ""

API = "https://api.openai.com/v1"


def _headers(extra=None):
    h = dict(extra or {})
    key = os.environ.get("OPENAI_API_KEY")
    if key:
        h["Authorization"] = "Bearer " + key
    return h


def tts(text, voice, how):
    body = json.dumps({"model": "gpt-4o-mini-tts", "voice": voice, "input": text, "instructions": how, "response_format": "wav"}).encode()
    req = urllib.request.Request(API + "/audio/speech", data=body, headers=_headers({"Content-Type": "application/json"}))
    return urllib.request.urlopen(req, timeout=120).read()


def transcribe(path):
    bd = "----avsound"
    with open(path, "rb") as f:
        data = f.read()
    parts = []
    # 짧은 번호 파일은 받아쓰기가 다른 말(일본어 등)로 착각하기 쉬워 무슨 방송인지 알려 줌
    for k, v in (("model", "gpt-4o-transcribe"), ("language", "ko"), ("prompt", "키즈카페 열쇠 번호 안내 방송입니다. 예: 일 번, 칠 번, 십팔 번, 이십오 번, 사십오 번")):
        parts.append(f'--{bd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{bd}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode() + data + b"\r\n")
    parts.append(f"--{bd}--\r\n".encode())
    req = urllib.request.Request(API + "/audio/transcriptions", data=b"".join(parts), headers=_headers({"Content-Type": f"multipart/form-data; boundary={bd}"}))
    return json.loads(urllib.request.urlopen(req, timeout=120).read()).get("text", "")


def ffmpeg(args):
    subprocess.run(["ffmpeg", "-v", "error", "-y"] + args, check=True)


def finish(wav_in, mp3_out, pitch=None, level=-16):
    """무음 자르기 · (어린이면 높임) · 크기 맞춤 · 앞뒤 60ms · mp3"""
    trim = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse"
    chain = ([f"rubberband=pitch={pitch}:formant=shifted"] if pitch else []) + [trim, f"loudnorm=I={level}:TP=-1.5:LRA=7", "aresample=44100", "adelay=60", "apad=pad_dur=0.06"]
    os.makedirs(os.path.dirname(mp3_out), exist_ok=True)
    ffmpeg(["-i", wav_in, "-af", ",".join(chain), "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", mp3_out])


SINO = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"]


def sino(n):
    t, o = divmod(n, 10)
    return ((SINO[t] if t > 1 else "") + ("십" if t else "") + SINO[o]) or "영"


def norm(s):
    return re.sub(r"[\s.,!?~·'\"“”‘’]", "", s)


def same(text, heard, key=None):
    a, b = norm(text), norm(heard)
    if key is not None:
        return b in (f"{key}번", f"{sino(key)}번", f"{key}본", f"{sino(key)}본")
    # 긴 멘트: 띄어쓰기 · 문장부호 빼고 같거나, 한두 글자(조사 · 받침)만 다르면 됨
    if a == b:
        return True
    import difflib
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.93


def make_clip(setname, name, text, key=None):
    s = SETS[setname]
    out = os.path.join(OUT, setname, f"{name}.mp3")
    how = s["how"] + (NUM_HOW if key is not None else "")
    last = ""
    for attempt in range(4):
        # 번호는 한글 읽는 법 '이십칠 번' 으로 (숫자 '27번' 은 외국인처럼 읽거나 '스물일곱'으로 읽는 일이 있어서 · 사장님 12/11)
        say = f"{sino(key)} 번" if key is not None else text
        with tempfile.TemporaryDirectory() as tmp:
            w = os.path.join(tmp, "a.wav")
            with open(w, "wb") as f:
                f.write(tts(say, s["voice"], how))
            finish(w, out, s["pitch"])
        last = transcribe(out)
        if same(text, last, key):
            return (setname, name, True, last, attempt + 1)
    return (setname, name, False, last, 4)


def voice(sets):
    jobs = []
    for sn in sets:
        if sn not in SETS:
            sys.exit(f"모르는 목소리: {sn} (woman · man)")
        jobs += [(sn, str(k), f"{k}번", k) for k in range(1, KEYS + 1)]
        jobs += [(sn, "exit", EXIT, None), (sn, "again", AGAIN, None), (sn, "golden", GOLDEN, None)]
    bad = []
    with cf.ThreadPoolExecutor(8) as ex:
        for sn, name, ok, heard, tries in ex.map(lambda j: make_clip(*j), jobs):
            if not ok or tries > 1 or name in ("exit", "again", "golden"):
                print(f"{sn}/{name}: {'OK' if ok else '다름'} ({tries}번) — {heard}")
            if not ok:
                bad.append(f"{sn}/{name}")
    print(f"목소리 {len(jobs)}개 · 다름 {len(bad)}개 {bad}")
    return bad


def check():
    bad = []
    for sn in SETS:
        d = os.path.join(OUT, sn)
        if not os.path.isdir(d):
            continue
        for k in range(1, KEYS + 1):
            h = transcribe(os.path.join(d, f"{k}.mp3"))
            if not same(f"{k}번", h, k):
                bad.append((sn, k, h))
        for name, text in (("exit", EXIT), ("again", AGAIN), ("golden", GOLDEN)):
            h = transcribe(os.path.join(d, f"{name}.mp3"))
            print(f"{sn}/{name}: {h}")
            if not same(text, h):
                bad.append((sn, name, h))
    print("다름:", bad or "없음")


# ───────────── 효과음 합성 (numpy) ─────────────
SR = 44100


def _np():
    import numpy as np
    return np


def reverb(x, sec=1.4, wet=0.22, seed=7):
    np = _np()
    rng = np.random.default_rng(seed)
    n = int(SR * sec)
    t = np.arange(n) / SR
    ir = rng.standard_normal(n) * np.exp(-t * 6.0 / sec)
    ir[0] = 0
    ir /= np.sqrt((ir ** 2).sum())
    m = len(x) + n - 1
    size = 1 << (m - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[:m]
    out = np.zeros(m)
    out[: len(x)] += x * (1 - wet)
    out += y * wet * 0.9
    return out


def tone(freq, dur, partials, attack=0.004, vib=None):
    """partials = [(배수, 크기, 줄어드는 시간)]"""
    np = _np()
    t = np.arange(int(SR * dur)) / SR
    ph = 2 * math.pi * freq * t
    if vib:
        rate, depth, after = vib
        ph = 2 * math.pi * freq * np.cumsum(1 + depth * np.sin(2 * math.pi * rate * t) * (t > after)) / SR
    y = np.zeros_like(t)
    for mul, amp, dec in partials:
        y += amp * np.sin(ph * mul) * np.exp(-t / dec)
    env = np.minimum(1, t / attack)
    return y * env


def place(buf, at, x):
    i = int(SR * at)
    buf[i: i + len(x)] += x[: max(0, len(buf) - i)]


def note(name):
    names = {"C": -9, "D": -7, "E": -5, "F": -4, "G": -2, "A": 0, "B": 2}
    n, o = name[:-1], int(name[-1])
    semi = names[n[0]] + (1 if n.endswith("#") else -1 if n.endswith("b") and len(n) > 1 else 0) + (o - 4) * 12
    return 440.0 * 2 ** (semi / 12)


def master(x, mp3, level=-18, lp=None):
    np = _np()
    x = x / (np.abs(x).max() + 1e-9) * 0.89
    with tempfile.TemporaryDirectory() as tmp:
        w = os.path.join(tmp, "a.wav")
        write_wav(w, x)
        os.makedirs(os.path.dirname(mp3), exist_ok=True)
        # 울림 꼬리의 아주 작은 소리는 자르고 끝을 부드럽게 (-50dB 아래 · 0.25초 작아짐)
        tail = "areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,afade=t=in:d=0.25,areverse"
        soft = f"lowpass=f={lp}," if lp else ""  # 날카로운 고음 줄이기 (GPT 오디오 평가 12/11)
        ffmpeg(["-i", w, "-af", f"{soft}{tail},loudnorm=I={level}:TP=-1.5:LRA=11,aresample=44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "96k", mp3])


def write_wav(path, x):
    np = _np()
    import wave
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm)


def fx_chime():
    """띵동댕동 — 위로 올라가는 네 음 (안내 시작 알림 · 실로폰 같은 맑은 소리)"""
    np = _np()
    buf = np.zeros(int(SR * 3.4))
    part = [(1, 1.0, 1.2), (2.0, 0.18, 0.5), (3.0, 0.06, 0.25), (4.2, 0.05, 0.12)]
    for i, n in enumerate(["F5", "A5", "C6", "F6"]):
        place(buf, i * 0.42, tone(note(n), 2.2 if i == 3 else 1.4, part) * (0.9 if i < 3 else 1.0))
    return reverb(buf, 1.2, 0.2)


BELL = [(0.5, 0.35, 2.6), (1.0, 1.0, 2.0), (1.19, 0.45, 1.4), (1.5, 0.3, 1.1), (2.0, 0.45, 0.9), (2.51, 0.14, 0.5), (2.66, 0.1, 0.4), (3.01, 0.08, 0.3), (4.0, 0.04, 0.2)]


def fx_bell():
    """골든벨 종소리 — 맑은 손종이 내려왔다 올라가며 울리고 마지막 화음이 길게 (축하 종)"""
    np = _np()
    buf = np.zeros(int(SR * 4.8))
    # 한 옥타브 낮춰 더 종답게 · 덜 날카롭게 (GPT 오디오 평가 12/11)
    seq = [("C5", 0.0), ("G4", 0.22), ("E4", 0.44), ("C4", 0.66), ("E4", 0.95), ("G4", 1.17), ("C5", 1.39)]
    for n, at in seq:
        place(buf, at, tone(note(n), 2.0, BELL, attack=0.002) * 0.7)
    for n in ["C5", "E5", "G5"]:
        place(buf, 1.75, tone(note(n), 3.0, BELL, attack=0.002) * 0.55)
    return reverb(buf, 2.0, 0.28)


def brass(freq, dur, amp=1.0):
    np = _np()
    t = np.arange(int(SR * dur)) / SR
    vib = 1 + 0.006 * np.sin(2 * math.pi * 5.5 * t) * np.minimum(1, np.maximum(0, (t - 0.18) / 0.2))
    ph = 2 * math.pi * freq * np.cumsum(vib) / SR
    bright = np.minimum(1, t / 0.06)
    y = np.zeros_like(t)
    for k in range(1, 11):
        y += (1 / k ** 1.2) * np.sin(ph * k) * (bright ** (k * 0.35))
    env = np.minimum(1, t / 0.025) * np.minimum(1, np.maximum(0, (dur - t) / (0.45 if dur > 1 else 0.08)))
    return amp * y * env * (0.85 + 0.15 * np.exp(-t / 0.15))


def fx_fanfare():
    """빵빠레 — 따따따 따~ / 따따따 빠라밤~ (금관 소리)"""
    np = _np()
    buf = np.zeros(int(SR * 3.6))
    seq = [("G4", 0.0, 0.13), ("G4", 0.16, 0.13), ("G4", 0.32, 0.13), ("C5", 0.48, 0.5), ("G4", 1.05, 0.13), ("C5", 1.21, 0.13), ("E5", 1.37, 0.13)]
    for n, at, d in seq:
        place(buf, at, brass(note(n), d + 0.04, 0.8))
    # 끝 화음: 낮은 도 받침 + 도 · 미 · 솔 을 길게, 끝은 천천히 작아짐
    for n, a in [("C4", 0.45), ("C5", 0.7), ("E5", 0.55), ("G5", 0.7)]:
        place(buf, 1.55, brass(note(n), 1.7, a))
    return reverb(buf, 1.6, 0.25)


def pluck(freq, dur, amp=1.0, bend=False):
    """가야금 같은 뜯는 소리 (배음이 빨리 사라짐 · 끝음은 농현처럼 살짝 흔들림)"""
    part = [(1, 1.0, 0.9), (2, 0.5, 0.45), (3, 0.26, 0.25), (4, 0.12, 0.15), (5, 0.05, 0.1)]
    return amp * tone(freq, dur, part, attack=0.005, vib=(5.0, 0.006, 0.35) if bend else None)


def fx_gugak():
    """국악 차임 — 5음(궁 · 상 · 각 · 치 · 우)으로 새로 지은 짧은 가락 (가야금 느낌 · 지하철 환승 안내 같은 느낌만 빌림)"""
    np = _np()
    buf = np.zeros(int(SR * 4.6))
    seq = [("D5", 0.0, 0.5), ("E5", 0.28, 0.5), ("G5", 0.56, 0.6), ("A5", 0.84, 0.9), ("G5", 1.4, 0.5), ("A5", 1.62, 0.5), ("D6", 1.9, 0.9), ("C6", 2.45, 0.45), ("A5", 2.68, 0.45), ("D5", 2.92, 1.6)]
    for i, (n, at, d) in enumerate(seq):
        place(buf, at, pluck(note(n), d + 0.6, 0.8, bend=(i == len(seq) - 1 or d >= 0.9)))
    place(buf, 0.0, pluck(note("D4"), 1.6, 0.35))
    place(buf, 1.9, pluck(note("A3"), 1.6, 0.3))
    return reverb(buf, 1.8, 0.24)


def fx():
    # 크기: 목소리(-16)보다 조금 작게 — 효과음이 목소리보다 크게 들린다는 GPT 오디오 평가 (12/11)
    for name, fn, level, lp in (("chime", fx_chime, -21, None), ("bell", fx_bell, -20, 6000), ("fanfare", fx_fanfare, -20, 4500), ("gugak", fx_gugak, -21, 5000)):
        out = os.path.join(OUT, f"{name}.mp3")
        master(fn(), out, level, lp)
        print("효과음", out, os.path.getsize(out))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "fx":
        fx()
    elif cmd == "voice":
        sys.exit(1 if voice(sys.argv[2:] or list(SETS)) else 0)
    elif cmd == "check":
        check()
    elif cmd == "redo":
        # python3 sound-make.py redo woman/6 man/18 … — 그 파일만 다시 (번호 · exit · golden)
        bad = []
        for item in sys.argv[2:]:
            sn, name = item.split("/")
            text, key = {"exit": (EXIT, None), "again": (AGAIN, None), "golden": (GOLDEN, None)}.get(name) or (f"{int(name)}번", int(name))
            r = make_clip(sn, name, text, key)
            print(f"{r[0]}/{r[1]}: {'OK' if r[2] else '다름'} ({r[4]}번) — {r[3]}")
            if not r[2]:
                bad.append(item)
        sys.exit(1 if bad else 0)
    else:
        print(__doc__)
        sys.exit(2)
