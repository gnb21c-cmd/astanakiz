/* 아스타나키즈 입장 데스크 — POS PC에 설치하는 Windows 프로그램
   모니터는 한 대. 창은 겹쳐 둔다:  맨 뒤 아마노 웹 창 → 가운데 POS 프로그램 → 맨 앞 데스크 화면
   - 아마노 창은 이 프로그램이 열어 두고, 가려진 채로 칸에 입력하고 버튼을 누른다 (화면 좌표가 아니라 페이지 안의 글자로 찾으므로 가려져도 됨)
   - 로그인이 풀렸을 때만 "아마노 화면 보기"로 앞으로 꺼내 근무자가 로그인한다
   - POS "결제하기"는 이미 켜진 POS 창을 앞으로 띄우기만 한다 */
const { app, BrowserWindow, ipcMain, safeStorage, shell, clipboard, dialog, powerMonitor } = require("electron");
const path = require("path");
const fs = require("fs");
const { execFile, spawn } = require("child_process");
const { AmanoSync } = require("./amano-sync");
const { NaverSync, naverUrls } = require("./naver-sync");
const { TALK_COUNT_JS, talkMerge } = require("./talk-driver");
const { TalkSend, TALKSEND_DRIVER_SOURCE } = require("./naver-talksend");

const SETTINGS_FILE = () => path.join(app.getPath("userData"), "settings.json");
const DEFAULTS = {
  amanoUrl: "", // 아마노 로그인 주소 (예: http://아마노주소/login). 저장소에 적지 않고 운영 설정에서 넣음
  amanoPage: "/discount/registration", // 로그인 뒤 자동으로 옮겨 갈 할인등록 화면
  amanoSelectors: {}, // 배우기로 기억한 칸 (carNo · day · searchBtn)
  posTitle: "OKPOS Program", // POS 프로그램 창 제목 (작업표시줄에 마우스를 올리면 보이는 이름, 매장 확인 2026-10)
  naverUrl: "https://partner.booking.naver.com/", // 네이버 예약관리 시작 화면 (예약현황). 처음 로그인 뒤 '지금 화면을 시작 화면으로'
  amanoId: "", // 아마노 아이디
  amanoPwEnc: "", // 아마노 비밀번호: Windows 암호화로 이 PC 계정만 풀 수 있게 저장 (저장소·설치파일에 넣지 않음)
  spUrl: "", // 스마트플레이스 '고객' 화면 주소 (재방문 안내 톡톡 보내기 시작 화면 · 11/16). 저장소에 적지 않고 운영 설정 '지금 화면을 …으로'로 이 PC 에만
  talkUrls: { kids: "", cafe: "" }, // 네이버 톡톡 상담 목록 주소 (계정마다). 저장소에 적지 않고 운영 설정 '지금 화면을 …으로'로 기억
  surveyKeyEnc: "", // '보고 열쇠' (보고 앱 주소 …/b/{열쇠}/ · 이름은 예전 설문 보고 때 그대로): Windows 암호화로 이 PC 에만 (저장소·설치파일에 넣지 않음 · 10/15)
};
let settings = { ...DEFAULTS };
let deskWin = null;
let amanoWin = null;
let amano = null;
let naverWin = null;
let naver = null;
// 같은 창을 두 동작이 동시에 만지지 않게 차례로 실행
const queues = {};
// 시간 제한: 페이지가 옮겨 가는 중에는 화면 안 실행이 응답 없이 멈출 수 있음 → 끝없이 기다리지 않게
// 설치 파일 버전 (GitHub 가 만들 때 커밋 번호를 넣음) — 화면 위에 보여 새 설치본인지 확인
let BUILD = "개발";
let SHA = "";
try {
  ({ build: BUILD, sha: SHA = "" } = require("./build.json"));
} catch (e) {
  /* 직접 실행(npm start) */
}
const timed = (p, ms, why) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => (t = setTimeout(() => rej(new Error(why)), ms)))]).finally(() => clearTimeout(t));
};
const pending = {}; // 줄마다 기다리는 일 수 (네이버 창을 새로 고칠 때 일하는 중인지 보려고)
const serial = (name, fn) => {
  pending[name] = (pending[name] || 0) + 1;
  const done = (v) => { pending[name]--; return v; };
  const run = () => Promise.resolve().then(fn).then(done, (e) => { done(); throw e; });
  return (queues[name] = (queues[name] || Promise.resolve()).then(run, run));
};

function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE(), "utf8")) };
    settings.talkUrls = { ...DEFAULTS.talkUrls, ...(settings.talkUrls || {}) };
  } catch (e) {
    settings = { ...DEFAULTS };
  }
}
function saveSettings() {
  fs.mkdirSync(path.dirname(SETTINGS_FILE()), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(settings, null, 2));
}

// 켤 때 고른 판 (boot.js · 사장님 11/18): 받아 둔 고친 내용(앱 폴더 patch\<판>)이면 그 화면 · 아니면 설치한 판
const BOOT = global.__deskBoot || { root: "", dir: "", build: "", bundled: "", shell: "", why: "" };
const DESK_HTML = () =>
  BOOT.root ? path.join(BOOT.root, "desk.html") : app.isPackaged ? path.join(process.resourcesPath, "desk.html") : path.join(__dirname, "..", "..", "..", "prototype", "desk.html");

/* 아마노 창 만들기. 할인등록 화면으로 자동 이동 · 로그인이 풀리면 저장된 아이디로 자동 로그인
   front = 근무자가 검색 · 선택하는 창(맨 뒤에 보임), back = 할인 등록만 뒤에서 하는 창(숨김, 근무자가 다음 차를 바로 검색할 수 있게 · 현장 10/6) */
function makeAmanoWin(kind) {
  const win = new BrowserWindow({ width: 1024, height: 768, show: false, skipTaskbar: true, title: kind === "back" ? "아마노 (뒤에서 할인 등록)" : "아마노 주차 (입장 데스크가 조작 중)", webPreferences: { backgroundThrottling: false } });
  win.setMenuBarVisibility(false);
  if (settings.amanoUrl) win.loadURL(settings.amanoUrl);
  else win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent("<p style='font:16px sans-serif;padding:24px'>운영 설정 → API 연결 설정에서 아마노 할인등록 주소를 넣어 주세요.</p>"));
  const sync = new AmanoSync((code) => timed(win.webContents.executeJavaScript(code, true), 8000, "아마노 화면이 응답하지 않음"), { selectors: settings.amanoSelectors });
  // 로그인하면 할인등록 화면으로 자동 이동 (근무자는 아침에 아이디·비밀번호만 넣으면 됨)
  win.webContents.on("did-finish-load", async () => {
    if (!settings.amanoUrl) return;
    try {
      const target = new URL(settings.amanoPage, settings.amanoUrl).href;
      const here = win.webContents.getURL();
      const hasPassword = await win.webContents.executeJavaScript("!!document.querySelector('input[type=password]')");
      // 로그인이 풀렸으면 저장된 아이디·비밀번호로 자동 로그인 (한 번만 시도, 실패하면 근무자에게 맡김)
      if (hasPassword && settings.amanoId && settings.amanoPwEnc && !win.__triedLogin) {
        win.__triedLogin = true;
        const pw = safeStorage.decryptString(Buffer.from(settings.amanoPwEnc, "base64"));
        await sync.login(settings.amanoId, pw);
        return;
      }
      if (!hasPassword) win.__triedLogin = false;
      if (!hasPassword && !here.startsWith(target)) win.loadURL(target);
      else if (!hasPassword && kind === "front") {
        if (deskWin) deskWin.focus(); // 할인등록 화면 준비됨 → 데스크를 앞으로
        // 앞 창이 로그인된 뒤에 뒤 창을 엶 (같은 로그인을 같이 씀 → 두 번 로그인해서 서로 끊기는 일 없게)
        if (!amanoBgWin || amanoBgWin.isDestroyed()) ({ win: amanoBgWin, sync: amanoBg } = makeAmanoWin("back"));
      }
    } catch (e) {
      /* 주소가 잘못됨 등: 화면에 그대로 둠 */
    }
  });
  if (kind === "front") {
    win.once("ready-to-show", () => {
      win.showInactive();
      if (deskWin) deskWin.focus(); // 데스크가 늘 맨 앞
    });
  }
  win.on("close", (e) => {
    // 근무자가 아마노 창을 닫아도 꺼지지 않고 뒤로만 숨김
    if (!app.isQuitting) {
      e.preventDefault();
      if (kind === "back") win.hide();
      if (deskWin) deskWin.focus(); // 닫지 않고 데스크 뒤로 (계속 조작해야 해서)
    }
  });
  return { win, sync };
}
let amanoBgWin = null;
let amanoBg = null;
function openAmano() {
  if (amanoWin && !amanoWin.isDestroyed()) amanoWin.destroy();
  if (amanoBgWin && !amanoBgWin.isDestroyed()) amanoBgWin.destroy();
  amanoBgWin = amanoBg = null;
  ({ win: amanoWin, sync: amano } = makeAmanoWin("front"));
}

// 네이버 예약관리 창: 맨 뒤. 로그인(2단계 인증 포함)은 근무자가 처음 한 번 직접, 로그인 상태는 이 PC에 계속 남음(persist:naver)
function openNaver() {
  if (naverWin && !naverWin.isDestroyed()) naverWin.destroy();
  naverWin = new BrowserWindow({ width: 1280, height: 800, show: false, skipTaskbar: true, title: "네이버 예약관리 (입장 데스크가 읽는 중)", webPreferences: { partition: "persist:naver", backgroundThrottling: false } });
  naverWin.setMenuBarVisibility(false);
  // 재고 자동 오픈 중에는 새 창을 열지 않음 (10/20 현장 1.52: 리뷰 작성자 MY플레이스 창이 열림)
  naverWin.webContents.setWindowOpenHandler(({ url }) => {
    if (stockJob && stockJob.running) return { action: "deny" };
    // 톡톡 보내기 중 (11/16): [톡톡 대화하기]가 여는 대화창만 · 숨긴 채로 (근무자 화면을 가리지 않게)
    if (talkJob && talkJob.running) return talkPopOk(url) ? { action: "allow", overrideBrowserWindowOptions: { show: false, skipTaskbar: true, width: 900, height: 760, webPreferences: { backgroundThrottling: false } } } : { action: "deny" };
    return { action: "allow" };
  });
  naverWin.webContents.on("did-create-window", (win) => { if (talkPopWait) talkPopWait(win); });
  naverWin.loadURL(settings.naverUrl);
  naverWin.once("ready-to-show", () => {
    naverWin.showInactive();
    if (deskWin) deskWin.focus();
  });
  naverWin.on("close", (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      if (deskWin) deskWin.focus(); // 닫지 않고 데스크 뒤로 (계속 읽어야 해서)
    }
  });
  naver = new NaverSync((code) => timed(naverWin.webContents.executeJavaScript(code, true), 8000, "네이버 화면이 응답하지 않음"), {
    urls: naverUrls(settings.naverUrl),
    onStep: (msg) => deskWin && !deskWin.isDestroyed() && deskWin.webContents.send("naver:step", msg),
    // 이용완료 때 네이버 화면을 남김 (확인 창 모양 확인용 · 늘 같은 이름으로 덮어씀)
    onSnap: (label) => dumpNaver(label === "이용완료 안 됨" ? "naver-complete-fail" : "naver-complete-last"),
  });
}

function createDesk() {
  deskWin = new BrowserWindow({
    width: 1024,
    height: 768,
    title: "아스타나키즈 입장 데스크",
    icon: path.join(__dirname, "icon.png"), // 작업표시줄 · 창 아이콘 = 브랜드 로고 (설치 아이콘은 build/icon.ico)
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, autoplayPolicy: "no-user-gesture-required" }, // 안내 방송 (11/07): 골든벨 자동 방송이 누르지 않아도 소리 나게
  });
  deskWin.setMenuBarVisibility(false);
  // 창이 앞으로 올 때마다 화면(웹 페이지)에도 키보드 포커스를 줌 (사장님 10/26: 메모 칸을 눌러도 커서가 어쩌다 안 생김)
  //   Windows 에서 숨은 창(네이버 · 아마노 · 톡톡)이 잠깐 앞에 왔다 가거나 deskWin.focus() 만 하면 창은 앞인데 글 칸에 키가 안 가는 일이 있음
  deskWin.on("focus", () => { if (deskWin && !deskWin.isDestroyed() && !deskWin.webContents.isFocused()) deskWin.webContents.focus(); });
  deskWin.loadFile(DESK_HTML());
  // 고른 판이 화면까지 켜짐 → '켜 본 횟수' 0 (3번 연속 못 켜지면 boot.js 가 앞 판으로 · 11/18)
  deskWin.webContents.once("did-finish-load", () => {
    if (!BOOT.root) return;
    try { require("./patch").markOk(BOOT.dir, BOOT.build); } catch (e) { updLog(`켜짐 표시 못 함: ${e.message || e}`); }
  });
  // 데스크 창을 닫으면 프로그램 전체(뒤의 아마노 · 네이버 창 포함)를 끝냄
  deskWin.on("closed", () => {
    deskWin = null;
    app.quit();
  });
  deskWin.maximize();
}

/* POS 프로그램(OKPOS) 창을 맨 앞으로 — Alt+Tab 처럼 그 창으로 바로 넘어감 (현장 10/6)
   찾는 순서: 운영 설정의 POS 창 제목 → 제목에 OKPOS · NICE · POS 가 든 창 → 프로그램 이름에 okpos 가 든 것
   최소화돼 있으면 펼치고, Windows 가 다른 프로그램의 창 바꾸기를 막지 않게 Alt 키를 한 번 눌렀다 뗀 뒤 앞으로 */
// POS 창 찾기 · 펼치기 · 앞으로 (PowerShell). 함수만 정의 — 아래 POS_PS(한 번 실행)와 posAgent(미리 띄워 둠)가 같이 씀
const POS_LIB = `
$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class W {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
}
"@
function All {
  $l = New-Object System.Collections.ArrayList
  $cb = [W+EnumProc]{ param($h, $x)
    $sb = New-Object System.Text.StringBuilder 512; [void][W]::GetWindowText($h, $sb, 512)
    $p = 0; [void][W]::GetWindowThreadProcessId($h, [ref]$p)
    $r = New-Object W+RECT; [void][W]::GetWindowRect($h, [ref]$r)
    [void]$l.Add([pscustomobject]@{ h = $h; t = $sb.ToString(); p = $p; v = [W]::IsWindowVisible($h); ic = [W]::IsIconic($h); a = [Math]::Max(0, $r.R - $r.L) * [Math]::Max(0, $r.B - $r.T) })
    return $true }
  [void][W]::EnumWindows($cb, [IntPtr]::Zero)
  return $l
}
# 그 프로그램에서 실제로 펼쳐져 보이는 큰 창 (작업표시줄 단추용 크기 0 창은 빼고)
function Main { All | Where-Object { $_.p -eq $script:pid0 -and $_.v -and -not $_.ic -and $_.a -gt 40000 } | Sort-Object a -Descending | Select-Object -First 1 }
function ShowPos($want) {
  $wins = All
  $named = $wins | Where-Object { $_.v -and $_.t }
  $names = @{}; foreach ($w in $named) { if (-not $names.ContainsKey($w.p)) { try { $names[$w.p] = (Get-Process -Id $w.p).ProcessName } catch { $names[$w.p] = "" } } }
  $hit = $null
  if ($want) { $hit = $named | Where-Object { $_.t -like "*$want*" } | Select-Object -First 1 }
  if (-not $hit) { $hit = $named | Where-Object { $_.t -match "OKPOS|NICE|POS" -and $_.t -notmatch "아스타나키즈|입장 데스크" } | Select-Object -First 1 }
  if (-not $hit) { $hit = $named | Where-Object { $names[$_.p] -match "okpos" } | Select-Object -First 1 }
  if (-not $hit) { return "none|" + (($named | ForEach-Object { $_.t }) -join " / ") }
  $script:pid0 = $hit.p
  $main = Main
  if (-not $main) {
    # 최소화돼 있음 → 작업표시줄의 POS 아이콘을 누른 것과 같은 '복원' 신호를 그 프로그램의 창들에 보냄 (현장 10/6: ShowWindow 만으로는 OKPOS가 안 펼쳐짐)
    foreach ($w in ($wins | Where-Object { $_.p -eq $pid0 -and $_.v })) {
      if ($w.ic) { [void][W]::PostMessage($w.h, 0x0112, [IntPtr]0xF120, [IntPtr]::Zero); [void][W]::ShowWindow($w.h, 9) }
    }
    for ($i = 0; $i -lt 20 -and -not $main; $i++) { Start-Sleep -Milliseconds 100; $main = Main }
  }
  if (-not $main) { return "shut|" + $hit.t }
  $h = $main.h
  # 다른 프로그램을 앞으로 올릴 때 Windows가 막는 것 풀기: Alt 한 번 + 지금 앞 창의 입력에 잠깐 붙기
  $fg = [W]::GetForegroundWindow(); $q = 0
  $ft = [W]::GetWindowThreadProcessId($fg, [ref]$q); $me = [W]::GetCurrentThreadId()
  [void][W]::AttachThreadInput($me, $ft, $true)
  [W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][W]::BringWindowToTop($h); [void][W]::SetForegroundWindow($h)
  [void][W]::AttachThreadInput($me, $ft, $false)
  return "ok|" + $h.ToInt64() + "|" + $main.t + " (" + $names[$pid0] + ")"
}
`;
const POS_PS = POS_LIB + "[Console]::Out.Write((ShowPos $env:ASTANA_POS))";
/* POS 도우미를 앱이 켜질 때 미리 띄워 둠: 누를 때마다 PowerShell을 새로 켜면 1~2초 걸려서 (현장 10/6 "POS로 넘어가는 딜레이")
   한 줄(POS 창 제목, base64)을 받으면 결과 한 줄을 돌려줌 */
