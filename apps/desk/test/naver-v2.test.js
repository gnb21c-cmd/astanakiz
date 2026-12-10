/* 네이버 새 판 예약현황 표 (사장님 12/10 — 16:27 네이버 새 판 261210-1627 부터 데스크가 불러오기 · 이용완료를 못 함)
   보이는 화면은 예전과 같은데 표 모양(칸 이름표)이 바뀜: 예전 Calendar__week-cell-daily-row 줄 · .time · .number
   → 새 CalendarTable__calendar-table 격자 하나에 [모서리][상품 이름 칸 × N] 다음 줄마다 [n회차][칸 × N] · 칸 = EpisodeTime '오후 5:00' + CalendarStatusButton(숫자 __count)
   가짜 화면 mock/naver.html ?v2=1 (사장님 진단 파일의 표 구조 · 손님 정보 없음) 에서 naver-sync 그대로: 하루 읽기 · 시간 칸 숫자 · 이용완료 · 판매 수량 */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { NaverSync } = require("../src/naver-sync");

let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  ({ chromium } = require("/opt/node-tools/node_modules/playwright"));
}
const MOCK = "file://" + path.join(__dirname, "..", "mock", "naver.html");

async function open(extra) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await browser.newPage();
  await page.goto(MOCK);
  await page.evaluate(() => localStorage.clear());
  await page.goto(MOCK + "?view=calendar" + extra);
  return { browser, page, sync: new NaverSync((code) => page.evaluate(code), { urls: { list: MOCK + "?view=list" + extra, calendar: MOCK + "?view=calendar" + extra } }) };
}
const pick = (r) => ({ n: r.bookings.length, slots: r.slots.map((s) => `${s.product.slice(0, 2)} ${s.time} ${s.cap}/${s.conf}/${s.done}`).join(" · "), b: r.bookings.map((b) => [b.no, b.name, b.time, b.status, b.qty, b.doneCount]).sort() });

test("새 판 표 (12/10): 예전 표와 같은 예약 · 시간 칸 숫자를 읽음 · 이용완료 · 판매 수량도 새 표에서", async () => {
  const a = await open("");
  const b = await open("&v2=1");
  try {
    assert.strictEqual(await b.page.locator('[class*="CalendarTable__calendar-table"]').count(), 1, "가짜 화면이 새 표 모양");
    assert.strictEqual(await b.page.locator('[class*="Calendar__week-cell-daily-row"]').count(), 0, "예전 줄 이름표 없음");
    const r1 = await a.sync.loadDay("2026-10-05");
    const r2 = await b.sync.loadDay("2026-10-05");
    assert.ok(r1.ok, r1.why);
    assert.ok(r2.ok, r2.why);
    assert.ok(r2.bookings.length > 0 && r2.slots.length > 0, "새 표에서 예약 · 칸을 읽음");
    assert.deepStrictEqual(pick(r2), pick(r1), "예전 표와 똑같이 읽음");
    // 이용완료 (확정 손님 하나)
    const one = r2.bookings.find((x) => x.status === "확정" && x.pay !== "입금대기");
    const c = await b.sync.complete({ day: "2026-10-05", no: one.no, time: one.time, product: one.product, name: one.name });
    assert.ok(c.ok, JSON.stringify(c));
    const r3 = await b.sync.loadDay("2026-10-05");
    assert.strictEqual(r3.bookings.find((x) => x.no === one.no).status, "완료", "새 표에서 이용완료");
    // 판매 수량 (예약가능 · 잔여예약 단추 → 예약가능 설정)
    const s = r3.slots.find((x) => x.time === "15:00" && /1시간 50분/.test(x.product));
    const cap = await b.sync.setCap({ day: "2026-10-05", product: s.product, time: "15:00", n: s.cap + 1 });
    assert.ok(cap.ok, JSON.stringify(cap));
    const r4 = await b.sync.loadDay("2026-10-05");
    assert.strictEqual(r4.slots.find((x) => x.time === "15:00" && /1시간 50분/.test(x.product)).cap, s.cap + 1, "새 표에서 판매 수량 바뀜");
  } finally {
    await a.browser.close();
    await b.browser.close();
  }
});
