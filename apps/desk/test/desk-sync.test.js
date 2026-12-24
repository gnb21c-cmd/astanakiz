/* 두 PC 연결 (사장님 11/06) — desk-sync.js: 우편함(보고 클라우드 deskSync/pos · office)을 메모리로 흉내 내어 현장 POS · 사무실 PC 두 개를 돌림
   - 연결 코드: 16자리 · 틀린 코드 · 다른 문서 자리로 옮겨 붙이면 안 풀림 · 우편함에는 손님 이름 · 설정 글이 그대로 안 보임
   - 설정: 늦게 바꾼 쪽이 이김 · 처음 연결하면 사무실 PC 가 현장 설정을 받음 · 같은 때 다른 값은 현장 쪽 (끝없이 다시 보내지 않음)
   - 메모장: 양쪽에서 쓴 메모 · 전달 · 접수 · 지움이 합쳐짐
   - 명령: 사무실 → 현장 한 번만 · 결과가 사무실로 · 10분 넘게 늦은 명령은 안 함
   - 화면: 사무실 PC 가 열려 있을 때만 현장 화면을 올림 · 버전이 다르면 아무것도 반영하지 않음 */
const test = require("node:test");
const assert = require("node:assert");
const S = require("../src/desk-sync");

const BOARD = "demoBoardKey_0123456789";
/** 우편함 (메모리) — 읽기 · 쓰기 수를 셈 */
function mailbox() {
  const docs = {}, n = { get: 0, put: 0 };
  return {
    docs, n,
    io: { get: async (doc) => { n.get++; return { ok: true, json: docs[doc] ? docs[doc].json : null }; }, put: async (doc, json, at) => { n.put++; docs[doc] = { json, at }; return { ok: true, code: 200 }; } },
  };
}
/** PC 하나 (설정 · 메모장 · 처리한 명령) */
function pc(role, mb, clock, opts) {
  const o = Object.assign({ build: "2.20", code: "ABCD-EFGH-JKLM-NPQR", settings: {}, meta: {} }, opts || {});
  const st = { settings: Object.assign({}, o.settings), meta: Object.assign({}, o.meta), memo: { v: 2, admin: "관리자", staff: [], notes: [], msgs: [] }, mm: { su: 0, u: {}, gone: {} }, done: [], ev: [] };
  const local = {
    settings: () => st.settings, meta: () => st.meta,
    applySettings: (ch) => { for (const [k, [t, v]] of Object.entries(ch)) { st.settings[k] = v; st.meta[k] = t; } },
    memo: () => ({ memo: st.memo, mm: st.mm }), applyMemo: (m) => { st.memo = m.memo; st.mm = m.mm; },
    done: () => st.done, markDone: (id) => st.done.push(id),
  };
  const on = { settings: (ks) => st.ev.push(["settings", ks]), memo: () => st.ev.push(["memo"]), snap: (s) => st.ev.push(["snap", s]), cmd: (c) => st.ev.push(["cmd", c]), ack: (a) => st.ev.push(["ack", a]) };
  const sync = new S.DeskSync({ role, build: o.build, board: () => BOARD, code: () => o.code }, mb.io, local, on, clock);
  return {
    st, sync,
    /** 이 PC 에서 설정을 바꿈 (config:set 과 같게) */
    set(patch) { const prev = Object.assign({}, st.settings); Object.assign(st.settings, patch); st.meta = S.stampSettings(prev, st.settings, st.meta, clock.now()); sync.touch(); },
    /** 이 PC 에서 메모장을 저장 (memo:set 과 같게) */
    saveMemo(next) { st.mm = S.stampMemo(st.memo, next, st.mm, clock.now()); st.memo = next; sync.touch(); },
    evs: (k) => st.ev.filter((e) => e[0] === k),
  };
}
const mkClock = (t0) => { const c = { t: t0, now: () => c.t, go: (ms) => { c.t += ms; } }; return c; };
/** 두 PC 를 seconds 초 동안 1초마다 돌림 */
async function run(clock, pcs, seconds) { for (let i = 0; i < seconds; i++) { for (const p of pcs) await p.sync.tick(); clock.go(1000); } }

test("연결 코드: 16자리 · 헷갈리는 글자 없음 · 틀린 코드 · 다른 자리로 옮겨 붙이면 안 풀림", () => {
  const c = S.newCode();
  assert.match(c, /^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){3}$/);
  assert.strictEqual(S.normCode(c.toLowerCase().replace(/-/g, " ")), c.replace(/-/g, ""), "소문자 · 띄어쓰기도 받음");
  assert.strictEqual(S.normCode("ABCD-EFGH-JKLM-NPQ0"), "", "0 은 없는 글자");
  assert.strictEqual(S.normCode("ABCD-EFGH"), "", "짧음");
  const k = S.deriveKey(c, BOARD), box = S.seal(k, { name: "홍길동", t: "#* 입장권" }, "pos|2.20");
  assert.deepStrictEqual(S.unseal(k, box, "pos|2.20"), { name: "홍길동", t: "#* 입장권" });
  assert.ok(!Buffer.from(box, "base64").toString("utf8").includes("홍길동"), "우편함에는 글이 그대로 안 보임");
  assert.throws(() => S.unseal(k, box, "office|2.20"), "사무실 자리로 옮겨 붙이면 안 풀림");
  assert.throws(() => S.unseal(S.deriveKey(S.newCode(), BOARD), box, "pos|2.20"), "다른 연결 코드");
  assert.throws(() => S.unseal(S.deriveKey(c, BOARD + "x"), box, "pos|2.20"), "다른 보고 열쇠");
  const bad = Buffer.from(box, "base64"); bad[bad.length - 1] ^= 1;
  assert.throws(() => S.unseal(k, bad.toString("base64"), "pos|2.20"), "고친 글");
});

