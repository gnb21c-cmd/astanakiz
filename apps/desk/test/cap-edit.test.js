/* 잔여 칸 → 판매 수량 바꾸기 (사장님 12/08 — "잔여 버튼을 누르면 수량 조절을 데스크에서 변경 지정할 수 있도록 · 데스크에서 변경하면 네이버에서 수량 변경")
   - 시간표 잔여 = '잔여/설정' (설정 10 · 잔여 7 → 7/10)
   - 잔여를 누르면 창: 설정 10 → [  ] · [확인] → 현장 POS 가 네이버 예약현황 '예약가능' 칸 → 회차당 수량 → [설정변경] (naver.setCap — 자동 수량조절과 같은 길)
   - 예약(확정 + 완료)보다 적게는 안 됨 · 같은 수 · 숫자 아님은 안 보냄 · 실패하면 창 그대로 · 숫자 그대로
   - 오늘 바꾼 시간은 그날 자동 수량조절에서 빠짐 (사람이 정한 수를 다시 안 바꿈) · 지난 날짜는 누를 수 없음
   - 사무실 PC (사장님 12/08 — "수량 주요 통제 위치가 사무실 PC · 현장에서도 사무실에서도"): 네이버 창은 현장 POS 에만 → 사무실은 오늘 칸을 눌러 같은 창 → 현장 POS 에 명령
     → 현장 POS 가 네이버에 넣고 결과 · 바뀐 화면 · 기록 · [지금 한 번 조절] · [한 칸 시험]도 같은 길 */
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
const P = "주간 1시간 50분 입장권";
const SL = [["13:30", 10, 2, 1], ["14:00", 10, 1, 2], ["14:30", 13, 3, 0], ["15:00", 10, 0, 0]].map(([time, cap, conf, done]) => ({ time, product: P, cap, conf, done }));
const cell = (page, s) => page.textContent(`.slot[data-s="${s}"] .c.cap`);

