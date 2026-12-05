/* 사무실 PC 에서 입장 · 반납 (사장님 12/05 — "사무실 PC에서도 고객카드 열쇠와 번호를 부여하고 종료시킬 수 있게")
   사무실은 현장 POS 화면을 받아 보여 주기만 하고 열쇠 기록은 현장 POS 에 있음 → 사무실에서 누르면 현장 POS 에 명령 → 현장 POS 가 근무자가 누른 것과 똑같이 처리 → 바뀐 화면 · 결과가 사무실로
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
const nb = (no, name, phone, qty = 1) => ({ no, time: "14:00", name, phone, qty, status: "확정", doneCount: 1, product: P, qtyText: `4인 입장권 ${qty}`, pay: "결제완료" });
// 지어낸 손님 (실제 손님 아님)
const L = [nb("7300001", "사무실입장", "010-7777-0000", 2), nb("7300002", "은*인", "***-****-1252"), nb("7300003", "안온손님", "010-3333-9999"), nb("7300004", "새손님", "010-4444-1212")];

async function app(ctx, role) {
  const page = await ctx.newPage({ viewport: { width: 1024, height: 768 } });
  await page.clock.install({ time: new Date(`${DAY}T13:50:00`) });
  await page.addInitScript(([role, day, L, P]) => {
    const subs = {};
    window.__out = { snaps: [], cmds: [], acks: [], completes: 0 };
    window.desk = {
      naver: { load: async (d) => ({ ok: true, day: d, mask: "가림", slots: d === day ? [{ time: "14:00", product: P, cap: 17, conf: 5, done: 0 }] : [], bookings: d === day ? L : [] }), complete: async () => { window.__out.completes++; return { ok: true }; } },
      state: { load: () => null, save: () => {} },
      config: { get: async () => ({ build: "2.49" }), set: async () => ({ ok: true }) },
      sync: {
        role: () => role, get: async () => ({ role, runRole: role, build: "2.49", hasKey: true, status: null }), set: async () => ({ ok: true }), relaunch: () => {},
        snap: (s) => window.__out.snaps.push(JSON.stringify(s)),
        cmd: async (act, args) => { const id = "c0ffee" + String(window.__out.cmds.length).padStart(6, "0"); window.__out.cmds.push({ id, act, args }); return { ok: true, id }; },
        ack: (id, ok, msg) => window.__out.acks.push({ id, ok, msg }),
        on: (ch, fn) => { subs[ch] = fn; },
      },
    };
    window.__syncSubs = subs;
  }, [role, DAY, L, P]);
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(DESK);
  await page.waitForFunction(() => !!window.__deskTest);
  // 지나간 알림까지 (네이버 이용완료 알림이 금방 덮음)
  await page.evaluate(() => { const t = document.getElementById("toast"); window.__toasts = []; new MutationObserver(() => window.__toasts.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
  return page;
}
const live = (page, active = true) => page.evaluate((a) => window.__syncSubs.status({ ready: true, same: true, why: "", getWhy: "", putWhy: "", peer: { build: "2.49", at: "2026-12-05 13:50:00", seen: Date.now(), active: a }, lastGet: 1, lastPut: 1 }), active);
const keyBoard = (page) => page.$$eval("#keys .key[data-k]", (els) => els.map((e) => `${e.dataset.k}:${e.className.replace(/\s*(holding|sel)\b/g, "")}:${e.textContent.replace(/\s+/g, " ").trim()}`));
const holdersOf = (page) => page.evaluate(() => window.__deskTest.holders2().map((h) => `${h.name}:${h.keys.join("+")}`).sort());

test("사무실 PC 에서 예약 카드 입장(열쇠 · 가린 번호 가운데 4자리) · 열쇠 반납 → 현장 POS 가 처리 (12/05): 네이버 이용완료 · 열쇠판 · 결과 · 겹친 열쇠 · 현장 소식 없음", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext();
    const A = await app(ctx, "pos");
    await A.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 30000 });
    const B = await app(ctx, "office");
    assert.strictEqual(await B.evaluate(() => window.__deskTest.sync.office()), true);
    await live(A); await live(B);
    /** 현장 → 사무실: 가장 최근 화면 */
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
      await B.evaluate((a) => window.__syncSubs.ack({ id: a.id, act: "x", ok: a.ok, msg: a.msg }), a);
      return { c, a };
    };
    await pumpSnap();
    await B.click('.slot[data-s="840"]');
    assert.ok((await B.$$eval(".res .name", (e) => e.map((x) => x.textContent))).some((t) => t.includes("사무실입장")), "사무실에 현장 예약 카드");

    // ① 사무실에서 입장 (열쇠 2개)
    await B.click('.res:has-text("사무실입장")');
    assert.match(await B.textContent("#sheet .officenote"), /현장 POS 가 입장 처리/);
    for (let i = 0; i < 2; i++) await B.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    assert.strictEqual((await B.textContent("#enter-done")).trim(), "등록 완료 (현장 POS 로)");
    await B.click("#enter-done");
    assert.strictEqual(await B.isDisabled("#enter-done"), true, "보낸 뒤엔 다시 못 누름");
    assert.strictEqual((await B.textContent("#enter-done")).trim(), "현장 POS 처리 기다리는 중…");
    assert.match(await B.textContent("#toast"), /현장 POS 로 보냈어요/);
    assert.deepStrictEqual(await holdersOf(B), [], "사무실은 스스로 열쇠를 안 줌 (현장 POS 가 처리할 때까지)");
    const one = await pump(0);
    assert.strictEqual(one.c.act, "enter");
    assert.deepStrictEqual(Object.keys(one.c.args).sort(), ["day", "keys", "mid", "no"], "보내는 것은 날짜 · 예약번호 · 열쇠 · 가운데 번호만");
    assert.strictEqual(one.a.ok, true, one.a.msg);
    assert.match(one.a.msg, /^사무실입장님 입장 · 열쇠 \d+, \d+번/);
    assert.ok((await A.evaluate(() => window.__toasts)).some((t) => /^사무실 PC 에서 입장 처리 · 사무실입장님 입장/.test(t)), "현장 근무자에게도 알림");
    const k2 = one.c.args.keys;
    assert.deepStrictEqual(await holdersOf(A), [`사무실입장:${k2.join("+")}`], "현장 POS 열쇠 기록");
    await A.waitForFunction(() => window.__out.completes >= 1, null, { timeout: 10000 });
    assert.strictEqual(await B.isVisible("#sheet"), false, "사무실 입장 창 닫힘");
    assert.match(await B.textContent("#toast"), /현장 POS 가 입장 처리했어요 — 사무실입장님 입장/);
    assert.deepStrictEqual(await keyBoard(B), await keyBoard(A), "사무실 열쇠판 = 현장 열쇠판");

    // ② 가린 손님: 열쇠 + 가운데 4자리
    await B.click('.slot[data-s="840"]');
    await B.click('.res:has-text("은*인")');
    await B.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    assert.strictEqual(await B.isDisabled("#enter-done"), true, "가운데 4자리 전에는 못 누름");
    for (const n of "5678") await B.click(`[data-act=midKey][data-n="${n}"]`);
    await B.click("#enter-done");
    const two = await pump(1);
    assert.strictEqual(two.c.args.mid, "5678");
    assert.strictEqual(two.a.ok, true, two.a.msg);
    const kMid = two.c.args.keys[0];
    assert.strictEqual(await A.evaluate((k) => { const h = window.__deskTest.holders().find((x) => x.keys.includes(k)); return h && h.phoneFull; }, kMid), "01056781252", "현장 POS 에 전체 번호");
    await B.click(`.key[data-k='${kMid}']`);
    assert.match((await B.textContent("#sheet")).replace(/\s+/g, " "), /010-5678-1252/, "사무실 열쇠 창에도 전체 번호");
    await B.click("#sheet [data-act=close] >> nth=0");

    // ③ 이미 입장 · 날짜 다름 · 쓰는 열쇠 → 현장 POS 가 하지 않음
    const run = (act, a) => A.evaluate(([act, a]) => window.__deskTest.sync.run(act, a), [act, a]);
    assert.match((await run("enter", { day: DAY, no: "7300001", keys: k2 })).why, /이미 입장했어요/);
    assert.match((await run("enter", { day: "2026-12-04", no: "7300003", keys: [20] })).why, /날짜/);
    assert.match((await run("enter", { day: DAY, no: "7300003", keys: [k2[0]] })).why, /다른 손님이 쓴 열쇠/);
    assert.match((await run("enter", { day: DAY, no: "7300003", keys: [20, 21] })).why, /열쇠 1개를 골라/);
    assert.match((await run("ret", { day: DAY, hid: "없는손님", keys: [1] })).why, /이미 반납/);
    assert.match((await run("hack", { day: DAY })).why, /이 버전은 그 명령을 받지 않아요/);

    // ④ 겹친 열쇠: 사무실이 고른 열쇠를 그 사이 현장에서 다른 손님에게 줌 → 현장 POS 는 안 함 · 사무실 창은 그대로 (그 열쇠만 빠짐)
    await B.click('.slot[data-s="840"]');
    await B.click('.res:has-text("안온손님")');
    await B.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    await B.click("#enter-done");
    await B.waitForFunction(() => window.__out.cmds.length > 2);
    const kx = await B.evaluate(() => window.__out.cmds[2].args.keys[0]);
    await A.click('.slot[data-s="840"]');
    await A.click('.res:has-text("새손님")');
    await A.click(`.kpick button[data-k="${kx}"]`);
    await A.click("#enter-done");
    const three = await pump(2);
    assert.strictEqual(three.a.ok, false);
    assert.match(three.a.msg, /그 사이 다른 손님이 쓴 열쇠/);
    assert.match(await B.textContent("#toast"), /현장 POS 에서 못 했어요 — 그 사이 다른 손님이 쓴 열쇠/);
    assert.strictEqual(await B.isVisible("#sheet"), true, "사무실 입장 창은 그대로");
    assert.deepStrictEqual(await B.evaluate(() => window.__deskTest.sheet.keys), [], "겹친 열쇠는 고른 것에서 빠짐");
    assert.strictEqual(await B.isDisabled(`.kpick button[data-k="${kx}"]`), true, "그 열쇠는 이제 흐림");
    assert.strictEqual((await B.textContent("#enter-done")).trim(), "등록 완료 (현장 POS 로)", "다시 고르면 다시 보낼 수 있음");
    await B.click("#sheet [data-act=close] >> nth=0");

    // ⑤ 사무실에서 반납: 한 개만 → 모두 반납 · 퇴장
    await B.click(`.key[data-k='${k2[0]}']`);
    assert.match(await B.textContent("#sheet .officenote"), /현장 POS 가 반납 처리/);
    await B.click(`#sheet [data-act=returnKey][data-k="${k2[0]}"]`);
    assert.strictEqual(await B.isDisabled("#sheet [data-act=returnAll]"), true, "기다리는 동안 반납 단추 잠김");
    const four = await pump(3);
    assert.deepStrictEqual([four.c.act, four.c.args.keys, four.a.ok], ["ret", [k2[0]], true]);
    assert.match(four.a.msg, new RegExp(`^${k2[0]}번 반납$`));
    assert.deepStrictEqual((await holdersOf(A)).filter((x) => x.startsWith("사무실입장")), [`사무실입장:${k2[1]}`]);
    assert.strictEqual(await B.isVisible("#sheet"), true, "열쇠가 남아 창은 그대로");
    assert.match(await B.textContent("#sheet h3"), new RegExp(`^${k2[1]}번 열쇠`));
    await B.click("#sheet [data-act=returnAll]");
    const five = await pump(4);
    assert.strictEqual(five.a.ok, true, five.a.msg);
    assert.match(five.a.msg, /사무실입장님 퇴장/);
    assert.ok((await A.evaluate(() => window.__toasts)).some((t) => /^사무실 PC 에서 반납 처리 · .*사무실입장님 퇴장/.test(t)), "현장 근무자에게도 알림");
    assert.ok(!(await holdersOf(A)).some((x) => x.startsWith("사무실입장")), "현장 POS 에서 퇴장");
    assert.strictEqual(await B.isVisible("#sheet"), false, "다 반납 → 사무실 열쇠 창 닫힘");
    assert.deepStrictEqual(await keyBoard(B), await keyBoard(A));

    // ⑥ 현장 POS 소식이 없으면 보내지 않음
    await live(B, false);
    await B.click('.slot[data-s="840"]');
    await B.click('.res:has-text("안온손님")');
    await B.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    await B.click("#enter-done");
    assert.match(await B.textContent("#toast"), /현장 POS 소식이 없어요 .* — 현장 POS 에서 처리해 주세요/);
    assert.strictEqual(await B.evaluate(() => window.__out.cmds.length), 5, "명령 안 보냄");
    // 기한이 지나 답이 없다고 오면 다시 누를 수 있음
    await live(B, true);
    await B.click("#enter-done");
    await B.waitForFunction(() => window.__out.cmds.length > 5);
    const lost = await B.evaluate(() => window.__out.cmds[5].id);
    await B.evaluate((id) => window.__syncSubs.ack({ id, act: "enter", ok: false, msg: "현장 POS 가 2분 동안 답이 없어요 (꺼짐 · 인터넷 확인)" }), lost);
    assert.match(await B.textContent("#toast"), /현장 POS 에서 못 했어요 — 현장 POS 가 2분 동안 답이 없어요/);
    assert.strictEqual(await B.isDisabled("#enter-done"), false, "다시 누를 수 있음");
    assert.strictEqual(await B.evaluate(() => window.__deskTest.sync.waiting()), 0);
    assert.deepStrictEqual(A.errs.concat(B.errs), []);
  } finally {
    await browser.close();
  }
});

