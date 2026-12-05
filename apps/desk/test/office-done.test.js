/* 사무실 PC — 지난 예약 [이용완료 처리] (사장님 12/05 — "지난 시간 예약을 사무실 PC에서 사용완료 처리 할 수 있는 버튼을 사무실 PC에만")
   2.49 의 사무실 입장 · 반납은 사장님 12/05 "바로 이용완료 처리 하면 되니까 · 사무실 PC에서 열쇠 지급 기능 종료기능은 없어도 돼"로 뺌
   사무실은 현장 POS 화면을 받아 보여 주기만 하고 예약 기록은 현장 POS 에 있음 → 사무실 카드 단추 → 현장 POS 에 명령 → 현장 POS 가 열쇠 없이 이용완료 → 바뀐 화면 · 결과가 사무실로
   여기서는 설치한 앱 두 대처럼: A = 현장 POS · B = 사무실 PC (window.desk 흉내 — 우편함 대신 시험이 화면 · 명령 · 결과를 날라 줌)
   우편함 · 잠금 · 기한은 desk-sync.test.js */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  ({ chromium } = require("/opt/node-tools/node_modules/playwright"));
}
const DESK = "file://" + path.join(__dirname, "..", "..", "..", "prototype", "desk.html");
const launch = () => chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const DAY = "2026-12-05";
const P = "주간 1시간 50분 입장권";
const nb = (no, time, name, phone, qty = 1) => ({ no, time, name, phone, qty, status: "확정", doneCount: 1, product: P, qtyText: `4인 입장권 ${qty}`, pay: "결제완료" });
// 지어낸 손님 (실제 손님 아님) — 지금 13:50: 10:00 · 11:00 은 이용 시간(1시간 50분)이 끝남 · 12:30 은 14:20 까지 · 14:00 은 아직
const L = [nb("7400001", "10:00", "지난손님", "010-7777-0000", 2), nb("7400002", "11:00", "늦은확인", "***-****-1252"), nb("7400003", "12:30", "아직이용", "010-3333-9999"), nb("7400004", "14:00", "오는손님", "010-4444-1212")];
const SLOTS = [["10:00", 2], ["11:00", 1], ["12:30", 1], ["14:00", 1]].map(([time, conf]) => ({ time, product: P, cap: 17, conf, done: 0 }));