test("잔여 = 잔여/설정 · 누르면 판매 수량 바꾸기 창 (체험판): 예약보다 적게 · 같은 수 · 빈칸은 안 됨 · 바꾸면 칸 숫자 · 그날 자동조절에서 뺌 · 지난 날짜 · 사무실 PC 미리 보기도 (현장 POS 가 넣음)", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.evaluate((SL) => { const T = window.__deskTest; T.setNow(13 * 60 + 40); T.naverApply(T.today(), { mask: "보임", slots: SL, bookings: [] }); document.getElementById("golden").hidden = true; }, SL);
    assert.deepStrictEqual([await cell(page, 810), await cell(page, 840), await cell(page, 870), await cell(page, 900)], ["7/10", "7/10", "10/13", "10/10"], "잔여/설정");
    assert.strictEqual(await page.getAttribute('.slot[data-s="840"] .c.cap', "data-act"), "capEdit");
    // 창
    await page.click('.slot[data-s="840"] [data-act=capEdit]');
    assert.strictEqual(await page.getAttribute(".slot.on", "data-s"), "840", "그 시간 줄도 고름");
    const txt = (await page.textContent("#sheet")).replace(/\s+/g, " ");
    assert.match(txt, /14:00 판매 수량/);
    assert.match(txt, /지금 7\/10 잔여 7 · 설정 10 · 확정 1 · 완료 2/);
    assert.match(txt, /10→−\+장/);
    assert.match(txt, /예약\(확정 \+ 완료\) 3장보다 적게는 안 돼요/);
    await page.click("[data-act=capSet]");
    assert.match(await page.textContent("#toast"), /바꿀 수량을 0 ~ 99 숫자로/);
    await page.fill("#cap-new", "2");
    await page.click("[data-act=capSet]");
    assert.match(await page.textContent("#toast"), /예약이 3장 있어요 — 3보다 적게는 못 바꿔요/);
    await page.fill("#cap-new", "10");
    await page.click("[data-act=capSet]");
    assert.match(await page.textContent("#toast"), /이미 10장이에요/);
    assert.strictEqual(await cell(page, 840), "7/10", "안 바뀜");
    // − · + 버튼 (빈칸이면 지금 설정에서)
    await page.fill("#cap-new", "");
    await page.click('[data-act=capStep][data-d="-1"]');
    await page.click('[data-act=capStep][data-d="-1"]');
    assert.strictEqual(await page.inputValue("#cap-new"), "8");
    await page.press("#cap-new", "Enter");
    assert.match(await page.textContent("#toast"), /네이버 14:00 판매 수량 10 → 8장으로 바꿨어요/);
    assert.strictEqual(await page.isVisible("#cap-new"), false, "창 닫힘");
    assert.strictEqual(await cell(page, 840), "5/8", "칸 숫자 바로");
    // 그날 자동 수량조절에서 14:00 은 빠짐 (사람이 정한 수 그대로)
    const plan = await page.evaluate(() => { const T = window.__deskTest; return { manual: T.capState().manual, adj: T.capPlan().adj }; });
    assert.deepStrictEqual(plan.manual, { 840: 8 });
    assert.ok(!plan.adj.includes(840) && plan.adj.includes(870), `자동조절 대상: ${plan.adj}`);
    assert.match(JSON.stringify(await page.evaluate(() => window.__deskTest.capLog.slice(0, 1))), /14:00 \(데스크\).*"from":10,"to":8,"ok":true/, "수량 조절 기록에도");
    // 지난 날짜는 누를 수 없음
    await page.click('[data-act=day][data-d="-1"]');
    assert.strictEqual(await page.locator("#slots .c.cap[data-act=capEdit]").count(), 0, "지난 날짜는 보기만");
    await page.click('[data-act=day][data-d="1"]');
    // 사무실 PC 미리 보기 (이 화면이 현장 POS 이기도 함): 오늘 칸을 누르면 같은 창 → 현장 POS 가 넣음 (12/08)
    await page.evaluate(() => window.__deskTest.sync.demo(true));
    assert.strictEqual(await cell(page, 840), "5/8", "사무실도 같은 숫자");
    for (const a of ["capEdit", "capSet", "capNow", "capTry"]) assert.strictEqual(await page.evaluate((x) => window.__deskTest.sync.gate(x), a), true, a);
    await page.click('.slot[data-s="840"] [data-act=capEdit]');
    assert.match((await page.textContent("#sheet")).replace(/\s+/g, " "), /사무실 PC → 현장 POS 가 네이버에 넣어요/);
    await page.fill("#cap-new", "9");
    await page.click("[data-act=capSet]");
    await page.waitForFunction(() => /현장 POS 가 처리했어요 — 네이버 14:00 판매 수량 8 → 9장으로 바꿨어요/.test(document.getElementById("toast").textContent));
    assert.strictEqual(await page.isVisible("#cap-new"), false, "창 닫힘");
    assert.strictEqual(await cell(page, 840), "6/9");
    assert.match(JSON.stringify(await page.evaluate(() => window.__deskTest.capLog.slice(0, 1))), /14:00 \(사무실 PC\).*"from":8,"to":9,"ok":true/, "기록에 사무실 PC");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.sync.office()), true, "미리 보기 그대로");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.sync.gate("stNow")), false, "재고 열기는 현장 POS");
    assert.match(await page.textContent("#toast"), /네이버 재고 열기는 현장 POS 가 해요/);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("설치한 앱: [확인] → 네이버 setCap 에 그 날짜 · 상품 · 시각 · 수량 그대로 · 실패하면 창 그대로 · 숫자 그대로 · 바꾸는 동안 단추 잠김", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    await page.clock.install({ time: new Date("2026-12-08T13:40:00") });
    await page.addInitScript(([SL, P]) => {
      window.__calls = [];
      window.__capAnswer = { ok: false, why: "설정 화면이 안 열림" };
      window.desk = {
        naver: {
          load: async (d) => ({ ok: true, day: d, mask: "보임", slots: d === "2026-12-08" ? SL.concat([{ time: "14:00", product: "숏타임 1시간 10분 입장권", cap: 4, conf: 0, done: 0 }]) : [], bookings: [] }),
          complete: async () => ({ ok: true }),
          setCap: (c) => { window.__calls.push(c); return new Promise((res) => { window.__capDone = () => res(Object.assign({ from: 10, to: c.n }, window.__capAnswer)); }); },
        },
        state: { load: () => null, save: () => {} },
      };
    }, [SL, P]);
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 30000 });
    assert.strictEqual(await cell(page, 840), "11/14", "두 상품 합 (주간 10 + 숏타임 4)");
    await page.click('.slot[data-s="840"] [data-act=capEdit]');
    // 상품이 둘이면 고름 (주간 1시간 50분이 먼저)
    assert.deepStrictEqual(await page.$$eval("#sheet [data-act=capProd]", (e) => e.map((x) => [x.textContent, x.getAttribute("aria-pressed")])), [[`${P} · 10`, "true"], ["숏타임 1시간 10분 입장권 · 4", "false"]]);
    await page.fill("#cap-new", "12");
    await page.click("[data-act=capSet]");
    await page.waitForFunction(() => window.__calls.length === 1);
    assert.match(await page.textContent("[data-act=capSet]"), /네이버에 바꾸는 중…/);
    assert.strictEqual(await page.isDisabled("[data-act=capSet]"), true, "바꾸는 동안 단추 잠김");
    assert.deepStrictEqual(await page.evaluate(() => window.__calls[0]), { day: "2026-12-08", product: P, time: "14:00", n: 12 });
    await page.evaluate(() => window.__capDone());
    await page.waitForFunction(() => /못 바꿨어요/.test(document.getElementById("toast").textContent));
    assert.match(await page.textContent("#toast"), /네이버 수량을 못 바꿨어요: 설정 화면이 안 열림/);
    assert.strictEqual(await page.inputValue("#cap-new"), "12", "창 그대로 · 넣은 수 그대로");
    assert.strictEqual(await page.isDisabled("[data-act=capSet]"), false, "다시 누를 수 있음");
    assert.strictEqual(await cell(page, 840), "11/14", "숫자 그대로");
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.capState().manual), undefined, "실패하면 자동조절에서 안 뺌");
    // 다시 → 됨
    await page.evaluate(() => { window.__capAnswer = { ok: true }; });
    await page.click("[data-act=capSet]");
    await page.waitForFunction(() => window.__calls.length === 2);
    await page.evaluate(() => window.__capDone());
    await page.waitForFunction(() => /바꿨어요/.test(document.getElementById("toast").textContent));
    assert.match(await page.textContent("#toast"), /네이버 14:00 판매 수량 10 → 12장으로 바꿨어요/);
    assert.strictEqual(await cell(page, 840), "13/16", "주간 12 + 숏타임 4");
    // 숏타임 상품만 바꾸기
    await page.click('.slot[data-s="840"] [data-act=capEdit]');
    await page.click('#sheet [data-act=capProd]:has-text("숏타임")');
    await page.fill("#cap-new", "2");
    await page.click("[data-act=capSet]");
    await page.waitForFunction(() => window.__calls.length === 3);
    assert.deepStrictEqual(await page.evaluate(() => window.__calls[2]), { day: "2026-12-08", product: "숏타임 1시간 10분 입장권", time: "14:00", n: 2 });
    await page.evaluate(() => { window.__capAnswer = { ok: true, from: 4 }; window.__capDone(); });
    await page.waitForFunction(() => /4 → 2장/.test(document.getElementById("toast").textContent));
    assert.strictEqual(await cell(page, 840), "11/14");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