let posAgent = null; // { proc, wait: [], buf, ready }
let posAgentBroken = false; // 이 PC에서 도우미가 안 되면 예전 방식(한 번씩 실행)만
function startPosAgent() {
  if (process.platform !== "win32" || posAgent || posAgentBroken) return;
  const script = POS_LIB + `
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  if ($line -eq "PING") { [Console]::Out.WriteLine("PONG"); [Console]::Out.Flush(); continue }
  $want = ""; if ($line) { $want = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Trim())) }
  $r = "" + (ShowPos $want)
  [Console]::Out.WriteLine(($r -replace "[\r\n]+", " ")); [Console]::Out.Flush()
}`;
  const enc = Buffer.from(script, "utf16le").toString("base64");
  let proc;
  try {
    proc = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc], { windowsHide: true });
  } catch (e) {
    return;
  }
  const me = { proc, wait: [], buf: "", ready: false };
  posAgent = me;
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (d) => {
    me.buf += d;
    let i;
    while ((i = me.buf.indexOf("\n")) >= 0) {
      const line = me.buf.slice(0, i).trim();
      me.buf = me.buf.slice(i + 1);
      const w = me.wait.shift();
      if (w) w(line);
    }
  });
  const gone = () => {
    if (posAgent === me) posAgent = null;
    me.wait.splice(0).forEach((w) => w(""));
  };
  proc.on("exit", gone);
  proc.on("error", gone);
  // 시작 확인: 20초 안에 PONG이 없으면 이 PC에선 도우미를 안 씀
  const t = setTimeout(() => { if (!me.ready) { posAgentBroken = true; stopPosAgent(me); } }, 20000);
  me.wait.push((l) => { clearTimeout(t); if (l === "PONG") me.ready = true; });
  try { proc.stdin.write("PING\n"); } catch (e) {}
}
function stopPosAgent(me = posAgent) {
  if (!me) return;
  if (posAgent === me) posAgent = null;
  try { me.proc.kill(); } catch (e) {}
}
// 도우미에게 물어봄. 도우미가 아직 준비 안 됐거나 5초 안에 답이 없으면 예전처럼 한 번 실행
async function posShowFast(title) {
  const me = posAgent;
  if (me && me.ready) {
    const line = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(""), 5000);
      me.wait.push((l) => { clearTimeout(t); resolve(l); });
      try { me.proc.stdin.write(Buffer.from(title || "", "utf8").toString("base64") + "\n"); } catch (e) { resolve(""); }
    });
    if (line) return line;
    stopPosAgent(me); // 꼬였으면 버리고 새로
  }
  const out = await psRun(POS_PS, { ASTANA_POS: title || "" });
  startPosAgent(); // 다음 번엔 빠르게
  return out;
}
// POS 창이 펼쳐진 걸 본 뒤, 다시 최소화(숨김 · 닫힘)될 때까지 기다림 → 그때 데스크를 다시 올림
const POS_WAIT_PS = `
Add-Type @"
using System; using System.Runtime.InteropServices;
public class V { [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); }
"@
$h = [IntPtr][Int64]$env:ASTANA_HWND
$open = { [V]::IsWindow($h) -and [V]::IsWindowVisible($h) -and -not [V]::IsIconic($h) }
$seen = $false
for ($i = 0; $i -lt 3000; $i++) {
  if (& $open) { $seen = $true } elseif ($seen) { [Console]::Out.Write("back"); exit } elseif ($i -gt 10) { [Console]::Out.Write("never"); exit }
  Start-Sleep -Milliseconds 300
}
[Console]::Out.Write("timeout")
`;
let posWatch = 0;
async function showPos() {
  if (process.platform !== "win32") return { ok: false, why: "Windows 에서만 됨" };
  // 최소화 단추를 누른 것처럼 데스크를 먼저 내리고 POS를 올림 (데스크가 앞에 버티고 있으면 POS가 안 보여서 · 현장 10/6)
  if (deskWin) deskWin.minimize();
  const out = await posShowFast(settings.posTitle || "");
  const m = /^ok\|(-?\d+)\|(.*)$/s.exec(out);
  if (!m) {
    if (deskWin) { deskWin.restore(); deskWin.focus(); }
    if (out.startsWith("shut|")) return { ok: false, why: "POS가 최소화돼 있는데 펼치지 못했어요 — 작업표시줄의 POS 아이콘을 직접 눌러 주세요" };
    if (out.startsWith("none|")) return { ok: false, why: `POS 창을 찾지 못함 — OKPOS가 켜져 있는지 확인해 주세요 (열린 창: ${out.slice(5).slice(0, 200)})` };
    return { ok: false, why: `POS 창으로 못 넘어감: ${out.slice(0, 200)}` };
  }
  // POS를 최소화하면 데스크가 다시 올라옴 (데스크의 focus 이벤트 → 결제 완료 단계)
  const my = ++posWatch;
  psRun(POS_WAIT_PS, { ASTANA_HWND: m[1] }, null, 16 * 60 * 1000).then((r) => {
    if (my !== posWatch || !deskWin || r !== "back") return;
    // Windows가 뒤 프로그램이 앞으로 나오는 걸 막을 수 있어 잠깐 '맨 위'로 올렸다가 풂
    deskWin.restore();
    deskWin.setAlwaysOnTop(true);
    deskWin.show();
    app.focus({ steal: true });
    deskWin.focus();
    setTimeout(() => deskWin && deskWin.setAlwaysOnTop(false), 300);
  });
  return { ok: true, title: m[2] };
}

