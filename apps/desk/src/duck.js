/* 방송할 때 다른 소리 줄이기 (사장님 12/14 — "유튜브 재생을 뮤트 시키고 방송을 하고 방송이 끝나면 다시 유튜브 방송 소리를 키울 수 있을까?"
   · "방송 전에 방송 되던 것은 페이드 아웃, 방송 완료 후 다시 재생 할때는 페이드 인으로 … 자연스럽고 스무스 하게")
   - Windows 볼륨 믹서와 같은 곳(프로그램마다 소리 세션 · Core Audio ISimpleAudioVolume)을 PowerShell 도우미가 조절
   - 방송 직전: 데스크(이 앱의 프로세스)와 Windows 알림음 말고 소리를 내는 프로그램(크롬 · 엣지의 유튜브 등)을 약 1.2초 동안 0 까지 줄임
     → 방송 → 끝나면 약 2초 동안 원래 크기로 (소리 세기(dB) 기준 매끄러운 곡선 — 귀에 고르게 줄고 늘게)
   - 원래 꺼 둔(음소거 · 0) 프로그램은 건드리지 않음 · 데스크가 줄인 것만 되돌림 · 볼륨 믹서의 음소거 표시는 그대로(크기만 바꿈)
   - 데스크가 꺼지거나 멈춰도: 줄인 목록을 파일(ann-duck.json)에 적어 두고 다음에 켤 때 되돌림 · 5분이 지나도 안 끝나면 스스로 되돌림
   - 도우미 글(아래 DUCK_PS)은 ASCII 만 (Windows PowerShell 5.1 · C# 5 로 컴파일됨 — 새 문법 쓰지 않음) */
const fs = require("fs");

const FADE_OUT_MS = 1200;
const FADE_IN_MS = 2000;
const MAX_MS = 5 * 60 * 1000; // 이만큼 지나도 방송이 안 끝나면 스스로 되돌림