test("설정: 처음 연결하면 사무실 PC 가 현장 설정을 받음 → 사무실에서 바꾸면 현장으로 → 현장에서 바꾸면 사무실로 · 프린터 설정도 같이 (12/09) · 각 PC 설정(아마노 주소)은 안 감", async () => {
  // 사무실에서 바꿔도 현장에 바로 (사장님 11/27): 수량 관찰 기록 · 톡톡 자동 보내기 켜고 끄기도 함께 쓰는 설정
  assert.ok(["capWatch", "revTalkAuto"].every((k) => S.SHARED.includes(k)), "수량 관찰 기록 · 톡톡 자동 보내기");
  assert.ok(S.SHARED.includes("manualGuests"), "예약 없는 손님 등록 (2.43 — 사무실에서 등록해도 현장 POS 명단에)");
  assert.ok(["printer", "printCut", "printFeed", "printMode", "comPort", "comBaud", "drawerPin"].every((k) => S.SHARED.includes(k)), "프린터 설정 (12/09 — 사무실에서 고치면 현장 POS 프린터에)");
  assert.ok(!["amanoPwEnc", "amanoId", "amanoUrl", "sealKey", "surveyKeyEnc", "visitSalt", "syncCodeEnc"].some((k) => S.SHARED.includes(k)), "비밀값 · 아마노는 같이 쓰는 설정이 아님 (아마노 주소 · 아이디는 명령으로 현장 POS 가 저장)");
  const clock = mkClock(Date.UTC(2026, 10, 6, 1, 0, 0)), mb = mailbox();
  const pos = pc("pos", mb, clock, { settings: { peaks: [{ from: "2026-12-20", to: "2027-02-28" }], capAuto: { on: true, target: 40 }, comPort: "COM3", amanoUrl: "http://amano.example/login" }, meta: { peaks: 1, capAuto: 1, comPort: 1 } });
  const off = pc("office", mb, clock, { settings: { capAuto: { on: false, target: 42 } } }); // 사무실 PC 를 처음 깔았을 때 (기본값 · 바꾼 때 0)
  await run(clock, [pos, off], 20);
  assert.deepStrictEqual(off.st.settings.peaks, pos.st.settings.peaks, "성수기 기간");
  assert.deepStrictEqual(off.st.settings.capAuto, { on: true, target: 40 }, "현장 수량 자동조절 설정");
  assert.strictEqual(off.st.settings.comPort, "COM3", "프린터 포트 = 현장 POS 것 (12/09 — 사무실에서 보고 고치면 현장 POS 프린터에)");
  assert.strictEqual(off.st.settings.amanoUrl, undefined, "아마노 주소는 현장 POS 에만 (사무실은 현장 화면 거울로 보고 · 명령으로 고침)");
  // 사무실에서 수량 자동조절 목표를 바꿈 → 현장으로
  off.set({ capAuto: { on: true, target: 38 } });
  await run(clock, [pos, off], 20);
  assert.deepStrictEqual(pos.st.settings.capAuto, { on: true, target: 38 });
  assert.ok(pos.evs("settings").some((e) => e[1].includes("capAuto")), "현장 화면에 알림");
  // 현장에서 성수기 기간을 바꿈 → 사무실로
  pos.set({ peaks: [] });
  await run(clock, [pos, off], 20);
  assert.deepStrictEqual(off.st.settings.peaks, []);
  // 양쪽이 비슷한 때 같은 키를 바꾸면 늦은 쪽
  off.set({ capAuto: { on: false, target: 38 } }); clock.go(500); pos.set({ capAuto: { on: true, target: 41 } });
  await run(clock, [pos, off], 20);
  assert.deepStrictEqual(pos.st.settings.capAuto, { on: true, target: 41 });
  assert.deepStrictEqual(off.st.settings.capAuto, { on: true, target: 41 });
  // 다 맞춘 뒤에는 조용함 (사무실 1분마다 '열려 있음' · 현장은 사무실이 열려 있어 1분마다)
  const before = mb.n.put;
  await run(clock, [pos, off], 120);
  assert.ok(mb.n.put - before <= 6, `조용할 때 쓰기 ${mb.n.put - before}번 (2분)`);
});

test("설정: 바꾼 때가 같은데 값이 다르면 현장 POS 쪽 · 끝없이 주고받지 않음", async () => {
  const clock = mkClock(Date.UTC(2026, 10, 6, 1, 0, 0)), mb = mailbox();
  const pos = pc("pos", mb, clock, { settings: { liveOn: true }, meta: { liveOn: 5 } });
  const off = pc("office", mb, clock, { settings: { liveOn: false }, meta: { liveOn: 5 } });
  await run(clock, [pos, off], 30);
  assert.strictEqual(off.st.settings.liveOn, true);
  const before = mb.n.put;
  await run(clock, [pos, off], 30);
  assert.ok(mb.n.put - before <= 2, `맞춘 뒤 30초 쓰기 ${mb.n.put - before}번`);
});

