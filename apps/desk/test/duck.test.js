/* 방송할 때 다른 소리 줄이기 (사장님 12/14) — 본체 도우미 관리(src/duck.js Ducker)
   진짜 Windows 소리 조절은 현장 POS 에서만 됨 → 여기서는 가짜 PowerShell(명령 한 줄 → 답 한 줄)로 차례 · 파일 · 시간 한도를 봄
   도우미 글(PowerShell · C#)은 이 작업 환경에 pwsh 가 있으면 실제로 띄워 PING → PONG · 모르는 명령 → ERR 까지 봄 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { EventEmitter } = require("events");
const { PassThrough } = require("stream");
const { execFileSync, spawn: realSpawn } = require("child_process");
const D = require("../src/duck");

/** 가짜 도우미: answer(명령) → 답 (없으면 답 안 함) · 받은 명령 기록 */
function fakeSpawn(answer, rec) {
  return (cmd, args) => {
    rec.spawns.push([cmd, args[args.length - 2]]);
    const p = new EventEmitter();
    p.stdout = new PassThrough();
    p.stderr = new PassThrough();
    let buf = "";
    p.stdin = {
      write(x) {
        buf += x;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          rec.cmds.push(line);
          const a = answer(line);
          if (a != null) setTimeout(() => p.stdout.write(a + "\n"), 5);
        }
        return true;
      },
      end() { rec.ended++; },
    };
    p.kill = () => { rec.killed++; setTimeout(() => p.emit("exit", 1), 1); };
    return p;
  };
}
const normal = (l) => (l === "PING" ? "PONG" : l.startsWith("DUCK") ? "OK 4321:0.8;5555:0.35" : l.startsWith("UNDUCK") ? "OK 2" : l.startsWith("RESTORE") ? "OK 1" : "ERR unknown");
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "duck-")), "ann-duck.json");
const mk = (answer, o = {}) => {
  const rec = { spawns: [], cmds: [], killed: 0, ended: 0 };
  const d = new D.Ducker(Object.assign({ platform: "win32", spawn: fakeSpawn(answer, rec), stateFile: tmpFile(), selfPids: () => [100, 101, 100, 0], fadeOut: 40, fadeIn: 60, replyMs: 300, readyMs: 500, logs: [] }, o));
  d.o.log = (m) => (d.logs = d.logs || []).push(m);
  return { d, rec };
};

test("Windows 가 아니면 도우미를 띄우지 않고 바로 '못 함' (방송은 그대로)", async () => {
  const { d, rec } = mk(normal, { platform: "linux" });
  const r = await d.duck();
  assert.deepStrictEqual(r, { ok: false, why: "Windows 가 아님" });
  assert.deepStrictEqual(await d.unduck(), { ok: true, n: 0 });
  assert.strictEqual(rec.spawns.length, 0);
});

test("줄이기 → 데스크 프로세스는 빼고 DUCK · 줄인 목록을 파일에 · 되돌리기 → UNDUCK · 파일 지움 · 두 번 눌러도 한 번", async () => {
  const { d, rec } = mk(normal);
  const r = await d.duck();
  assert.deepStrictEqual(r, { ok: true, n: 2 });
  assert.strictEqual(rec.spawns.length, 1);
  assert.strictEqual(rec.spawns[0][0], "powershell.exe");
  assert.strictEqual(rec.spawns[0][1], "-EncodedCommand");
  assert.deepStrictEqual(rec.cmds, ["PING", "DUCK 40 100,101"], "데스크 pid 100 · 101 (겹침 · 0 뺌)");
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(d.o.stateFile, "utf8")).held, "4321:0.8;5555:0.35", "데스크가 꺼져도 되돌릴 수 있게");
  assert.deepStrictEqual(await d.duck(), { ok: true, n: 0, already: true }, "이미 줄였으면 다시 안 보냄");
  assert.strictEqual(rec.cmds.length, 2);
  assert.deepStrictEqual(await d.unduck(), { ok: true, n: 2 });
  assert.deepStrictEqual(rec.cmds.slice(2), ["UNDUCK 60"]);
  assert.strictEqual(fs.existsSync(d.o.stateFile), false, "되돌린 뒤 파일 지움");
  assert.deepStrictEqual(await d.unduck(), { ok: true, n: 0 }, "줄인 것이 없으면 보내지 않음");
  assert.strictEqual(rec.cmds.length, 3);
});

