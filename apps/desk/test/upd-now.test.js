/* 맨 위 [새 판 바로 적용] (사장님 12/01 — "업데이트 준비가 다 되면 데스크에서 강제로 실행하는 버튼")
   - 새 판을 다 받으면(ready) 맨 위 줄에 늘 보임 ([30분 뒤에]를 눌러도) · 바꾸는 중엔 '바꾸는 중…'(못 누름) · 받기 전 · 최신이면 없음
   - 누르면 force 로 바로 (톡톡 보내기 · 재고 자동 오픈 중이면 확인 한 번) · 위 띠 · 운영 설정의 [지금 바꾸기]도 같음
   - 실제 바꾸기(데스크만 다시 켬)는 updater.test.js · 빌드 때 앱 점검 smoke-force */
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

test("맨 위 [새 판 바로 적용]: 받아 두면 늘 보임 · 하던 일이 있으면 확인 뒤 force 로 · 바꾸는 중엔 못 누름 · 없으면 숨김", async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [], dialogs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
    // 설치한 앱의 window.desk.update 를 흉내 (apply 에 넘긴 값을 기록)
    await page.addInitScript(() => {
      window.__applied = [];
      window.desk = { update: { status: async () => ({ state: "latest", current: "2.44" }), onState: (cb) => { window.__updCb = cb; }, apply: async (o) => { window.__applied.push(o); return { ok: true }; }, later: async () => ({}), check: async () => ({}) } };
    });
    await page.goto(DESK);
    const nb = () => page.$eval("#updnow", (e) => ({ hidden: e.hidden, text: e.innerText.replace(/\s+/g, " ").trim(), disabled: e.disabled }));
    assert.strictEqual((await nb()).hidden, true, "최신이면 없음");
    await page.evaluate(() => window.__updCb({ state: "ready", version: "2.45", current: "2.44", wait: "", applyAt: Date.now() + 60000, laterUntil: 0 }));
    assert.deepStrictEqual(await nb(), { hidden: false, text: "새 판 2.45 바로 적용", disabled: false });
    // [30분 뒤에]를 눌러 띠가 숨어도 맨 위 버튼은 그대로
    await page.evaluate(() => window.__updCb({ state: "ready", version: "2.45", current: "2.44", wait: "", applyAt: 0, laterUntil: Date.now() + 1800000 }));
    assert.strictEqual(await page.$eval("#updbar", (e) => e.hidden), true);
    assert.strictEqual((await nb()).hidden, false);
    await page.click("#updnow");
    assert.deepStrictEqual(await page.evaluate(() => window.__applied), [{ force: true }]);
    assert.deepStrictEqual(dialogs, [], "하던 일이 없으면 묻지 않음");
    // 톡톡 보내는 중: 확인 한 번 뒤 force
    await page.evaluate(() => window.__updCb({ state: "ready", version: "2.45", current: "2.44", wait: "톡톡 보내는 중", applyAt: 0, laterUntil: 0 }));
    await page.click("#updnow");
    assert.match(dialogs[0], /지금 톡톡 보내는 중이에요[\s\S]*바꿀까요/);
    assert.deepStrictEqual(await page.evaluate(() => window.__applied), [{ force: true }, { force: true }]);
    // 위 띠의 [지금 바꾸기]도 같은 동작
    await page.evaluate(() => window.__updCb({ state: "ready", version: "2.45", current: "2.44", wait: "", applyAt: Date.now() + 60000, laterUntil: 0 }));
    await page.click("#updbar [data-act=updForce]");
    assert.strictEqual(await page.evaluate(() => window.__applied.length), 3);
    // 바꾸는 중
    await page.evaluate(() => window.__updCb({ state: "applying", version: "2.45", current: "2.44" }));
    assert.deepStrictEqual(await nb(), { hidden: false, text: "ver.2.45 바꾸는 중…", disabled: true });
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