test("메모장: 사무실에서 남긴 전달 → 현장 · 현장 근무자 접수 · 완료 → 사무실 · 양쪽에서 쓴 메모 · 지운 메모 · 근무자 목록", async () => {
  const clock = mkClock(Date.UTC(2026, 10, 6, 1, 0, 0)), mb = mailbox();
  const pos = pc("pos", mb, clock), off = pc("office", mb, clock);
  pos.saveMemo({ v: 2, admin: "관리자", staff: [{ id: "s1", name: "민지" }, { id: "s2", name: "서준" }], notes: [{ id: "n1", who: "s1", text: "열쇠 45번 고무줄", at: "2026-11-06 10:00", done: "" }], msgs: [] });
  await run(clock, [pos, off], 20);
  assert.deepStrictEqual(off.st.memo.staff.map((s) => s.name), ["민지", "서준"], "근무자 목록이 사무실로");
  // 사무실(관리자)이 전달을 남김
  off.saveMemo(Object.assign({}, off.st.memo, { msgs: [{ id: "m1", from: "admin", to: ["s1", "s2"], text: "오늘 16시 수량 13으로 올려 둠", at: "2026-11-06 10:05", st: {} }] }));
  // 같은 때 현장에서는 메모를 하나 더 씀
  pos.saveMemo(Object.assign({}, pos.st.memo, { notes: pos.st.memo.notes.concat([{ id: "n2", who: "s2", text: "휴지 주문", at: "2026-11-06 10:05", done: "" }]) }));
  await run(clock, [pos, off], 20);
  for (const p of [pos, off]) {
    assert.deepStrictEqual(p.st.memo.msgs.map((m) => m.text), ["오늘 16시 수량 13으로 올려 둠"]);
    assert.deepStrictEqual(p.st.memo.notes.map((n) => n.id), ["n1", "n2"]);
  }
  assert.deepStrictEqual(pos.st.memo, off.st.memo, "양쪽이 같음");
  // 현장 근무자 민지가 접수 · 완료
  const m = JSON.parse(JSON.stringify(pos.st.memo));
  m.msgs[0].st = { s1: { ack: "2026-11-06 10:10", done: "2026-11-06 10:30" } };
  pos.saveMemo(m);
  // 사무실에서는 메모 n1 을 지움
  off.saveMemo(Object.assign({}, off.st.memo, { notes: off.st.memo.notes.filter((n) => n.id !== "n1") }));
  await run(clock, [pos, off], 20);
  for (const p of [pos, off]) {
    assert.deepStrictEqual(p.st.memo.msgs[0].st, { s1: { ack: "2026-11-06 10:10", done: "2026-11-06 10:30" } }, "접수 · 완료가 사무실에도");
    assert.deepStrictEqual(p.st.memo.notes.map((n) => n.id), ["n2"], "지운 메모는 양쪽에서 빠짐");
  }
  const before = mb.n.put;
  await run(clock, [pos, off], 30);
  assert.ok(mb.n.put - before <= 2, `맞춘 뒤 조용함 (${mb.n.put - before})`);
});

test("메모장 합치기: 같은 분에 쓴 메모 차례가 양쪽 같음 · 근무자 목록 때가 같으면 현장 쪽", () => {
  const a = { v: 2, admin: "관리자", staff: [{ id: "s1", name: "가" }], notes: [{ id: "zz", who: "s1", text: "1", at: "2026-11-06 10:00", done: "" }], msgs: [] };
  const b = { v: 2, admin: "사장", staff: [{ id: "s1", name: "나" }], notes: [{ id: "aa", who: "s1", text: "2", at: "2026-11-06 10:00", done: "" }], msgs: [] };
  const am = { su: 3, u: { zz: 5 }, gone: {} }, bm = { su: 3, u: { aa: 5 }, gone: {} };
  const x = S.mergeMemo(a, am, b, bm, true), y = S.mergeMemo(b, bm, a, am, false);
  assert.deepStrictEqual(x.memo, y.memo);
  assert.deepStrictEqual(x.memo.notes.map((n) => n.id), ["aa", "zz"]);
  assert.strictEqual(x.memo.admin, "사장", "tieB = b 가 현장");
});

test("명령: 사무실 → 현장 한 번만 · 결과가 사무실로 · 화면은 사무실이 열려 있을 때만 · 10분 넘게 늦은 명령은 안 함", async () => {
  const clock = mkClock(Date.UTC(2026, 10, 6, 1, 0, 0)), mb = mailbox();
  const pos = pc("pos", mb, clock);
  pos.sync.setSnap({ day: "2026-11-06", keys: { used: 3 } });
  await run(clock, [pos], 30); // 사무실 PC 가 아직 안 켜짐
  const first = mb.docs.pos ? S.unseal(S.deriveKey("ABCD-EFGH-JKLM-NPQR", BOARD), JSON.parse(mb.docs.pos.json).box, "pos|2.20") : null;
  assert.ok(!first || first.snap == null, "사무실이 없으면 화면은 안 올림");
  const off = pc("office", mb, clock);
  await run(clock, [pos, off], 65); // 사무실이 꺼져 있으면 현장은 1분마다 읽음 (12/24 — 예전 15초)
  const snaps = off.evs("snap");
  assert.ok(snaps.length >= 1, "사무실이 켜지면 1분 안에 현장 화면이 옴");
  assert.deepStrictEqual(snaps[snaps.length - 1][1], { day: "2026-11-06", keys: { used: 3 } });
  pos.sync.setSnap({ day: "2026-11-06", keys: { used: 4 } });
  await run(clock, [pos, off], 10);
  assert.deepStrictEqual(off.evs("snap").pop()[1].keys.used, 4, "바뀐 화면도 10초 안에");
  // 명령
  const id = off.sync.cmd("capTry", { day: "2026-11-06", time: "16:00", n: 13 });
  await run(clock, [pos, off], 10);
  const got = pos.evs("cmd");
  assert.strictEqual(got.length, 1);
  assert.deepStrictEqual(got[0][1], { id, act: "capTry", args: { day: "2026-11-06", time: "16:00", n: 13 } });
  pos.sync.ack(id, true, "16:00 10→13");
  await run(clock, [pos, off], 30);
  assert.strictEqual(pos.evs("cmd").length, 1, "같은 명령은 한 번만");
  assert.deepStrictEqual(off.evs("ack").map((e) => [e[1].id, e[1].ok, e[1].msg]), [[id, true, "16:00 10→13"]]);
  assert.strictEqual(off.sync.status().waiting, 0);
  // 사무실을 끄면 2분 30초 뒤 현장은 화면을 안 올림
  const quiet = mb.n.put;
  await run(clock, [pos], 400);
  assert.ok(!pos.sync.peerActive(), "사무실 꺼짐");
  assert.ok(mb.n.put - quiet <= 4, `사무실이 꺼진 뒤 현장 쓰기 ${mb.n.put - quiet}번`);
  // 늦은 명령: 사무실이 우편함에 넣었는데 현장 POS 가 11분 뒤에야 읽음 (꺼져 있었음)
  const old = off.sync.cmd("capNow", {});
  await off.sync.put();
  clock.go(11 * 60 * 1000);
  await run(clock, [pos], 20);
  assert.strictEqual(pos.evs("cmd").length, 1, "늦은 명령은 안 함");
  assert.ok(pos.sync.acks.some((a) => a.id === old && !a.ok), "늦어서 안 했다고 답함");
  // 사무실 쪽: 10분 동안 답이 없던 명령은 '답이 없어요'로 끝냄
  await run(clock, [off], 10);
  assert.ok(off.evs("ack").some((e) => e[1].id === old && !e[1].ok), "사무실에도 결과");
  assert.strictEqual(off.sync.status().waiting, 0);
});