const DUCK_CS = String.raw`
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;
namespace AvDuck {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCo {}
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
  }
  [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection {
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int Item(uint index, out IMMDevice device);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
  }
  [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    [PreserveSig] int GetAudioSessionControl(IntPtr sessionGuid, int flags, out IntPtr control);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr sessionGuid, int flags, out IntPtr volume);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator sessions);
  }
  [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int GetSession(int index, out IAudioSessionControl2 session);
  }
  [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName(out IntPtr name);
    [PreserveSig] int SetDisplayName(IntPtr name, ref Guid ctx);
    [PreserveSig] int GetIconPath(out IntPtr path);
    [PreserveSig] int SetIconPath(IntPtr path, ref Guid ctx);
    [PreserveSig] int GetGroupingParam(out Guid param);
    [PreserveSig] int SetGroupingParam(ref Guid param, ref Guid ctx);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr client);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr client);
    [PreserveSig] int GetSessionIdentifier(out IntPtr id);
    [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr id);
    [PreserveSig] int GetProcessId(out uint pid);
    [PreserveSig] int IsSystemSoundsSession();
    [PreserveSig] int SetDuckingPreference(bool optOut);
  }
  [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float level, ref Guid ctx);
    [PreserveSig] int GetMasterVolume(out float level);
    [PreserveSig] int SetMute(bool mute, ref Guid ctx);
    [PreserveSig] int GetMute(out bool mute);
  }
  class Held { public ISimpleAudioVolume Vol; public uint Pid; public float Level; }
  public static class Mixer {
    static List<Held> held = new List<Held>();
    static Guid ctx = Guid.NewGuid();
    static List<Held> Sessions() {
      List<Held> list = new List<Held>();
      IMMDeviceEnumerator en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCo());
      IMMDeviceCollection devs;
      if (en.EnumAudioEndpoints(0, 1, out devs) != 0 || devs == null) return list;
      uint n;
      devs.GetCount(out n);
      Guid iid = typeof(IAudioSessionManager2).GUID;
      for (uint i = 0; i < n; i++) {
        try {
          IMMDevice dev;
          if (devs.Item(i, out dev) != 0 || dev == null) continue;
          object o;
          if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0 || o == null) continue;
          IAudioSessionEnumerator se;
          if (((IAudioSessionManager2)o).GetSessionEnumerator(out se) != 0 || se == null) continue;
          int c;
          se.GetCount(out c);
          for (int k = 0; k < c; k++) {
            try {
              IAudioSessionControl2 s;
              if (se.GetSession(k, out s) != 0 || s == null) continue;
              int state; s.GetState(out state);
              if (state == 2) continue;
              if (s.IsSystemSoundsSession() == 0) continue;
              uint pid; s.GetProcessId(out pid);
              ISimpleAudioVolume v = s as ISimpleAudioVolume;
              if (v == null) continue;
              Held h = new Held(); h.Vol = v; h.Pid = pid;
              float lv; v.GetMasterVolume(out lv); h.Level = lv;
              bool mu; v.GetMute(out mu);
              if (mu) h.Level = 0;
              list.Add(h);
            } catch (Exception) { }
          }
        } catch (Exception) { }
      }
      return list;
    }
    static double Ease(double t) { return t * t * (3 - 2 * t); }
    static void Fade(List<Held> list, int ms, bool down) {
      if (list.Count == 0) return;
      int steps = Math.Max(1, ms / 30);
      for (int k = 1; k <= steps; k++) {
        double s = Ease((double)k / steps);
        double g = down ? (k == steps ? 0 : Math.Pow(10, -45 * s / 20)) : (k == steps ? 1 : Math.Pow(10, -45 * (1 - s) / 20));
        foreach (Held h in list) { try { h.Vol.SetMasterVolume((float)(h.Level * g), ref ctx); } catch (Exception) { } }
        if (k < steps) Thread.Sleep(Math.Max(1, ms / steps));
      }
    }
    static string Join(List<Held> list) {
      List<string> parts = new List<string>();
      foreach (Held h in list) parts.Add(h.Pid.ToString(CultureInfo.InvariantCulture) + ":" + h.Level.ToString("0.###", CultureInfo.InvariantCulture));
      return string.Join(";", parts.ToArray());
    }
    public static string Duck(int ms, string skip) {
      if (held.Count > 0) return "OK " + Join(held);
      Dictionary<uint, bool> no = new Dictionary<uint, bool>();
      foreach (string p in (skip ?? "").Split(',')) { uint x; if (uint.TryParse(p, out x)) no[x] = true; }
      List<Held> list = new List<Held>();
      foreach (Held h in Sessions()) if (h.Pid != 0 && !no.ContainsKey(h.Pid) && h.Level > 0.01f) list.Add(h);
      Fade(list, ms, true);
      held = list;
      return "OK " + Join(held);
    }
    public static string Unduck(int ms) {
      List<Held> list = held;
      held = new List<Held>();
      Fade(list, ms, false);
      return "OK " + list.Count.ToString(CultureInfo.InvariantCulture);
    }
    public static string Restore(int ms, string saved) {
      Dictionary<uint, float> want = new Dictionary<uint, float>();
      foreach (string p in (saved ?? "").Split(';')) {
        string[] kv = p.Split(':');
        uint pid; float lv;
        if (kv.Length == 2 && uint.TryParse(kv[0], out pid) && float.TryParse(kv[1], NumberStyles.Float, CultureInfo.InvariantCulture, out lv) && lv > 0.01f && lv <= 1f) want[pid] = lv;
      }
      List<Held> list = new List<Held>();
      foreach (Held h in Sessions()) {
        float lv;
        if (h.Pid != 0 && want.TryGetValue(h.Pid, out lv) && h.Level < 0.02f) { h.Level = lv; list.Add(h); }
      }
      foreach (Held h in list) held.Add(h);
      return Unduck(ms);
    }
  }
}
`;