// 데스크 화면 ↔ 이 프로그램
const wrap = (fn) => async (_e, ...args) => {
  try {
    if (!amano) return { ok: false, why: "아마노 창이 아직 열리지 않음" };
    return await serial("amano", () => fn(...args));
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
};
ipcMain.handle("amano:search", wrap((a) => amano.search(a.day, a.no)));
ipcMain.handle("amano:select", wrap((id) => amano.select(id)));
ipcMain.handle("amano:discount", wrap((type) => amano.discount(type)));
ipcMain.handle("amano:remove", wrap((i) => amano.remove(i)));
ipcMain.handle("amano:read", wrap(async () => ({ ok: true, state: await amano.read() })));
// 뒤에서 할인 등록: 뒤 창에서 그 차를 검색 → 선택 → 할인 버튼 → '등록되었습니다' 확인까지 (근무자 화면은 기다리지 않음)
ipcMain.handle("amano:job", async (_e, job) => {
  try {
    for (let i = 0; !amanoBg && i < 60; i++) await new Promise((r) => setTimeout(r, 1000)); // 켜자마자면 로그인 기다림
    if (!amanoBg) return { ok: false, why: "아마노에 아직 로그인되지 않음" };
    return await serial("amanoBg", () => timed((async () => {
      let r = await amanoBg.search(job.day, job.no);
      if (!r.ok) return r;
      if (!r.state.rows.some((x) => x.id === job.id)) return { ok: false, why: `아마노 조회에서 ${job.carNo || job.no} 차를 못 찾음` };
      r = await amanoBg.select(job.id);
      if (!r.ok) return r;
      return amanoBg.discount(job.type);
    })(), 60000, "아마노가 1분 넘게 응답하지 않음"));
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});
ipcMain.handle("amano:show", () => {
  if (amanoWin) {
    amanoWin.show();
    amanoWin.focus();
  }
  return { ok: true };
});
// 배우기: 아마노 창을 앞으로 꺼내고, 근무자가 누른 칸을 key(carNo · day · searchBtn)로 기억
ipcMain.handle("amano:learn", wrap(async (key) => {
  amanoWin.show();
  amanoWin.focus();
  const sel = await amano.learn();
  settings.amanoSelectors = { ...settings.amanoSelectors, [key]: sel };
  saveSettings();
  amano.selectors = settings.amanoSelectors;
  if (amanoBg) amanoBg.selectors = settings.amanoSelectors;
  deskWin.focus();
  return { ok: true, selector: sel };
}));
// 화면에는 비밀번호를 돌려주지 않음 (저장돼 있는지만)
// 네이버
const nwrap = (fn, limit = 120000) => async (_e, ...args) => {
  try {
    if (!naver) return { ok: false, why: "네이버 창이 아직 열리지 않음" };
    // 한 번에 하나씩, 시간이 넘으면 포기 (다음 요청이 줄에 막히지 않게)
    return await serial("naver", () => timed(Promise.resolve().then(() => fn(...args)), limit, `네이버 응답이 ${limit / 60000}분 넘게 없음 — '네이버 화면 보기'로 확인해 주세요`));
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
};
// 두 PC 연결 (11/06 · 11/27): 사무실 PC 는 네이버를 열지도 읽지도 않음 — 현장 POS 화면을 받아 그대로 보여 줌 (사장님 11/27 "키즈POS 내용을 복사해오듯")
const posOnly = (h) => (e, ...a) => (RUN_ROLE === "office" ? { ok: false, why: "사무실 PC 는 네이버를 쓰지 않아요 — 현장 POS 화면을 받아 보여요" } : h(e, ...a));
ipcMain.handle("naver:load", posOnly(nwrap((day, only, o) => naver.loadDay(day, { only, probe: !!(o && o.probe) }), 300000))); // 처음엔 칸을 다 열어 오래 걸릴 수 있음 · probe = 근무자 새로고침 (가린 채 읽어 둔 손님 다시 확인 · 11/27)
ipcMain.handle("naver:complete", posOnly(nwrap((b) => naver.complete(b))));
ipcMain.handle("naver:cells", posOnly(nwrap((day) => naver.readCells(day), 60000))); // 수량 관찰 기록 (11/13): 칸 숫자만 · 카드는 안 엶
// 손님 확인 (사장님 11/26 — 네이버가 이름 · 전화를 가림): 예약 상세의 이메일 · 고객정보 '지난 예약' 이용완료 날짜 { day, list: [{ no, time, product }] } — 현장 POS 만
ipcMain.handle("naver:custInfo", posOnly(nwrap((job) => naver.custInfo(String((job && job.day) || ""), Array.isArray(job && job.list) ? job.list.slice(0, 6) : []), 180000)));
/* 수량 관찰 기록 (사장님 11/13 — 평일에 자동조절을 끄고 직접 수량을 조절하는 날을 배우려고)
   데스크가 5분마다 네이버 칸 숫자(회차당 수량 · 확정 · 완료 · 잔여)와 그때 열쇠 현황을 보냄 → 바탕화면 '아스타나키즈-수량관찰/수량관찰-날짜.csv' 에 한 줄씩
   손님 이름 · 전화번호 없음 (숫자만) · 사장님이 그날 밤 파일을 보내 주면 조절 방식을 배움 */
const CW_HEAD = "날짜,시각,회차,상품,판매수량,확정,완료,잔여,바뀜,안에있는열쇠,빈열쇠,현장판매누적,현장가능,수량자동조절";
const csvCell = (v) => { const t = String(v == null ? "" : v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
// 재방문 안내 이미지 (사장님 11/15): 바탕화면 '아스타나키즈-재방문안내/재방문안내_D-5_날짜.jpg' (손님 정보 없음 — 기한 · 사은품만)
ipcMain.handle("revimg:save", (_e, job) => {
  const name = String((job && job.name) || ""), url = String((job && job.dataUrl) || "");
  if (!/^재방문안내_D-\d{1,2}_\d{4}-\d{2}-\d{2}\.jpg$/.test(name) || !url.startsWith("data:image/jpeg;base64,") || url.length > 4000000) return { ok: false, why: "모양이 틀림" };
  try {
    const dir = path.join(app.getPath("desktop"), "아스타나키즈-재방문안내");
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, name);
    fs.writeFileSync(f, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
    return { ok: true, file: f };
  } catch (err) {
    return { ok: false, why: `파일을 못 씀: ${err.message || err}` };
  }
});
// 사장님이 고른 안내 그림 (11/16): 바탕화면 '아스타나키즈-재방문안내/보낼사진_D-n.jpg|jpeg|png' → 창에 보여 줄 data URL (손님 정보 없음 · 그 폴더 그 이름만)
/* 사장님 그림 찾기 (2.24 현장 11/16: 폴더에 '보낼사진_D-8.jpg'로 보이는데 못 찾았음 — 윈도가 확장자를 숨기면 실제 이름은 '보낼사진_D-8.jpg.jpg' · '.jpg.png' 일 수 있음)
   → 이름을 너그럽게: 대소문자 · 띄어쓰기 · '_' '-' 모양 · 확장자가 겹쳐도 (jpg · jpeg · png · gif · webp) · 한글 조합 방식(NFC/NFD)도 같게 · 그림 종류는 파일 앞부분으로 */
const IMG_EXT = /\.(jpe?g|png|gif|webp)$/i;
/* 데스크에서 고른 그림 (사장님 11/16 — "데스크에서 검색 · 첨부": 이름을 맞춰 저장하다 틀릴 일이 없게)
   재방문 안내 창 [그림 고르기] → 윈도 파일 고르기 창 → 앱 폴더 'rev-images/D-8.jpg|png|gif|webp' 로 복사 (원래 이름은 rev-images/D-8.json) → 미리보기 · 톡톡 그 그림
   순서: 데스크에서 고른 그림 → 바탕화면 '보낼사진_D-8' → 데스크가 그린 그림 */
const REV_OWN_DIR = () => path.join(app.getPath("userData"), "rev-images");
function appImage(left) {
  try {
    const f = fs.readdirSync(REV_OWN_DIR()).find((n) => new RegExp(`^D-${left}\\.(jpe?g|png|gif|webp)$`, "i").test(n));
    if (!f) return null;
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(REV_OWN_DIR(), `D-${left}.json`), "utf8")) || {}; } catch (e) { /* 이름 없음 */ }
    return { file: path.join(REV_OWN_DIR(), f), name: String(meta.name || f).slice(0, 80), at: String(meta.at || "").slice(0, 16) };
  } catch (e) { return null; }
}
function ownImage(left) {
  const a = appImage(left);
  if (a) return { file: a.file, from: "app", name: a.name, at: a.at, files: [] };
  let names = [];
  try { names = fs.readdirSync(REV_DIR()); } catch (e) { return { file: "", files: [] }; }
  const key = (n) => n.normalize("NFC").replace(/\s+/g, "").toLowerCase();
  const re = new RegExp(`^보낼사진[_\\-–—]*d[_\\-–—]*${left}(\\(\\d+\\))?(\\.[a-z0-9]{1,5})*$`); // '보낼사진_D-8 (1).jpg' (복사본)도
  const hit = names.filter((n) => IMG_EXT.test(n) && re.test(key(n))).sort((a, b) => a.length - b.length)[0];
  return { file: hit ? path.join(REV_DIR(), hit) : "", from: hit ? "desk" : "", name: hit || "", files: names.filter((n) => IMG_EXT.test(n)).slice(0, 8) };
}
const imgType = (b) => (b[0] === 0xff && b[1] === 0xd8 ? "jpeg" : b[0] === 0x89 && b[1] === 0x50 ? "png" : b.slice(0, 3).toString() === "GIF" ? "gif" : b.slice(8, 12).toString() === "WEBP" ? "webp" : "");
ipcMain.handle("revimg:get", (_e, left) => {
  const l = Number(left);
  if (!Number.isInteger(l) || l < 1 || l > 30) return { ok: false, why: "모양이 틀림" };
  const o = ownImage(l);
  if (!o.file) return { ok: false, files: o.files.map((n) => n.normalize("NFC")) };
  try {
    const st = fs.statSync(o.file);
    if (st.size > 8 * 1024 * 1024) return { ok: false, why: "사진이 너무 커요 (8MB 넘음)", files: [path.basename(o.file)] };
    const b = fs.readFileSync(o.file), t = imgType(b);
    if (!t) return { ok: false, why: "그림 파일이 아니에요", files: [path.basename(o.file)] };
    return { ok: true, from: o.from, at: o.at || "", name: String(o.name || path.basename(o.file)).normalize("NFC"), dataUrl: `data:image/${t};base64,` + b.toString("base64") };
  } catch (e) {
    return { ok: false, why: `못 읽음: ${e.message || e}` };
  }
});
/** [그림 고르기]: 윈도 파일 고르기 창 (처음엔 바탕화면) → 그림이면 앱 폴더에 'D-n.확장자'로 · 원래 이름 · 때 (시험은 DESK_TEST_PICK 파일) */
ipcMain.handle("revimg:pick", async (_e, left) => {
  const l = Number(left);
  if (!Number.isInteger(l) || l < 1 || l > 30) return { ok: false, why: "모양이 틀림" };
  let file = process.env.DESK_TEST_PICK || "";
  if (!file) {
    const r = await dialog.showOpenDialog(deskWin && !deskWin.isDestroyed() ? deskWin : undefined, { title: `재방문 안내 D-${l} 에 보낼 그림 고르기`, defaultPath: app.getPath("desktop"), properties: ["openFile"], filters: [{ name: "그림 (jpg · png · gif · webp)", extensions: ["jpg", "jpeg", "png", "gif", "webp"] }] });
    if (deskWin && !deskWin.isDestroyed()) deskWin.focus();
    if (!r || r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, canceled: true };
    file = r.filePaths[0];
  }
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return { ok: false, why: "파일이 아니에요" };
    if (st.size > 8 * 1024 * 1024) return { ok: false, why: "그림이 너무 커요 (8MB 넘음)" };
    const b = fs.readFileSync(file), t = imgType(b);
    if (!t) return { ok: false, why: "그림 파일이 아니에요 (jpg · png · gif · webp)" };
    fs.mkdirSync(REV_OWN_DIR(), { recursive: true });
    for (const n of fs.readdirSync(REV_OWN_DIR())) if (new RegExp(`^D-${l}\\.`, "i").test(n)) fs.unlinkSync(path.join(REV_OWN_DIR(), n));
    fs.writeFileSync(path.join(REV_OWN_DIR(), `D-${l}.${t === "jpeg" ? "jpg" : t}`), b);
    const meta = { name: path.basename(file).normalize("NFC"), at: localNow() };
    fs.writeFileSync(path.join(REV_OWN_DIR(), `D-${l}.json`), JSON.stringify(meta));
    return { ok: true, name: meta.name, at: meta.at };
  } catch (e) {
    return { ok: false, why: `저장 못 함: ${e.message || e}` };
  }
});
/** [그림 빼기]: 데스크에서 고른 그림을 지움 → 바탕화면 '보낼사진' 또는 데스크 그림 */
ipcMain.handle("revimg:clear", (_e, left) => {
  const l = Number(left);
  if (!Number.isInteger(l) || l < 1 || l > 30) return { ok: false, why: "모양이 틀림" };
  try { for (const n of fs.readdirSync(REV_OWN_DIR())) if (new RegExp(`^D-${l}\\.`, "i").test(n)) fs.unlinkSync(path.join(REV_OWN_DIR(), n)); } catch (e) { /* 없음 */ }
  return { ok: true };
});
// 글 복사 (재방문 안내 번호 · 문구) — 데스크 창이 포커스를 잃어도 되게 본체 클립보드로
ipcMain.handle("clip:write", (_e, text) => { const t = String(text || ""); if (!t || t.length > 20000) return false; clipboard.writeText(t); return true; });
/* 재방문 안내 → 네이버 톡톡 보내기 (사장님 11/16 화면 사진 순서 · naver-talksend.js)
   예약 읽는 네이버 창(같은 로그인)에서 스마트플레이스 '고객' → 전화번호 뒷번호 4자리 → 손님 맞추기 → 고객 카드 확인 → [톡톡 대화하기] 새 창(숨김)
   → 글 [전송] → 사진: 파일 고르기 창 없이 대화창의 사진 칸에 바로 넣음 (Chrome 개발 도구 명령 DOM.setFileInputFiles)
   - 사진 = 바탕화면 '아스타나키즈-재방문안내' 폴더: '보낼사진_D-5.jpg'(사장님이 둔 사진)가 있으면 그것 · 없으면 그날 만든 '재방문안내_D-5_날짜.jpg'
     (화면이 보낸 경로는 안 받음 — 그 폴더 안 정해진 이름만)
   - 현장 POS 만 · 08~21시 · 재고 오픈 중이면 안 함 · 맞는 손님이 하나로 안 정해지면 건너뜀 · 화면이 이상하면 거기서 멈춤
   - 한 사람씩 네이버 줄에 넣음 → 사람 사이에 입장 이용완료 · 예약 불러오기가 끼어들 수 있음 (보내는 동안 입장이 막히지 않게)
   - [확인만 해 보기] = 대화창까지 열고 아무것도 안 보냄 · 첫 사람 화면을 '아스타나키즈-진단'에 (화면 구조 확인용)
   - 끝나면 네이버 창을 예약현황(오늘)으로 돌려놓음 */
let talkJob = null;
let talkPopWait = null;
const TALKSEND_TEST = !!process.env.DESK_TALKSEND_TEST; // 시험(가짜 화면)만: 시각 제한 없음 · file: 대화창
const talkPopOk = (url) => /^https:\/\/([a-z0-9-]+\.)*talk\.naver\.com\//i.test(url) || (TALKSEND_TEST && /^file:/.test(url));
// 스마트플레이스 '고객' 화면 주소: 네이버(…naver.com) 안이면 됨 — 예약관리(partner.booking.naver.com) 안에서 열리기도 함 (2.23 현장 11/16: smartplace 주소만 받아 막혔음)
//   진짜 고객 화면인지는 기억할 때 화면 안(예약·주문 탭 + 이름/전화번호 검색 칸)으로 확인
const spUrlOk = (u) => /^https:\/\/([a-z0-9-]+\.)*naver\.com\//i.test(u) || (TALKSEND_TEST && /^file:/.test(u));
const REV_DIR = () => path.join(app.getPath("desktop"), "아스타나키즈-재방문안내");
/** 보낼 사진: 사장님이 둔 '보낼사진_D-n' 이 먼저 · 없으면 그날 만든 안내 이미지 */
function revImageFile(left) {
  const o = ownImage(left);
  if (o.file) return o.file;
  const p = path.join(REV_DIR(), `재방문안내_D-${left}_${localToday()}.jpg`);
  try { if (fs.statSync(p).isFile()) return p; } catch (e) { /* 없음 */ }
  return "";
}
/** 대화창의 사진 칸에 파일 넣기 (파일 고르기 창 없이) */
async function cdpSetFile(wc, selector, file) {
  const dbg = wc.debugger, was = dbg.isAttached();
  if (!was) dbg.attach("1.3");
  try {
    const { root } = await dbg.sendCommand("DOM.getDocument", { depth: 0 });
    const { nodeId } = await dbg.sendCommand("DOM.querySelector", { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error("대화창의 사진 칸을 못 찾음");
    await dbg.sendCommand("DOM.setFileInputFiles", { nodeId, files: [file] });
  } finally {
    if (!was) try { dbg.detach(); } catch (e) { /* 이미 떨어짐 */ }
  }
}
const talkView = () => ({ ok: true, job: talkJob && { ...talkJob, stopReq: undefined } });
const talkTell = (ch) => { if (deskWin && !deskWin.isDestroyed()) deskWin.webContents.send(ch, talkView()); };
function talkSendRun(req) {
  if (talkJob && talkJob.running) return talkView();
  if (!naverWin || naverWin.isDestroyed() || !naver) return { ok: false, why: "네이버 창이 아직 열리지 않음" };
  if (stockJob && stockJob.running) return { ok: false, why: "재고 자동 오픈 중이에요 — 끝난 뒤에" };
  const h = new Date().getHours();
  if (!TALKSEND_TEST && (h < 8 || h >= 21)) return { ok: false, why: "톡톡 안내는 08~21시에만 보내요" };
  const sp = settings.spUrl || "";
  if (!spUrlOk(sp)) return { ok: false, why: "스마트플레이스 '고객' 화면 주소가 없어요 — 운영 설정 → 네이버: 네이버 화면 보기에서 스마트플레이스 [고객] 화면까지 들어간 뒤 [지금 화면을 톡톡 보내기 시작 화면으로]" };
  const dry = !!(req && req.dry);
  const list = (req && Array.isArray(req.list) ? req.list : []).slice(0, 60).map((x) => ({ key: String((x && x.key) || "").slice(0, 80), name: String((x && x.name) || "").trim().slice(0, 20), phone: String((x && x.phone) || "").replace(/\D/g, ""), left: Number(x && x.left) }))
    .filter((x) => x.key && x.name && /^01\d{8,9}$/.test(x.phone) && Number.isInteger(x.left) && x.left >= 1 && x.left <= 30);
  if (!list.length) return { ok: false, why: "보낼 사람이 없어요" };
  const text = {};
  for (const l of new Set(list.map((x) => x.left))) { const t = String((req.text && req.text[l]) || "").slice(0, 1000); text[l] = t.trim(); } // (광고) · 수신거부는 안 붙임 (사장님 11/17 — 예약 때 수신 동의)
  const imgs = {};
  for (const l of new Set(list.map((x) => x.left))) {
    imgs[l] = revImageFile(l);
    if (!imgs[l]) return { ok: false, why: `D-${l} 안내 이미지가 없어요 — [이미지 저장]을 먼저` };
    if (!dry && !text[l]) return { ok: false, why: `D-${l} 문구가 없어요` };
  }
  const me = (talkJob = { running: true, dry, auto: !!(req && req.auto), at: localNow(), total: list.length, step: "", why: "", results: [], imgs: Object.fromEntries(Object.entries(imgs).map(([k, v]) => [k, path.basename(v)])) });
  const stamp = stampNow();
  let pop = null, first = true, skipShot = false;
  const ts = new TalkSend((code) => timed(naverWin.webContents.executeJavaScript(code, true), 8000, "네이버 화면이 응답하지 않음"), {
    home: sp,
    go: (u) => naverWin.loadURL(u).catch(() => {}),
    popup: () => new Promise((res) => {
      const t = setTimeout(() => { talkPopWait = null; res(null); }, 15000);
      talkPopWait = (win) => {
        talkPopWait = null; clearTimeout(t); pop = win;
        res({
          exec: (code) => timed(win.webContents.executeJavaScript(code, true), 8000, "톡톡 대화창이 응답하지 않음"),
          setFile: (sel, file) => cdpSetFile(win.webContents, sel, file),
          close: async () => { if (!win.isDestroyed()) win.destroy(); pop = null; },
        });
      };
    }),
    // 확인만: 첫 사람 화면(고객 목록 · 카드 · 대화창)을 진단 폴더에 — 실제 화면 구조 확인용 (손님 정보가 있으니 개발 확인용으로만)
    shot: async (name) => { if (dry && first) await dumpWin(name >= "3" && pop && !pop.isDestroyed() ? pop : naverWin, `톡톡보내기-확인-${stamp}-${name}`); },
    onStep: (msg) => { me.step = msg; talkTell("talksend:progress"); },
  });
  (async () => {
    try {
      for (const x of list) {
        if (me.stopReq) break;
        const job = { key: x.key, name: x.name, phone: x.phone, text: text[x.left], image: imgs[x.left] };
        const r = await serial("naver", () => timed(ts.one(job, dry), 3 * 60000, "한 사람에 3분 넘게 걸림")).catch((e) => ({ ok: false, step: "오류", why: String((e && e.message) || e).slice(0, 200) }));
        first = false;
        me.results.push({ key: x.key, name: x.name, at: localNow().slice(11), ok: !!r.ok, skip: !!r.skip, step: r.step || "", how: r.how || "", why: r.why || "", sent: r.sent || null });
        // 확인만: 처음 건너뛴 사람 화면도 남김 (왜 못 맞췄는지 — 고객 목록 · 오른쪽 고객 정보)
        if (dry && r.skip && !skipShot) { skipShot = true; await dumpWin(naverWin, `톡톡보내기-건너뜀-${stamp}`).catch(() => {}); }
        if (!r.ok && !r.skip) { await dumpWin(pop && !pop.isDestroyed() ? pop : naverWin, `톡톡보내기-멈춤-${stamp}`).catch(() => {}); me.why = `${x.name}: ${r.why || r.step}`; }
        if (pop && !pop.isDestroyed()) pop.destroy();
        talkTell("talksend:progress");
        if (!r.ok && !r.skip) break; // 화면이 이상함 → 다음 사람은 안 함
        await new Promise((z) => setTimeout(z, 1500)); // 사람 사이 숨 고르기
      }
    } catch (e) {
      me.why = String((e && e.message) || e);
    }
    talkPopWait = null;
    me.running = false;
    me.end = localNow();
    me.stopped = !!me.stopReq;
    // 네이버 창을 예약현황(오늘)으로 돌려놓음 · 못 가면 시작 화면 주소로
    const back = await serial("naver", () => timed(naver.goView("calendar").then((g) => (g.ok ? naver.goDate(localToday()) : g)), 120000, "")).catch(() => null);
    if (!back || !back.ok) await naverWin.loadURL(settings.naverUrl).catch(() => {});
    talkTell("talksend:done");
  })();
  return talkView();
}
ipcMain.handle("talksend:run", posOnly((_e, req) => talkSendRun(req)));
ipcMain.handle("talksend:status", () => talkView());
/* 새 판 바꾸기 — "업뎃해" 하실 때만 · 고친 내용만 (사장님 11/18) · 규칙은 updater.js(1분 띠 · 하는 일 기다림) + patch.js(받기 · 풀기 · 앞 판으로)
   예전(ver.2.27 ~ 2.29)은 설치 파일 전체로 지웠다가 다시 설치 → 11/17 저녁 바탕화면 아이콘이 없어져 다음 날 데스크를 못 켬 → 이제 설치 프로그램은 안 씀
   설치한 앱(app.isPackaged)에서만 · 10분마다 GitHub Releases 최신 판의 desk-patch.json 만 봄 (보기만) → 새 판이면 고친 파일 묶음을 받아 풀어 두고 1분 띠 → 데스크만 다시 켬
   시험: DESK_PATCH_TEST = 가짜 서버 주소 (desk-patch.json · 묶음) · DESK_PATCH_OUT = 다시 켜는 대신 이 파일에 기록 */
const { DeskUpdater } = require("./updater");
let deskUpd = null;
function updLog(msg) {
  try {
    const f = path.join(app.getPath("userData"), "update-log.txt");
    let old = "";
    try { old = fs.readFileSync(f, "utf8"); } catch (e) { /* 처음 */ }
    const lines = (old + `${localNow()} ${String(msg).replace(/\s+/g, " ").slice(0, 300)}\n`).split("\n").filter(Boolean).slice(-300);
    fs.writeFileSync(f, lines.join("\n") + "\n");
  } catch (e) {
    /* 기록 실패는 무시 */
  }
}
const { safeFetch } = require("./safe-fetch"); // net.fetch 대신 (12/01 — 200~599 밖 상태 번호에 본체 오류 창)
/** 글 받기 (GitHub 이 옮겨 주는 주소도 따라감) · onPct = 받은 % */
async function fetchText(url, onPct) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), onPct ? 5 * 60e3 : 60e3);
  try {
    const res = await safeFetch(url, { headers: { "Cache-Control": "no-cache" }, signal: ac.signal, onData: onPct ? (got, total) => { if (total) onPct(Math.min(99, Math.floor((got * 100) / total))); } : null });
    if (!res.ok) throw new Error(`받지 못함 (${res.status}) ${url.replace(/^https?:\/\//, "").slice(0, 90)}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}
/** 데스크만 다시 켬 (설치 없음 · 몇 초) — 끄는 중 무엇이 막아도 8초 뒤에는 끝냄 */
function relaunchDesk(build) {
  updLog(`새 판 ver.${build} 적용 — 데스크만 다시 켬 (설치 없음)`);
  if (process.env.DESK_PATCH_OUT) {
    fs.writeFileSync(process.env.DESK_PATCH_OUT, JSON.stringify({ build, from: BUILD }));
    setTimeout(() => app.exit(0), 300);
    return;
  }
  app.relaunch();
  app.quit();
  setTimeout(() => app.exit(0), 8000);
}
function updStart() {
  const test = process.env.DESK_PATCH_TEST;
  if (deskUpd || (!app.isPackaged && !test)) return;
  const patch = require("./patch");
  if (!BOOT.shell || !BOOT.dir) {
    updLog(`새 판 확인을 켜지 못함: 껍데기 정보가 없음 (ver.${BUILD})`);
    return;
  }
  const au = new patch.PatchUpdater({
    dir: BOOT.dir,
    current: BUILD,
    shell: BOOT.shell,
    fetchText,
    onApply: relaunchDesk,
    log: updLog,
    ...(test ? { infoUrl: test + "desk-patch.json", fileUrl: (info) => test + info.files } : {}),
  });
  const busy = () => (talkJob && talkJob.running ? "톡톡 보내는 중" : stockJob && stockJob.running ? "재고 자동 오픈 중" : "");
  const times = test ? { first: Number(process.env.DESK_PATCH_FIRST || 1000), countdown: Number(process.env.DESK_PATCH_COUNTDOWN || 60000), busyRetry: 1500 } : {};
  deskUpd = new DeskUpdater(au, { busy, current: BUILD, times });
  deskUpd.on("state", (v) => { if (deskWin && !deskWin.isDestroyed()) deskWin.webContents.send("update:state", v); });
  deskUpd.on("apply", (v) => updLog(`새 판 ${v} 적용 시작`));
  deskUpd.on("forced", (b) => updLog(`${b}이었지만 근무자가 [새 판 바로 적용]을 눌러 바로 바꿈`));
  au.on("error", (e) => updLog(`확인 못 함: ${(e && e.message) || e}`));
  if (BOOT.why) deskUpd.set({ note: BOOT.why });
  updLog(`새 판 확인 켬 (고친 내용만 · 설치 없음) · 지금 ver.${BUILD}${BOOT.root ? " (받아 둔 판)" : " (설치한 판)"} · 설치한 판 ver.${BOOT.bundled} · 껍데기 ${BOOT.shell}${BOOT.why ? ` · ${BOOT.why}` : ""}`);
  deskUpd.start();
}
/* 바탕화면 아이콘 지키기 (사장님 11/18): 켤 때마다 없으면 다시 만듦 — 설치한 앱(Windows)에서만
   11/17 저녁 아이콘이 없어져 다음 날 아침 아무도 데스크를 못 켰음 (설치 프로그램은 업데이트 때 아이콘을 새로 만들지 않음) */
function ensureDesktopIcon() {
  if (process.platform !== "win32" || !app.isPackaged) return;
  try {
    const lnk = path.join(app.getPath("desktop"), "아스타나키즈 입장 데스크.lnk");
    if (fs.existsSync(lnk)) return;
    const ok = shell.writeShortcutLink(lnk, "create", { target: process.execPath, cwd: path.dirname(process.execPath), icon: process.execPath, iconIndex: 0, appUserModelId: "kr.astanakiz.desk", description: "아스타나키즈 입장 데스크" });
    updLog(ok ? "바탕화면 아이콘이 없어 다시 만듦" : "바탕화면 아이콘을 다시 만들지 못함");
  } catch (e) {
    updLog(`바탕화면 아이콘 확인 못 함: ${e.message || e}`);
  }
}
/* 현장 POS 는 컴퓨터를 켜면 데스크도 저절로 켜짐 (사장님 11/18 — 직원이 아이콘을 찾지 않아도) · 사무실 PC 는 켜지 않음 */
function autoStart(pos) {
  if (process.platform !== "win32" || !app.isPackaged) return;
  try {
    const now = app.getLoginItemSettings().openAtLogin;
    if (now !== pos) {
      app.setLoginItemSettings({ openAtLogin: pos, path: process.execPath });
      updLog(pos ? "컴퓨터를 켜면 데스크도 켜지게 함 (현장 POS)" : "컴퓨터를 켜도 데스크는 안 켜지게 함 (사무실 PC)");
    }
  } catch (e) {
    updLog(`저절로 켜기 설정 못 함: ${e.message || e}`);
  }
}
ipcMain.handle("update:status", () => (deskUpd ? deskUpd.status() : { state: "off", current: BUILD }));
ipcMain.handle("update:check", () => (deskUpd ? deskUpd.check() : { state: "off", current: BUILD }));
ipcMain.handle("update:apply", (_e, o) => (deskUpd ? deskUpd.apply(true, !!(o && o.force)) : { ok: false, why: "업데이트가 꺼져 있어요 (설치한 앱에서만)" })); // force = 맨 위 [새 판 바로 적용] (12/01)
ipcMain.handle("update:later", () => (deskUpd ? deskUpd.later() : { state: "off" }));
ipcMain.handle("talksend:stop", () => { if (talkJob && talkJob.running) talkJob.stopReq = true; return talkView(); });
/* 네이버 화면 보기에서 스마트플레이스 [고객] 화면까지 들어간 뒤 누르면 그 주소를 톡톡 보내기 시작 화면으로
   - 네이버 창뿐 아니라 [고객]이 새 창으로 열렸어도 · 화면 안 액자(iframe)여도 찾음: 화면 안에 '예약·주문' 탭과 이름/전화번호 검색 칸이 있는 곳
   - 못 찾으면 지금 네이버 창들 화면을 바탕화면 '아스타나키즈-진단'에 남기고 주소를 알려 줌 (개발자가 화면 구조를 맞춤) */
async function spFind() {
  const wins = [naverWin].concat(BrowserWindow.getAllWindows().filter((w) => w !== naverWin && w !== deskWin)).filter((w) => w && !w.isDestroyed() && spUrlOk(w.webContents.getURL()) && !/talk\.naver\.com/i.test(w.webContents.getURL()));
  const seen = [];
  for (const w of wins) {
    const wc = w.webContents;
    const frames = wc.mainFrame ? wc.mainFrame.framesInSubtree : [];
    for (const f of frames.length ? frames : [null]) {
      const url = f ? f.url : wc.getURL();
      if (!spUrlOk(url)) continue;
      const code = `(() => { (${TALKSEND_DRIVER_SOURCE})(); const s = window.__tsend.state(); return { customers: s.customers, nav: s.navCustomers }; })()`;
      const s = await timed(f ? f.executeJavaScript(code, true) : wc.executeJavaScript(code, true), 5000, "응답 없음").catch(() => null);
      seen.push({ url, win: w, customers: !!(s && s.customers) });
      if (s && s.customers) return { url, win: w, seen };
    }
  }
  return { url: "", seen };
}
const urlShort = (u) => { try { const x = new URL(u); return x.host + x.pathname; } catch (e) { return String(u).slice(0, 80); } };
ipcMain.handle("talksend:setHome", async () => {
  if (!naverWin || naverWin.isDestroyed()) return { ok: false, why: "네이버 창이 없음" };
  const r = await spFind();
  if (!r.url) {
    // 진단: 지금 열린 네이버 창들 화면 (손님 정보가 있을 수 있으니 개발 확인용으로만)
    const stamp = stampNow(), wins = [...new Set(r.seen.map((x) => x.win))];
    for (const [i, w] of wins.entries()) await dumpWin(w, `톡톡시작-못찾음-${stamp}-${i + 1}`).catch(() => {});
    const where = r.seen.map((x) => urlShort(x.url)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3).join(" · ") || "네이버 창 없음";
    return { ok: false, why: `고객 화면(위 '예약·주문' · 이름/전화번호 검색 칸)을 못 찾았어요 — 지금 네이버 창: ${where} · 화면을 바탕화면 '아스타나키즈-진단'에 남겼어요` };
  }
  settings.spUrl = r.url;
  saveSettings();
  if (deskWin) deskWin.focus();
  return { ok: true, url: r.url, other: r.win !== naverWin };
});
ipcMain.handle("capwatch:add", (_e, rec) => {
  if (RUN_ROLE === "office") return { ok: false, why: "사무실 PC 는 기록하지 않아요" };
  const day = String((rec && rec.day) || ""), at = String((rec && rec.at) || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(at) || !Array.isArray(rec.rows) || rec.rows.length > 80) return { ok: false, why: "모양이 틀림" };
  const n = (x) => (Number.isFinite(+x) ? Math.round(+x) : "");
  const d = rec.desk || {};
  const lines = rec.rows.map((r) => [day, at, String(r.t || "").slice(0, 5), String(r.product || "").slice(0, 40), n(r.cap), n(r.conf), n(r.done), n(r.left), String(r.chg || "").slice(0, 12), n(d.inside), n(d.free), n(d.walk), n(d.walkable), d.auto ? "켜짐" : "꺼짐"].map(csvCell).join(","));
  try {
    const dir = path.join(app.getPath("desktop"), "아스타나키즈-수량관찰");
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, `수량관찰-${day}.csv`);
    if (!fs.existsSync(f)) fs.writeFileSync(f, "\ufeff" + CW_HEAD + "\r\n");
    fs.appendFileSync(f, lines.join("\r\n") + "\r\n");
    return { ok: true, file: f };
  } catch (err) {
    return { ok: false, why: `파일을 못 씀: ${err.message || err}` };
  }
});
ipcMain.handle("naver:setCap", posOnly(nwrap((c) => naver.setCap(c))));
ipcMain.handle("naver:cancel", posOnly(nwrap((b) => naver.cancel(Object.assign({}, b, { paidOk: false }))))); // 입금대기 예약 자동 취소 { day, time, product, no, qty } // 판매 수량 자동 조절 { day, product, time, n }
ipcMain.handle("naver:cancelPaid", posOnly(nwrap((b) => naver.cancelPaid(b)))); // BC 쓰리아웃 자동 전액 취소 (전액환불을 고른 뒤 [예약 취소] · 사장님 10/26)
ipcMain.handle("naver:show", () => {
  if (RUN_ROLE === "office") return { ok: false, why: "사무실 PC 는 네이버 창이 없어요 — 현장 POS 화면을 받아 보여요" };
  if (naverWin) {
    naverWin.show();
    naverWin.focus();
  }
  return { ok: true };
});
// 진단: 지금 네이버 창의 화면(HTML)과 사진을 바탕화면 '아스타나키즈-진단' 폴더에 저장 → 개발자에게 보내 화면 구조를 맞춤
// (예약자 이름 · 전화번호가 들어 있으니 개발 확인용으로만)
async function dumpNaver(name) {
  if (!naverWin) throw new Error("네이버 창이 없음");
  return dumpWin(naverWin, name);
}
async function dumpWin(win, name, extra) {
  const dir = path.join(app.getPath("desktop"), "아스타나키즈-진단");
  fs.mkdirSync(dir, { recursive: true });
  const wc = win.webContents;
  const frames = (wc.mainFrame ? wc.mainFrame.framesInSubtree : []).map((f) => f.url);
  const html = await timed(wc.executeJavaScript("document.documentElement.outerHTML", true), 8000, "화면이 응답하지 않음");
  const head = `<!-- 주소: ${wc.getURL()}\n액자: ${frames.join(" | ")}\n버전: ver.${BUILD} ${SHA} · ${new Date().toLocaleString("ko-KR")} -->\n`;
  fs.writeFileSync(path.join(dir, `${name}.html`), head + html);
  // 액자(iframe) 안 화면도 따로 (상담 목록이 액자 안에 있을 수 있음)
  const subs = wc.mainFrame ? wc.mainFrame.framesInSubtree.filter((f) => f !== wc.mainFrame) : [];
  for (const [i, f] of subs.entries()) {
    try {
      const h = await timed(f.executeJavaScript("document.documentElement.outerHTML", true), 5000, "액자 응답 없음");
      fs.writeFileSync(path.join(dir, `${name}-frame${i + 1}.html`), `<!-- 액자 주소: ${f.url} -->\n` + h);
    } catch (e) {
      /* 못 읽는 액자는 넘어감 */
    }
  }
  if (extra) fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(extra, null, 2));
  const img = await wc.capturePage();
  fs.writeFileSync(path.join(dir, `${name}.png`), img.toPNG());
  return path.join(dir, `${name}.html`);
}
const stampNow = () => {
  const d = new Date();
  return `${d.getMonth() + 1}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}${String(d.getSeconds()).padStart(2, "0")}`;
};
ipcMain.handle("naver:dump", async () => {
  try {
    const file = await dumpNaver(`naver-${stampNow()}`);
    shell.showItemInFolder(file);
    return { ok: true, dir: path.dirname(file) };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});
// 근무자가 네이버에서 예약현황 화면까지 들어간 뒤 누르면, 그 주소를 시작 화면으로 기억
ipcMain.handle("naver:setHome", () => {
  if (!naverWin) return { ok: false, why: "네이버 창이 없음" };
  settings.naverUrl = naverWin.webContents.getURL();
  saveSettings();
  if (naver) naver.urls = naverUrls(settings.naverUrl);
  if (!naver || !naver.urls) return { ok: false, why: "네이버 예약관리(파트너센터) 화면에서 눌러 주세요" };
  if (deskWin) deskWin.focus();
  return { ok: true, url: settings.naverUrl };
});

/* 네이버 톡톡 상담 (데스크의 키즈상담 · 카페상담 버튼 · 사장님 10/8)
   - 예약과 같은 네이버 로그인(persist:naver)으로 톡톡 파트너센터 상담 목록을 계정마다 숨은 창에 열어 둠
   - 20초마다 목록 줄의 붉은 원(손님이 보낸 안 읽은 말풍선 수)을 더해 데스크로 보냄 (talk-driver.js) · 숨어 있는 동안 10분마다 새로 고침
   - 버튼 → 그 창을 크게 앞으로 · 근무자가 상담 · 창의 X → 닫지 않고 숨긴 뒤 데스크로 돌아옴 → 바로 다시 셈 (읽은 만큼 숫자가 줄어듦)
   - 주소(계정 번호)는 저장소에 넣지 않고 운영 설정의 '지금 화면을 …으로'로 이 PC 에만 기억 */
const TALK_KINDS = { kids: "키즈상담", cafe: "카페상담" };
const TALK_HOME = "https://partner.talk.naver.com/";
const TALK_RELOAD_MS = 10 * 60 * 1000;
const talk = {}; // kind → { win, loadedAt, setup, setupAt, fails, counting, state: { n, warn } }
const talkUrl = (k) => (settings.talkUrls || {})[k] || "";
function talkStates() {
  const o = {};
  for (const k of Object.keys(TALK_KINDS)) o[k] = talkUrl(k) ? (talk[k] ? talk[k].state : { n: 0, warn: "" }) : { n: 0, warn: `운영 설정에서 ${TALK_KINDS[k]} 화면을 먼저 정해 주세요` };
  return o;
}
const talkPush = () => deskWin && !deskWin.isDestroyed() && deskWin.webContents.send("talk:counts", talkStates());
function openTalk(k) {
  const t = (talk[k] = talk[k] || { state: { n: 0, warn: "" }, fails: 0 });
  if (t.win && !t.win.isDestroyed()) return t;
  const win = new BrowserWindow({ width: 1100, height: 760, show: false, skipTaskbar: true, title: `네이버 톡톡 ${TALK_KINDS[k]}`, icon: path.join(__dirname, "icon.png"), webPreferences: { partition: "persist:naver", backgroundThrottling: false } });
  win.setMenuBarVisibility(false);
  win.on("page-title-updated", (e) => e.preventDefault()); // 작업표시줄에 '네이버 톡톡 키즈상담'으로 (어느 계정인지 보이게)
  win.webContents.on("did-finish-load", () => { setTimeout(() => talkCount(k), 3000); setTimeout(() => talkCount(k), 10000); });
  win.on("close", (e) => {
    if (app.isQuitting) return;
    e.preventDefault(); // 닫지 않고 숨김 (계속 숫자를 읽어야 해서) → 데스크로
    hideTalk(k);
  });
  t.win = win;
  t.loadedAt = Date.now();
  win.loadURL(talkUrl(k) || TALK_HOME);
  return t;
}
function showTalk(k, setup) {
  const t = openTalk(k);
  t.setup = !!setup;
  t.setupAt = Date.now();
  t.win.setSkipTaskbar(false);
  t.win.maximize();
  t.win.show();
  t.win.focus();
}
function hideTalk(k) {
  const t = talk[k];
  if (!t || !t.win || t.win.isDestroyed()) return;
  t.win.hide();
  t.win.setSkipTaskbar(true);
  if (deskWin && !deskWin.isDestroyed()) {
    if (deskWin.isMinimized()) deskWin.restore();
    deskWin.show();
    deskWin.focus();
  }
  // 상담하다 다른 메뉴로 갔으면 상담 목록으로 되돌림 (설정 중이면 그대로 — '지금 화면을 …으로'를 누를 수 있게)
  const url = talkUrl(k);
  if (url && !t.setup && !t.win.webContents.getURL().startsWith(url)) {
    t.loadedAt = Date.now();
    t.win.loadURL(url);
  } else {
    setTimeout(() => talkCount(k), 1000);
    setTimeout(() => talkCount(k), 5000);
  }
}
async function talkCount(k) {
  const t = talk[k];
  // 주 화면이 불러오는 중일 때만 쉼 (isLoading 은 끝나지 않는 연결 때문에 계속 '불러오는 중'일 수 있음 · 10/9)
  if (!t || !t.win || t.win.isDestroyed() || !talkUrl(k) || t.counting || t.win.webContents.isLoadingMainFrame()) return;
  t.counting = true;
  try {
    // 상담 목록이 액자(iframe) 안에 있어도 셈: 액자마다 읽어 합침
    const wc = t.win.webContents;
    const frames = wc.mainFrame ? wc.mainFrame.framesInSubtree : [];
    const rs = frames.length
      ? await Promise.all(frames.map((f) => timed(f.executeJavaScript(TALK_COUNT_JS, true), 5000, "톡톡 화면이 응답하지 않음").catch(() => null)))
      : [await timed(wc.executeJavaScript(TALK_COUNT_JS, true), 5000, "톡톡 화면이 응답하지 않음")];
    const r = talkMerge(rs);
    t.last = { at: new Date().toLocaleString("ko-KR"), url: wc.getURL(), result: r }; // 진단 저장 때 같이 남김
    if (r.ok && !r.rows) throw new Error(/\/chat/.test(r.path || "") ? "상담 목록을 찾지 못함 — 운영 설정 '화면 저장'으로 알려 주세요" : "상담 목록 화면이 아님 — 운영 설정에서 다시 정해 주세요");
    if (r.ok) {
      t.fails = 0;
      t.okAt = Date.now();
      t.state = { n: r.n, warn: "" };
    } else if (r.needLogin) t.state = { n: 0, warn: "네이버 로그인이 필요해요 (운영 설정 → API 연결 설정 → 톡톡 화면 보기)" };
    else throw new Error(r.why || "톡톡 화면을 읽지 못함");
  } catch (e) {
    if (++t.fails >= 3) t.state = { n: 0, warn: String(e.message || e) }; // 잠깐 못 읽은 것은 넘어감
  } finally {
    t.counting = false;
  }
  talkPush();
}
function talkTick() {
  for (const k of Object.keys(TALK_KINDS)) {
    if (!talkUrl(k)) continue;
    const t = openTalk(k);
    if (t.win.isVisible()) continue; // 근무자가 상담 중 — 화면에서 바로 숫자가 바뀌므로 닫을 때 셈
    if (t.setup && Date.now() - t.setupAt > TALK_RELOAD_MS) t.setup = false;
    // 3분 넘게 한 번도 못 읽었으면 숫자 대신 주황 '!' (조용히 0으로 보이지 않게 · 10/9)
    if (!t.setup && Date.now() - (t.okAt || t.loadedAt) > 3 * 60 * 1000 && !(t.state && t.state.warn)) {
      t.state = { n: 0, warn: "톡톡 새 메시지 수를 3분 넘게 못 읽음 — 운영 설정 '화면 저장'으로 알려 주세요" };
      talkPush();
    }
    if (!t.setup && Date.now() - t.loadedAt > TALK_RELOAD_MS) {
      t.loadedAt = Date.now();
      t.win.loadURL(talkUrl(k)); // 오래 켜 두면 새 메시지 알림이 끊길 수 있어 가끔 새로 고침 (로그인은 유지)
    } else talkCount(k);
  }
}
ipcMain.handle("talk:counts", () => talkStates());
ipcMain.handle("talk:open", (_e, k) => {
  if (!TALK_KINDS[k]) return { ok: false, why: "모르는 상담" };
  if (!talkUrl(k)) return { ok: false, why: `운영 설정 → API 연결 설정 → 네이버 톡톡에서 ${TALK_KINDS[k]} 화면을 먼저 정해 주세요` };
  showTalk(k, false);
  return { ok: true };
});
// 운영 설정: 로그인 · 계정 고르기용으로 앞으로 (아직 주소를 안 정했으면 톡톡 파트너센터 첫 화면)
ipcMain.handle("talk:setup", (_e, k) => {
  if (!TALK_KINDS[k]) return { ok: false, why: "모르는 상담" };
  showTalk(k, true);
  return { ok: true };
});
// 근무자가 그 계정의 상담관리(상담 목록)까지 들어간 뒤 누르면 그 주소를 기억
ipcMain.handle("talk:setHome", (_e, k) => {
  const t = talk[k];
  if (!t || !t.win || t.win.isDestroyed()) return { ok: false, why: "먼저 '톡톡 화면 보기'로 상담 목록 화면까지 들어가 주세요" };
  const m = t.win.webContents.getURL().match(/^https:\/\/[^/]*talk\.naver\.com\/web\/accounts\/[^/?#]+\/chat/);
  if (!m) return { ok: false, why: "톡톡 파트너센터의 상담관리(상담 목록) 화면에서 눌러 주세요" };
  settings.talkUrls = { ...settings.talkUrls, [k]: m[0] };
  saveSettings();
  t.setup = false;
  t.fails = 0;
  t.state = { n: 0, warn: "" };
  talkPush();
  setTimeout(() => talkCount(k), 500);
  if (deskWin) deskWin.focus();
  return { ok: true, url: m[0] };
});
// 진단: 톡톡 화면(HTML · 사진)을 바탕화면 '아스타나키즈-진단' 폴더에 (손님 대화가 들어 있으니 개발 확인용으로만)
ipcMain.handle("talk:dump", async (_e, k) => {
  try {
    const t = talk[k];
    if (!t || !t.win || t.win.isDestroyed()) throw new Error("톡톡 창이 없음 — 먼저 '톡톡 화면 보기'");
    const file = await dumpWin(t.win, `talk-${k}-${stampNow()}`, t.last || null); // + 마지막으로 셈한 결과(찾은 후보 숫자 · 색 · 크기)
    shell.showItemInFolder(file);
    return { ok: true, dir: path.dirname(file) };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});

const SURVEY_KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;
/** 저장한 보고 열쇠 (없거나 풀 수 없으면 "") */
function surveyKey() {
  try { return settings.surveyKeyEnc ? safeStorage.decryptString(Buffer.from(settings.surveyKeyEnc, "base64")) : ""; } catch (e) { return ""; }
}
ipcMain.handle("config:get", () => {
  const { amanoPwEnc, surveyKeyEnc, visitSalt, syncCodeEnc, ...rest } = settings; // visitSalt(방문 기록 해시 비밀값) · 두 PC 연결 코드는 화면에 안 줌
  const k = surveyKey();
  return { ...rest, hasAmanoPw: !!amanoPwEnc, hasSurveyKey: !!k, surveyKeyTail: k ? k.slice(-4) : "", build: BUILD };
});
ipcMain.handle("config:set", (_e, patch) => {
  const urlChanged = patch.amanoUrl !== undefined && patch.amanoUrl !== settings.amanoUrl;
  patch = { ...patch };
  if (patch.amanoPw) {
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, why: "이 PC에서 비밀번호 암호화를 쓸 수 없음" };
    settings.amanoPwEnc = safeStorage.encryptString(patch.amanoPw).toString("base64");
  }
  delete patch.amanoPw;
  delete patch.amanoPwEnc;
  // 보고 열쇠: "" = 지움 · 16~64자 영문 · 숫자 · _ - 만 (화면에는 끝 4자리만 돌려줌)
  if (patch.surveyKey !== undefined) {
    const k = String(patch.surveyKey || "").trim();
    if (!k) settings.surveyKeyEnc = "";
    else if (!SURVEY_KEY_RE.test(k)) return { ok: false, why: "보고 열쇠는 16~64자 영문 · 숫자 · _ - 만 돼요" };
    else if (!safeStorage.isEncryptionAvailable()) return { ok: false, why: "이 PC에서 암호화를 쓸 수 없음" };
    else settings.surveyKeyEnc = safeStorage.encryptString(k).toString("base64");
  }
  delete patch.surveyKey;
  delete patch.surveyKeyEnc;
  delete patch.visitSalt; // 바꾸면 지난 방문 기록과 이어지지 않음
  delete patch.syncRole; delete patch.syncCodeEnc; // 두 PC 연결은 sync:set 으로만
  if (patch.stockAuto && patch.stockAuto.on && !stockCfg().on && RUN_ROLE !== "office") stockArm();
  const prev = settings;
  settings = { ...settings, ...patch };
  saveSettings();
  syncNoteSettings(prev); // 두 PC 연결: 함께 쓰는 설정이면 반대편 PC 로 (11/06)
  if (urlChanged && RUN_ROLE !== "office") openAmano();
  return { ok: true };
});
ipcMain.handle("pos:show", () => showPos());
// 데스크 맨 위 '통합 데스크 ver.n' 누르기 (사장님 10/21): 데스크만 작업표시줄로 내림 — 10/9 의 [바탕화면](모든 창 최소화)은 다른 앱까지 내려서 뺌
ipcMain.handle("win:minimize", () => {
  if (!deskWin || deskWin.isDestroyed()) return { ok: false, why: "데스크 창이 없음" };
  deskWin.minimize();
  return { ok: true };
});

// 오늘의 열쇠 · 입장 기록 (날짜별 파일) — 껐다 켜도 · 다시 켜도 · 재설치해도 남음. 임시 파일에 쓰고 바꿔 끼워 반쯤 쓴 파일이 남지 않게
const STATE_DIR = () => path.join(app.getPath("userData"), "desk-state");
const stateFile = (day) => path.join(STATE_DIR(), `${String(day).replace(/[^0-9-]/g, "")}.json`);
ipcMain.on("state:load", (e, day) => {
  try {
    e.returnValue = fs.readFileSync(stateFile(day), "utf8");
  } catch (err) {
    e.returnValue = null;
  }
});
ipcMain.on("state:save", (_e, day, json) => {
  try {
    fs.mkdirSync(STATE_DIR(), { recursive: true });
    const f = stateFile(day);
    fs.writeFileSync(f + ".tmp", json, "utf8");
    fs.renameSync(f + ".tmp", f);
  } catch (err) {
    /* 저장 실패 — 브라우저 저장소에 한 벌 더 있음 */
  }
});

// 방문 이벤트 참여자 기록 (사장님 10/14): 앱 폴더 + 바탕화면 '아스타나키즈-이벤트' 두 곳에 같이 (ledger-store.js)
// 이용완료(네이버 예약 1건)마다 두 곳에 한 줄 · 켤 때 두 곳을 합치고 빠진 쪽을 채움 · 바탕화면에 엑셀 정리본 · 지우지 않음
const ledgerStore = require("./ledger-store");
const { comTurn, partsBytes, partsPause, comTimeouts, PORT_WAIT_MS } = require("./com-queue");
const ledgerDirs = () => ({ app: path.join(app.getPath("userData"), "visit-ledger"), desk: path.join(app.getPath("desktop"), ledgerStore.DESK_FOLDER) });
/* 재방문 장부 함께 보기 (사장님 11/19 — "재방문 정보도 보여야지 · 가려야 하는 내용이 아니야"): 현장 POS → 사무실 PC
   현장: 몇 분마다 · 장부에 한 줄 적은 뒤 장부(지금 이벤트 + 지난 이벤트)를 모아 지문(h)을 셈 → desk-sync 가 사무실이 열려 있고 지문이 다를 때 실어 보냄 (연결 코드로 잠김)
   사무실: 받은 장부를 앱 폴더 office-ledger.json 에 두고 ledger:load 로 줌 (읽기만 — 사무실은 장부에 쓰지 않고 바탕화면 정리본도 안 만듦) */
let ledgerShare = null; // 현장: { h, cur, events }
let officeLedger = null; // 사무실: { h, cur, events, cut, at }
const OFFICE_LEDGER = () => path.join(app.getPath("userData"), "office-ledger.json");
const isDayStr = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));
function ledgerShareNow() {
  if (RUN_ROLE !== "pos") return;
  try {
    const ev = settings.visitEvent || {};
    const cur = isDayStr(ev.from) ? ev.from : "";
    const froms = [...new Set([cur, ...(Array.isArray(ev.past) ? ev.past.map((x) => x && x.from) : [])])].filter((f) => isDayStr(f) && f <= localToday());
    if (!froms.length) { ledgerShare = null; return; }
    const events = {};
    for (const f of froms.sort()) events[f] = ledgerStore.load(ledgerDirs(), f).text || "";
    const h = require("crypto").createHash("sha1").update(JSON.stringify(events)).digest("hex").slice(0, 16);
    if (!ledgerShare || ledgerShare.h !== h) ledgerShare = { h, cur: cur || froms[froms.length - 1], events };
  } catch (e) {
    /* 다음에 다시 */
  }
}
let ledgerShareT = null;
const ledgerShareSoon = () => { if (RUN_ROLE !== "pos") return; clearTimeout(ledgerShareT); ledgerShareT = setTimeout(ledgerShareNow, 15000); };
function officeLedgerLoad() {
  try { const o = JSON.parse(fs.readFileSync(OFFICE_LEDGER(), "utf8")); if (o && o.h && o.events && typeof o.events === "object") officeLedger = o; } catch (e) { /* 아직 없음 */ }
}
function officeLedgerApply(L) {
  const events = {};
  for (const [f, t] of Object.entries(L.events || {})) if (isDayStr(f) && typeof t === "string") events[f] = t;
  officeLedger = { h: String(L.h), cur: isDayStr(L.cur) ? L.cur : "", events, cut: !!L.cut, at: String(L.at || "") };
  try { fs.writeFileSync(OFFICE_LEDGER(), JSON.stringify(officeLedger)); } catch (e) { /* 다음에 다시 받음 */ }
  toDesk("ledger:synced", { h: officeLedger.h, at: officeLedger.at, cut: officeLedger.cut });
}
ipcMain.on("ledger:load", (e, from) => {
  try {
    if (RUN_ROLE === "office") { e.returnValue = officeLedger ? officeLedger.events[from] || "" : null; return; } // 사무실: 현장에서 받은 장부 (11/19) · 아직 한 번도 못 받았으면 null
    e.returnValue = ledgerStore.load(ledgerDirs(), from).text;
  } catch (err) {
    e.returnValue = null;
  }
});
ipcMain.on("ledger:add", (e, from, line) => {
  if (RUN_ROLE === "office") { e.returnValue = { app: false, desk: false }; return; } // 사무실은 장부에 쓰지 않음
  try {
    e.returnValue = ledgerStore.add(ledgerDirs(), from, line);
    ledgerShareSoon(); // 사무실로 (15초 뒤 모아서)
  } catch (err) {
    e.returnValue = { app: false, desk: false };
  }
});
ipcMain.on("ledger:csv", (_e, from, text) => { if (RUN_ROLE !== "office") ledgerStore.csv(ledgerDirs(), from, text); });
ipcMain.on("ledger:dirs", (e) => { e.returnValue = ledgerDirs(); });
ipcMain.handle("ledger:open", async () => {
  const d = ledgerDirs().desk;
  try { fs.mkdirSync(d, { recursive: true }); } catch (err) { /* 아래에서 알림 */ }
  const why = await shell.openPath(d);
  return why ? { ok: false, why } : { ok: true, dir: d };
});

// 보고 시스템 클라우드 (보고 열쇠 = boards/{열쇠}) — 폰 실시간 현황 · 재방문 간격 · 이벤트 입장 수 · 방문 기록 · 두 PC 연결
// 설문조사 누적 보고(surveyInbox · report-outbox\survey-날짜.json)는 11/20 뺌 (사장님 — 설문을 더 하지 않음 · 다시 할 때 다시 넣음)
const INBOX_BASE = process.env.ASTANA_INBOX_BASE || "https://firestore.googleapis.com/v1/projects/astana-report/databases/(default)/documents"; // ASTANA_INBOX_BASE 는 시험용
// 서버 우선 (사장님 2026-12-24 — 그룹웨어 docs/SERVER_FIRST.md 7장 · docs/SERVER_SEND.md): 사무실 서버의 같은 모양 길 먼저 · 안 되면 Firebase (cloud-route.js)
//   비어 있으면 Firebase 만. 12/24 '보고시스템/제방관리' 세션이 데스크 차례를 알림 → 사무실 서버 (두 PC 가 같은 새 판으로 함께 · 2027-02-25 부터 alphavision.co.kr)
//   서버는 지금 받은 쓰기를 Firebase 에 먼저 쓰고 그 답을 서버 사본에 둠 → 데스크가 두 곳에 따로 쓰지 않음 · 읽기(두 PC 우편함)는 서버 사본에서
const CLOUD_SERVER = process.env.ASTANA_CLOUD_SERVER != null ? process.env.ASTANA_CLOUD_SERVER : process.env.ASTANA_INBOX_BASE ? "" : "https://gw.astana.co.kr"; // ASTANA_CLOUD_SERVER 는 시험용 ("" = Firebase 만 · 가짜 우편함 시험은 서버로 안 감)
// ↑ 사장님 12/24 "오늘 밤 23:40 으로 당겨" (12-27 예약을 바꿈) — 서버 길에 '바로 읽는 모음'(데스크 모음은 서버가 Firebase 에 그대로 물어 답함)이 들어가 두 PC 가 바뀌는 사이에도 우편함이 늦지 않음
const cloud = require("./cloud-route").cloudRouter({ server: CLOUD_SERVER, firebaseBase: INBOX_BASE, fetch: (url, init) => safeFetch(url, init) });
/** 마지막 요청이 간 곳: "server" 서버 · "fallback" 서버가 안 돼 Firebase · "firebase" 서버 주소 없음 (운영 설정 → 기타 '폰 실시간 현황' 줄에 보임) */
const cloudVia = () => (cloud.way() === "server" ? "server" : cloud.serverBase() ? "fallback" : "firebase");
// 폰 실시간 현황 (사장님 10/16): 총괄 관리자가 출근 전에도 보고 앱(입장권 판매 총 수량 → 세부 화면)에서 지금 키즈를 봄
//   데스크가 1분마다 · 바뀌면 5초 안에 현황 글(astanakiz-live)을 넘겨줌 → 같은 보고 열쇠로 클라우드 boards/{열쇠}/deskLive/now 에 덮어씀 (docs/LIVE.md)
//   손님 이름 · 전화번호가 들어감(열쇠 미반납 때 관리자가 전화) → 문서 하나(now)만 계속 고쳐 써서 지난 기록은 클라우드에 쌓이지 않음 · 파일로도 안 남김
//   200 = 보냄 / 403 = 열쇠나 모양이 틀림(보고 시스템 규칙에 deskLive 가 아직 없을 때도) / 그 밖 = 실패
async function liveSend(json, at) {
  const key = surveyKey();
  if (!key) return { ok: false, code: 0, why: "보고 열쇠 없음" };
  if (!/^[{][\s\S]*astanakiz-live/.test(json)) return { ok: false, code: 0, why: "현황 모양이 틀림" };
  if (json.length >= 100000) return { ok: false, code: 0, why: "현황 글이 너무 길어요" };
  const body = JSON.stringify({ fields: { json: { stringValue: json }, at: { stringValue: String(at || "").slice(0, 39) } } });
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 15000);
    const r = await cloud(`/boards/${encodeURIComponent(key)}/deskLive/now`, { method: "PATCH", headers: { "content-type": "application/json; charset=utf-8" }, body, signal: ac.signal });
    clearTimeout(t);
    const via = cloudVia();
    if (r.status === 200) return { ok: true, code: 200, via };
    return { ok: false, code: r.status, via, why: r.status === 403 ? "열쇠나 모양이 틀림 (403) — 보고 시스템 규칙에 deskLive 가 있는지" : `응답 ${r.status}` };
  } catch (err) {
    return { ok: false, code: 0, why: `인터넷 오류: ${err && err.name === "AbortError" ? "응답 없음" : err && err.message ? err.message : err}` };
  }
}
ipcMain.handle("live:send", (_e, job) => liveSend(String((job && job.json) || ""), job && job.at));

// ── 재방문 간격 (사장님 10/19): 네이버 예약 손님이 며칠 만에 다시 오는지 → 보고 앱 '네이버 판매 수' 맨 위 ──
//   이 PC 앱 폴더 visit-history.json 에 날마다 네이버 이용완료한 손님만 (전화번호(없으면 이름)를 이 PC 비밀값 visitSalt 와 섞은 해시 · visit-history.js)
//   ① 데스크 입장 처리 때마다 그날 손님을 더함 (history:add)
//   ② 지난 방문 기록 읽기 (매일 20:00 보낸 뒤 데스크가 저절로 · 또는 [지난 방문 기록 읽기]): 네이버 예약현황을 어제부터 거꾸로 하루씩 [이용완료] 칸만 읽음 (history:backfill) — 네이버 일 줄에 하루씩 끼워
//      데스크 불러오기 · 이용완료가 막히지 않게 · 이미 네이버로 읽은 날은 건너뜀(멈췄다 다시 눌러도 이어서) · 다 읽으면 네이버를 오늘로 돌려놓음
//      손님마다 카드 '완료 n' · 그날 건수 · 읽은 날도 남김 (신규 · 기존 · 사장님 10/31) — 예전 판에서 읽어 완료 n 이 없는 날은 안 읽은 날을 다 읽은 뒤 다시
//      하루를 못 읽으면 그날은 두고 다음 날로 (3일 이어 못 읽으면 멈춤 — 로그인 풀림 등)
//   ③ 매일 20:00 데스크가 일수 모음(손님 정보 없음 · astanakiz-revisit)을 같은 보고 열쇠로 boards/{열쇠}/deskStats/revisit 에 덮어씀 (history:send)
//   ④ 이어서 방문 기록(재방문 분석 · 사장님 11/16)을 boards/{열쇠}/deskVisits/latest 에 덮어씀 (history:visits · 손님마다 방문한 날 번호만 — visit-history.js deskVisits)
const visitHistory = require("./visit-history");
let visitHist = null;
const histDir = () => app.getPath("userData");
const histGet = () => visitHist || (visitHist = visitHistory.load(histDir()));
function histSalt() {
  if (!/^[0-9a-f]{32}$/.test(settings.visitSalt || "")) { settings.visitSalt = require("crypto").randomBytes(16).toString("hex"); saveSettings(); }
  return settings.visitSalt;
}
const histKeys = (keys) => (Array.isArray(keys) ? keys : []).map((k) => String(k || "").trim()).filter(Boolean).map((k) => visitHistory.hashKey(histSalt(), k));
/** { 손님 키: [완료 n, 그날 건수] } → { 해시: [완료 n, 건수, 읽은 날] } */
const histCounts = (counts, rd) => Object.fromEntries(Object.entries(counts && typeof counts === "object" ? counts : {}).filter(([k, v]) => String(k || "").trim() && Array.isArray(v) && v[0] != null && v[0] !== "" && Number(v[0]) >= 0).map(([k, v]) => [visitHistory.hashKey(histSalt(), String(k).trim()), [Number(v[0]), Math.max(1, Number(v[1]) || 1), rd]]));
/** 네이버 카드 → 손님 키 (데스크 장부와 같게: 전화번호 숫자, 없으면 '이름:…') */
// 손님 키: 전체 번호 · 네이버가 가린 손님(사장님 11/26 "***-****-1252")은 데스크 장부와 같은 모양 "m:" + 이름 첫 · 끝 글자 + 뒷 4자리 (두 글자 이름은 첫 글자만)
const visitKey = (v) => {
  const raw = String(v.phone || ""), d = raw.replace(/\D/g, "");
  if (d.length >= 4 && (raw.includes("*") || d.length < 10)) {
    const c = [...String(v.name || "").normalize("NFC").replace(/\s+/g, "")], l = c[c.length - 1];
    return `m:${!c.length ? "" : c.length <= 2 || l === "*" ? c[0] : c[0] + l}${d.slice(-4)}`;
  }
  return d || (v.name ? "이름:" + v.name : "");
};
const isDayKey = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
ipcMain.handle("history:add", (_e, job) => {
  try {
    const h = histGet();
    const day = String((job && job.day) || "");
    if (visitHistory.setDay(h, day, histKeys(job && job.keys), "desk", histCounts(job && job.counts, day))) visitHistory.save(histDir(), h);
    return { ok: true };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});
ipcMain.handle("history:stats", (_e, opts) => {
  try { return { ok: true, stats: visitHistory.stats(histGet(), opts || {}) }; } catch (e) { return { ok: false, why: String(e.message || e) }; }
});
let histJob = null; // { running, from, to, day, done, total, visits, why, stop }
const histJobView = () => {
  const h = histGet(), days = Object.keys(h.days).sort();
  return { ok: true, job: histJob ? { running: histJob.running, from: histJob.from, to: histJob.to, day: histJob.day, done: histJob.done, total: histJob.total, visits: histJob.visits, why: histJob.why, skipped: (histJob.skipped || []).length, stopped: !!histJob.stopped } : null,
    history: { from: days[0] || "", to: days[days.length - 1] || "", days: days.length, naver: days.filter((d) => h.days[d].src === "naver").length } };
};
ipcMain.handle("history:job", () => histJobView());
ipcMain.handle("history:stop", () => { if (histJob && histJob.running) histJob.stop = true; return histJobView(); });
ipcMain.handle("history:backfill", (_e, job) => {
  if (RUN_ROLE === "office") return { ok: false, why: "지난 방문 기록은 현장 POS 가 읽어요" };
  const from = String((job && job.from) || ""), to = String((job && job.to) || "");
  if (histJob && histJob.running) return histJobView();
  if (!isDayKey(from) || !isDayKey(to) || from > to) return { ok: false, why: "기간이 틀림" };
  if (!naver) return { ok: false, why: "네이버 창이 아직 열리지 않음" };
  const h = histGet(), days = visitHistory.backfillDays(h, from, to); // 어제부터 거꾸로 · 안 읽은 날 먼저 · 그다음 완료 n 이 없는 날
  histJob = { running: true, from, to, day: "", done: 0, total: days.length, visits: 0, why: "", stop: false, skipped: [] };
  const me = histJob;
  (async () => {
    let fails = 0;
    for (const d of days) {
      if (me.stop) { me.why = "멈춤 — 다시 누르면 이어서"; me.stopped = true; break; }
      me.day = d;
      const r = await serial("naver", () => timed(naver.loadDone(d), 300000, "네이버 응답이 5분 넘게 없음")).catch((e) => ({ ok: false, why: String(e.message || e) }));
      if (!r || !r.ok) {
        // 그날은 두고 다음 날로 (다음에 다시) · 3일 이어 못 읽으면 멈춤 (사장님 10/31 — 한 날 때문에 저녁 읽기가 통째로 멈췄음)
        me.skipped.push(d);
        me.lastWhy = (r && r.why) || "응답 없음";
        me.why = `${d.slice(5).replace("-", "/")} 못 읽음: ${me.lastWhy}`;
        // 로그인 풀림 · 주소를 모름 · 창이 없음은 날을 바꿔도 안 됨 → 바로 멈춤
        if (/로그인|주소를 모름|창이 아직/.test(me.lastWhy)) { me.why += " — 다시 누르면 이어서"; me.stopped = true; break; }
        if (++fails >= 3) { me.why += " — 3일 이어 못 읽어 멈춤 · 다시 누르면 이어서"; me.stopped = true; break; }
        continue;
      }
      fails = 0;
      const rd = localToday(), cnt = {};
      for (const v of r.visits) { const k = visitKey(v); if (!k) continue; const o = cnt[k] || (cnt[k] = [null, 0]); o[1]++; if (v.doneCount != null && (o[0] == null || v.doneCount > o[0])) o[0] = v.doneCount; }
      visitHistory.setDay(h, d, histKeys(r.visits.map(visitKey)), r.warn ? "desk" : "naver", histCounts(Object.fromEntries(Object.entries(cnt).filter(([, o]) => o[0] != null)), rd)); // 못 읽은 칸이 있으면 다음에 다시 읽음
      try { visitHistory.save(histDir(), h); } catch (e) { me.why = `기록 파일을 못 씀: ${e.message || e}`; me.stopped = true; break; }
      me.done++;
      me.visits += r.visits.length;
    }
    if (me.skipped.length && !me.stopped) me.why = `${me.skipped.length}일 못 읽고 건너뜀(${me.skipped.slice(0, 3).map((d) => d.slice(5).replace("-", "/")).join(", ")}${me.skipped.length > 3 ? " …" : ""} · ${me.lastWhy}) — 다음에 다시`;
    // 네이버 예약현황을 오늘로 돌려놓음 (데스크 불러오기는 오늘 근처에서 하루씩 움직임)
    await serial("naver", () => timed(naver.goView("calendar").then((g) => (g.ok ? naver.goDate(localToday()) : g)), 300000, "")).catch(() => {});
    me.running = false;
  })();
  return histJobView();
});
// 이벤트 입장 수 (사장님 10/21): 현장 [이벤트 입장]은 POS 를 안 거쳐 보고 시스템이 POS 0원 이벤트 상품으로 셀 수 없음
//   → 데스크가 매일 20:00 그날 이벤트 입장 수(astanakiz-event · 손님 정보 없음)를 boards/{열쇠}/deskStats/event-{날짜} 에 덮어씀
ipcMain.handle("event:send", async (_e, job) => {
  const json = String((job && job.json) || "");
  let day = "";
  try { const x = JSON.parse(json); if (x && x.type === "astanakiz-event") day = String(x.day || ""); } catch (err) { /* 모양 틀림 */ }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, code: 0, why: "모양이 틀림" };
  if (json.length >= 5000) return { ok: false, code: 0, why: "글이 너무 길어요" };
  return boardPatch(`deskStats/event-${day}`, json, job && job.at, "deskStats (event-날짜)");
});
// 대관 (사장님 11/10): 대관이 있는 날 데스크 [대관]에 적은 단체 이름 · 입금일(astanakiz-rental · 금액 · 손님 연락처 없음)을
//   적거나 고치거나 지울 때마다 boards/{열쇠}/deskStats/rental-{오늘} 에 통째로 덮어씀 → 보고 앱 키즈 실시간 '키즈대관' (보고 시스템 docs/KIDS_RENTAL.md)
//   사무실 PC 는 보내지 않음 (현장 POS 만 적음)
ipcMain.handle("rental:send", async (_e, job) => {
  if (RUN_ROLE === "office") return { ok: false, code: 0, why: "사무실 PC 는 보내지 않아요" };
  const json = String((job && job.json) || "");
  let day = "";
  try { const x = JSON.parse(json); if (x && x.type === "astanakiz-rental" && x.v === 1 && Array.isArray(x.list)) day = String(x.day || ""); } catch (err) { /* 모양 틀림 */ }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, code: 0, why: "모양이 틀림" };
  if (json.length >= 10000) return { ok: false, code: 0, why: "글이 너무 길어요" };
  return boardPatch(`deskStats/rental-${day}`, json, job && job.at, "deskStats (rental-날짜)");
});
// 재방문 분석 (사장님 11/16): 보고 앱이 다음 날 아침 분석을 저절로 다시 계산하게 방문 기록을 boards/{열쇠}/deskVisits/latest 에
//   json = astanakiz-visits (손님 해시 · 번호 · 이름 · 전화 · 비밀값 없이 손님마다 방문한 날 번호만 · 순서 섞음 · 900,000자 미만 — 넘으면 오래된 날부터 뺌) · at
//   현장 POS 만 (방문 기록이 있는 곳) · 기록이 없으면 none
ipcMain.handle("history:visits", async (_e, job) => {
  if (RUN_ROLE === "office") return { ok: false, code: 0, why: "사무실 PC 는 보내지 않아요" };
  const at = String((job && job.at) || "");
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(at)) return { ok: false, code: 0, why: "모양이 틀림" };
  let v;
  try { v = visitHistory.deskVisits(histGet(), at); } catch (e) { return { ok: false, code: 0, why: `방문 기록을 못 만듦: ${e.message || e}` }; }
  if (!v) return { ok: false, none: true, code: 0, why: "방문 기록이 아직 없어요" };
  const r = await boardPatch("deskVisits/latest", v.json, at, "deskVisits");
  return Object.assign(r, { people: v.people, visits: v.visits, days: v.days, dropped: v.dropped, size: v.size });
});
ipcMain.handle("history:send", async (_e, job) => {
  const json = String((job && job.json) || "");
  if (!/^[{][\s\S]*astanakiz-revisit/.test(json)) return { ok: false, code: 0, why: "모양이 틀림" };
  if (json.length >= 20000) return { ok: false, code: 0, why: "글이 너무 길어요" };
  return boardPatch("deskStats/revisit", json, job && job.at, "deskStats");
});
// ── 글 칸 커서 되살리기 (사장님 10/26): 확인 창(confirm) 뒤나 다른 창이 앞에 왔다 간 뒤 글 칸을 눌러도 커서가 안 생길 때
//   데스크가 부름 → 창을 잠깐 놓았다가 다시 잡고 화면에 키보드 포커스 (Electron · Windows 에서 알려진 문제의 해결법)
/* 방송할 때 다른 소리 줄이기 (사장님 12/14 — 유튜브 캐롤 등): 방송 전 페이드 아웃 → 끝나면 페이드 인 (src/duck.js · Windows 소리 세션)
   데스크 앱의 프로세스들(본체 · 화면 · 소리 담당)은 빼고 줄임 · 현장 POS · 사무실 PC 모두 (방송하는 PC) */
const { Ducker } = require("./duck");
let ducker = null;
const duckerOf = () =>
  ducker ||
  (ducker = new Ducker({
    spawn,
    stateFile: path.join(app.getPath("userData"), "ann-duck.json"),
    selfPids: () => { try { return [process.pid, ...app.getAppMetrics().map((m) => m.pid)]; } catch (e) { return [process.pid]; } },
    log: (m) => errLog("다른 소리 줄이기", m),
  }));
ipcMain.handle("ann:duck", async (_e, on) => {
  try { return on ? await duckerOf().duck() : await duckerOf().unduck(); } catch (e) { errLog("다른 소리 줄이기", e); return { ok: false, why: String((e && e.message) || e) }; }
});
ipcMain.handle("desk:refocus", () => {
  if (!deskWin || deskWin.isDestroyed()) return { ok: false };
  if (deskWin.isFocused()) deskWin.blur();
  deskWin.focus();
  deskWin.webContents.focus();
  return { ok: true };
});

// ── 고객 메모 (사장님 10/20): 네이버 예약 손님마다 근무자가 적는 메모(2줄) · 3자녀가정 · 블랙컨슈머 → 이 PC 앱 폴더 customer-notes.json 에만 ──
//   손님 = 전화번호(없으면 '이름:…') — 재방문 기록과 같은 비밀값으로 섞은 해시로만 찾음 (파일에 전화번호 · 이름 없음) · 클라우드로 안 보냄
const customerNotes = require("./customer-notes");
let custNotes = null;
const notesGet = () => custNotes || (custNotes = customerNotes.load(histDir()));
const localNow = () => { const d = new Date(); return `${localToday()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
/** 손님 키들 → { 키: { m, k3, bl, at } } (없는 손님은 빠짐) */
ipcMain.handle("notes:get", (_e, job) => {
  try {
    const d = notesGet(), out = {};
    for (const k of (Array.isArray(job && job.keys) ? job.keys : []).slice(0, 2000)) {
      const key = String(k || "").trim();
      if (!key) continue;
      const n = customerNotes.get(d, visitHistory.hashKey(histSalt(), key));
      if (n) out[key] = n;
    }
    return { ok: true, notes: out };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});
/** 한 손님 메모 · 표시 저장 → 남은 것 (모두 비면 null) */
ipcMain.handle("notes:set", (_e, job) => {
  try {
    const key = String((job && job.key) || "").trim();
    if (!key) return { ok: false, why: "손님 전화번호 · 이름이 없음" };
    const d = notesGet();
    const note = customerNotes.set(d, visitHistory.hashKey(histSalt(), key), job, localNow());
    customerNotes.save(histDir(), d);
    return { ok: true, note };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});

/** BC(블랙컨슈머) · 마일리지 SKIP 손님 목록 — 운영 설정 → 고객 세부 관리 (사장님 10/26 · 이름 · 전화 뒷 4자리 · 이 PC 에만) */
ipcMain.handle("notes:list", () => {
  try { return { ok: true, list: customerNotes.list(notesGet()) }; } catch (e) { return { ok: false, why: String(e.message || e) }; }
});
/** 목록에서 바꾸기 { id(해시), bc?, sk?, du? } — BC 단계 · 마일리지 SKIP 지우기 · 미납 받음 (2027-01-02) */
ipcMain.handle("notes:patch", (_e, job) => {
  try {
    const d = notesGet();
    const note = customerNotes.patch(d, job && job.id, { bc: job && job.bc, sk: job && job.sk, du: job && job.du }, localNow());
    customerNotes.save(histDir(), d);
    return { ok: true, note };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});

// ── 현장 POS 고객 데이터베이스 (사장님 11/26 — "네이버 믿을 수 없어 · 현장 포스에 데이터베이스로 활용 · 저장 관리" = 네이버를 읽을 수 있는 동안은 네이버로, 우리 데이터는 따로 보관) ──
//   데스크가 입장 처리한 네이버 손님(이름 '홍*동' · 전화 뒷 4자리 · 받은 전체 번호 · 아이디 앞 2자리 · 방문 날짜)을 모은 장부 → 이 PC 앱 폴더 customer-db.json 에만
//   (모양 · 같은 손님 판단은 데스크 화면이 함 · 여기는 글 그대로 저장) · 저장할 때마다 바로 앞 파일을 customer-db.bak.json 으로 · 클라우드로 안 보냄 · 현장 POS 만
//   백업 (사장님 11/26 — 네이버를 읽을 수 있는 동안은 네이버로 판정하고, 우리 데이터는 데이터대로 백업하듯 보관): 날마다 첫 저장 때 customer-db-backup/날짜.json 한 벌 · 30일치
//   사무실 PC (사장님 11/27 — 고객 불만 · 열쇠 반납이 늦을 때 사무실에서도 손님에게 연락): 두 PC 연결 우편함(연결 코드로 잠김)으로 현장 → 사무실 · 사무실은 office-cdb.json 에 두고 보기만
//     보낼 때는 손님마다 최근 방문 30번까지 (cdbShare) · 재방문 장부와 같게 사무실이 열려 있고 지문이 다를 때만
const CDB_FILE = "customer-db.json", CDB_BAK = "customer-db.bak.json", CDB_MAX = 30 * 1024 * 1024, CDB_KEEP = 30;
/** 오늘 백업이 없으면 한 벌 · 오래된 것부터 지워 30일치만 */
function cdbBackup(dir, t) {
  const bd = path.join(dir, "customer-db-backup"), f = path.join(bd, `${localToday()}.json`);
  if (fs.existsSync(f)) return;
  fs.mkdirSync(bd, { recursive: true });
  fs.writeFileSync(f, t, "utf8");
  const old = fs.readdirSync(bd).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort();
  for (const x of old.slice(0, Math.max(0, old.length - CDB_KEEP))) try { fs.unlinkSync(path.join(bd, x)); } catch (e) { /* 그대로 */ }
}
const cdbOk = (t) => { try { const d = JSON.parse(t); return !!d && d.v === 1 && !!d.c && typeof d.c === "object"; } catch (e) { return false; } };
let cdbShare = null; // 현장: 사무실로 보낼 것 { h, c }
let officeCdb = null; // 사무실: 현장에서 받은 것 { h, c, cut, at }
const OFFICE_CDB = () => path.join(histDir(), "office-cdb.json");
/** 현장: 저장한 글 → 사무실로 보낼 것 (손님마다 최근 방문 30번까지) · 지문 */
function cdbShareFrom(t) {
  try {
    const d = JSON.parse(t), c = {};
    for (const [id, r] of Object.entries(d.c || {})) if (r && typeof r === "object") c[id] = { nm: String(r.nm || ""), p4: String(r.p4 || ""), ph: String(r.ph || ""), em: String(r.em || ""), v: (Array.isArray(r.v) ? r.v : []).slice(-30) };
    cdbShare = { h: require("crypto").createHash("sha1").update(t).digest("hex").slice(0, 16), c };
  } catch (e) { /* 다음 저장 때 */ }
}
function cdbShareLoad() {
  if (RUN_ROLE !== "pos") return;
  try { const t = fs.readFileSync(path.join(histDir(), CDB_FILE), "utf8"); if (cdbOk(t)) cdbShareFrom(t); } catch (e) { /* 아직 없음 */ }
}
function officeCdbLoad() {
  try { const o = JSON.parse(fs.readFileSync(OFFICE_CDB(), "utf8")); if (o && o.h && o.c && typeof o.c === "object") officeCdb = o; } catch (e) { /* 아직 없음 */ }
}
function officeCdbApply(C) {
  const c = {};
  for (const [id, r] of Object.entries(C.c || {})) if (r && typeof r === "object" && /^\d{4}$/.test(String(r.p4 || ""))) c[id] = { nm: String(r.nm || "").slice(0, 20), p4: String(r.p4), ph: /^\d{10,11}$/.test(String(r.ph || "")) ? String(r.ph) : "", em: String(r.em || "").slice(0, 80), v: (Array.isArray(r.v) ? r.v : []).filter((v) => Array.isArray(v) && isDayStr(v[0])).slice(-30).map((v) => [String(v[0]), String(v[1] || ""), Number(v[2]) || 1]) };
  officeCdb = { h: String(C.h), c, cut: !!C.cut, at: String(C.at || "") };
  try { fs.writeFileSync(OFFICE_CDB(), JSON.stringify(officeCdb)); } catch (e) { /* 다음에 다시 받음 */ }
  toDesk("cdb:synced", { h: officeCdb.h, at: officeCdb.at, cut: officeCdb.cut });
}
ipcMain.handle("cdb:load", () => {
  // 사무실 PC: 현장에서 받은 것 (보기만 · 11/27) — 아직 한 번도 못 받았으면 text: null
  if (RUN_ROLE === "office") return { ok: true, office: true, text: officeCdb ? JSON.stringify({ v: 1, seq: 0, filled: "office", c: officeCdb.c }) : null, at: officeCdb ? officeCdb.at : "", cut: !!(officeCdb && officeCdb.cut) };
  for (const f of [CDB_FILE, CDB_BAK]) {
    let t = null;
    try { t = fs.readFileSync(path.join(histDir(), f), "utf8"); } catch (e) { continue; }
    if (cdbOk(t)) return { ok: true, text: t, from: f };
    if (f === CDB_FILE) try { fs.copyFileSync(path.join(histDir(), f), path.join(histDir(), `customer-db.broken-${Date.now()}.json`)); } catch (e) { /* 그대로 */ }
  }
  return { ok: true, text: null };
});
ipcMain.handle("cdb:save", (_e, text) => {
  if (RUN_ROLE === "office") return { ok: false, why: "현장 POS 에만 있어요" };
  const t = String(text || "");
  if (t.length > CDB_MAX || !cdbOk(t)) return { ok: false, why: "모양이 틀림" };
  try {
    const dir = histDir(), f = path.join(dir, CDB_FILE);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(f + ".tmp", t, "utf8");
    try { if (cdbOk(fs.readFileSync(f, "utf8"))) fs.copyFileSync(f, path.join(dir, CDB_BAK)); } catch (e) { /* 처음 */ }
    fs.renameSync(f + ".tmp", f);
    try { cdbBackup(dir, t); } catch (e) { /* 백업 못 해도 저장은 됨 */ }
    cdbShareFrom(t); // 사무실로 (두 PC 연결 · 11/27)
    return { ok: true };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});

// ── 근무자 메모장 (V2.0 · 사장님 10/21): 평일 ↔ 주말 전달 · 근무자마다 메모 → 이 PC 앱 폴더 staff-memo.json 에만 (staff-memo.js) ──
const staffMemo = require("./staff-memo");
ipcMain.handle("memo:get", () => {
  try { return { ok: true, memo: staffMemo.load(histDir()) }; } catch (e) { return { ok: false, why: String(e.message || e) }; }
});
ipcMain.handle("memo:set", (_e, d) => {
  try {
    const prev = syncOn() ? staffMemo.load(histDir()) : null;
    const m = staffMemo.clean(d); staffMemo.save(histDir(), m);
    if (prev) syncNoteMemo(prev, m); // 두 PC 연결: 사무실에서 남긴 전달 → 현장 POS · 현장 접수 → 사무실 (11/06)
    return { ok: true, memo: m };
  } catch (e) { return { ok: false, why: String(e.message || e) }; }
});

// ── 네이버 재고 자동 오픈 (사장님 10/20): 매일 오늘 + 30일 날짜를 두 상품 모두 회차마다 재고 10개로 ──
//   예약 > 예약상품 > 상품 > [일정/가격] > [재고수정] > 날짜 > [다음] > [모든 회차] > 10 > [저장] (naver-stock.js · 실제 화면 사진 10/20)
//   하루 네 번 기회: 10:30 → 실패하면 12:00 → 16:00 → 20:20 (어느 때든 성공하면 그날 남은 것은 안 함 · 그날 안에 끝내는 것이 목표)
//   - 1.54: 큰 달력을 읽지 않고 바로 [재고수정] (이미 넣은 날도 10개로) · 꺼져서 못 연 날은 이 PC 가 마지막으로 연 날(stockOpened) 뒤부터 이어서 (7일까지)
//   - 설정 settings.stockAuto { on(설치하면 켜짐), qty, ahead, products, skip } · 상품 번호 stockItems { 이름: 번호 } (1.53~ 목록에서 찾아 남김) · 마지막으로 연 날 stockOpened { 이름: 날짜 } (1.54~) (데스크 운영 설정) · 결과 stockLast · 성공한 날 stockDoneDay · 그날 써 본 때 stockTried
const { NaverStock, stockDays, stockDue, shiftDay: stockShift, STOCK_PRODUCTS, STOCK_ALIASES, STOCK_NOT_FOUND, stockCanon, stockNames, stockLastOpened } = require("./naver-stock");
// 이름을 바꾼 상품 (사장님 12/01 — '평일 무제한 / 휴일 1시간 50분 입장권' → '주간 1시간 50분 입장권'): naver-stock.js STOCK_ALIASES
//   지난번에 연 이름 → 새 이름 → 예전 이름 차례로 찾아 보이는 이름으로 엶 · 마지막으로 연 날(stockOpened)은 새 이름으로 이어받음 · 지난번에 연 이름은 settings.stockUse { 새 이름: 연 이름 }
const STOCK_TIMES = [[10, 30], [12, 0], [16, 0], [20, 20]];
const stockCfg = () => {
  const c = Object.assign({ on: true, qty: 10, ahead: 30, products: STOCK_PRODUCTS, skip: [] }, settings.stockAuto || {}); // 설치하면 켜짐 (사장님 10/20)
  c.qty = Math.max(1, Math.min(99, Math.round(Number(c.qty)) || 10));
  c.ahead = Math.max(1, Math.min(90, Math.round(Number(c.ahead)) || 30));
  c.products = [...new Set((Array.isArray(c.products) && c.products.length ? c.products : STOCK_PRODUCTS).map(String).filter(Boolean).map(stockCanon))].slice(0, 5); // 예전 이름으로 저장돼 있어도 새 이름으로
  c.skip = (Array.isArray(c.skip) ? c.skip : []).filter(isDayKey);
  return c;
};
let stockJob = null;
const stockView = () => ({ ok: true, job: stockJob, last: settings.stockLast || null, doneDay: settings.stockDoneDay || "", tried: settings.stockTried || null, cfg: stockCfg(), alias: STOCK_ALIASES, use: settings.stockUse || {}, times: STOCK_TIMES.map(([h, m]) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`) });
function stockRun(opts) {
  if (stockJob && stockJob.running) return stockView();
  if (!naverWin || naverWin.isDestroyed() || !naver) return { ok: false, why: "네이버 창이 아직 열리지 않음" };
  const c = stockCfg(), dry = !!(opts && opts.dry), today = localToday();
  const me = (stockJob = { running: true, dry, auto: !!(opts && opts.auto), today, target: stockShift(today, c.ahead), qty: c.qty, at: localNow(), step: "", why: "", ok: false,
    products: c.products.map((name) => ({ name, plan: [], done: [], checked: [], failed: [], skipped: [], missed: [], why: "", retried: null })) });
  const st = new NaverStock((code) => timed(naverWin.webContents.executeJavaScript(code, true), 8000, "네이버 화면이 응답하지 않음"), {
    urls: naverUrls(settings.naverUrl),
    ids: settings.stockItems || {}, // 상품 이름 → 번호 (처음엔 예약상품 목록에서 이름으로 찾아 이 PC 에만 남김)
    onLearn: (name, id) => { settings.stockItems = { ...(settings.stockItems || {}), [name]: String(id) }; saveSettings(); },
    type: (text) => naverWin.webContents.insertText(text), // 재고 수 칸: 실제 키 입력처럼 (커서를 둔 칸에)
    pat: process.env.DESK_STOCK_PAT ? JSON.parse(process.env.DESK_STOCK_PAT) : null, // 시험(가짜 화면)만
    onStep: (msg) => { me.step = msg; if (deskWin && !deskWin.isDestroyed()) deskWin.webContents.send("naver:step", msg); },
    onSnap: (label) => dumpNaver(label),
  });
  (async () => {
    try {
      await serial("naver", () => timed((async () => {
        // 사장님 10/20: 큰 달력을 읽어 확인하지 않고 바로 — 오늘 + 30일 (이 PC 가 마지막으로 연 날 뒤부터 이어서) 을 [재고수정]으로 10개
        for (const p of me.products) {
          const pl = stockDays({ today, ahead: c.ahead, last: stockLastOpened(p.name, settings.stockOpened || {}), skip: c.skip }); // 예전 이름으로 연 날도 이어받음
          Object.assign(p, { plan: pl.plan, missed: pl.missed, skipped: pl.skipped });
          for (const day of pl.plan) {
            const names = stockNames(p.name, settings.stockUse || {});
            const r = await st.setDayTry({ names, day, qty: c.qty, dry }); // 실패하면 그 자리에서 한 번 더 (12/22)
            if (r.retried) p.retried = (p.retried || []).concat([{ day, why: r.retried, ok: !!r.ok }]); // 다시 해서 된 것도 남김 (stockLast — 진단)
            if (r.ok && r.used) { p.used = r.used; if ((settings.stockUse || {})[p.name] !== r.used) { settings.stockUse = { ...(settings.stockUse || {}), [p.name]: r.used }; saveSettings(); } }
            if (!r.ok) { p.failed.push(day); p.why = r.why || "알 수 없음"; if (names.length > 1 && STOCK_NOT_FOUND.test(p.why)) p.why += ` (찾아본 이름: ${names.join(" · ")})`; break; }
            if (dry) { p.checked.push(day); continue; }
            p.done.push(day);
            settings.stockOpened = { ...(settings.stockOpened || {}), [p.name]: day };
            saveSettings();
          }
        }
        // 네이버 창을 예약현황(오늘)으로 돌려놓음 (데스크 불러오기는 예약현황에서)
        await st.back().catch(() => {});
        await naver.goView("calendar").then((g) => (g.ok ? naver.goDate(today) : g)).catch(() => {});
      })(), 20 * 60000, "재고 오픈이 20분 넘게 안 끝남"));
    } catch (e) {
      me.why = String((e && e.message) || e);
    }
    // 성공 = 두 상품 모두 읽기 · 열기에 실패 없음 (오늘 + 30일이 이미 열려 있거나 새로 엶 · 그날 회차가 없으면 열 것 없음)
    me.ok = !me.why && me.products.every((p) => !p.why && !p.failed.length);
    me.running = false;
    me.end = localNow();
    if (!dry) {
      settings.stockLast = { at: me.at, end: me.end, auto: me.auto, ok: me.ok, target: me.target, why: me.why, products: me.products.map((p) => Object.assign({ name: p.name, done: p.done, failed: p.failed, missed: p.missed, why: p.why }, p.retried ? { retried: p.retried } : {})) };
      if (me.ok) settings.stockDoneDay = today;
      saveSettings();
    }
    if (deskWin && !deskWin.isDestroyed()) deskWin.webContents.send("stock:done", stockView());
  })();
  return stockView();
}
/** 재고 자동 오픈을 켤 때 (사장님 10/20): 오늘 이미 지난 때는 써 본 것으로 → 켜자마자 돌지 않고 다음 때에 처음 (18:40 에 켜면 20:20)
    앱(POS)을 늦게 켠 날은 그대로 지난 때 것을 바로 한 번 */
function stockArm() {
  const today = localToday(), d = new Date();
  const tried = settings.stockTried && settings.stockTried.day === today ? settings.stockTried.slots : [];
  settings.stockTried = { day: today, slots: tried.concat(stockDue({ minutes: d.getHours() * 60 + d.getMinutes(), tried, times: STOCK_TIMES })) };
}
/** 30초마다: 켜져 있고 그날 아직 성공 못 했으면 10:30 · 12:00 · 16:00 · 20:20 중 지난 때(아직 안 써 본 것)에 한 번 — 늦게 켜도 지난 때 것을 바로 */
function stockTick() {
  try {
    const c = stockCfg();
    if (!c.on || !naver || RUN_ROLE === "office" || (stockJob && stockJob.running)) return; // 사무실 PC 는 재고를 안 엶 (현장 POS 가)
    const today = localToday();
    if (settings.stockDoneDay === today) return;
    if (!settings.stockTried) { stockArm(); saveSettings(); return; } // 설치한 날: 켜자마자 돌지 않고 그날 남은 다음 때부터 (19시에 설치 → 20:20)
    const tried = settings.stockTried && settings.stockTried.day === today ? settings.stockTried.slots : [];
    const d = new Date();
    const due = stockDue({ minutes: d.getHours() * 60 + d.getMinutes(), tried, times: STOCK_TIMES });
    if (!due.length) return;
    settings.stockTried = { day: today, slots: tried.concat(due) };
    saveSettings();
    stockRun({ auto: true });
  } catch (e) {
    /* 다음에 다시 */
  }
}
setInterval(stockTick, 30000);
ipcMain.handle("stock:job", () => stockView());
ipcMain.handle("stock:run", (_e, opts) => (RUN_ROLE === "office" ? { ok: false, why: "재고는 현장 POS 가 열어요" } : stockRun({ dry: !!(opts && opts.dry) })));

/** 보고 시스템 클라우드 boards/{보고 열쇠}/{문서} 에 { json, at } 덮어쓰기 — 200 = 보냄 / 403 = 열쇠나 모양이 틀림(규칙이 아직 없을 때도) */
async function boardPatch(doc, json, at, rule) {
  const key = surveyKey();
  if (!key) return { ok: false, code: 0, why: "보고 열쇠 없음" };
  const body = JSON.stringify({ fields: { json: { stringValue: json }, at: { stringValue: String(at || "").slice(0, 39) } } });
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 15000);
    const r = await cloud(`/boards/${encodeURIComponent(key)}/${doc}`, { method: "PATCH", headers: { "content-type": "application/json; charset=utf-8" }, body, signal: ac.signal });
    clearTimeout(t);
    if (r.status === 200) return { ok: true, code: 200, via: cloudVia() };
    return { ok: false, code: r.status, why: r.status === 403 ? `열쇠나 모양이 틀림 (403) — 보고 시스템 규칙에 ${rule} 가 있는지` : `응답 ${r.status}` };
  } catch (err) {
    return { ok: false, code: 0, why: `인터넷 오류: ${err && err.name === "AbortError" ? "응답 없음" : err && err.message ? err.message : err}` };
  }
}

// ── 두 PC 연결 (사장님 11/06): 현장 POS ↔ 사무실 PC · 같은 버전끼리 같은 설정 · 같은 화면 (desk-sync.js · docs/SYNC.md) ──
//   우편함 = 보고 시스템 클라우드 boards/{보고 열쇠}/deskSync/pos · office (보고 시스템 규칙에 deskSync 가 있어야 함)
//   역할(settings.syncRole): "pos" 현장 POS · "office" 사무실 PC · "" 안 씀 — 켤 때 정해짐 (바꾸면 다시 켜기)
//   주고받는 것 (사장님 11/06 다시): 운영 설정 일체 · 메모장(관리자 메시지) · 자동 수량조절 켜고 끄기(설정) · 키 현황(현장 → 사무실)
//   사무실 PC 는 아마노 · 톡톡 · POS · 현금통 창을 열지 않고 · 네이버는 직접 읽기만 (이용완료 · 판매 수량 · 취소 · 재고 · 지난 방문 기록은 현장 POS 만)으로
//   연결 코드는 Windows 암호화로 이 PC 에만 (settings.syncCodeEnc) · 설정 바꾼 때 · 메모장 바꾼 때 · 처리한 명령은 앱 폴더 desk-sync.json
const deskSync = require("./desk-sync");
let RUN_ROLE = ""; // 켤 때 역할
let syncEngine = null;
let syncSt = null; // { meta, mm, done }
const SYNC_FILE = () => path.join(app.getPath("userData"), "desk-sync.json");
const syncRole = () => (deskSync.ROLES.includes(settings.syncRole) ? settings.syncRole : "");
const syncOn = () => !!syncEngine;
function syncCode() {
  try { return settings.syncCodeEnc ? safeStorage.decryptString(Buffer.from(settings.syncCodeEnc, "base64")) : ""; } catch (e) { return ""; }
}
function syncLoad() {
  let d = null;
  try { d = JSON.parse(fs.readFileSync(SYNC_FILE(), "utf8")); } catch (e) { d = null; }
  const ok = (v) => v && typeof v === "object" && !Array.isArray(v);
  syncSt = { meta: ok(d && d.meta) ? d.meta : {}, mm: ok(d && d.mm) ? Object.assign({ su: 0, u: {}, gone: {} }, d.mm) : { su: 0, u: {}, gone: {} }, done: Array.isArray(d && d.done) ? d.done.slice(-300) : [] };
}
function syncSave() {
  try {
    const f = SYNC_FILE();
    fs.writeFileSync(f + ".tmp", JSON.stringify(syncSt), "utf8");
    fs.renameSync(f + ".tmp", f);
  } catch (e) { /* 다음에 다시 */ }
}
/** 현장 POS 로 처음 켤 때: 지금 설정을 '바꾼 때 1'로 (사무실 PC 는 0 이라 처음 연결하면 현장 설정을 받음) */
function syncSeed(role) {
  if (role === "office") { syncSt.meta = {}; syncSt.mm = { su: 0, u: {}, gone: {} }; }
  else for (const k of deskSync.SHARED) if (settings[k] !== undefined && syncSt.meta[k] == null) syncSt.meta[k] = 1;
  syncSave();
}
const sharedOf = () => Object.fromEntries(deskSync.SHARED.filter((k) => settings[k] !== undefined).map((k) => [k, settings[k]]));
function syncNoteSettings(prev) {
  if (!syncSt) return;
  const meta = deskSync.stampSettings(prev, settings, syncSt.meta, Date.now());
  if (JSON.stringify(meta) === JSON.stringify(syncSt.meta)) return;
  syncSt.meta = meta; syncSave();
  if (syncEngine) syncEngine.touch();
}
function syncNoteMemo(prev, next) {
  if (!syncSt) return;
  syncSt.mm = deskSync.stampMemo(prev, next, syncSt.mm, Date.now()); syncSave();
  if (syncEngine) syncEngine.touch();
}
const toDesk = (ch, v) => { if (deskWin && !deskWin.isDestroyed()) deskWin.webContents.send(ch, v); };
async function syncGetDoc(doc) {
  const key = surveyKey();
  if (!key) return { ok: false, code: 0, why: "보고 열쇠 없음 — 운영 설정 → 기타 → 보고 앱 '보고 열쇠'" };
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 15000);
    const r = await cloud(`/boards/${encodeURIComponent(key)}/deskSync/${doc}`, { signal: ac.signal });
    clearTimeout(t);
    if (r.status === 404) return { ok: true, code: 404, json: null }; // 반대편이 아직 한 번도 안 씀
    if (r.status !== 200) return { ok: false, code: r.status, why: r.status === 403 ? "열쇠나 모양이 틀림 (403) — 보고 시스템 규칙에 deskSync 가 있는지" : `응답 ${r.status}` };
    const b = await r.json();
    return { ok: true, code: 200, json: (b && b.fields && b.fields.json && b.fields.json.stringValue) || null };
  } catch (err) {
    return { ok: false, code: 0, why: `인터넷 오류: ${err && err.name === "AbortError" ? "응답 없음" : err && err.message ? err.message : err}` };
  }
}
/** 사무실 PC: 사람이 데스크를 보는 중인가 (12/24 — 우편함 읽기 줄이기 · desk-sync.js pullGap)
    보는 중 = 데스크 창이 내려가 있지 않고 · 이 앱 창이 앞에 있고 · 5분 안에 PC 를 만짐(마우스 · 키보드 · 터치) → 4초마다 읽음
    아니면 30초 · 창을 내리면 2분 · 새벽 5분 (사람이 다시 만지면 바로 4초) */
const LOOK_IDLE = 300; // 초
function officeLook() {
  const w = deskWin && !deskWin.isDestroyed() ? deskWin : null;
  const hidden = !w || w.isMinimized() || !w.isVisible();
  let idle = 0;
  try { idle = powerMonitor.getSystemIdleTime(); } catch (e) { idle = 0; }
  let front = true;
  try { front = !!BrowserWindow.getFocusedWindow(); } catch (e) { front = true; }
  return { watch: !hidden && front && idle < LOOK_IDLE, hidden };
}
function syncStart() {
  if (!RUN_ROLE || syncEngine) return;
  syncLoad();
  syncSeed(RUN_ROLE);
  const io = {
    get: (doc) => syncGetDoc(doc),
    put: (doc, json, at) => (json.length >= 900000 ? Promise.resolve({ ok: false, code: 0, why: "보낼 글이 너무 길어요" }) : boardPatch(`deskSync/${doc}`, json, at, "deskSync")),
  };
  const local = {
    settings: sharedOf,
    meta: () => syncSt.meta,
    applySettings: (ch) => {
      const before = stockCfg().on;
      for (const [k, [t, v]] of Object.entries(ch)) { settings[k] = v; syncSt.meta[k] = t; }
      if (ch.stockAuto && RUN_ROLE === "pos" && stockCfg().on && !before) stockArm(); // 사무실에서 재고 자동 오픈을 켬 → 현장은 다음 때부터
      saveSettings(); syncSave();
      const { amanoPwEnc, surveyKeyEnc, visitSalt, syncCodeEnc, ...rest } = settings;
      toDesk("sync:settings", { keys: Object.keys(ch), cfg: rest });
    },
    memo: () => ({ memo: staffMemo.load(histDir()), mm: syncSt.mm }),
    applyMemo: (m) => { const c = staffMemo.clean(m.memo); staffMemo.save(histDir(), c); syncSt.mm = m.mm; syncSave(); toDesk("sync:memo", c); },
    done: () => syncSt.done,
    markDone: (id) => { syncSt.done = syncSt.done.concat([id]).slice(-300); syncSave(); },
    ledger: () => ledgerShare, // 현장: 재방문 장부 (11/19)
    ledgerHave: () => (officeLedger ? officeLedger.h : ""), // 사무실: 가진 장부 지문
    applyLedger: (L) => officeLedgerApply(L),
    cdb: () => cdbShare, // 현장: 고객 데이터베이스 (11/27)
    cdbHave: () => (officeCdb ? officeCdb.h : ""), // 사무실: 가진 고객 데이터베이스 지문
    applyCdb: (C) => officeCdbApply(C),
  };
  const on = {
    snap: (snap, at) => toDesk("sync:snap", { snap, at }),
    // 사무실 명령 (12/05 — 사무실 PC 의 지난 예약 이용완료 처리): 정한 명령만 데스크 화면으로 → 화면이 처리하고 결과(sync:ack) · 화면이 없으면 바로 '못 함'
    cmd: (c) => (RUN_ROLE === "pos" && SYNC_CMDS[c.act] && deskWin && !deskWin.isDestroyed() ? toDesk("sync:cmd", c) : syncEngine.ack(c.id, false, SYNC_CMDS[c.act] ? "현장 POS 데스크 화면이 아직 안 떴어요 — 잠시 뒤 다시" : "이 버전은 그 명령을 받지 않아요")),
    ack: (a) => toDesk("sync:ack", a),
    status: (st) => toDesk("sync:status", st),
  };
  syncEngine = new deskSync.DeskSync({ role: RUN_ROLE, build: BUILD, board: surveyKey, code: syncCode }, io, local, on);
  setInterval(() => { if (RUN_ROLE === "office") syncEngine.view(officeLook()); syncEngine.tick().catch(() => {}); }, 1000);
  if (RUN_ROLE === "office") { officeLedgerLoad(); officeCdbLoad(); } // 지난번에 받은 장부 · 고객 데이터베이스 (켜자마자)
  if (RUN_ROLE === "pos") cdbShareLoad(); // 고객 데이터베이스 → 사무실 (11/27)
  if (RUN_ROLE === "pos") { ledgerShareNow(); setInterval(ledgerShareNow, 3 * 60 * 1000); } // 재방문 장부 → 사무실 (3분마다 · 적은 뒤 15초)
}
ipcMain.on("sync:role", (e) => { e.returnValue = RUN_ROLE; });
ipcMain.handle("sync:get", () => {
  const code = syncCode();
  return { role: syncRole(), runRole: RUN_ROLE, build: BUILD, hasKey: !!surveyKey(), code: RUN_ROLE === "pos" || syncRole() === "pos" ? code : "", codeTail: code ? code.slice(-4) : "", status: syncEngine ? syncEngine.status() : null };
});
/** { role } · { code } · { newCode: true } (현장 POS 가 만듦) → { ok, why, restart } */
ipcMain.handle("sync:set", (_e, job) => {
  job = job || {};
  if (job.newCode || job.code !== undefined) {
    const c = job.newCode ? deskSync.newCode() : String(job.code || "").trim();
    if (c && !deskSync.normCode(c)) return { ok: false, why: "연결 코드는 16자리예요 (예: ABCD-EFGH-JKLM-NPQR)" };
    if (c && !safeStorage.isEncryptionAvailable()) return { ok: false, why: "이 PC에서 암호화를 쓸 수 없음" };
    settings.syncCodeEnc = c ? safeStorage.encryptString(deskSync.fmtCode(deskSync.normCode(c))).toString("base64") : "";
  }
  if (job.role !== undefined) {
    const r = deskSync.ROLES.includes(job.role) ? job.role : "";
    if (r !== syncRole()) {
      settings.syncRole = r;
      if (!syncSt) syncLoad();
      if (r) syncSeed(r);
      if (r === "pos" && !settings.syncCodeEnc && safeStorage.isEncryptionAvailable()) settings.syncCodeEnc = safeStorage.encryptString(deskSync.newCode()).toString("base64");
    }
  }
  saveSettings();
  if (syncEngine) syncEngine.touch();
  return { ok: true, restart: syncRole() !== RUN_ROLE };
});
ipcMain.handle("sync:relaunch", () => { app.relaunch(); app.exit(0); });
ipcMain.on("sync:snap", (_e, snap) => { if (syncEngine && RUN_ROLE === "pos") syncEngine.setSnap(snap); });
/** 사무실 PC 에서 현장 POS 에 시키는 일 → 기한 (늦게 닿으면 하지 않음 · 사무실은 기한 + 30초까지 결과를 기다림)
    done = 이용 시간이 끝난 미입장 예약을 열쇠 없이 이용완료 (사무실 PC 예약 카드에만 있는 [이용완료 처리] · 사장님 12/05) — 2분: 그 사이 현장에서 이미 처리했을 수 있음
    (2.49 의 enter · ret = 사무실 입장 · 반납은 사장님 12/05 "바로 이용완료 처리 하면 되니까 · 열쇠 지급 · 종료 기능은 없어도 돼"로 뺌)
    cap = 판매 수량 바꾸기 (2분) · capNow = 지금 한 번 조절 · capTry = 한 칸 시험 (3분 — 하는 중인 조절을 기다렸다가 네이버를 새로 읽음)
      사장님 12/08 "수량 주요 통제 위치가 사무실 PC · 현장에서도 사무실에서도" — 네이버 창은 현장 POS 에만 → 사무실이 보내면 현장 POS 가 넣음 */
const SYNC_CMDS = { done: 2 * 60 * 1000, cap: 2 * 60 * 1000, capNow: 3 * 60 * 1000, capTry: 3 * 60 * 1000,
  // 관리 페이지 (사장님 12/09 — "사무실 PC 에서는 설정부분이 모두 동일하게 · 관리 · 수정 · 현장에 적용"): BC · SKIP · 아마노 주소 · 아이디 · POS 창 제목 · 프린터 찾기 (2분) · 재고 · 재방문 간격 · 이벤트 입장 수 (3분)
  cust: 2 * 60 * 1000, cfg: 2 * 60 * 1000, printList: 2 * 60 * 1000, stock: 3 * 60 * 1000, hv: 3 * 60 * 1000, evs: 3 * 60 * 1000 };
ipcMain.handle("sync:cmd", (_e, job) => {
  const act = String((job && job.act) || ""), args = job && job.args && typeof job.args === "object" ? job.args : {};
  if (!syncEngine || RUN_ROLE !== "office") return { ok: false, why: "사무실 PC 로 이어져 있을 때만 돼요" };
  if (!SYNC_CMDS[act]) return { ok: false, why: "모르는 명령" };
  if (JSON.stringify(args).length > 2000) return { ok: false, why: "보낼 글이 너무 길어요" };
  return { ok: true, id: syncEngine.cmd(act, args, SYNC_CMDS[act]) };
});
ipcMain.on("sync:ack", (_e, a) => { if (syncEngine && RUN_ROLE === "pos" && a && /^[0-9a-f]{12}$/.test(String(a.id))) syncEngine.ack(String(a.id), !!a.ok, String(a.msg || "")); });

// ── 영수증 프린터 (80mm 감열지) ──
// Windows 에 설치된 프린터 목록 (POS 프린터도 Windows 에 드라이버가 깔려 있어야 보임 — '설정 → 프린터 및 스캐너' 에 있는 것)
ipcMain.handle("print:list", async () => {
  try {
    const list = await deskWin.webContents.getPrintersAsync();
    return { ok: true, list: list.map((p) => ({ name: p.name, display: p.displayName || p.name, isDefault: !!p.isDefault, status: p.status, desc: p.description || "" })) };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
});
// 영수증 프린터에 날 바이트(ESC/POS)를 보냄 — Windows 인쇄 대기열에 RAW 로 (드라이버가 그대로 프린터에 넘김)
// PowerShell 이 winspool.drv 를 불러 씀 (따로 설치할 것 없음)
// PowerShell 이 내보내는 글을 UTF-8 로 (현장 10/17: 안 하면 한글 오류 문구가 '����' 로 깨져 보임 — 이 PC 기본은 CP949)
const PS_UTF8 = "[Console]::OutputEncoding = [Text.Encoding]::UTF8\n";
const RAW_LIB = `
$code = @"
using System; using System.Runtime.InteropServices;
public class RawPrn {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern int StartDocPrinter(IntPtr h, int l, DOCINFO di);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool WritePrinter(IntPtr h, byte[] b, int c, out int w);
  public static string Send(string name, byte[] data) {
    IntPtr h; if (!OpenPrinter(name, out h, IntPtr.Zero)) return "프린터를 열 수 없음";
    var di = new DOCINFO(); di.pDocName = "astanakiz cut"; di.pDataType = "RAW";
    if (StartDocPrinter(h, 1, di) == 0) { ClosePrinter(h); return "인쇄 작업을 만들 수 없음"; }
    StartPagePrinter(h); int w; bool ok = WritePrinter(h, data, data.Length, out w);
    EndPagePrinter(h); EndDocPrinter(h); ClosePrinter(h);
    return ok ? "ok" : "보내기 실패";
  }
}
"@
Add-Type -TypeDefinition $code
`;
const RAW_PS = RAW_LIB + `[Console]::Out.Write([RawPrn]::Send($env:ASTANA_PRN, [Convert]::FromBase64String($env:ASTANA_DATA)))`;
function rawSend(printer, bytes) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve({ ok: false, why: "Windows 에서만 됨" });
    const enc = Buffer.from(PS_UTF8 + RAW_PS, "utf16le").toString("base64");
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc], { env: { ...process.env, ASTANA_PRN: printer, ASTANA_DATA: Buffer.from(bytes).toString("base64") }, timeout: 20000 }, (err, out) => {
      const r = String(out || "").trim();
      resolve(r === "ok" ? { ok: true } : { ok: false, why: r || (err && err.message) || "프린터 명령 실패" });
    });
  });
}
// ── POS 영수증 프린터에 ESC/POS 로 바로 (OKPOS OK-50 처럼 Windows 프린터로 등록되지 않고 COM 포트로 쓰는 프린터) ──
// 조각 [{ b: [바이트] } | { t: "한글" }] 을 CP949 로 바꿔 COM 포트(또는 Windows 프린터 RAW)로 보냄. PowerShell · .NET 만 씀 (설치할 것 없음)
const ESC_PS = `
$ErrorActionPreference = "Stop"
# 한글이 깨지지 않게 UTF-8 JSON 을 base64 로 받음 — 표준 입력으로 (쿠폰 보안 무늬 그림이 커서 환경 변수 3만 2천 자를 넘을 수 있음 · 10/16)
$b64 = if ($env:ASTANA_JSON) { $env:ASTANA_JSON } else { [Console]::In.ReadToEnd().Trim() }
$parts = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64)) | ConvertFrom-Json
$enc = [System.Text.Encoding]::GetEncoding(949)
# 보낼 덩어리들: 조각에 w(ms)가 있으면(쿠폰 그림 조각) 거기서 끊고, 그 덩어리를 다 보낸 뒤 w 만큼 쉼 (현장 10/18: 그림을 몰아 보내면 프린터 버퍼가 넘침)
$segs = New-Object System.Collections.ArrayList
$ms = New-Object System.IO.MemoryStream
foreach ($p in $parts) {
  if ($p.t -ne $null) { $bytes = $enc.GetBytes([string]$p.t); $ms.Write($bytes, 0, $bytes.Length) }
  elseif ($p.b -ne $null) { foreach ($x in $p.b) { $ms.WriteByte([byte]$x) } }
  elseif ($p.r -ne $null) { $bytes = [Convert]::FromBase64String([string]$p.r); $ms.Write($bytes, 0, $bytes.Length) }
  if ($p.w -ne $null -and [int]$p.w -gt 0) { [void]$segs.Add(@{ d = $ms.ToArray(); w = [int]$p.w }); $ms = New-Object System.IO.MemoryStream }
}
[void]$segs.Add(@{ d = $ms.ToArray(); w = 0 })
$baud = [int]$env:ASTANA_BAUD; if ($baud -le 0) { $baud = 115200 }
# 쓰기 대기: 앱이 크기 · 속도로 정해 줌 (입장권 8초쯤 · 쿠폰 그림은 9600bps 면 30초 넘게 걸려 더 길게)
$wt = [int]$env:ASTANA_WT; if ($wt -le 0) { $wt = 8000 }
$portWait = [int]$env:ASTANA_PORTWAIT; if ($portWait -le 0) { $portWait = 10000 }
try {
  if ($env:ASTANA_MODE -eq "com") {
    # 포트를 다른 프로그램(OKPOS 출력 등)이 잠깐 쥐고 있으면 0.3초마다 다시 (현장 10/17 'COM1 액세스 거부')
    $t0 = Get-Date
    while ($true) {
      $sp = New-Object System.IO.Ports.SerialPort $env:ASTANA_PORT, ([int]$env:ASTANA_BAUD), "None", 8, "One"
      $sp.Handshake = "None"; $sp.DtrEnable = $true; $sp.RtsEnable = $true; $sp.WriteTimeout = $wt
      try { $sp.Open(); break } catch {
        $m = $_.Exception.Message
        if (($m -match "denied|거부|in use|사용") -and (((Get-Date) - $t0).TotalMilliseconds -lt $portWait)) { $sp.Dispose(); Start-Sleep -Milliseconds 300 } else { throw }
      }
    }
    # 프린터가 '바쁨'을 선으로 알려 주면(처음 열 때 올라와 있던 CTS · DSR 이 내려감) 덩어리 보내기 전에 기다림 — 선이 없으면 그냥 지나감
    $cts0 = $false; $dsr0 = $false
    try { $cts0 = $sp.CtsHolding; $dsr0 = $sp.DsrHolding } catch {}
    try {
      foreach ($s in $segs) {
        $tw = Get-Date
        if ($s.d.Length -gt 0) {
          while ((((Get-Date) - $tw).TotalMilliseconds -lt $wt)) {
            $busy = $false
            try { $busy = ($cts0 -and -not $sp.CtsHolding) -or ($dsr0 -and -not $sp.DsrHolding) } catch {}
            if (-not $busy) { break }
            Start-Sleep -Milliseconds 10
          }
          $tw = Get-Date
          $sp.Write($s.d, 0, $s.d.Length)
        }
        if ($s.w -gt 0) {
          # 다 보내질 때까지(보내는 시간만큼 · 포트에 남은 바이트 0) 기다린 뒤 프린터가 찍을 틈을 더 줌
          $need = [int]($s.d.Length * 10000 / $baud)
          while ($true) {
            $el = ((Get-Date) - $tw).TotalMilliseconds
            $left = 0; try { $left = $sp.BytesToWrite } catch {}
            if (($el -ge $need -and $left -le 0) -or $el -ge $wt) { break }
            Start-Sleep -Milliseconds 5
          }
          Start-Sleep -Milliseconds $s.w
        }
      }
      Start-Sleep -Milliseconds 400
    } finally { if ($sp.IsOpen) { $sp.Close() } }
    [Console]::Out.Write("ok")
  } else {
    [Console]::Out.Write("모드를 모름")
  }
} catch {
  $m = $_.Exception.Message
  if ($m -match "denied|거부|in use|사용") { [Console]::Out.Write("포트를 다른 프로그램(OKPOS)이 쓰는 중 — " + $env:ASTANA_PORT + " 이 " + [int]($portWait / 1000) + "초 기다려도 비지 않음. 잠시 뒤 다시 해 보세요 (" + $m + ")") } else { [Console]::Out.Write($m) }
}
`;
function psRun(script, env, input, ms = 25000) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") return resolve("Windows 에서만 됨");
    const enc = Buffer.from(PS_UTF8 + script, "utf16le").toString("base64");
    const child = execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc], { env: { ...process.env, ...env }, timeout: ms }, (err, out) =>
      resolve(String(out || "").trim() || (err && err.message) || ""),
    );
    if (input != null) {
      child.stdin.write(input);
      child.stdin.end();
    }
  });
}
// COM 포트 목록 (이름 포함: "USB Serial Port (COM3)" 등)
ipcMain.handle("print:ports", async () => {
  const out = await psRun(`
$l = @()
try { Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match '\\(COM\\d+\\)' } | ForEach-Object { $l += $_.Name } } catch {}
foreach ($n in [System.IO.Ports.SerialPort]::GetPortNames()) { if (-not ($l -match "\\($n\\)")) { $l += $n } }
[Console]::Out.Write(($l -join "|"))
`, {});
  if (/Windows 에서만/.test(out)) return { ok: false, why: out };
  const list = out.split("|").map((x) => x.trim()).filter(Boolean).map((name) => ({ name, port: (name.match(/(COM\d+)/i) || [])[1] || name }));
  return { ok: true, list };
});
ipcMain.handle("print:escpos", async (_e, { port, baud, parts }) => {
  // 조각: { t: 글 } 한글(CP949) · { b: [바이트] } 명령 · { r: base64 } 큰 날 바이트(쿠폰 보안 무늬 래스터) — 표준 입력으로 넘김
  // 같은 포트의 출력 · 현금통은 하나씩 차례로 (com-queue · 현장 10/17)
  const input = Buffer.from(JSON.stringify(parts), "utf8").toString("base64");
  const T = comTimeouts(partsBytes(parts), baud || 115200, partsPause(parts));
  const r = await comTurn(port, () => psRun(ESC_PS, { ASTANA_MODE: "com", ASTANA_PORT: port, ASTANA_BAUD: String(baud || 115200), ASTANA_WT: String(T.write), ASTANA_PORTWAIT: String(PORT_WAIT_MS) }, input, T.total));
  return r === "ok" ? { ok: true } : { ok: false, why: r || "응답 없음" };
});

/* 현금통(돈통) 열기 — 데스크 맨 위 '환전 오픈' (사장님 10/9)
   현금통은 보통 영수증 프린터 뒤의 돈통 단자(DK · RJ11)에 꽂혀 있고, POS 도 프린터에 이 명령을 보내 엶 → POS 프로그램이 꺼져 있어도 열림
   ESC p m t1 t2: 핀 2(m=0) · 핀 5(m=1), 50ms 켜고 100ms 쉼
   - 빠르게 (현장 10/9 "POS보다 두 배 느림"): ① 프린터 도우미(PowerShell)를 미리 띄워 두고 바로 보냄 ② 현금통 단자를 정하면 그 핀만
     (자동 = 2번 → 5번 차례로. 예전에는 사이에 0.5초를 쉬어 5번 단자면 그만큼 늦었음) */
const drawerBytes = (pin) => {
  const p2 = [0x1b, 0x70, 0x00, 0x19, 0x32], p5 = [0x1b, 0x70, 0x01, 0x19, 0x32];
  return pin === "2" ? p2 : pin === "5" ? p5 : p2.concat(p5);
};
/* 프린터 도우미: 앱이 켜질 때 PowerShell 을 띄워 둠 (posAgent 와 같은 방식). 한 줄(base64 JSON { m: com|win, port, baud, prn, data })을 받으면
   COM 포트나 Windows 프린터(RAW)로 보내고 결과 한 줄("ok" 또는 까닭) */
const PRN_AGENT_PS = PS_UTF8 + RAW_LIB + `
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  if ($line -eq "PING") { [Console]::Out.WriteLine("PONG"); [Console]::Out.Flush(); continue }
  $r = ""
  try {
    $j = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Trim())) | ConvertFrom-Json
    $data = [Convert]::FromBase64String([string]$j.data)
    if ($j.m -eq "com") {
      # 포트를 다른 프로그램이 잠깐 쥐고 있으면 2초까지 0.2초마다 다시 (앱 쪽 답 기다림 6초 안)
      $t0 = Get-Date
      while ($true) {
        $sp = New-Object System.IO.Ports.SerialPort ([string]$j.port), ([int]$j.baud), "None", 8, "One"
        $sp.Handshake = "None"; $sp.DtrEnable = $true; $sp.RtsEnable = $true; $sp.WriteTimeout = 3000
        try { $sp.Open(); break } catch {
          if (($_.Exception.Message -match "denied|거부|in use|사용") -and (((Get-Date) - $t0).TotalMilliseconds -lt 2000)) { $sp.Dispose(); Start-Sleep -Milliseconds 200 } else { throw }
        }
      }
      try { $sp.Write($data, 0, $data.Length); Start-Sleep -Milliseconds 80 } finally { if ($sp.IsOpen) { $sp.Close() } }
      $r = "ok"
    } else { $r = [RawPrn]::Send([string]$j.prn, $data) }
  } catch {
    $m = $_.Exception.Message
    if ($m -match "denied|거부|in use|사용") { $r = "포트를 다른 프로그램(OKPOS)이 쓰는 중: " + $m } else { $r = "도우미 오류: " + $m }
  }
  [Console]::Out.WriteLine(($r -replace "[\r\n]+", " ")); [Console]::Out.Flush()
}`;
let prnAgent = null; // { proc, wait: [], buf, ready }
let prnAgentBroken = false;
function startPrnAgent() {
  if (process.platform !== "win32" || prnAgent || prnAgentBroken) return;
  let proc;
  try {
    proc = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(PRN_AGENT_PS, "utf16le").toString("base64")], { windowsHide: true });
  } catch (e) {
    return;
  }
  const me = { proc, wait: [], buf: "", ready: false };
  prnAgent = me;
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (d) => {
    me.buf += d;
    let i;
    while ((i = me.buf.indexOf("\n")) >= 0) {
      const line = me.buf.slice(0, i).trim();
      me.buf = me.buf.slice(i + 1);
      const w = me.wait.shift();
      if (w) w(line);
    }
  });
  const gone = () => {
    if (prnAgent === me) prnAgent = null;
    me.wait.splice(0).forEach((w) => w(""));
  };
  proc.on("exit", gone);
  proc.on("error", gone);
  const t = setTimeout(() => { if (!me.ready) { prnAgentBroken = true; stopPrnAgent(me); } }, 20000);
  me.wait.push((l) => { clearTimeout(t); if (l === "PONG") me.ready = true; });
  try { proc.stdin.write("PING\n"); } catch (e) {}
}
function stopPrnAgent(me = prnAgent) {
  if (!me) return;
  if (prnAgent === me) prnAgent = null;
  try { me.proc.kill(); } catch (e) {}
}
/** 도우미로 보냄 — 준비 안 됐거나 답이 없으면 "" (그때는 예전처럼 한 번 실행) */
function prnAgentSend(job, ms = 6000) {
  const me = prnAgent;
  if (!me || !me.ready) return Promise.resolve("");
  return new Promise((resolve) => {
    const t = setTimeout(() => { stopPrnAgent(me); resolve(""); }, ms); // 꼬였으면 버리고 다음에 새로
    me.wait.push((l) => { clearTimeout(t); resolve(l); });
    try { me.proc.stdin.write(Buffer.from(JSON.stringify(job), "utf8").toString("base64") + "\n"); } catch (e) { clearTimeout(t); resolve(""); }
  });
}
ipcMain.handle("print:drawer", async (_e, { mode, port, baud, deviceName, pin }) => {
  if (mode === "com" && !port) return { ok: false, why: "영수증 프린터 COM 포트를 먼저 정해 주세요" };
  if (mode !== "com" && !deviceName) return { ok: false, why: "운영 설정 → 프린터 설정에서 영수증 프린터를 먼저 정해 주세요" };
  // COM 은 출력과 같은 포트 → 출력 중이면 끝난 뒤 바로 (com-queue · 현장 10/17)
  return mode === "com" ? comTurn(port, () => drawerOpen(mode, port, baud, deviceName, pin)) : drawerOpen(mode, port, baud, deviceName, pin);
});
async function drawerOpen(mode, port, baud, deviceName, pin) {
  const bytes = drawerBytes(pin);
  const fast = await prnAgentSend({ m: mode === "com" ? "com" : "win", port: port || "", baud: baud || 115200, prn: deviceName || "", data: Buffer.from(bytes).toString("base64") });
  if (fast === "ok") return { ok: true };
  if (/OKPOS/.test(fast)) return { ok: false, why: fast }; // 포트를 POS 가 쥐고 있음 — 다시 해도 같음
  startPrnAgent(); // 다음 번엔 빠르게
  // 예전 방식 (한 번 실행)
  if (mode === "com") {
    const r = await psRun(ESC_PS, { ASTANA_MODE: "com", ASTANA_PORT: port, ASTANA_BAUD: String(baud || 115200), ASTANA_PORTWAIT: "3000", ASTANA_JSON: Buffer.from(JSON.stringify([{ b: bytes }]), "utf8").toString("base64") });
    return r === "ok" ? { ok: true } : { ok: false, why: r || fast || "응답 없음" };
  }
  return rawSend(deviceName, bytes);
}

// 종이 자르기: 3줄 올리고(ESC d 3) 부분 자르기(GS V 1) — 대부분의 80mm 영수증 프린터(ESC/POS)
const CUT = [0x1b, 0x64, 0x03, 0x1d, 0x56, 0x01];
ipcMain.handle("print:cut", (_e, deviceName) => rawSend(deviceName, CUT));

// 영수증 HTML 을 그 프린터로 출력. silent=false 면 Windows 인쇄 창을 띄움 (드라이버 확인용)
ipcMain.handle("print:html", async (_e, { html, deviceName, silent = true, widthMm = 80, cut = true, minMm = 50, feed = 4 }) => {
  let w = null;
  try {
    const file = path.join(app.getPath("temp"), "astanakiz-receipt.html");
    fs.writeFileSync(file, html, "utf8");
    w = new BrowserWindow({ show: false, width: Math.round((widthMm / 25.4) * 96), height: 1200, webPreferences: { backgroundThrottling: false } });
    await w.loadFile(file);
    const hpx = await w.webContents.executeJavaScript("Math.ceil(document.documentElement.scrollHeight)");
    // 감열지는 길이가 정해져 있지 않음 → 내용 높이만큼 (+여백 10mm) · [자르기] 로 나눈 조각은 짧아도 됨(minMm)
    // 자르기 전 여백(feed 줄, 처음 4줄 = +10mm · 줄이면 그만큼 짧게 · 10/16)
    const lines = Math.max(1, Math.min(8, Math.round(Number(feed)) || 4));
    const heightMicrons = Math.max(Math.max(10, Number(minMm) || 50) * 1000, Math.ceil((hpx / 96) * 25400) + lines * 2500);
    const res = await new Promise((resolve) =>
      w.webContents.print(
        { silent, deviceName: deviceName || undefined, printBackground: true, margins: { marginType: "none" }, pageSize: { width: widthMm * 1000, height: heightMicrons } },
        (ok, why) => resolve(ok ? { ok: true } : { ok: false, why: why || "출력 실패" }),
      ),
    );
    // 출력이 끝나면 종이 자르기 (인쇄 대기열에서 출력 다음 차례로 들어감)
    if (res.ok && cut && deviceName) {
      const c = await rawSend(deviceName, [0x1b, 0x64, Math.max(0, lines - 1), 0x1d, 0x56, 0x01]); // 처음 4줄이면 CUT 과 같음 (3줄 올리고 자름)
      if (!c.ok) return { ok: true, cutWhy: c.why };
    }
    return res;
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  } finally {
    if (w && !w.isDestroyed()) setTimeout(() => w.destroy(), 1000);
  }
});

// 한 번만 켜지게: 이미 켜져 있으면 새로 띄우지 않고 켜진 데스크를 앞으로
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on("second-instance", () => {
  if (deskWin) {
    if (deskWin.isMinimized()) deskWin.restore();
    deskWin.focus();
  }
});

/* 하루 종일 켜 두는 POS PC가 느려지지 않게 (수량 자동 조절 · 이용완료로 네이버 창을 자주 씀 · 현장 10/6)
   5분마다 네이버 · 아마노 창의 메모리를 보고, 쉬는 중에 너무 커졌으면 그 창만 새로 고침 (로그인은 유지됨). 데스크 화면은 건드리지 않음 */
const MEM_LIMIT_MB = 700;
function memWatch() {
  try {
    const byPid = new Map(app.getAppMetrics().map((m) => [m.pid, m.memory ? m.memory.workingSetSize / 1024 : 0]));
    for (const [win, q] of [[naverWin, "naver"], [amanoBgWin, "amanoBg"]]) {
      if (!win || win.isDestroyed() || pending[q]) continue;
      const mb = byPid.get(win.webContents.getOSProcessId()) || 0;
      if (mb > MEM_LIMIT_MB) win.webContents.reload();
    }
    for (const k of Object.keys(talk)) {
      const w = talk[k].win;
      if (!w || w.isDestroyed() || w.isVisible() || talk[k].setup) continue; // 상담 중 · 설정 중이면 건드리지 않음
      if ((byPid.get(w.webContents.getOSProcessId()) || 0) > MEM_LIMIT_MB) {
        talk[k].loadedAt = Date.now();
        w.loadURL(talkUrl(k) || TALK_HOME);
      }
    }
  } catch (e) {
    /* 확인 실패는 무시 */
  }
}
/* 잡히지 않은 앱 본체 오류 (12/01): 예전엔 'A JavaScript error occurred in the main process' 창이 떠서 근무자가 [확인]을 눌러야 했음
   → 창 없이 앱 폴더 error-log.txt 에 남기고 계속 (데스크 · 열쇠 · 입장은 그대로) · 같은 오류가 잇따라도 기록은 1분에 한 번 */
let errLogAt = {};
function errLog(kind, e) {
  try {
    const msg = String((e && (e.stack || e.message)) || e).replace(/\s+/g, " ").slice(0, 600), k = msg.slice(0, 120), t = Date.now();
    if (errLogAt[k] && t - errLogAt[k] < 60e3) return;
    errLogAt[k] = t;
    const f = path.join(app.getPath("userData"), "error-log.txt");
    let old = "";
    try { old = fs.readFileSync(f, "utf8"); } catch (x) { /* 처음 */ }
    fs.writeFileSync(f, (old + `${localNow()} [${kind}] ${msg}\n`).split("\n").filter(Boolean).slice(-300).join("\n") + "\n");
  } catch (x) {
    /* 기록 실패는 무시 */
  }
}
process.on("uncaughtException", (e) => errLog("본체 오류", e));
process.on("unhandledRejection", (e) => errLog("본체 약속 오류", e));
app.whenReady().then(() => {
  if (!gotLock) return;
  setInterval(memWatch, 5 * 60 * 1000);
  loadSettings();
  RUN_ROLE = syncRole(); // 두 PC 연결 역할 (11/06) — 사무실 PC 는 아마노 · 네이버 · 톡톡 · POS · 현금통을 안 켬 (현장 POS 화면을 받아 보여 줌 · 11/27)
  const pos = RUN_ROLE !== "office";
  if (pos) openAmano(); // 맨 뒤 아마노
  if (pos) openNaver(); // 맨 뒤 네이버 예약관리 (사무실 PC 는 네이버를 열지 않음 — 사장님 11/27 "사무실 PC 에서 네이버를 확인하는 행위는 없애자")
  createDesk(); // 맨 앞 데스크 (POS 는 원래대로 따로 켜져 있음)
  if (pos) startPosAgent(); // POS로 넘어가는 도우미를 미리 켜 둠
  if (pos) setTimeout(startPrnAgent, 3000); // 현금통 · 프린터 도우미도 (환전 오픈을 바로)
  if (pos) setTimeout(talkTick, 8000); // 톡톡 상담 목록 (네이버 예약 창이 먼저 뜬 뒤)
  setTimeout(() => duckerOf().start(), 6000); // 방송할 때 다른 소리 줄이기 도우미 (처음 준비에 1 ~ 3초 · 지난번에 못 되돌린 것 되돌림 · 12/14)
  if (pos) setInterval(talkTick, 20 * 1000);
  syncStart();
  updStart(); // 새 판 바꾸기 — "업뎃해" 한 판만 · 고친 내용만 (11/18) — POS · 사무실 PC 모두
  ensureDesktopIcon(); // 바탕화면 아이콘이 없으면 다시 (11/18)
  autoStart(pos); // 현장 POS 는 컴퓨터를 켜면 데스크도 (11/18)
});
app.on("before-quit", () => {
  app.isQuitting = true;
  stopPosAgent();
  stopPrnAgent();
  if (ducker) ducker.stop(); // 줄여 놓은 다른 소리가 있으면 바로 되돌림
});
app.on("window-all-closed", () => app.quit());