test("사무실 명령 (사장님 12/05 — 지난 예약 이용완료 처리): 기한 2분 · 기다리는 동안 사무실은 1.5초마다 읽고 현장은 결과를 1초 안에 → 8초 안에 왕복 · 2분 넘게 늦게 닿으면 안 함 · 현장이 꺼져 있으면 2분 30초 뒤 '답이 없어요'", async () => {
  const clock = mkClock(Date.UTC(2026, 11, 5, 4, 0, 0)), mb = mailbox();
  const pos = pc("pos", mb, clock), off = pc("office", mb, clock);
  await run(clock, [pos, off], 20);
  assert.ok(pos.sync.peerActive() && off.sync.peerActive(), "이어짐");
  // 0.25초씩 돌려 결과가 사무실에 오는 때 (현장 화면이 곧바로 처리하고 답함)
  const t0 = clock.now();
  const id = off.sync.cmd("done", { day: "2026-12-05", no: "7300001" }, 120000);
  let tAck = 0;
  for (let i = 0; i < 80 && !tAck; i++) {
    for (const p of [pos, off]) await p.sync.tick();
    if (pos.evs("cmd").some((e) => e[1].id === id) && !pos.sync.acks.some((a) => a.id === id)) pos.sync.ack(id, true, "지난손님님 10:00 예약 1장 이용완료 (열쇠 없이)");
    if (off.evs("ack").some((e) => e[1].id === id)) tAck = clock.now();
    clock.go(250);
  }
  assert.ok(tAck && tAck - t0 <= 8000, `왕복 ${(tAck - t0) / 1000}초`);
  assert.deepStrictEqual(pos.evs("cmd").map((e) => e[1].args), [{ day: "2026-12-05", no: "7300001" }], "한 번만");
  assert.deepStrictEqual(off.evs("ack").map((e) => [e[1].act, e[1].ok, e[1].msg]), [["done", true, "지난손님님 10:00 예약 1장 이용완료 (열쇠 없이)"]]);
  assert.strictEqual(off.sync.pullGap(), S.T.activePull, "기다리는 명령이 없으면 다시 4초");
  // 늦게 닿은 명령: 사무실이 우편함에 넣었는데 현장 POS 가 3분 뒤에야 읽음 → 하지 않고 까닭을 답함 (사무실에는 그 답이 감)
  const late = off.sync.cmd("done", { day: "2026-12-05", no: "7300003" }, 120000);
  assert.strictEqual(off.sync.pullGap(), S.T.cmdPull, "기다리는 동안 1.5초마다 읽음");
  await off.sync.put();
  clock.go(3 * 60 * 1000);
  await run(clock, [pos], 5);
  assert.strictEqual(pos.evs("cmd").length, 1, "늦은 명령은 화면으로 안 감");
  assert.match(pos.sync.acks.find((a) => a.id === late).msg, /2분 넘게 늦게 닿아 하지 않았어요/);
  await run(clock, [pos, off], 10);
  assert.match(off.evs("ack").find((e) => e[1].id === late)[1].msg, /2분 넘게 늦게 닿아/);
  // 현장 POS 가 꺼짐 (현장 문서가 그대로) → 2분 30초 뒤 '답이 없어요' (예전엔 현장 문서가 바뀌어야만 끝냄)
  await run(clock, [pos, off], 10);
  const lost = off.sync.cmd("done", { day: "2026-12-05", no: "7300004" }, 120000);
  await run(clock, [off], 140);
  assert.ok(!off.evs("ack").some((e) => e[1].id === lost), "2분 20초엔 아직 기다림");
  await run(clock, [off], 15);
  const g = off.evs("ack").find((e) => e[1].id === lost);
  assert.ok(g, "2분 30초 뒤 끝냄");
  assert.deepStrictEqual([g[1].act, g[1].ok], ["done", false]);
  assert.match(g[1].msg, /현장 POS 가 2분 동안 답이 없어요/);
  assert.strictEqual(off.sync.status().waiting, 0);
});

