/* 주차 무료 등록 기준 (사장님 11/30 — 기준이 바뀜)
   - 주말 · 공휴일 · 대체공휴일만 등록 · 평일은 언제나 무료 출차 → 버튼 없이 안내만
   - 차를 고르면 입차시간으로 버튼 하나: 16시 전 입차 = 아마노 3시간할인 [2시간 30분 무료] · 16시 뒤 = 18시간할인 [오늘 무료] (예전 3 · 5 · 15시간 셋은 없음)
   - 연속이용 손님(연속예약) 고객카드 맨 아래 주차: 차량번호로 찾아 16시 전 = 5시간할인 [5시간 무료] · 16시 뒤 = [오늘 무료] · 일행 차 여러 대 · 입장 뒤에도 더
   - 평일 · 연속예약이 아닌 손님 카드에는 주차 칸 없음
   체험판 2026-10-05(월 · 개천절 대체공휴일) · 지어낸 차 · 손님 */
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
const sp = (t) => String(t || "").replace(/\s+/g, " ").trim();

async function open(browser, today) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  if (today) await ctx.addInitScript((d) => { window.__today = d; }, today);
  await ctx.addInitScript(() => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.clear(); } });
  const page = await ctx.newPage();
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(DESK);
  return page;
}
async function search(page, no) {
  await page.fill("#car-q", no);
  await page.click("#park-form button[type=submit]");
  await page.waitForSelector("#cars [data-act=car]");
}
const btns = (page) => page.$$eval("#pcar [data-act=discount]", (bs) => bs.map((b) => [b.dataset.h, b.textContent.trim()]));

