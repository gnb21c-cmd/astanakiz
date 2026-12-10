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

/* 오른쪽 예약정보 카드의 이름표가 바뀌어도 (12/10 — 네이버가 예약현황 표 이름표를 통째로 바꿨듯 카드도 언제든 바꿀 수 있음 · 주말에 멈추면 위험 · 사장님)
   가짜 화면 ?panel2=1 = List__contents-box · Summary__ · BookingListTab__ · text-info · data-tst_ 가 모두 다른 이름
   → 데스크는 글자가 딱 '예약번호'인 칸에서 위로 올라가 카드 한 장을 찾음 (다른 '예약번호' · 탭 줄 · [닫기]를 품기 직전까지) */
const all = (r) => JSON.stringify(r.bookings.map((b) => [b.no, b.name, b.phone, b.time, b.status, b.qty, b.doneCount, b.cancelCount, b.qtyCut, b.qtySrc, b.qtyBooked]).sort());
for (const [label, base] of [["새 표", "&v2=1"], ["예전 표", ""]]) {
  test(`카드 이름표가 바뀌어도 (${label}): 하루 읽기 · 목록 카드 이용완료 · 부분취소 상세 열기 · 결제한 예약 전액 취소 · 1건 칸 이용완료가 그대로`, async () => {
    const a = await open(base + "&partial=1");
    const b = await open(base + "&partial=1&panel2=1");
    try {
      const r1 = await a.sync.loadDay("2026-10-05");
      const r2 = await b.sync.loadDay("2026-10-05");
      assert.ok(r1.ok, r1.why);
      assert.ok(r2.ok, r2.why);
      assert.ok(r2.bookings.length >= 5, "카드를 읽음");
      assert.strictEqual(all(r2), all(r1), "이름표가 바뀐 카드도 똑같이 읽음 (이름 · 전화 · 상태 · 수량 · 방문 횟수 · 부분취소 장수)");
      assert.deepStrictEqual(pick(r2), pick(r1));
      assert.ok(r2.bookings.some((x) => x.qtyCut > 0 && x.qtySrc === "detail"), "부분취소 장수를 예약 상세에서 읽음 (카드 손님 칸 누르기)");
      // 같은 칸에 확정이 둘 이상 = 목록 카드 (1건이면 상세정보가 바로 뜸)
      const many = r2.bookings.filter((x) => x.status === "확정" && x.pay !== "입금대기" && r2.bookings.filter((y) => y.status === "확정" && y.time === x.time && y.product === x.product).length >= 2);
      assert.ok(many.length, "목록 카드 칸이 있음");
      const one = many[0];
      // 목록 카드 하나하나 (상태 · 이름 · 전화 · 예약번호 · 수량 · 방문 횟수 · [이용완료] 있음)도 똑같이
      const cardsOf = async (x) => { const o = await x.sync.openSlot(one.product, one.time, "확정"); assert.ok(o.ok, JSON.stringify(o)); return x.page.evaluate(() => JSON.stringify(window.__naver.read().cards)); };
      const c1 = await cardsOf(a), c2 = await cardsOf(b);
      assert.ok(JSON.parse(c2).length >= 2 && JSON.parse(c2).every((x) => x.status === "확정" && x.canComplete), c2);
      assert.strictEqual(c2, c1, "이름표가 바뀐 목록 카드도 똑같이 읽음");
      const c = await b.sync.complete({ day: "2026-10-05", no: one.no, time: one.time, product: one.product, name: one.name });
      assert.ok(c.ok, JSON.stringify(c));
      const r3 = await b.sync.loadDay("2026-10-05");
      assert.strictEqual(r3.bookings.find((x) => x.no === one.no).status, "완료", "이름표가 바뀐 목록 카드에서 이용완료");
      assert.strictEqual(r3.bookings.filter((x) => x.status === "완료").length, r2.bookings.filter((x) => x.status === "완료").length + 1, "다른 손님은 그대로");
      // 결제한 예약 취소 (BC 쓰리아웃 [전액 취소]): 목록 카드의 [예약취소] → '예약 취소'(환불기준) 화면 → 전액환불 → [예약 취소]
      const alone = (x, r) => r.bookings.filter((y) => y.status === "확정" && y.time === x.time && y.product === x.product).length === 1;
      const single = r3.bookings.find((x) => x.status === "확정" && x.pay !== "입금대기" && alone(x, r3));
      assert.ok(single, "확정이 1건인 칸");
      const paid = r3.bookings.find((x) => x.status === "확정" && x.pay !== "입금대기" && x.no !== one.no && x.no !== single.no);
      assert.ok(paid, "취소해 볼 결제한 예약");
      const k = await b.sync.cancelPaid({ day: "2026-10-05", time: paid.time, product: paid.product, no: paid.no, qty: paid.qty });
      assert.ok(k.ok, JSON.stringify(k));
      const refund = await b.page.evaluate((no) => JSON.parse(localStorage.getItem("mockNaver3"))["2026-10-05"].find((x) => x.no === no).refund, paid.no);
      assert.strictEqual(refund, "full", "이름표가 바뀐 화면에서도 전액환불로 취소");
      // 예약이 1건인 칸 (사장님 화면 12/11): 새 판은 상세정보가 바로 뜨지 않고 탭 + 목록 카드 한 장 → 그 카드로 이용완료
      const o1 = await b.sync.openSlot(single.product, single.time, "확정");
      assert.ok(o1.ok, JSON.stringify(o1));
      const st = await b.page.evaluate(() => window.__naver.read().cards.map((c) => [c.no, c.status, c.detail, c.canComplete]));
      assert.deepStrictEqual(st, [[single.no, "확정", label === "새 표" ? false : true, true]], "1건 칸 = 새 표는 목록 카드 한 장 · 예전 표는 상세정보");
      const k1 = await b.sync.complete({ day: "2026-10-05", no: single.no, time: single.time, product: single.product, name: single.name });
      assert.ok(k1.ok, JSON.stringify(k1));
      assert.strictEqual((await b.sync.loadDay("2026-10-05")).bookings.find((x) => x.no === single.no).status, "완료", "1건 칸도 이용완료");
    } finally {
      await a.browser.close();
      await b.browser.close();
    }
  });
}