test("버전이 다르면: 설정 · 메모 · 명령 · 화면 모두 반영 안 함 · 양쪽에 '버전이 달라요' / 연결 코드가 다르면 '연결 코드가 서로 달라요'", async () => {
  const clock = mkClock(Date.UTC(2026, 10, 6, 1, 0, 0)), mb = mailbox();
  const pos = pc("pos", mb, clock, { build: "2.20", settings: { liveOn: false }, meta: { liveOn: 9 } });
  const off = pc("office", mb, clock, { build: "2.19", settings: { liveOn: true }, meta: { liveOn: 1 } });
  off.sync.cmd("capNow", {});
  await run(clock, [pos, off], 30);
  assert.strictEqual(off.st.settings.liveOn, true, "설정 안 받음");
  assert.strictEqual(pos.evs("cmd").length, 0, "명령 안 함");
  assert.match(pos.sync.status().why, /버전이 달라요 — 사무실 PC ver\.2\.19 · 이 PC ver\.2\.20/);
  assert.match(off.sync.status().why, /버전이 달라요 — 현장 POS ver\.2\.20 · 이 PC ver\.2\.19/);
  assert.strictEqual(off.sync.status().same, false);
  // 같은 버전 · 다른 연결 코드
  const mb2 = mailbox();
  const p2 = pc("pos", mb2, clock), o2 = pc("office", mb2, clock, { code: "ZZZZ-ZZZZ-ZZZZ-ZZZZ" });
  await run(clock, [p2, o2], 30);
  assert.match(o2.sync.status().why, /연결 코드가 서로 달라요/);
  assert.match(p2.sync.status().why, /연결 코드가 서로 달라요/);
});

test("우편함 오류 (규칙 없음 403 · 인터넷): 상태에 이유 · 다시 되면 이어짐", async () => {
  const clock = mkClock(Date.UTC(2026, 10, 6, 1, 0, 0)), mb = mailbox();
  let down = true;
  const io = { get: async (d) => (down ? { ok: false, code: 403, why: "열쇠나 모양이 틀림 (403) — 보고 시스템 규칙에 deskSync 가 있는지" } : mb.io.get(d)), put: async (d, j, a) => (down ? { ok: false, code: 403, why: "403" } : mb.io.put(d, j, a)) };
  const pos = pc("pos", { io }, clock, { settings: { liveOn: false }, meta: { liveOn: 3 } }), off = pc("office", { io }, clock);
  await run(clock, [pos, off], 20);
  assert.strictEqual(off.sync.status().ok, false);
  assert.match(off.sync.status().getWhy, /deskSync/);
  down = false;
  await run(clock, [pos, off], 40);
  assert.strictEqual(off.sync.status().ok, true);
  assert.strictEqual(off.st.settings.liveOn, false, "다시 되면 밀린 설정이 감");
});

test("재방문 장부 (사장님 11/19): 현장 → 사무실 — 사무실이 열려 있고 지문이 다를 때만 실음 · 받으면 다시 안 실음 · 장부가 바뀌면 다시 · 사무실이 꺼져 있으면 안 실음 · 너무 길면 지난 이벤트부터 덜어냄", async () => {
  const clock = mkClock(Date.parse("2026-11-19T10:00:00+09:00")), mb = mailbox();
  const pos = pc("pos", mb, clock), off = pc("office", mb, clock);
  const line = (k, n, day) => JSON.stringify({ k, n, no: `${k}-${n}`, name: "가손님", phone: k, day, st: "안내" }) + "\n";
  let L = { h: "h1", cur: "2026-10-26", events: { "2026-10-26": line("01011110001", 3, "2026-11-01") } };
  pos.sync.local.ledger = () => L;
  const got = []; let have = "";
  off.sync.local.ledgerHave = () => have;
  off.sync.local.applyLedger = (x) => { got.push(x); have = x.h; };
  const posDoc = () => { const env = JSON.parse(mb.docs.pos.json); return S.unseal(S.deriveKey("ABCD-EFGH-JKLM-NPQR", BOARD), env.box, `pos|${env.build}`); };
  await run(clock, [pos, off], 20);
  assert.deepStrictEqual(got.map((x) => [x.h, x.cur, Object.keys(x.events), x.cut]), [["h1", "2026-10-26", ["2026-10-26"], false]], "사무실이 받음");
  assert.match(got[0].events["2026-10-26"], /01011110001/);
  await run(clock, [pos, off], 90);
  assert.strictEqual(got.length, 1, "받은 뒤엔 다시 안 실음");
  assert.strictEqual(posDoc().lh, "h1");
  assert.strictEqual(posDoc().led, undefined, "현장 문서에 장부 없음 (지문만)");
  // 장부가 바뀜 (현장에서 한 줄 더) → 1분 안에 다시
  L = { h: "h2", cur: "2026-10-26", events: { "2026-10-26": L.events["2026-10-26"] + line("01022220002", 1, "2026-11-19") } };
  await run(clock, [pos, off], 70);
  assert.deepStrictEqual(got.map((x) => x.h), ["h1", "h2"]);
  // 사무실이 꺼짐 (3분 넘게 소식 없음) → 장부가 바뀌어도 안 실음
  await run(clock, [pos], 200);
  L = { h: "h3", cur: "2026-10-26", events: { "2026-10-26": L.events["2026-10-26"] + line("01033330003", 1, "2026-11-19") } };
  await run(clock, [pos], 120);
  assert.strictEqual(posDoc().led, undefined, "사무실이 꺼져 있으면 실지 않음");
  // 사무실을 다시 켜면 받음
  await run(clock, [pos, off], 90);
  assert.deepStrictEqual(got.map((x) => x.h), ["h1", "h2", "h3"]);
  // 너무 김 (압축이 안 되는 지난 이벤트 장부 약 93만 자 → 잠근 문서가 한도를 넘음) → 지난 이벤트를 빼고 지금 이벤트만
  const big = require("crypto").randomBytes(700000).toString("base64");
  L = { h: "h4", cur: "2026-10-26", events: { "2026-09-01": big, "2026-10-26": L.events["2026-10-26"] } };
  await run(clock, [pos, off], 90);
  const last = got[got.length - 1];
  assert.deepStrictEqual([last.h, Object.keys(last.events), last.cut], ["h4", ["2026-10-26"], true], "지난 이벤트를 덜어냄");
  assert.ok(mb.docs.pos.json.length < S.MAX_DOC, "문서 길이 한도 안");
  assert.match(pos.sync.status().ledger, /오래된 것은 빼고/);
  // 덜어내는 차례: 지난 이벤트 → 지금 이벤트의 오래된 줄부터 반씩
  assert.deepStrictEqual(S.trimLedger({ a: "1\n", b: "x\ny\nz\nw\n" }, "b", 0), { b: "x\ny\nz\nw\n" });
  assert.deepStrictEqual(S.trimLedger({ b: "x\ny\nz\nw\n" }, "b", 1), { b: "z\nw\n" });
  assert.strictEqual(S.trimLedger({ b: "x\n" }, "b", 2), null);
});