test("체험판 '사무실 PC 화면 미리 보기'에서도 입장 · 반납이 됨 (이 화면이 현장 POS 이기도 함) · BC 손님은 현장 POS 에서만", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.evaluate(([L, P]) => { const T = window.__deskTest; T.setNow(830); T.naverApply(T.today(), { mask: "보임", slots: [{ time: "14:00", product: P, cap: 17, conf: 5, done: 0 }], bookings: L.map((x) => Object.assign({}, x, { phone: x.phone.includes("*") ? "010-5678-1252" : x.phone })) }); }, [L, P]);
    // 현장 POS 에서 '새손님'을 BC 원아웃으로 (손님 메모 · BC 는 현장 POS 에만)
    await page.click('.slot[data-s="840"]');
    await page.click('.res:has-text("새손님")');
    await page.click('#sheet [data-act=bcSet][data-n="1"]');
    await page.click("#sheet [data-act=close] >> nth=0");
    await page.evaluate(() => window.__deskTest.sync.demo(true));
    await page.click('.slot[data-s="840"]');
    await page.click('.res:has-text("안온손님")');
    await page.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    await page.click("#enter-done");
    await page.waitForFunction(() => /현장 POS 가 입장 처리했어요 — 안온손님님 입장/.test(document.getElementById("toast").textContent));
    const k = await page.evaluate(() => window.__deskTest.holders().find((h) => h.name === "안온손님").keys[0]);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.sync.office()), true, "미리 보기 그대로");
    await page.click(`.key[data-k='${k}']`);
    await page.click("#sheet [data-act=returnAll]");
    await page.waitForFunction(() => /현장 POS 가 반납 처리했어요 — .*안온손님님 퇴장/.test(document.getElementById("toast").textContent));
    assert.ok(!(await page.evaluate(() => window.__deskTest.holders().some((h) => h.name === "안온손님"))));
    // BC 손님은 사무실 창에 빨간 테두리가 없음 → 현장 POS 가 하지 않음 (까닭은 'BC' 라고 말하지 않음)
    await page.click('.slot[data-s="840"]');
    await page.click('.res:has-text("새손님")');
    assert.strictEqual(await page.evaluate(() => document.getElementById("sheet").classList.contains("bcred")), false, "사무실 창엔 BC 테두리 없음");
    await page.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    await page.click("#enter-done");
    await page.waitForFunction(() => /현장 POS 에서 못 했어요/.test(document.getElementById("toast").textContent));
    const t = await page.textContent("#toast");
    assert.match(t, /현장 POS 에서 확인할 것이 있는 손님이에요 — 현장 POS 에서 입장해 주세요/);
    assert.ok(!/BC|원아웃/.test(t), "BC 라고 말하지 않음");
    assert.ok(!(await page.evaluate(() => window.__deskTest.holders().some((h) => h.name === "새손님"))), "입장 안 함");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