test("지난번에 줄여 놓고 못 되돌렸으면(데스크가 꺼짐) 켤 때 RESTORE 를 먼저 · 그 뒤 줄이기", async () => {
  const { d, rec } = mk(normal);
  fs.writeFileSync(d.o.stateFile, JSON.stringify({ at: Date.now() - 60000, held: "777:0.6;bad;888:1.5;999:0" }));
  const r = await d.duck(); // 처음 줄이기가 도우미를 띄움 → 되돌리기가 끝난 뒤 DUCK
  assert.ok(r.ok);
  assert.deepStrictEqual(rec.cmds, ["PING", "RESTORE 60 777:0.6", "DUCK 40 100,101"], "잘못된 값(1 넘음 · 0)은 버림");
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(d.o.stateFile, "utf8")).held, "4321:0.8;5555:0.35", "이번 것으로 바뀜");
  // 하루 넘은 기록은 되돌리지 않고 지움
  const b = mk(normal);
  fs.writeFileSync(b.d.o.stateFile, JSON.stringify({ at: Date.now() - 2 * 24 * 3600 * 1000, held: "777:0.6" }));
  assert.strictEqual(await b.d.start(), true);
  assert.deepStrictEqual(b.rec.cmds, ["PING"]);
  assert.strictEqual(fs.existsSync(b.d.o.stateFile), false);
});

test("도우미가 안 되면(컴파일 오류 · 꺼짐) 줄이기만 건너뜀 — 다시 띄우지 않음", async () => {
  const { d, rec } = mk((l) => (l === "PING" ? "ERR add-type 컴파일 실패" : null));
  const r = await d.duck();
  assert.strictEqual(r.ok, false);
  assert.strictEqual(d.broken, true);
  assert.match(d.logs.join(" "), /도우미 시작 못 함: ERR add-type/);
  assert.deepStrictEqual(await d.duck(), { ok: false, why: "도우미 안 됨" });
  assert.strictEqual(rec.spawns.length, 1, "그날은 다시 안 띄움");
  // 아예 답이 없으면 readyMs 뒤 포기
  const q = mk(() => null);
  const t0 = Date.now();
  assert.strictEqual((await q.d.duck()).ok, false);
  assert.ok(Date.now() - t0 < 2000);
  assert.strictEqual(q.d.broken, true);
});

test("답이 늦으면 방송은 기다리지 않고 먼저 · 늦게 온 답도 차례대로 받아 목록을 적음 (도우미를 끄지 않음 — 줄어든 채 남지 않게)", async () => {
  const rec = { spawns: [], cmds: [], killed: 0, ended: 0 };
  const base = fakeSpawn(normal, rec);
  const d = new D.Ducker({ platform: "win32", stateFile: tmpFile(), selfPids: () => [100], fadeOut: 40, fadeIn: 60, replyMs: 100, readyMs: 500, log: () => {},
    spawn: (...a) => { const p = base(...a); const w = p.stdin.write; p.stdin.write = (x) => { if (x.startsWith("DUCK")) { rec.cmds.push(x.trim()); setTimeout(() => p.stdout.write("OK 4321:0.8\n"), 400); return true; } return w.call(p.stdin, x); }; return p; } });
  const t0 = Date.now();
  const r = await d.duck();
  assert.strictEqual(r.ok, false, "늦어서 먼저 돌려줌");
  assert.ok(Date.now() - t0 < 400, "줄임 시간 + 여유 안에");
  assert.strictEqual(fs.existsSync(d.o.stateFile), false);
  await new Promise((x) => setTimeout(x, 450));
  assert.strictEqual(JSON.parse(fs.readFileSync(d.o.stateFile, "utf8")).held, "4321:0.8", "늦게 온 답으로 목록 적음");
  assert.deepStrictEqual(await d.unduck(), { ok: true, n: 2 }, "되돌리기는 같은 도우미로 · 답 차례 그대로");
  assert.strictEqual(rec.killed, 0, "끄지 않음");
  assert.strictEqual(fs.existsSync(d.o.stateFile), false);
});