// ── 설치한 앱 두 대: A = 현장 POS · B = 사무실 PC (window.desk 흉내 — 우편함 대신 시험이 화면 · 명령 · 결과를 날라 줌 · office-done.test.js 와 같은 방법) ──
const DAY = "2026-12-08";
async function app(ctx, role) {
  const page = await ctx.newPage({ viewport: { width: 1024, height: 768 } });
  await page.clock.install({ time: new Date(`${DAY}T13:40:00`) });
  await page.addInitScript(([role, day, SL]) => {
    const subs = {};
    window.__out = { snaps: [], cmds: [], acks: [], caps: [] };
    window.__capAnswer = null; // null = 됨 · { ok: false, why } = 실패
    window.desk = {
      naver: {
        load: async (d) => ({ ok: true, day: d, mask: "보임", slots: d === day ? SL : [], bookings: [] }),
        complete: async () => ({ ok: true }),
        setCap: async (c) => { window.__out.caps.push(c); return window.__capAnswer || { ok: true, from: 10, to: c.n }; },
      },
      state: { load: () => null, save: () => {} },
      config: { get: async () => ({ build: "2.52" }), set: async () => ({ ok: true }) },
      sync: {
        role: () => role, get: async () => ({ role, runRole: role, build: "2.52", hasKey: true, status: null }), set: async () => ({ ok: true }), relaunch: () => {},
        snap: (s) => window.__out.snaps.push(JSON.stringify(s)),
        cmd: async (act, args) => { const id = "c0ffee" + String(window.__out.cmds.length).padStart(6, "0"); window.__out.cmds.push({ id, act, args }); return { ok: true, id }; },
        ack: (id, ok, msg) => window.__out.acks.push({ id, ok, msg }),
        on: (ch, fn) => { subs[ch] = fn; },
      },
    };
    window.__syncSubs = subs;
  }, [role, DAY, SL]);
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(e.message));
  await page.goto(DESK);
  await page.waitForFunction(() => !!window.__deskTest);
  await page.evaluate(() => { const t = document.getElementById("toast"); window.__toasts = []; new MutationObserver(() => window.__toasts.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
  return page;
}
const live = (page) => page.evaluate(() => window.__syncSubs.status({ ready: true, same: true, why: "", getWhy: "", putWhy: "", peer: { build: "2.52", at: "2026-12-08 13:40:00", seen: Date.now(), active: true }, lastGet: 1, lastPut: 1 }));

test("사무실 PC 에서 판매 수량 (사장님 12/08 — 수량 통제는 사무실에서도): 잔여 창 → 현장 POS 가 네이버에 · 결과 · 바뀐 화면 · 기록 · 실패하면 창 그대로 · 현장 POS 가 한 번 더 봄 · [지금 한 번 조절] · [한 칸 시험]도", async () => {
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
      await B.evaluate((s) => window.__syncSubs.snap({ snap: JSON.parse(s), at: "2026-12-08 13:40:30" }), s);
    };
    /** 사무실 → 현장: n 번째 명령 → 현장 결과 → 현장 화면 · 결과를 사무실로 */
    const pump = async (n) => {
      await B.waitForFunction((n) => window.__out.cmds.length > n, n);
      const c = await B.evaluate((n) => window.__out.cmds[n], n);
      const snaps0 = await A.evaluate(() => window.__out.snaps.length);
      await A.evaluate((c) => window.__syncSubs.cmd(c), c);
      await A.waitForFunction((id) => window.__out.acks.some((a) => a.id === id), c.id, { timeout: 30000 });
      const a = await A.evaluate((id) => window.__out.acks.find((x) => x.id === id), c.id);
      assert.ok((await A.evaluate(() => window.__out.snaps.length)) > snaps0, "결과보다 바뀐 화면을 먼저 보냄");
      await pumpSnap();
      await B.evaluate(([a, act]) => window.__syncSubs.ack({ id: a.id, act, ok: a.ok, msg: a.msg }), [a, c.act]);
      return { c, a };
    };
    await pumpSnap();
    assert.strictEqual(await cell(B, 840), "7/10", "사무실도 현장 POS 와 같은 숫자");
    assert.strictEqual(await B.getAttribute('.slot[data-s="840"] .c.cap', "data-act"), "capEdit", "사무실 PC 오늘 칸도 누름");

    // ① 실패: 현장 POS 가 네이버에 못 넣음 → 사무실 창 그대로 · 숫자 그대로
    await A.evaluate(() => { window.__capAnswer = { ok: false, why: "설정 화면이 안 열림" }; });
    await B.click('.slot[data-s="840"] [data-act=capEdit]');
    assert.match((await B.textContent("#sheet")).replace(/\s+/g, " "), /지금 7\/10 .* 사무실 PC → 현장 POS 가 네이버에 넣어요/);
    await B.fill("#cap-new", "12");
    await B.click("[data-act=capSet]");
    assert.match(await B.textContent("#toast"), /현장 POS 로 보냈어요/);
    assert.match(await B.textContent("[data-act=capSet]"), /현장 POS 가 바꾸는 중…/);
    assert.strictEqual(await B.isDisabled("[data-act=capSet]"), true, "기다리는 동안 다시 못 보냄");
    const one = await pump(0);
    assert.deepStrictEqual([one.c.act, one.c.args], ["cap", { day: DAY, s: 840, product: P, n: 12 }], "보내는 것: 날짜 · 시간 · 상품 · 수량");
    assert.deepStrictEqual(await A.evaluate(() => window.__out.caps[0]), { day: DAY, product: P, time: "14:00", n: 12 }, "현장 POS 가 네이버 setCap");
    assert.strictEqual(one.a.ok, false);
    assert.match(await B.textContent("#toast"), /현장 POS 에서 못 바꿨어요 — 네이버 수량을 못 바꿨어요: 설정 화면이 안 열림/);
    assert.strictEqual(await B.inputValue("#cap-new"), "12", "사무실 창 그대로 · 넣은 수 그대로");
    assert.strictEqual(await B.isDisabled("[data-act=capSet]"), false, "다시 보낼 수 있음");
    assert.strictEqual(await cell(B, 840), "7/10");
    assert.strictEqual(await A.evaluate(() => window.__deskTest.capState().manual), undefined, "실패하면 자동조절에서 안 뺌");

    // ② 됨: 현장 POS 네이버 · 칸 숫자 · 그날 자동조절에서 뺌 · 현장 근무자에게 알림 → 사무실 창 닫힘 · 결과 · 바뀐 숫자
    await A.evaluate(() => { window.__capAnswer = null; });
    await B.click("[data-act=capSet]");
    const two = await pump(1);
    assert.strictEqual(two.a.ok, true, two.a.msg);
    assert.strictEqual(two.a.msg, "네이버 14:00 판매 수량 10 → 12장으로 바꿨어요");
    assert.ok((await A.evaluate(() => window.__toasts)).some((t) => /^사무실 PC 에서 판매 수량 바꿈 · 네이버 14:00 판매 수량 10 → 12장/.test(t)), "현장 근무자에게도 알림");
    assert.strictEqual(await cell(A, 840), "9/12", "현장 POS 칸");
    assert.deepStrictEqual(await A.evaluate(() => window.__deskTest.capState().manual), { 840: 12 }, "현장 POS: 그날 자동조절에서 14:00 뺌");
    assert.match(await B.textContent("#toast"), /현장 POS 가 처리했어요 — 네이버 14:00 판매 수량 10 → 12장으로 바꿨어요/);
    assert.strictEqual(await B.isVisible("#cap-new"), false, "사무실 창 닫힘");
    assert.strictEqual(await cell(B, 840), "9/12", "사무실 칸도 (현장 화면을 받음)");
    assert.deepStrictEqual(await B.evaluate(() => window.__deskTest.capState().manual), { 840: 12 }, "사무실도 같은 수량 조절 상태 (설정 표가 현장과 같게)");
    // 사무실 설정 → 네이버 설정 '기록'도 현장 POS 것 그대로
    await B.dblclick("#now"); await B.click('[data-t="naver"]');
    assert.match((await B.textContent(".caplog")).replace(/\s+/g, " "), /14:00 \(사무실 PC\) 10 → 12/);

    // ③ 현장 POS 가 넣기 전에 한 번 더 봄 (사무실 화면이 늦었을 수 있음)
    const run = (act, a) => A.evaluate(([act, a]) => window.__deskTest.sync.run(act, a), [act, a]);
    assert.match((await run("cap", { day: DAY, s: 870, product: P, n: 2 })).why, /예약이 3장 있어요 — 3보다 적게는 못 바꿔요/);
    assert.match((await run("cap", { day: DAY, s: 870, product: "없는 상품", n: 15 })).why, /네이버에 14:30 '없는 상품' 판매 칸이 없어요/);
    assert.match((await run("cap", { day: "2026-12-09", s: 870, product: P, n: 15 })).why, /날짜/);
    assert.match((await run("cap", { day: DAY, s: 845, product: P, n: 15 })).why, /그런 입장 시간이 없어요/);
    assert.match((await run("cap", { day: DAY, s: 870, product: P, n: 13 })).msg, /14:30 이미 13장이에요/);
    assert.strictEqual(await A.evaluate(() => window.__out.caps.length), 2, "안 되는 것 · 같은 수는 네이버에 안 감");

    // ④ [지금 한 번 조절]: 현장 POS 가 네이버를 새로 읽고 조절 → 결과 한 줄
    await B.click("[data-act=capNow]");
    assert.match(await B.textContent("#toast"), /현장 POS 로 보냈어요 — 네이버를 새로 읽고 조절해요/);
    assert.match(await B.textContent("[data-act=capNow]"), /현장 POS 가 조절 중…/);
    const three = await pump(2);
    assert.deepStrictEqual([three.c.act, three.c.args], ["capNow", { day: DAY }]);
    assert.strictEqual(three.a.ok, true, three.a.msg);
    assert.ok((await A.evaluate(() => window.__toasts)).some((t) => /사무실 PC 에서 \[지금 한 번 조절\]/.test(t)), "현장 근무자에게도 알림");
    assert.match(await B.textContent("#toast"), /현장 POS 가 조절했어요 — /);
    assert.match(await B.textContent("[data-act=capNow]"), /지금 한 번 조절/, "다시 누를 수 있음");

    // ⑤ [한 칸 시험]: 앞날 · 시간 · 수량 그대로 현장 POS 가 네이버에
    await B.fill("#cap-t-day", "2026-12-15");
    await B.selectOption("#cap-t-time", "10:30");
    await B.fill("#cap-t-n", "11");
    await B.click("[data-act=capTry]");
    const four = await pump(3);
    assert.deepStrictEqual([four.c.act, four.c.args], ["capTry", { day: "2026-12-15", time: "10:30", n: 11 }]);
    assert.deepStrictEqual(await A.evaluate(() => window.__out.caps[window.__out.caps.length - 1]), { day: "2026-12-15", product: P, time: "10:30", n: 11 });
    assert.match(await B.textContent("#toast"), /현장 POS: 네이버 12-15 10:30 수량 10 → 11 바뀜/);
    assert.match(JSON.stringify(await A.evaluate(() => window.__deskTest.capLog.slice(0, 1))), /시험 12-15 10:30 \(사무실 PC\)/);
    assert.match((await run("capTry", { day: "2026-12-01", time: "10:30", n: 11 })).why, /날짜를 오늘이나 앞날로/);
    assert.match((await run("capTry", { day: "2026-12-15", time: "10:30", n: 31 })).why, /0 ~ 30/);
    assert.deepStrictEqual(A.errs.concat(B.errs), []);
  } finally {
    await browser.close();
  }
});