async function app(ctx, role) {
  const page = await ctx.newPage({ viewport: { width: 1024, height: 768 } });
  await page.clock.install({ time: new Date(`${DAY}T13:50:00`) });
  await page.addInitScript(([role, day, L, slots]) => {
    const subs = {};
    window.__out = { snaps: [], cmds: [], acks: [], completes: [] };
    window.desk = {
      naver: { load: async (d) => ({ ok: true, day: d, mask: "가림", slots: d === day ? slots : [], bookings: d === day ? L : [] }), complete: async (b) => { window.__out.completes.push(b.no); return { ok: true, doneCount: 3 }; } },
      state: { load: () => null, save: () => {} },
      config: { get: async () => ({ build: "2.50" }), set: async () => ({ ok: true }) },
      sync: {
        role: () => role, get: async () => ({ role, runRole: role, build: "2.50", hasKey: true, status: null }), set: async () => ({ ok: true }), relaunch: () => {},
        snap: (s) => window.__out.snaps.push(JSON.stringify(s)),
        cmd: async (act, args) => { const id = "c0ffee" + String(window.__out.cmds.length).padStart(6, "0"); window.__out.cmds.push({ id, act, args }); return { ok: true, id }; },
        ack: (id, ok, msg) => window.__out.acks.push({ id, ok, msg }),
        on: (ch, fn) => { subs[ch] = fn; },
      },
    };
    window.__syncSubs = subs;
  }, [role, DAY, L, SLOTS]);
  page.errs = [];
  page.dialogs = [];
  page.dialogAnswer = true; // 확인 창: true = [확인] · false = [취소]
  page.on("pageerror", (e) => page.errs.push(e.message));
  page.on("dialog", (d) => { page.dialogs.push(d.message()); return page.dialogAnswer ? d.accept() : d.dismiss(); });
  await page.goto(DESK);
  await page.waitForFunction(() => !!window.__deskTest);
  // 지나간 알림까지 (네이버 이용완료 알림이 금방 덮음)
  await page.evaluate(() => { const t = document.getElementById("toast"); window.__toasts = []; new MutationObserver(() => window.__toasts.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
  return page;
}
const live = (page, active = true) => page.evaluate((a) => window.__syncSubs.status({ ready: true, same: true, why: "", getWhy: "", putWhy: "", peer: { build: "2.50", at: "2026-12-05 13:50:00", seen: Date.now(), active: a }, lastGet: 1, lastPut: 1 }), active);
const card = (page, name) => page.locator(`.res:has-text("${name}")`);
const bk = (page, no) => page.evaluate((no) => { const b = (window.__deskTest.sync.snap().b || []).find((x) => x.no === no); return b ? { status: b.status, keys: b.keys, doneOnly: !!b.doneOnly, entered: b.enteredAt, out: b.outAt, visitNo: b.visitNo } : null; }, no);

test("사무실 PC 지난 예약 [이용완료 처리] (12/05): 이용 시간이 끝난 미입장 카드에만 · 현장 POS 가 열쇠 없이 이용완료 · 네이버 이용완료 · 결과 · 아직 이용 시간 · 이미 완료 · [취소] · 현장 소식 없음 · 사무실 입장 · 반납은 막힘", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext();
    const A = await app(ctx, "pos");
    await A.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 30000 });
    const B = await app(ctx, "office");
    assert.strictEqual(await B.evaluate(() => window.__deskTest.sync.office()), true);
    await live(A); await live(B);
    const pumpSnap = async () => {
      await A.waitForFunction(() => window.__out.snaps.length > 0);
      const s = await A.evaluate(() => window.__out.snaps[window.__out.snaps.length - 1]);
      await B.evaluate((s) => window.__syncSubs.snap({ snap: JSON.parse(s), at: "2026-12-05 13:50:30" }), s);
    };
    /** 사무실 → 현장: 보낸 명령 (n 번째) → 현장 결과 → 현장 화면 · 결과를 사무실로 */
    const pump = async (n) => {
      await B.waitForFunction((n) => window.__out.cmds.length > n, n);
      const c = await B.evaluate((n) => window.__out.cmds[n], n);
      const snaps0 = await A.evaluate(() => window.__out.snaps.length);
      await A.evaluate((c) => window.__syncSubs.cmd(c), c);
      await A.waitForFunction((id) => window.__out.acks.some((a) => a.id === id), c.id);
      const a = await A.evaluate((id) => window.__out.acks.find((x) => x.id === id), c.id);
      assert.ok((await A.evaluate(() => window.__out.snaps.length)) > snaps0, "결과보다 바뀐 화면을 먼저 보냄");
      await pumpSnap();
      await B.evaluate((a) => window.__syncSubs.ack({ id: a.id, act: "done", ok: a.ok, msg: a.msg }), a);
      return { c, a };
    };
    await pumpSnap();

    // ① 단추는 사무실 PC 의 '이용 시간이 끝난' 미입장 카드에만 (10:00 · 11:00) — 12:30(14:20 까지) · 14:00 · 현장 POS 카드엔 없음
    for (const [s, name, has] of [["600", "지난손님", true], ["660", "늦은확인", true], ["750", "아직이용", false], ["840", "오는손님", false]]) {
      await B.click(`.slot[data-s="${s}"]`);
      assert.strictEqual(await card(B, name).locator("[data-act=doneOnly]").count(), has ? 1 : 0, `사무실 ${name}`);
      await A.click(`.slot[data-s="${s}"]`);
      assert.strictEqual(await card(A, name).locator("[data-act=doneOnly]").count(), 0, `현장 POS 엔 없음 ${name}`);
    }

    // ② [취소]하면 안 보냄
    await B.click('.slot[data-s="600"]');
    B.dialogAnswer = false;
    await card(B, "지난손님").locator("[data-act=doneOnly]").click();
    assert.match(B.dialogs.pop(), /지난손님님 10:00 예약 2장 — 이용 시간이 끝났어요 \(11:50\)\.[\s\S]*열쇠 없이 '이용완료'로 처리할까요\?/);
    assert.strictEqual(await B.evaluate(() => window.__out.cmds.length), 0, "[취소] → 안 보냄");
    B.dialogAnswer = true;

    // ③ [확인] → 현장 POS 가 열쇠 없이 이용완료
    await card(B, "지난손님").locator("[data-act=doneOnly]").click();
    assert.match(await B.textContent("#toast"), /현장 POS 로 보냈어요/);
    assert.strictEqual(await card(B, "지난손님").locator("[data-act=doneOnly]").isDisabled(), true, "기다리는 동안 다시 못 누름");
    assert.match(await card(B, "지난손님").locator("[data-act=doneOnly]").textContent(), /현장 POS 처리 중/);
    const one = await pump(0);
    assert.deepStrictEqual([one.c.act, one.c.args], ["done", { day: DAY, no: "7400001" }], "보내는 것은 날짜 · 예약번호만");
    assert.strictEqual(one.a.ok, true, one.a.msg);
    assert.strictEqual(one.a.msg, "지난손님님 10:00 예약 2장 이용완료 (열쇠 없이) · 네이버 이용완료는 뒤에서 처리 중");
    assert.ok((await A.evaluate(() => window.__toasts)).some((t) => /^사무실 PC 에서 이용완료 처리 · 지난손님님 10:00 예약 2장/.test(t)), "현장 근무자에게도 알림");
    const done = await bk(A, "7400001");
    assert.deepStrictEqual({ status: done.status, keys: done.keys, doneOnly: done.doneOnly }, { status: "완료", keys: [], doneOnly: true }, "현장 POS: 열쇠 없이 완료");
    assert.ok(done.entered != null && done.out === done.entered, "입장 · 퇴장 = 처리한 때");
    await A.waitForFunction(() => window.__out.completes.includes("7400001"), null, { timeout: 10000 });
    assert.deepStrictEqual(await A.evaluate(() => window.__deskTest.holders2().map((h) => h.name)), [], "열쇠판에 아무도 없음");
    assert.strictEqual(await A.evaluate(() => window.__deskTest.lastPrint()), null, "입장권 안 나옴");
    assert.match(await B.textContent("#toast"), /현장 POS 가 이용완료 처리했어요 — 지난손님님 10:00 예약 2장 이용완료/);
    await B.click('.slot[data-s="600"]');
    assert.match((await card(B, "지난손님").textContent()).replace(/\s+/g, " "), /이용완료 처리 \(열쇠 없이 · 사무실 PC\)/, "사무실 카드도 이용완료");
    assert.strictEqual(await card(B, "지난손님").locator("[data-act=doneOnly]").count(), 0, "단추 없어짐");
    await A.click('.slot[data-s="600"]');
    assert.match((await card(A, "지난손님").textContent()).replace(/\s+/g, " "), /이용완료 처리 \(열쇠 없이 · 사무실 PC\)/, "현장 POS 카드도");
    await card(A, "지난손님").click();
    assert.match((await A.textContent("#sheet")).replace(/\s+/g, " "), /이용완료 처리 — 열쇠 없이 \(사무실 PC\)/, "현장 POS 입장 창 열쇠 줄");
    await A.click("#sheet [data-act=close] >> nth=0");

    // ④ 가린 손님도 (번호 없이)
    await B.click('.slot[data-s="660"]');
    await card(B, "늦은확인").locator("[data-act=doneOnly]").click();
    const two = await pump(1);
    assert.strictEqual(two.a.ok, true, two.a.msg);
    assert.strictEqual((await bk(A, "7400002")).status, "완료");

    // ⑤ 현장 POS 가 하지 않는 것: 아직 이용 시간 · 이미 완료 · 날짜 다름 · 모르는 명령 (2.49 의 enter · ret 포함)
    const run = (act, a) => A.evaluate(([act, a]) => window.__deskTest.sync.run(act, a), [act, a]);
    assert.match((await run("done", { day: DAY, no: "7400003" })).why, /아직 이용 시간이에요 \(14:20까지\)/);
    assert.match((await run("done", { day: DAY, no: "7400004" })).why, /아직 이용 시간이에요 \(15:50까지\)/);
    assert.match((await run("done", { day: DAY, no: "7400001" })).why, /이미 이용완료예요/);
    assert.match((await run("done", { day: "2026-12-04", no: "7400003" })).why, /날짜/);
    assert.match((await run("done", { day: DAY, no: "없는번호" })).why, /못 찾았어요/);
    for (const act of ["enter", "ret", "hack"]) assert.match((await run(act, { day: DAY, no: "7400003", keys: [9] })).why, /이 버전은 그 명령을 받지 않아요/, act);
    assert.strictEqual((await bk(A, "7400003")).status, "확정", "아직 이용 시간 손님은 그대로");

    // ⑥ 사무실 PC 의 열쇠 지급 · 반납은 없음 (사장님 12/05) — 현장 POS 에서
    for (const a of ["pickKey", "midKey", "doEnter", "returnKey", "returnAll"]) {
      assert.strictEqual(await B.evaluate((x) => window.__deskTest.sync.gate(x), a), false, a);
      assert.match(await B.textContent("#toast"), /이 일은 현장 POS 에서 해요/);
    }

    // ⑦ 현장 POS 소식이 없으면 보내지 않음 · 기한이 지나 답이 없다고 오면 다시 누를 수 있음
    // 15:00 → 12:30 예약도 이용 시간이 끝남 (14:20) — 앱은 1초마다 PC 시계로 '지금'을 맞추므로 시계를 옮김 (setNow 는 1초 뒤 되돌아감)
    for (const pg of [A, B]) await pg.clock.setSystemTime(new Date(`${DAY}T15:00:00`));
    await B.waitForFunction(() => /15:00/.test(document.getElementById("now").textContent), null, { timeout: 10000 });
    await live(B, false);
    await B.click('.slot[data-s="750"]');
    await card(B, "아직이용").locator("[data-act=doneOnly]").click();
    assert.match(await B.textContent("#toast"), /현장 POS 소식이 없어요 .* — 현장 POS 에서 처리해 주세요/);
    assert.strictEqual(await B.evaluate(() => window.__out.cmds.length), 2, "명령 안 보냄");
    await live(B, true);
    await card(B, "아직이용").locator("[data-act=doneOnly]").click();
    await B.waitForFunction(() => window.__out.cmds.length > 2);
    const lost = await B.evaluate(() => window.__out.cmds[2].id);
    await B.evaluate((id) => window.__syncSubs.ack({ id, act: "done", ok: false, msg: "현장 POS 가 2분 동안 답이 없어요 (꺼짐 · 인터넷 확인)" }), lost);
    assert.match(await B.textContent("#toast"), /현장 POS 에서 못 했어요 — 현장 POS 가 2분 동안 답이 없어요/);
    assert.strictEqual(await card(B, "아직이용").locator("[data-act=doneOnly]").isDisabled(), false, "다시 누를 수 있음");
    assert.strictEqual(await B.evaluate(() => window.__deskTest.sync.waiting()), 0);
    assert.deepStrictEqual(A.errs.concat(B.errs), []);
  } finally {
    await browser.close();
  }
});

test("체험판 '사무실 PC 화면 미리 보기'에서도 [이용완료 처리] (이 화면이 현장 POS 이기도 함)", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.evaluate(([L, S]) => { const T = window.__deskTest; T.setNow(830); T.naverApply(T.today(), { mask: "보임", slots: S, bookings: L.map((x) => Object.assign({}, x, { phone: x.phone.includes("*") ? "010-5678-1252" : x.phone })) }); }, [L, SLOTS]);
    assert.strictEqual(await page.locator("[data-act=doneOnly]").count(), 0, "현장 POS 화면엔 단추 없음");
    await page.evaluate(() => window.__deskTest.sync.demo(true));
    await page.click('.slot[data-s="600"]');
    await card(page, "지난손님").locator("[data-act=doneOnly]").click();
    await page.waitForFunction(() => /현장 POS 가 이용완료 처리했어요 — 지난손님님 10:00 예약 2장 이용완료/.test(document.getElementById("toast").textContent));
    assert.strictEqual(await page.evaluate(() => window.__deskTest.sync.office()), true, "미리 보기 그대로");
    assert.match((await card(page, "지난손님").textContent()).replace(/\s+/g, " "), /이용완료 처리 \(열쇠 없이 · 사무실 PC\)/);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