/** PowerShell 도우미: 한 줄 명령 → 한 줄 답 (PING → PONG · DUCK ms 빼는pid들 → OK pid:크기;… · UNDUCK ms → OK n · RESTORE ms pid:크기;… → OK n) */
const DUCK_PS = `$ErrorActionPreference = "Stop"
$src = @'
${DUCK_CS.trim()}
'@
try { Add-Type -TypeDefinition $src -Language CSharp } catch { [Console]::Out.WriteLine("ERR add-type " + ($_.Exception.Message -replace "[\\r\\n]+", " ")); [Console]::Out.Flush(); exit 1 }
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $p = $line.Trim().Split(" ")
  $r = ""
  try {
    if ($p[0] -eq "PING") { $r = "PONG" }
    elseif ($p[0] -eq "DUCK") { $a = ""; if ($p.Length -gt 2) { $a = $p[2] }; $r = [AvDuck.Mixer]::Duck([int]$p[1], $a) }
    elseif ($p[0] -eq "UNDUCK") { $r = [AvDuck.Mixer]::Unduck([int]$p[1]) }
    elseif ($p[0] -eq "RESTORE") { $a = ""; if ($p.Length -gt 2) { $a = $p[2] }; $r = [AvDuck.Mixer]::Restore([int]$p[1], $a) }
    else { $r = "ERR unknown" }
  } catch { $r = "ERR " + $_.Exception.Message }
  [Console]::Out.WriteLine(("" + $r) -replace "[\\r\\n]+", " "); [Console]::Out.Flush()
}
`;

const encodePs = (script) => Buffer.from(script, "utf16le").toString("base64");

/** 줄인 목록 "pid:크기;…" → [{ pid, level }] */
function parseHeld(s) {
  return String(s || "")
    .split(";")
    .map((p) => p.split(":"))
    .filter((kv) => kv.length === 2 && /^\d+$/.test(kv[0]) && Number(kv[1]) > 0.01 && Number(kv[1]) <= 1)
    .map(([pid, lv]) => ({ pid: Number(pid), level: Number(lv) }));
}
const heldText = (list) => list.map((h) => `${h.pid}:${h.level}`).join(";");

/**
 * 다른 소리 줄이기 도우미 (현장 POS · 사무실 PC 모두 — 방송을 하는 PC)
 * o.spawn(cmd, args, opts) · o.platform · o.stateFile(줄인 목록을 적어 둘 파일) · o.selfPids() (데스크 프로세스들 — 줄이지 않음)
 * o.log(글) · o.fadeOut · o.fadeIn · o.maxMs · o.readyMs(도우미가 켜질 때까지 기다림) · o.replyMs(답 기다림 여유)
 */