test("주차 (주말 · 공휴일): 차를 고르면 입차시간으로 버튼 하나 — 16시 전 [2시간 30분 무료] = 3시간할인 · 16시 뒤(전날 밤 입차 포함) [오늘 무료] = 18시간할인", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    await search(page, "5514");
    await page.click("#cars [data-act=car]");
    await page.waitForSelector("#pcar [data-act=discount]");
    assert.deepStrictEqual(await btns(page), [["3시간할인", "2시간 30분 무료"]], "버튼 하나만 (예전 3 · 5 · 15시간 셋 아님)");
    assert.match(sp(await page.textContent("#pcar")), /16시 전 입차 · 아마노 3시간할인/);
    await page.click("#pcar [data-act=discount]");
    assert.match(sp(await page.textContent("#pcar .dlist")), /3시간할인 · 등록 중/);
    await page.waitForFunction(() => !/등록 중/.test(document.querySelector("#synclog").textContent), null, { timeout: 8000 });
    // 전날 23:12 입차 (16시 뒤) → 오늘 무료
    await search(page, "1172");
    await page.click('#cars [data-act=car]:has-text("208라1172")');
    await page.waitForSelector("#pcar [data-act=discount]");
    assert.deepStrictEqual(await btns(page), [["18시간할인", "오늘 무료"]]);
    assert.match(sp(await page.textContent("#pcar")), /16시 뒤 입차 · 아마노 18시간할인/);
    // 같은 번호 10:05 입차 차는 16시 전
    await page.click('#cars [data-act=car]:has-text("38다1172")');
    await page.waitForFunction(() => /38다1172/.test(document.querySelector("#pcar .no") && document.querySelector("#pcar .no").textContent));
    assert.deepStrictEqual(await btns(page), [["3시간할인", "2시간 30분 무료"]]);
    // 규칙: 16:00 정각부터 오늘 무료
    assert.deepStrictEqual(await page.evaluate(() => { const T = window.__deskTest; return [T.parkPlan("2026-10-05 15:59:59", false).type, T.parkPlan("2026-10-05 16:00:00", false).type, T.parkPlan("2026-10-05 15:59:00", true).type, T.parkPlan("2026-10-05 16:30:00", true).label]; }), ["3시간할인", "18시간할인", "5시간할인", "오늘 무료"]);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("주차 (평일): 무료 출차 — 차를 골라도 버튼 없이 '평일은 무료 출차' · 연속예약 손님 카드에도 주차 칸 없음", async () => {
  const browser = await launch();
  try {
    const page = await open(browser, "2026-10-06"); // 화요일
    await search(page, "5514");
    await page.click("#cars [data-act=car]");
    await page.waitForSelector("#pcar .no");
    assert.deepStrictEqual(await btns(page), []);
    assert.match(sp(await page.textContent("#pcar")), /평일은 무료 출차 — 주차 등록 안 해도 돼요/);
    const id = await page.evaluate(() => { const T = window.__deskTest, d = T.today(); const a = T.addBooking(d, "14:30", "평일연속", "010-2323-4545", 1, { prevDone: 2 }); T.addBooking(d, "16:30", "평일연속", "010-2323-4545", 1, { prevDone: 2 }); return a; });
    await page.click('.slot[data-s="870"]');
    await page.click(`.res[data-id="${id}"]`);
    assert.match(sp(await page.textContent("#sheet")), /연속예약/);
    assert.strictEqual(await page.$("#sheet .eparks"), null, "평일엔 연속이용 주차 칸 없음");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("주차 (연속이용 손님): 고객카드 맨 아래에서 차를 찾아 16시 전 [5시간 무료] · 16시 뒤 [오늘 무료] · 일행 차 여러 대 · 입장 뒤에도 더 · 연속예약이 아니면 칸 없음", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    // 연속예약이 아닌 손님 카드: 주차 칸 없음
    const one = await page.evaluate(() => { const T = window.__deskTest; return T.addBooking(T.today(), "15:00", "한타임", "010-3434-5656", 1, { prevDone: 1 }); });
    await page.click('.slot[data-s="900"]');
    await page.click(`.res[data-id="${one}"]`);
    assert.strictEqual(await page.$("#sheet .eparks"), null, "연속예약이 아니면 주차 칸 없음");
    await page.click("#sheet [data-act=close] >> nth=0");
    // 체험판 14:30 나연속 (★2타임 연속예약)
    await page.click('.slot[data-s="870"]');
    await page.click('.res:has-text("나연속")');
    assert.ok(await page.$("#sheet .eparks"), "연속예약 카드 맨 아래 주차");
    assert.match(sp(await page.textContent("#sheet .eparks")), /16시 전 입차 5시간 무료 · 16시 뒤 오늘 무료/);
    for (const k of "3456") await page.click(`#sheet [data-act=epKey][data-k="${k}"]`);
    await page.click("#sheet [data-act=epFind]");
    await page.waitForSelector("#sheet [data-act=epDisc]");
    const chip = (sel) => page.$$eval(sel, (cs) => cs.map((c) => [...c.children].map((x) => x.textContent.trim())));
    assert.deepStrictEqual(await chip("#sheet .eparks .epchip"), [["12가3456", "13:20 입차", "5시간 무료"], ["32우3456", "13:31 입차", "5시간 무료"]], "일행 차 두 대");
    assert.strictEqual(await page.inputValue("#car-q"), "3456", "오른쪽 아래 주차등록에도 같은 검색");
    // [등록 완료]가 화면 안에 보임 (창을 내리지 않아도)
    const foot = await page.$eval("#enter-done", (e) => { const r = e.getBoundingClientRect(), s = document.getElementById("sheet").getBoundingClientRect(); return r.bottom <= s.bottom + 1 && r.bottom <= window.innerHeight; });
    assert.ok(foot, "등록 완료 버튼이 보임");
    await page.click('#sheet .epchip:has-text("12가3456") [data-act=epDisc]');
    assert.match(sp(await page.textContent("#sheet .eparks")), /12가3456 5시간 무료 등록 중…/);
    await page.click('#sheet .epchip:has-text("32우3456") [data-act=epDisc]');
    const jobs = await page.evaluate(() => JSON.parse(localStorage.getItem("astana.parkJobs") || "[]").map((j) => [j.carNo, j.type]));
    assert.ok(jobs.length >= 1 && jobs.every(([, t]) => t === "5시간할인"), JSON.stringify(jobs));
    // 입장 (주차는 입장을 막지 않음)
    for (let i = 0; i < 6 && !(await page.$("#enter-done:not([disabled])")); i++) await page.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    await page.click("#enter-done");
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem("astana.parkJobs") || "[]")).length === 0, null, { timeout: 10000 });
    // 입장 뒤 카드를 다시 열면 등록한 차 ✓ · 16시 뒤 입차한 일행 차도 더 (오늘 무료)
    await page.click('.slot[data-s="870"]');
    await page.click('.res:has-text("나연속")');
    assert.deepStrictEqual(await page.$$eval("#sheet .eparks .epchip.done", (cs) => cs.map((c) => c.textContent.replace(/\s+/g, " ").trim())), ["12가3456 5시간 무료 ✓", "32우3456 5시간 무료 ✓"], "등록한 차 ✓");
    // 창이 열린 뒤 30ms 에 [닫기]로 커서가 감 (focusFirst) — 그 뒤에 차량번호 칸을 눌러 넣고 Enter (바쁠 때 먼저 치면 Enter 가 [닫기]로 감)
    await page.waitForFunction(() => document.activeElement && document.getElementById("sheet").contains(document.activeElement));
    await page.click("#ep-q");
    await page.fill("#ep-q", "1172");
    await page.press("#ep-q", "Enter");
    await page.waitForSelector('#sheet .epchip:has-text("208라1172") [data-act=epDisc]');
    assert.deepStrictEqual(await chip("#sheet .eparks .epchip:not(.done)"), [["38다1172", "10:05 입차", "5시간 무료"], ["208라1172", "23:12 입차", "오늘 무료"]], "16시 뒤 입차(전날 밤) = 오늘 무료");
    await page.click('#sheet .epchip:has-text("208라1172") [data-act=epDisc]');
    assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("astana.parkJobs") || "[]").map((j) => [j.carNo, j.type])), [["208라1172", "18시간할인"]]);
    const parks = await page.evaluate(() => window.__deskTest.holders().find((h) => h.name === "나연속").parks.map((r) => [r.no, r.type]));
    assert.deepStrictEqual(parks, [["12가3456", "5시간할인"], ["32우3456", "5시간할인"], ["208라1172", "18시간할인"]], "등록한 차는 그 예약에 남음 (그날 파일 · 다시 켜도)");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("주차등록 제목 옆 안내 (직원 제안 12/01): 공휴일 '공휴일! 주차 등록 하세요' · 토 · 일 '주말! 주차 등록 하세요'(빨강) · 평일 '평일 · 무료 출차 (등록 안 함)'(흐리게)", async () => {
  const browser = await launch();
  try {
    for (const [day, text, off] of [["2026-10-05", "공휴일! 주차 등록 하세요", false], ["2026-12-05", "주말! 주차 등록 하세요", false], ["2026-12-01", "평일 · 무료 출차 (등록 안 함)", true]]) {
      const page = await open(browser, day);
      const r = await page.$eval("#parkday", (e) => ({ hidden: e.hidden, text: e.textContent, off: e.classList.contains("off") }));
      assert.deepStrictEqual(r, { hidden: false, text, off }, day);
      assert.deepStrictEqual(page.errs, []);
    }
  } finally {
    await browser.close();
  }
});