test("재방문 장부: 버전이 다르면 싣지 않음 (사무실이 못 풂)", async () => {
  const clock = mkClock(Date.parse("2026-11-19T10:00:00+09:00")), mb = mailbox();
  const pos = pc("pos", mb, clock), off = pc("office", mb, clock, { build: "2.19" });
  pos.sync.local.ledger = () => ({ h: "h1", cur: "2026-10-26", events: { "2026-10-26": "{}\n" } });
  const got = [];
  off.sync.local.ledgerHave = () => "";
  off.sync.local.applyLedger = (x) => got.push(x);
  await run(clock, [pos, off], 30);
  const env = JSON.parse(mb.docs.pos.json);
  const p = S.unseal(S.deriveKey("ABCD-EFGH-JKLM-NPQR", BOARD), env.box, `pos|${env.build}`);
  assert.strictEqual(p.led, undefined);
  assert.deepStrictEqual(got, []);
});

test("고객 데이터베이스 (사장님 11/27 — 사무실에서도 손님에게 연락): 현장 → 사무실 — 장부와 같게 사무실이 열려 있고 지문이 다를 때만 · 받으면 다시 안 실음 · 바뀌면 다시 · 너무 길면 오래전에 온 손님부터 덜어냄 · 우편함엔 잠겨서", async () => {
  const clock = mkClock(Date.parse("2026-11-27T10:00:00+09:00")), mb = mailbox();
  const pos = pc("pos", mb, clock), off = pc("office", mb, clock);
  const cust = (nm, p4, ph, day) => ({ nm, p4, ph, em: "", v: [[day, "n" + p4, 1]] });
  let C = { h: "c1", c: { c1: cust("은*인", "1252", "01056781252", "2026-11-26") } };
  pos.sync.local.cdb = () => C;
  const got = []; let have = "";
  off.sync.local.cdbHave = () => have;
  off.sync.local.applyCdb = (x) => { got.push(x); have = x.h; };
  const posDoc = () => { const env = JSON.parse(mb.docs.pos.json); return S.unseal(S.deriveKey("ABCD-EFGH-JKLM-NPQR", BOARD), env.box, `pos|${env.build}`); };
  await run(clock, [pos, off], 20);
  assert.deepStrictEqual(got.map((x) => [x.h, Object.keys(x.c), x.cut]), [["c1", ["c1"], false]], "사무실이 받음");
  assert.strictEqual(got[0].c.c1.ph, "01056781252");
  assert.ok(!mb.docs.pos.json.includes("01056781252") && !mb.docs.pos.json.includes("은*인"), "우편함 글에는 번호 · 이름이 그대로 안 보임 (연결 코드로 잠김)");
  await run(clock, [pos, off], 90);
  assert.strictEqual(got.length, 1, "받은 뒤엔 다시 안 실음");
  assert.deepStrictEqual([posDoc().ch, posDoc().cdb], ["c1", undefined], "현장 문서에 지문만");
  // 현장에서 손님이 늘어남 → 1분 안에 다시
  C = { h: "c2", c: Object.assign({}, C.c, { c2: cust("김*수", "2468", "01024681252", "2026-11-27") }) };
  await run(clock, [pos, off], 70);
  assert.deepStrictEqual(got.map((x) => x.h), ["c1", "c2"]);
  // 사무실이 꺼져 있으면 안 실음 → 켜면 받음
  await run(clock, [pos], 200);
  C = { h: "c3", c: Object.assign({}, C.c, { c3: cust("도*희", "4321", "", "2026-11-27") }) };
  await run(clock, [pos], 120);
  assert.strictEqual(posDoc().cdb, undefined, "사무실이 꺼져 있으면 실지 않음");
  await run(clock, [pos, off], 90);
  assert.deepStrictEqual(got.map((x) => x.h), ["c1", "c2", "c3"]);
  // 너무 김 (압축이 안 되는 손님 기록 약 93만 자) → 오래전에 온 손님부터 덜어냄
  const big = {};
  for (let i = 0; i < 300; i++) big["b" + i] = { nm: require("crypto").randomBytes(2300).toString("base64"), p4: "0000", ph: "", em: "", v: [[`2026-0${1 + (i % 9)}-01`, "x" + i, 1]] };
  C = { h: "c4", c: Object.assign({}, big, C.c) };
  await run(clock, [pos, off], 90);
  const last = got[got.length - 1];
  assert.strictEqual(last.h, "c4");
  assert.ok(last.cut, "덜어냄");
  assert.ok(["c1", "c2", "c3"].every((id) => last.c[id]), "최근에 온 손님은 남음");
  assert.ok(Object.keys(last.c).length < 303);
  assert.ok(mb.docs.pos.json.length < S.MAX_DOC, "문서 길이 한도 안");
  assert.match(pos.sync.status().cdb, /오래전에 온 손님은 빼고/);
  assert.deepStrictEqual(Object.keys(S.trimCdb({ a: cust("a", "1", "", "2026-01-01"), b: cust("b", "2", "", "2026-03-01"), c: cust("c", "3", "", "2026-02-01"), d: cust("d", "4", "", "2026-04-01") })).sort(), ["b", "d"]);
  assert.strictEqual(S.trimCdb({ a: cust("a", "1", "", "2026-01-01") }), null);
});

