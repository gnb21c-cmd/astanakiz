/* 찾기 칸 한글 조합 (사장님 11/30 — 고객 데이터베이스 찾기에 '이예은'을 치면 'ㅇㅣㅇㅖㅇㅡㄴ'으로 풀림 · "초중종성 결합 안돼")
   까닭: 찾기 칸을 칠 때마다 창 전체를 다시 그려 입력 칸이 새로 생기고 한글 입력기의 조합이 끊김
   → 찾기 칸(고객 데이터베이스 · BC 손님)은 칸은 그대로 두고 목록만 새로 · 조합 중에는 뒤에서 도는 다시 그리기도 조합이 끝난 뒤에
   시험은 Chromium 의 입력기 조합(Input.imeSetComposition → insertText)으로 실제 한글 입력처럼 · 지어낸 손님 */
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

/** 한글 입력기처럼: 음절마다 낱자를 모아 조합(초 → 초중 → 초중종) → 다음 음절을 시작하면 앞 음절이 확정 */
const SYL = { 이: ["ㅇ", "이"], 예: ["ㅇ", "예"], 은: ["ㅇ", "으", "은"], 홍: ["ㅎ", "호", "홍"], 길: ["ㄱ", "기", "길"], 동: ["ㄷ", "도", "동"] };
async function typeKo(page, cdp, word, between) {
  for (const ch of word) {
    for (const t of SYL[ch]) {
      await cdp.send("Input.imeSetComposition", { text: t, selectionStart: t.length, selectionEnd: t.length });
      if (between) await between();
    }
    await cdp.send("Input.insertText", { text: ch }); // 그 음절 확정
  }
}

test("찾기 칸 한글 조합: 고객 데이터베이스 · BC 손님 찾기에서 '이예은'이 낱자로 풀리지 않음 · 목록은 치는 대로 좁혀짐 · 조합 중 뒤에서 다시 그려도 그대로", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // 고객 데이터베이스에 손님 둘 (지난 날짜 예약 없는 손님으로 — 고객 데이터베이스에 방문이 남음)
    await page.evaluate(() => {
      const T = window.__deskTest;
      T.man.add({ day: "2026-10-01", slot: 840, name: "이예은", phone: "01011112222", qty: 1 });
      T.man.add({ day: "2026-10-02", slot: 840, name: "홍길동", phone: "01033334444", qty: 1 });
    });
    const cdp = await page.context().newCDPSession(page);
    await page.dblclick("#now");
    await page.click("[data-t=cust]");
    await page.click('[data-act=csub][data-s="db"]');
    await page.click("#db-q");
    const el0 = await page.$("#db-q");
    await typeKo(page, cdp, "이예은");
    assert.strictEqual(await page.inputValue("#db-q"), "이예은", "초 · 중 · 종성이 모여 '이예은' (낱자 'ㅇㅣㅇㅖㅇㅡㄴ' 아님)");
    assert.ok(await page.evaluate((e) => e === document.getElementById("db-q") && document.activeElement === e, el0), "찾기 칸은 그대로 (새로 안 생김) · 커서도 그대로");
    const list = (await page.textContent("#sheet .bclist")).replace(/\s+/g, " ");
    assert.match(list, /이\*은/, "찾은 손님");
    assert.doesNotMatch(list, /홍\*동/, "목록이 치는 대로 좁혀짐");
    // 조합 중에 뒤에서 창을 다시 그려도 (두 PC 연결 · 수량 조절 등) 조합이 안 끊김
    await page.fill("#db-q", "");
    await page.dispatchEvent("#db-q", "input");
    await typeKo(page, cdp, "홍길동", () => page.evaluate(() => window.__deskTest.renderSheet()));
    assert.strictEqual(await page.inputValue("#db-q"), "홍길동", "조합 중 다시 그리기는 조합이 끝난 뒤에");
    assert.match((await page.textContent("#sheet .bclist")).replace(/\s+/g, " "), /홍\*동/);
    // BC 손님 찾기 칸도 같음
    await page.click('[data-act=csub][data-s="bc"]');
    await page.click("#bc-q");
    await typeKo(page, cdp, "이예은");
    assert.strictEqual(await page.inputValue("#bc-q"), "이예은", "BC 손님 찾기도 조합 그대로");
    // 출근시확인 공지 칸 · 연락처 이름 칸(2.48 — 예전 메모장 자리)에 한글을 쓰는 중에 뒤에서 다시 그려도 그대로
    await page.click("[data-act=close]");
    await page.click("[data-act=ntOpen]");
    await page.click("#nt-text");
    await typeKo(page, cdp, "홍길동", () => page.evaluate(() => window.__deskTest.renderSheet()));
    assert.strictEqual(await page.inputValue("#nt-text"), "홍길동", "공지 칸도 조합 그대로");
    await page.click("[data-act=close]");
    await page.click("[data-act=ctOpen]");
    await page.click("#ct-name");
    await typeKo(page, cdp, "이예은", () => page.evaluate(() => window.__deskTest.renderSheet()));
    assert.strictEqual(await page.inputValue("#ct-name"), "이예은", "연락처 이름 칸도 조합 그대로");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
