/* 방송할 때 다른 소리 줄이기 도우미 점검 (12/14) — GitHub 의 Windows 컴퓨터에서 Windows PowerShell 5.1 로 실제로 띄워 봄
   (.github/workflows/duck-check.yml) · 현장 POS 와 같은 PowerShell 로 C# 이 컴파일되는지 · 명령마다 한 줄로 답하는지
   소리 장치가 없는 컴퓨터라 실제 줄이기는 "OK " (줄인 것 없음) 또는 "ERR …" 가 나올 수 있음 — 둘 다 받아들이고 그대로 보여 줌
   쓰는 법: node scripts/duck-check.js */
const { spawn, execFileSync } = require("child_process");
const D = require("../src/duck");
const fail = (m) => { console.error("실패:", m); process.exit(1); };
if (process.platform !== "win32") fail("Windows 에서만");
console.log("PowerShell", execFileSync("powershell.exe", ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.ToString()"]).toString().trim());
// 소리 세션 하나 만들어 둠 (Windows 소리 파일을 되풀이 재생) — 소리 장치가 있으면 DUCK 이 이것을 찾음
let player = null;
try { player = spawn("powershell.exe", ["-NoProfile", "-Command", "(New-Object Media.SoundPlayer 'C:\\Windows\\Media\\chimes.wav').PlayLooping(); Start-Sleep 60"], { stdio: "ignore" }); } catch (e) { /* 없어도 됨 */ }
setTimeout(() => {
  const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", D.encodePs(D.DUCK_PS)], { windowsHide: true });
  let buf = "";
  const lines = [];
  p.stdout.setEncoding("utf8");
  p.stdout.on("data", (x) => { buf += x; let i; while ((i = buf.indexOf("\n")) >= 0) { lines.push(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } });
  p.stderr.on("data", (x) => process.stdout.write("[stderr] " + x));
  const cmds = ["PING", `DUCK 300 ${process.pid}`, "UNDUCK 300", "RESTORE 300 1:0.5", "HELLO"];
  for (const c of cmds) p.stdin.write(c + "\n");
  p.stdin.end();
  const t = setTimeout(() => { try { p.kill(); } catch (e) {} fail("60초 안에 끝나지 않음"); }, 60000);
  p.on("exit", (code) => {
    clearTimeout(t);
    try { if (player) player.kill(); } catch (e) {}
    cmds.forEach((c, i) => console.log(`${c.padEnd(22)} → ${lines[i] === undefined ? "(답 없음)" : lines[i]}`));
    if (lines[0] !== "PONG") fail("컴파일 · 시작이 안 됨 (PING 에 PONG 이 아님)");
    for (let i = 1; i < cmds.length; i++) if (!/^(OK|ERR)\b/.test(lines[i] || "")) fail(`${cmds[i]} 에 답이 이상함`);
    if (!/^ERR unknown$/.test(lines[4])) fail("모르는 명령에 ERR unknown 이 아님");
    console.log(`끝 (${code}) — 통과`);
  });
}, 2500);