test("고객 데이터베이스: 버전이 다르면 싣지 않음 · 사무실은 현장으로 안 보냄", async () => {
  const clock = mkClock(Date.parse("2026-11-27T10:00:00+09:00")), mb = mailbox();
  const pos = pc("pos", mb, clock), off = pc("office", mb, clock, { build: "2.19" });
  pos.sync.local.cdb = () => ({ h: "c1", c: { c1: { nm: "은*인", p4: "1252", ph: "01056781252", em: "", v: [] } } });
  const got = [];
  off.sync.local.cdbHave = () => "";
  off.sync.local.applyCdb = (x) => got.push(x);
  off.sync.local.cdb = () => ({ h: "x", c: { z: {} } }); // 사무실에 있어도 안 실음
  await run(clock, [pos, off], 30);
  const env = JSON.parse(mb.docs.pos.json);
  assert.strictEqual(S.unseal(S.deriveKey("ABCD-EFGH-JKLM-NPQR", BOARD), env.box, `pos|${env.build}`).cdb, undefined);
  const envO = JSON.parse(mb.docs.office.json);
  assert.strictEqual(S.unseal(S.deriveKey("ABCD-EFGH-JKLM-NPQR", BOARD), envO.box, `office|${envO.build}`).cdb, undefined);
  assert.deepStrictEqual(got, []);
});

/* 읽기 줄이기 (사장님 2026-12-24 — 보고 클라우드 하루 무료 읽기 5만 번이 차 보고 앱 b 가 멈춤)
   예전: 사무실이 켜져 있으면 두 PC 모두 4초마다 (둘이 합쳐 시간당 1,800번 · 밤새 켜 두면 하루 4만 3천 번)
   이제: 사무실에서 사람이 보는 중일 때만 4초 · 가만히 사무실 30초 · 현장 15초 · 창 내림 2분 · 사무실 꺼짐 현장 1분 · 새벽(0 ~ 8시) 더 길게 */
const kst = (s) => Date.parse(`${s}+09:00`);
test("읽기 줄이기 (12/24): 사무실에서 보는 중일 때만 4초 · 가만히 30초 / 15초 · 창 내림 2분 · 사무실 꺼짐 1분 · 새벽 5분 · 만지면 바로 · 명령은 그대로", async () => {
  const clock = mkClock(kst("2026-12-24T10:00:00")), mb = mailbox();
  const pos = pc("pos", mb, clock);
  pos.sync.setSnap({ day: "2026-12-24", keys: { used: 1 } });
  // 켠 뒤 2분 동안은 15초 (두 PC 를 같이 켠 아침) → 사무실이 꺼져 있으면 현장 1분마다
  assert.strictEqual(pos.sync.pullGap(), S.T.idlePull);
  await run(clock, [pos], 125);
  assert.strictEqual(pos.sync.pullGap(), S.T.alonePull);
  let g0 = mb.n.get;
  await run(clock, [pos], 600);
  assert.ok(mb.n.get - g0 <= 11, `사무실이 꺼져 있을 때 10분 읽기 ${mb.n.get - g0}번 (예전 40번)`);
  // 사무실을 켬 (켜자마자는 보는 중) → 1분 안에 이어지고 둘 다 4초
  const off = pc("office", mb, clock);
  await run(clock, [pos, off], 65);
  assert.ok(pos.sync.peerActive() && off.sync.peerActive(), "이어짐");
  assert.strictEqual(off.sync.pullGap(), S.T.activePull);
  assert.strictEqual(pos.sync.pullGap(), S.T.activePull, "사무실에서 보는 중 → 현장도 4초");
  assert.strictEqual(pos.sync.status().watch, true);
  // 사무실에서 아무도 안 만짐 → 사무실 30초 · 현장은 4초 안에 알고 15초
  off.sync.view({ watch: false, hidden: false });
  await run(clock, [pos, off], 10);
  assert.strictEqual(off.sync.pullGap(), S.T.officeIdlePull);
  assert.strictEqual(pos.sync.pullGap(), S.T.idlePull, "현장도 알게 됨");
  assert.strictEqual(off.sync.status().gap, 30000);
  g0 = mb.n.get;
  let p0 = mb.n.put;
  for (let i = 0; i < 600; i++) { pos.sync.setSnap({ day: "2026-12-24", keys: { used: 1 }, sec: i }); await run(clock, [pos, off], 1); } // 현장 화면이 1초마다 바뀌어도
  const gets = mb.n.get - g0, puts = mb.n.put - p0;
  assert.ok(gets <= 62, `가만히 10분 읽기 ${gets}번 (예전 300번)`);
  assert.ok(puts <= 22, `가만히 10분 쓰기 ${puts}번 — 현장 화면은 1분 소식과 같이 (예전 200번)`);
  const lastSec = off.evs("snap").pop()[1].sec;
  assert.ok(lastSec >= 600 - 100, `사무실 화면은 1분 반 안의 것 (${600 - lastSec}초 전)`);
  // 사람이 다시 만짐 → 사무실은 바로 읽고 · 현장은 15초 안에 알고 화면을 3초 간격으로
  const gBefore = mb.n.get;
  off.sync.view({ watch: true, hidden: false });
  await run(clock, [off], 1);
  assert.strictEqual(mb.n.get - gBefore, 1, "만지자마자 한 번 읽음");
  await run(clock, [pos, off], 16);
  assert.strictEqual(pos.sync.pullGap(), S.T.activePull, "현장도 15초 안에 4초로");
  pos.sync.setSnap({ day: "2026-12-24", keys: { used: 9 } });
  await run(clock, [pos, off], 8);
  assert.strictEqual(off.evs("snap").pop()[1].keys.used, 9, "보는 중이면 바뀐 화면이 8초 안에");
  // 가만히 있을 때 보낸 명령도 그대로 닿음 (사무실 1.5초 · 현장 15초 → 20초 안에 왕복)
  off.sync.view({ watch: false, hidden: false });
  await run(clock, [pos, off], 10);
  const id = off.sync.cmd("capNow", {});
  assert.strictEqual(off.sync.pullGap(), S.T.cmdPull);
  let t = 0;
  for (let i = 0; i < 40 && !off.evs("ack").some((e) => e[1].id === id); i++) {
    await run(clock, [pos, off], 1); t++;
    if (pos.evs("cmd").some((e) => e[1].id === id) && !pos.sync.acks.some((a) => a.id === id)) pos.sync.ack(id, true, "지금 한 번 조절");
  }
  assert.ok(off.evs("ack").some((e) => e[1].id === id), `명령 왕복 ${t}초`);
  assert.ok(t <= 20, `명령 왕복 ${t}초`);
  // 사무실 창을 내림 → 2분
  off.sync.view({ watch: false, hidden: true });
  assert.strictEqual(off.sync.pullGap(), S.T.hiddenPull);
  // 새벽 2시: 아무도 안 보면 사무실 5분 · 현장 1분 · 사무실이 꺼져 있으면 현장 5분 · 보는 중이면 그대로 4초
  clock.t = kst("2026-12-25T02:00:00");
  off.sync.view({ watch: false, hidden: false });
  await run(clock, [pos, off], 310); // 오래 멈췄다 깨면 현장은 다음 읽기(새벽 5분) 때 사무실이 켜진 줄 앎
  assert.strictEqual(off.sync.pullGap(), S.T.nightPull);
  assert.strictEqual(pos.sync.pullGap(), S.T.nightOpenPull);
  off.sync.view({ watch: true, hidden: false });
  assert.strictEqual(off.sync.pullGap(), S.T.activePull, "새벽에도 사람이 보면 4초");
  clock.go(10 * 60 * 1000);
  assert.ok(!pos.sync.peerActive());
  assert.strictEqual(pos.sync.pullGap(), S.T.nightPull);
  assert.ok(S.quietAt(kst("2026-12-25T07:59:00")) && !S.quietAt(kst("2026-12-25T08:00:00")) && !S.quietAt(kst("2026-12-24T23:59:00")), "새벽 = 0 ~ 8시");
});

