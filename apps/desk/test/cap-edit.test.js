/* 잔여 칸 → 판매 수량 바꾸기 (사장님 12/08 — "잔여 버튼을 누르면 수량 조절을 데스크에서 변경 지정할 수 있도록 · 데스크에서 변경하면 네이버에서 수량 변경")
   - 시간표 잔여 = '잔여/설정' (설정 10 · 잔여 7 → 7/10)
   - 잔여를 누르면 창: 설정 10 → [  ] · [확인] → 현장 POS 가 네이버 예약현황 '예약가능' 칸 → 회차당 수량 → [설정변경] (naver.setCap — 자동 수량조절과 같은 길)
   - 예약(확정 + 완료)보다 적게는 안 됨 · 같은 수 · 숫자 아님은 안 보냄 · 실패하면 창 그대로 · 숫자 그대로
   - 오늘 바꾼 시간은 그날 자동 수량조절에서 빠짐 (사람이 정한 수를 다시 안 바꿈) · 지난 날짜는 누를 수 없음 · 사무실 PC 는 보기만 */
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

test("잔여 = 잔여/설정 · 누르면 판매 수량 바꾸기 창 (체험판): 예약보다 적게 · 같은 수 · 빈칸은 안 됨 · 바꾸면 칸 숫자 · 그날 자동조절에서 뺌 · 지난 날짜 · 사무실 PC 는 못 누름", async () => {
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
    // 사무실 PC 는 보기만 (네이버는 현장 POS)
    await page.evaluate(() => window.__deskTest.sync.demo(true));
    assert.strictEqual(await page.locator("#slots .c.cap[data-act=capEdit]").count(), 0, "사무실 PC 잔여는 누를 수 없음");
    assert.strictEqual(await cell(page, 840), "5/8", "사무실도 같은 숫자");
    for (const a of ["capEdit", "capSet"]) {
      assert.strictEqual(await page.evaluate((x) => window.__deskTest.sync.gate(x), a), false, a);
      assert.match(await page.textContent("#toast"), /네이버 수량 · 재고는 현장 POS 가 넣어요/);
    }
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