class Ducker {
  constructor(o) {
    this.o = Object.assign({ platform: process.platform, fadeOut: FADE_OUT_MS, fadeIn: FADE_IN_MS, maxMs: MAX_MS, readyMs: 20000, replyMs: 4000, log: () => {}, selfPids: () => [process.pid] }, o);
    this.agent = null; // { proc, wait: [], buf, ready, readyP }
    this.broken = false; // 이 PC 에서 도우미가 안 되면 그날은 다시 안 띄움 (방송은 그대로)
    this.ducked = false;
    this.timer = null;
    this.chain = Promise.resolve(); // 명령은 하나씩 차례로
  }
  get ok() { return this.o.platform === "win32" && !this.broken; }
  /** 도우미를 띄움 (앱이 켜질 때 미리 — 처음 컴파일에 1 ~ 3초) · 지난번에 줄여 놓고 못 되돌린 것이 있으면 되돌림 */
  start() {
    if (!this.ok) return Promise.resolve(false);
    if (this.agent) return this.agent.startP || this.agent.readyP;
    let proc;
    try {
      proc = this.o.spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encodePs(DUCK_PS)], { windowsHide: true });
    } catch (e) {
      this.broken = true;
      this.o.log(`다른 소리 줄이기 도우미를 못 띄움: ${e.message || e}`);
      return Promise.resolve(false);
    }
    const me = { proc, wait: [], buf: "", ready: false };
    this.agent = me;
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (d) => {
      me.buf += d;
      let i;
      while ((i = me.buf.indexOf("\n")) >= 0) {
        const line = me.buf.slice(0, i).trim();
        me.buf = me.buf.slice(i + 1);
        if (!line) continue;
        const w = me.wait.shift();
        if (w) w(line);
      }
    });
    if (proc.stderr) proc.stderr.on("data", () => {});
    const gone = () => {
      if (this.agent === me) this.agent = null;
      me.wait.splice(0).forEach((w) => w(""));
    };
    proc.on("exit", gone);
    proc.on("error", gone);
    me.readyP = new Promise((resolve) => {
      const t = setTimeout(() => { if (!me.ready) { this.broken = true; this.o.log("다른 소리 줄이기 도우미가 답하지 않음 — 방송만 함"); this.kill(me); resolve(false); } }, this.o.readyMs);
      me.wait.push((l) => {
        clearTimeout(t);
        if (l === "PONG") { me.ready = true; resolve(true); return; }
        this.broken = true;
        this.o.log(`다른 소리 줄이기 도우미 시작 못 함: ${l || "꺼짐"}`);
        this.kill(me);
        resolve(false);
      });
      try { proc.stdin.write("PING\n"); } catch (e) { /* gone 이 처리 */ }
    });
    // 지난번에 못 되돌린 것을 먼저 되돌린 뒤에 '켜짐' (그 뒤에 오는 줄이기와 섞이지 않게)
    me.startP = me.readyP.then(async (ready) => {
      if (ready) await this.restoreSaved();
      return ready;
    });
    return me.startP;
  }
  kill(me = this.agent) {
    if (!me) return;
    if (this.agent === me) this.agent = null;
    try { me.proc.stdin.end(); } catch (e) { /* 없음 */ }
    try { me.proc.kill(); } catch (e) { /* 없음 */ }
  }
  /** 켜진 도우미에게 바로 한 줄 보내고 답 한 줄 (답이 너무 늦으면 "" 로 먼저 돌려주고, 늦게 온 답은 late 로 — 답 차례는 그대로)
      도우미를 바로 끄지 않음: 줄이던 중에 끄면 다른 소리가 줄어든 채 남을 수 있어서 · 세 번 잇달아 늦으면 그때 버리고 다음에 새로 */
  ask(cmd, waitMs, late) {
    const me = this.agent;
    if (!me || !me.ready) return Promise.resolve("");
    return new Promise((resolve) => {
      let done = false;
      const t = setTimeout(() => {
        if (done) return;
        done = true;
        resolve("");
        me.slow = (me.slow || 0) + 1;
        this.o.log(`다른 소리 줄이기 도우미 답이 늦음 (${cmd.split(" ")[0]} · ${me.slow}번째)`);
        if (me.slow >= 3) this.kill(me);
      }, waitMs + this.o.replyMs);
      me.wait.push((l) => {
        if (done) { if (late && l) late(l); return; }
        done = true;
        clearTimeout(t);
        me.slow = 0;
        resolve(l);
      });
      try { me.proc.stdin.write(cmd + "\n"); } catch (e) { if (!done) { done = true; clearTimeout(t); resolve(""); } }
    });
  }
  /** 차례로: 도우미가 없으면 띄우고(지난번 것 되돌리기까지 끝난 뒤) 보냄 */
  send(cmd, waitMs, late) {
    const run = async () => ((await this.start()) ? this.ask(cmd, waitMs, late) : "");
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => "");
    return p;
  }
  saveState(list) {
    if (!this.o.stateFile) return;
    try {
      if (list.length) fs.writeFileSync(this.o.stateFile, JSON.stringify({ at: Date.now(), held: heldText(list) }));
      else fs.rmSync(this.o.stateFile, { force: true });
    } catch (e) { /* 못 적어도 방송은 */ }
  }
  /** 방송 직전: 다른 소리를 줄임 → 다 줄면 { ok, n } (도우미가 없거나 안 되면 바로 { ok: false } — 방송은 그대로) */
  async duck() {
    if (!this.ok) return { ok: false, why: this.o.platform === "win32" ? "도우미 안 됨" : "Windows 가 아님" };
    if (this.ducked) return { ok: true, n: 0, already: true };
    this.ducked = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.o.log("방송이 5분 넘게 안 끝나 다른 소리를 되돌림"); this.unduck(); }, this.o.maxMs);
    if (this.timer.unref) this.timer.unref(); // 이 시계 때문에 앱(시험)이 안 끝나지 않게
    const skip = [...new Set((this.o.selfPids() || []).filter((x) => Number.isInteger(x) && x > 0))].join(",");
    const saveLate = (l) => { if (l.startsWith("OK") && this.ducked) this.saveState(parseHeld(l.slice(2).trim())); }; // 늦게라도 줄였으면 목록은 적어 둠
    const line = await this.send(`DUCK ${this.o.fadeOut}${skip ? " " + skip : ""}`, this.o.fadeOut, saveLate);
    if (!line.startsWith("OK")) { this.o.log(`다른 소리 줄이기 못 함: ${line || "답 없음"}`); return { ok: false, why: line || "답 없음" }; }
    const list = parseHeld(line.slice(2).trim());
    this.saveState(list);
    return { ok: true, n: list.length };
  }
  /** 방송이 끝나면: 줄인 것을 천천히 원래대로 (끝날 때까지 기다리지 않아도 됨) */
  async unduck(ms = this.o.fadeIn) {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.ducked) return { ok: true, n: 0 };
    this.ducked = false;
    if (!this.ok && !this.agent) return { ok: false };
    const line = await this.send(`UNDUCK ${ms}`, ms, (l) => { if (l.startsWith("OK") && !this.ducked) this.saveState([]); });
    if (line.startsWith("OK")) this.saveState([]);
    return { ok: line.startsWith("OK"), n: Number(line.slice(2).trim()) || 0 };
  }
  /** 지난번(데스크가 꺼지거나 멈춤)에 줄여 놓고 못 되돌린 것 — 아직 0 근처인 같은 프로세스만 되돌림 */
  restoreSaved() {
    if (!this.o.stateFile) return Promise.resolve(null);
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(this.o.stateFile, "utf8")); } catch (e) { return Promise.resolve(null); }
    const list = saved && Date.now() - Number(saved.at || 0) < 24 * 3600 * 1000 ? parseHeld(saved.held) : [];
    if (!list.length) { this.saveState([]); return Promise.resolve(null); }
    this.o.log(`지난번에 줄인 다른 소리 되돌림: ${list.length}개`);
    return this.ask(`RESTORE ${this.o.fadeIn} ${heldText(list)}`, this.o.fadeIn).then((line) => { if (line.startsWith("OK")) this.saveState([]); return line; });
  }
  /** 앱이 끝날 때: 줄여 놓은 것이 있으면 바로 되돌리라고만 보내고 끝냄 (도우미는 받은 뒤 스스로 닫힘) */
  stop() {
    clearTimeout(this.timer);
    const me = this.agent;
    if (me && me.ready && this.ducked) { try { me.proc.stdin.write("UNDUCK 0\n"); } catch (e) { /* 없음 */ } }
    this.ducked = false;
    if (me) { this.agent = null; try { me.proc.stdin.end(); } catch (e) { /* 없음 */ } }
  }
}

module.exports = { Ducker, DUCK_PS, DUCK_CS, parseHeld, heldText, encodePs, FADE_OUT_MS, FADE_IN_MS, MAX_MS };