test("읽기 줄이기 (12/24): 사무실 데스크를 밤새 켜 둔 하루 (사람이 보는 때 2시간) — 읽기 1만 번 안 (예전 4만 3천) · 쓰기도 한도 안", async () => {
  const clock = mkClock(kst("2026-12-24T00:00:00")), mb = mailbox();
  const pos = pc("pos", mb, clock), off = pc("office", mb, clock);
  const watchAt = (h) => (h >= 10 && h < 11) || (h >= 15 && h < 16);
  for (let s = 0; s < 24 * 3600; s++) {
    const h = Math.floor(s / 3600);
    off.sync.view({ watch: watchAt(h), hidden: false });
    if (s % 20 === 0 && h >= 10 && h < 22) pos.sync.setSnap({ day: "2026-12-24", keys: { used: s % 45 }, at: s }); // 영업 중 현장 화면이 20초마다 바뀜
    await pos.sync.tick(); await off.sync.tick();
    clock.go(1000);
  }
  assert.ok(mb.n.get < 10000, `하루 읽기 ${mb.n.get}번`);
  assert.ok(mb.n.put < 6000, `하루 쓰기 ${mb.n.put}번`);
});

test("쓰기 줄이기 (12/24 — 쓰기마다 보고 클라우드 규칙이 settings/main 을 한 번 읽음): 아무도 안 보면 현장 쓰기는 1분에 한 번까지 · 사무실이 보기 시작하거나 다시 켜지면 바로 화면", async () => {
  const clock = mkClock(kst("2026-12-24T11:00:00")), mb = mailbox();
  const pos = pc("pos", mb, clock), off = pc("office", mb, clock);
  pos.sync.setSnap({ day: "2026-12-24", keys: { used: 2 } });
  await run(clock, [pos, off], 30);
  assert.ok(off.evs("snap").length >= 1, "처음엔 바로");
  off.sync.view({ watch: false, hidden: false });
  await run(clock, [pos, off], 30);
  // 화면이 그대로면 현장 쓰기는 1분 소식뿐 (사무실 소식마다 다시 쓰지 않음)
  const putsOf = (role) => { let n = 0; const orig = mb.io.put; mb.io.put = async (doc, json, at) => { if (doc === role) n++; return orig(doc, json, at); }; return { n: () => n, done: () => { mb.io.put = orig; } }; };
  const c = putsOf("pos");
  await run(clock, [pos, off], 600);
  c.done();
  assert.ok(c.n() <= 11, `화면이 그대로일 때 현장 10분 쓰기 ${c.n()}번 (1분 소식만)`);
  // 사람이 보기 시작 → 현장이 알자마자 화면을 다시 씀
  off.sync.view({ watch: true, hidden: false });
  const before = off.evs("snap").length;
  await run(clock, [pos, off], 20);
  assert.ok(off.evs("snap").length > before, "보기 시작하면 20초 안에 화면이 옴");
  // 사무실을 다시 켬 (번호가 1부터) → 현장이 바로 화면을 다시 씀
  const off2 = pc("office", mb, clock);
  await run(clock, [pos, off2], 20);
  assert.ok(off2.evs("snap").length >= 1, "다시 켠 사무실에도 20초 안에 화면");
});
