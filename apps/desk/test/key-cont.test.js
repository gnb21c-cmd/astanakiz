/* 연속이용 열쇠 번호 ① (사장님 12/29 — "일반 1시간 50분 이용자는 1 이렇게 나타내고 연속이용자 키 번호는 ① 이렇게")
   - 열쇠마다 이용시간이 한 타임(1시간 50분 · 숏타임은 그 시간)보다 30분 이상 길면 숫자에 동그라미 테두리 (열쇠판 · 예약 카드 열쇠 · 열쇠 창 제목)
   - 연속예약(14:30 2장 + 16:30 1장 → 3시간 50분 열쇠만 ① · 1시간 50분 열쇠는 1) · [+1타임] → ① · 반납 시각 10분 늦춤은 그대로 · 무제한(18:00 입장)은 아님
   - 사무실 PC 화면(현장 화면 거울)도 같게
   체험판 · 지어낸 손님 */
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

async function enter(page, slot, sel) {
  await page.click(`.slot[data-s="${slot}"]`);
  await page.click(sel);
  for (let i = 0; i < 6 && !(await page.$("#enter-done:not([disabled])")); i++) await page.click(".kpick button:not([disabled]):not(.on) >> nth=0");
  await page.click("#enter-done");
}
/** 열쇠판에서 동그라미가 있는 열쇠 번호들 */
const circled = (page) => page.$$eval("#keys .key b.kc", (els) => els.map((e) => Number(e.textContent)).sort((a, b) => a - b));
const keysOf = (page, re) => page.evaluate((r) => window.__deskTest.holders().filter((h) => new RegExp(r).test(h.name)).flatMap((h) => h.keys), re);

test("연속이용 열쇠 ①: 연속예약은 이어지는 열쇠만 · 1시간 50분 열쇠는 그대로 · 예약 카드 · 열쇠 창 제목 · 설명 · [+1타임] · 10분 늦춤 · 무제한 · 사무실 PC 화면", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.evaluate(() => window.__deskTest.setNow(14 * 60 + 25));
    // 견본 연속예약: 나연속 14:30 2장 + 16:30 1장 → 열쇠 1개 3시간 50분 · 1개 1시간 50분
    await enter(page, 870, '.res:has-text("나연속")');
    const [kLong, kOne] = await keysOf(page, "나연속");
    const use = await page.evaluate(([a, b]) => { const T = window.__deskTest, h = T.holders().find((x) => x.keys.includes(a)); return [T.useOf(h, a), T.useOf(h, b)]; }, [kLong, kOne]);
    assert.deepStrictEqual(use, [230, 110], "앞 열쇠 3시간 50분 · 뒤 열쇠 1시간 50분");
    assert.deepStrictEqual(await circled(page), [kLong], "이어지는 열쇠만 ①");
    assert.match(await page.getAttribute(`#keys .key[data-k='${kLong}']`, "aria-label"), /연속이용/);
    assert.doesNotMatch(await page.getAttribute(`#keys .key[data-k='${kOne}']`, "aria-label"), /연속이용/);
    // 45번 오른쪽 설명 ('테두리' 줄 끝 — 첫 줄은 분실이 생기면 꽉 참) · 글자가 안 잘림
    assert.match(await page.textContent("#keys .legend .row:last-child"), /테두리.*연속$/);
    assert.deepStrictEqual(await page.$$eval("#keys .legend .row", (e) => e.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent)), [], "설명 글자가 안 잘림");
    // 예약 카드 열쇠 (14:30 칸)
    const chips = await page.$$eval('.res:has-text("나연속") .kchip', (els) => els.map((e) => [Number(e.textContent), e.classList.contains("kc")]));
    assert.deepStrictEqual(chips.sort((a, b) => a[0] - b[0]), [[kLong, true], [kOne, false]].sort((a, b) => a[0] - b[0]), "카드 열쇠도 이어지는 열쇠만 ①");
    // 열쇠 창 제목
    await page.click(`#keys .key[data-k='${kLong}']`);
    assert.deepStrictEqual(await page.$$eval("#sheet-title .kc", (els) => els.map((e) => Number(e.textContent))), [kLong], "열쇠 창 제목도 ①");
    assert.match((await page.textContent("#sheet-title")).replace(/\s+/g, " "), new RegExp(`^${kLong}, ${kOne}번 열쇠`), "제목 글은 그대로 (번호 · 쉼표)");
    await page.click("#sheet [data-act=close] >> nth=0");

    // 보통 손님 (1시간 50분) → 그대로 · 반납 10분 늦춤도 그대로 · [+1타임] → ①
    const before = await circled(page);
    const nId = await page.evaluate(() => { const T = window.__deskTest; return T.addBooking(T.today(), "14:30", "보통손님", "01066665555", 1, { prevDone: 2 }); });
    await enter(page, 870, `.res[data-id="${nId}"]`);
    const k1 = (await keysOf(page, "보통손님"))[0];
    assert.strictEqual(await page.evaluate((k) => { const T = window.__deskTest, h = T.holders().find((x) => x.keys.includes(k)); return T.useOf(h, k); }, k1), 110);
    assert.deepStrictEqual(await circled(page), before, "1시간 50분 손님 열쇠는 그대로 1");
    await page.click(`#keys .key[data-k='${k1}']`);
    await page.click('[data-act=endSlot][data-d="10"]');
    await page.click("[data-act=endDo]");
    assert.ok(!(await circled(page)).includes(k1), "반납 10분 늦춤은 연속이용 아님");
    await page.click("[data-act=plusSlot]");
    assert.ok((await circled(page)).includes(k1), "[+1타임] → ①");
    await page.click("#sheet [data-act=close] >> nth=0");

    // 무제한 (18:00 입장) → 동그라미 없음
    const u = await page.evaluate(() => { const T = window.__deskTest; const id = T.addBooking(T.today(), "18:00", "야간손님", "01055554444", 1, { prevDone: 1, naverProduct: "야간자유 입장권" }); T.setNow(1075); return id; });
    await enter(page, 1080, `.res[data-id="${u}"]`);
    const ku = (await keysOf(page, "야간손님"))[0];
    assert.strictEqual(await page.evaluate((k) => { const T = window.__deskTest, h = T.holders().find((x) => x.keys.includes(k)); return T.useOf(h, k); }, ku), null, "무제한");
    assert.ok(!(await circled(page)).includes(ku), "무제한 열쇠는 동그라미 없음");

    // 사무실 PC 화면 (현장 화면 거울) 도 같게
    const snap = await page.evaluate(() => JSON.stringify(window.__deskTest.sync.snap()));
    const B = await ctx.newPage();
    B.on("pageerror", (e) => errs.push(e.message));
    await B.goto(DESK);
    await B.evaluate(() => window.__deskTest.sync.demo(true));
    await B.evaluate((s) => { window.__deskTest.sync.apply(JSON.parse(s), window.__deskTest.today() + " 17:55"); window.__deskTest.setNow(1075); }, snap);
    assert.deepStrictEqual(await circled(B), await circled(page), "사무실 PC 열쇠판도 같은 열쇠에 ①");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