test("도우미가 아예 멈추면 세 번 잇달아 늦은 뒤 버리고 다음에 새로 띄움", async () => {
  let hung = true;
  const { d, rec } = mk((l) => (l === "PING" ? "PONG" : hung ? null : normal(l)), { replyMs: 60 });
  for (let i = 0; i < 3; i++) { await d.duck(); d.ducked = false; }
  assert.strictEqual(rec.killed, 1, "세 번째에 버림");
  hung = false;
  assert.ok((await d.duck()).ok, "새 도우미로 다시");
  assert.strictEqual(rec.spawns.length, 2);
});

test("방송이 너무 오래(한도) 안 끝나면 스스로 되돌림 · 앱이 끝날 때 줄여 놓은 것이 있으면 바로 되돌리라고 보냄", async () => {
  const { d, rec } = mk(normal, { maxMs: 150 });
  await d.duck();
  await new Promise((r) => setTimeout(r, 300));
  assert.deepStrictEqual(rec.cmds.slice(-1), ["UNDUCK 60"], "한도가 지나 되돌림");
  assert.strictEqual(d.ducked, false);
  assert.match(d.logs.join(" "), /5분 넘게/);
  const b = mk(normal);
  await b.d.duck();
  b.d.stop();
  assert.deepStrictEqual(b.rec.cmds.slice(-1), ["UNDUCK 0"], "끝낼 때 바로 되돌림");
  assert.strictEqual(b.rec.ended, 1, "도우미 입력을 닫아 스스로 끝나게");
});

test("도우미 글: ASCII 만 (Windows PowerShell 5.1 이 깨지지 않게) · 명령줄 길이 한도 안 · 줄인 목록 읽기", () => {
  assert.ok(/^[\x00-\x7f]*$/.test(D.DUCK_PS), "ASCII 만");
  assert.ok(D.encodePs(D.DUCK_PS).length < 30000, "PowerShell -EncodedCommand 명령줄 32767 자 안");
  for (const bad of ['$"', "?.", "out var", "nameof(", "=> "]) assert.ok(!D.DUCK_CS.includes(bad), `C# 5 에 없는 문법: ${bad}`);
  assert.deepStrictEqual(D.parseHeld("1:0.5;2:x;3:1;4:0.005;abc;5:0.75"), [{ pid: 1, level: 0.5 }, { pid: 3, level: 1 }, { pid: 5, level: 0.75 }]);
  assert.strictEqual(D.heldText([{ pid: 1, level: 0.5 }, { pid: 3, level: 1 }]), "1:0.5;3:1");
  assert.deepStrictEqual([D.FADE_OUT_MS, D.FADE_IN_MS], [1200, 2000], "방송 전 1.2초 페이드 아웃 · 끝나면 2초 페이드 인");
});

let pwsh = null;
try { execFileSync("pwsh", ["-NoLogo", "-NoProfile", "-Command", "1"], { stdio: "ignore", timeout: 20000 }); pwsh = "pwsh"; } catch (e) { /* 없음 */ }
test("도우미 글을 실제 PowerShell(pwsh)로 띄움: 컴파일 · PING → PONG · 모르는 명령 → ERR · 이 작업 환경(Windows 아님)에선 소리 조절 ERR", { skip: !pwsh && "pwsh 없음" }, async () => {
  const p = realSpawn(pwsh, ["-NoProfile", "-NonInteractive", "-EncodedCommand", D.encodePs(D.DUCK_PS)]);
  let buf = "";
  const lines = [];
  p.stdout.setEncoding("utf8");
  p.stdout.on("data", (x) => { buf += x; let i; while ((i = buf.indexOf("\n")) >= 0) { lines.push(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } });
  for (const c of ["PING", "UNDUCK 100", "HELLO", process.platform === "win32" ? "PING" : "DUCK 100 1,2"]) p.stdin.write(c + "\n");
  p.stdin.end();
  await new Promise((r) => p.on("exit", r));
  assert.deepStrictEqual(lines.slice(0, 3), ["PONG", "OK 0", "ERR unknown"]);
  if (process.platform !== "win32") assert.match(lines[3], /^ERR /);
});
