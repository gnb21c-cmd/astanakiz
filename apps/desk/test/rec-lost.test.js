/* 고객 카드 → 분실시 정보등록 (사장님 12/08 — "분실열쇠정보를 일일이 기입하는 것이 아닌, 키 히스토리 → 사람별 박스 → 고객 카드 · 조치사항 · [분실 등록]")
   - 총 판매수(입장권 목록) → 손님 줄 → 고객 카드 맨 아래 '분실시 정보등록': 조치사항만 적고 [분실 등록] — 날짜 · 예약 시각 · 이름 · 전화번호는 그 기록에서
   - 열쇠가 여럿이면 잃어버린 번호를 고름 · 그 손님이 마지막으로 가져간 번호만 (그 뒤 다른 손님이 쓴 번호는 안 됨)
   - 예비키는 처음 '없음'(열쇠판 X) · [예비키 사용]이면 열쇠판에 그대로 · 손님이 아직 가진 열쇠면 반납 처리 · 사무실 PC 는 보기만
   지어낸 체험판 손님만 */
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

test("고객 카드에서 분실 등록: 조치사항만 적고 [분실 등록] · 손님 정보는 기록 그대로 · 열쇠 고르기 · 예비키 · 반납 처리 · 그 뒤 다른 손님이 쓴 열쇠 · 다시 켜도 그대로 · 사무실 PC 는 보기만", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.evaluate(() => { document.getElementById("golden").hidden = true; });
    const T = (f, a) => page.evaluate(f, a);
    const who = await T(() => { const h = window.__deskTest.holders().find((x) => x.name === "한지안"); return { keys: h.keys.slice(), slot: h.slot, phone: h.phone }; });
    assert.deepStrictEqual(who.keys, [26], "체험판 손님 (열쇠 1개)");
    const openCard = async (name) => {
      await page.click("#sold");
      await page.click(`.soldlist .srow:has-text("${name}") >> nth=0`);
      await page.waitForSelector("#sheet .reccard");
    };

    // ① 열쇠 하나: 번호를 고르지 않아도 됨 · 조치사항 → [분실 등록]
    await openCard("한지안");
    assert.match(sp(await page.textContent("#sheet .reclost")), /^분실시 정보등록 26번 열쇠/);
    assert.deepStrictEqual(await page.$$eval("#sheet [data-act=lkRecSpare]", (e) => e.map((x) => [x.textContent, x.getAttribute("aria-pressed")])), [["예비키 없음", "true"], ["예비키 사용", "false"]], "처음 = 예비키 없음");
    await page.fill("#rl-note", "통화함 · 토요일에 가져다 주신다고 함");
    await page.click("[data-act=lkRec]");
    assert.match(await page.textContent("#toast"), /26번 분실 등록 — 한지안 · 예비키 없음 · 열쇠판 X/);
    const L1 = (await T(() => window.__deskTest.memo().lost)).find((x) => x.key === 26);
    const today = await T(() => window.__deskTest.today());
    assert.deepStrictEqual({ day: L1.day, time: L1.time, name: L1.name, plan: L1.plan, spare: L1.spare, talk: L1.talk, back: L1.back, phone: L1.phone },
      { day: today, time: `${String(Math.floor(who.slot / 60)).padStart(2, "0")}:${String(who.slot % 60).padStart(2, "0")}`, name: "한지안", plan: "통화함 · 토요일에 가져다 주신다고 함", spare: "none", talk: false, back: "", phone: who.phone.replace(/\D/g, "") }, "손님 정보는 기록 그대로");
    assert.ok(!(await T(() => window.__deskTest.holders().some((h) => h.name === "한지안"))), "손님이 가진 열쇠 → 반납 처리 (퇴장)");
    assert.match(await page.getAttribute('#keys .key[data-k="26"]', "class"), /\bgone\b/, "열쇠판 X");
    assert.match(sp(await page.textContent("#sheet .reclost")), /26번 분실 중 · \d\d:\d\d 등록 · 통화함 · 토요일에 가져다 주신다고 함/, "카드에 분실 중");
    assert.strictEqual(await page.locator("#sheet [data-act=lkRec]").count(), 0, "다시 등록 단추 없음");
    await page.click("#sheet [data-act=close] >> nth=0");
    // 분실키 창에도 조치 · 전화번호
    await page.click("[data-act=lkOpen]");
    assert.match(sp(await page.textContent(".lklist")), /26번\s*예비키 없음 — 열쇠판 X\s*한지안 · .* 예약 조치: 통화함 · 토요일에 가져다 주신다고 함 · ☎ 010-/);
    await page.click("#sheet [data-act=close] >> nth=0");

    // ② 열쇠 둘: 번호를 골라야 · 예비키 사용
    await openCard("황수아");
    assert.deepStrictEqual(await page.$$eval("#sheet [data-act=lkRecKey]", (e) => e.map((x) => x.textContent)), ["9번", "10번"]);
    assert.strictEqual(await page.isDisabled("#sheet [data-act=lkRec]"), true, "번호를 고르기 전엔 못 누름");
    await page.fill("#rl-note", "모름");
    await page.click('#sheet [data-act=lkRecKey][data-k="10"]');
    assert.strictEqual(await page.inputValue("#rl-note"), "모름", "골라도 쓰던 조치사항 그대로");
    await page.click('#sheet [data-act=lkRecSpare][data-v="use"]');
    await page.click("[data-act=lkRec]");
    assert.match(await page.textContent("#toast"), /10번 분실 등록 — 황수아 · 예비키 사용/);
    assert.deepStrictEqual(await T(() => window.__deskTest.holders().find((h) => h.name === "황수아").keys), [9], "9번은 그대로");
    assert.doesNotMatch(await page.getAttribute('#keys .key[data-k="10"]', "class"), /\bgone\b/, "예비키 사용 = 열쇠판 그대로");
    assert.match(await page.textContent('#keys .key[data-k="10"]'), /예비/);
    await page.click("#sheet [data-act=close] >> nth=0");

    // ③ 그 뒤 다른 손님이 쓴 열쇠: 오유나 6번 반납 → 현장 손님이 6번 → 오유나 카드에서는 못 함
    await T(() => { const t = window.__deskTest, h = t.holders().find((x) => x.name === "오유나"); t.returnKeys(h.id, [6]); t.walkin("01055556666", [6], 14 * 60 - 5, 14 * 60); });
    await openCard("오유나");
    assert.strictEqual(await page.locator("#sheet [data-act=lkRec]").count(), 0, "등록 단추 없음");
    assert.match(sp(await page.textContent("#sheet .reclost")), /6번 — 그 뒤 다른 손님이 썼어요/);
    await page.click("#sheet [data-act=close] >> nth=0");

    // ④ 다시 켜도 그대로 · ⑤ 사무실 PC 는 보기만
    await page.reload();
    await page.evaluate(() => { document.getElementById("golden").hidden = true; });
    assert.deepStrictEqual((await T(() => window.__deskTest.memo().lost)).map((x) => [x.key, x.name, x.spare]).sort(), [[10, "황수아", "use"], [26, "한지안", "none"]]);
    await T(() => window.__deskTest.sync.demo(true));
    await openCard("황수아");
    assert.match(sp(await page.textContent("#sheet .reclost")), /10번 분실 중 · \d\d:\d\d 등록 · 모름\s*분실 등록은 현장 POS 에서 해요/);
    assert.strictEqual(await page.locator("#sheet [data-act=lkRec]").count(), 0);
    for (const a of ["lkRec", "lkRecKey", "lkRecSpare"]) assert.strictEqual(await T((x) => window.__deskTest.sync.gate(x), a), false, a);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
