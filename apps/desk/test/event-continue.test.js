/* 이어지는 재방문 이벤트 (사장님 2027-01-02 — 같은 아이디로 20일 안에 다시 왔는데 '이벤트 도전 시작'
   "더블함박스테이크로 상품만 바뀐 것 · 기존에 도전 시작했거나 20일 안에 이어 오던 손님 모두 그대로 · 년도가 바뀌었다고 끊기면 안 됨")
   - 시작일을 새로 정해 다시 켜면 장부가 새로 시작됨 → 그 전 이벤트가 새 시작일 전 재방문 기한(일) 안에 끝났으면 한 이벤트로 이어 봄
   - 지난 방문 · 네이버 지난 예약 · 재방문 안내 · 보고 앱 성공 수 모두 이어진 첫 시작일부터 · 기한보다 오래 쉬고 연 이벤트는 따로 */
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

test("이어지는 이벤트: 새 시작일(10/5)로 다시 켜도 전 기간(9/1 ~ 10/4) 장부 · 네이버 지난 예약으로 20일 안이면 '도전 성공' · 기한 지난 손님은 '도전 시작' · 끊긴 설정과 견줌 · 설정 화면 · 재방문 안내 · 보고 앱 성공 수", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK); // 체험판 10/5 13:50
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const cfg = (past) => page.evaluate((p) => { const T = window.__deskTest; T.evLoadCfg({ ver: 2, on: true, from: "2026-10-05", to: "2026-11-30", days: 20, gift: "더블함박스테이크", past: p }); T.setNow(830); }, past);
    await cfg([{ from: "2026-09-01", to: "2026-10-04" }]);
    const ids = await page.evaluate(() => {
      const T = window.__deskTest, F = "2026-09-01";
      // 전 기간 장부 (지어낸 손님)
      T.evLine({ at: "2026-09-20 11:00", day: "2026-09-20", no: "old-a", k: "x", name: "나시험", phone: "01090001111", prev: 1, n: 2, base: 1, st: "안내", due: "2026-10-04" }, F); // 15일 전 (종료일로 잘린 기한 10/4)
      T.evLine({ at: "2026-09-10 11:00", day: "2026-09-10", no: "old-b", k: "x", name: "다기한", phone: "01090002222", prev: 2, n: 3, base: 2, st: "안내", due: "2026-09-30" }, F); // 25일 전 — 기한 지남
      T.evLine({ at: "2026-09-22 15:00", day: "2026-09-22", no: "old-c", k: "x", name: "한지우", phone: "01055550001", prev: 4, n: 5, base: 4, st: "안내", due: "2026-10-04" }, F); // 마지막 날 10/12 → 오늘 8일 남음 (재방문 안내)
      T.evLine({ at: "2026-09-15 12:00", day: "2026-09-15", no: "old-d", k: "x", name: "송다아", phone: "01055550002", prev: 5, n: 6, base: 4, st: "성공", due: "2026-10-04" }, F); // 전 기간 성공 1
      const t = T.today();
      return {
        a: T.addBooking(t, "14:30", "나*험", "***-****-1111", 1, { prevDone: 2 }), // 가린 손님 — 이름 첫 · 끝 + 뒷 4자리로 전 장부와 이어짐
        b: T.addBooking(t, "14:30", "다기한", "010-9000-2222", 1, { prevDone: 3 }),
        c: T.addBooking(t, "14:30", "라*네", "***-****-3333", 1, { prevDone: 1, past: ["2026-09-28", "2026-08-15"] }), // 장부엔 없고 네이버 지난 예약만 (같은 아이디)
      };
    });
    await page.click('.slot[data-s="870"]');
    const label = (id) => page.evaluate((x) => document.querySelector(`.res[data-id="${x}"] .visits`).innerText.replace(/\s+/g, " ").trim(), id);
    assert.strictEqual(await label(ids.a), "이벤트 도전 성공", "전 기간 9/20 → 오늘 15일 만 (장부)");
    assert.strictEqual(await label(ids.b), "이벤트 도전 시작", "9/10 → 25일 — 기한 지남");
    assert.strictEqual(await label(ids.c), "이벤트 도전 성공", "네이버 지난 예약 9/28 (이어진 첫 시작일 9/1 부터 봄)");
    assert.match(await page.getAttribute(`.res[data-id="${ids.a}"] .visits .evcoupon`, "title"), /이벤트 도전 성공 · 더블함박스테이크/);
    // 입장권(영수증)도 성공
    assert.deepStrictEqual(await page.evaluate((x) => { const T = window.__deskTest, b = T.bk(x), e = T.evOf(b); return [e.st, e.last, e.due]; }, ids.a), ["성공", "2026-09-20", "2026-10-25"]);
    // 재방문 안내: 전 기간 손님 한지우 (마지막 날 10/12 · 오늘 포함 8일)
    const rev = await page.evaluate(() => (window.__deskTest.rev.targets()[8] || []).map((x) => x.name));
    assert.ok(rev.includes("한지우"), "전 기간 장부 손님도 재방문 안내 " + JSON.stringify(rev));
    // 보고 앱 성공 수: 이어진 첫 시작일부터 누적
    const st = await page.evaluate(() => window.__deskTest.evsPayload().revisit);
    assert.deepStrictEqual([st.from, st.total, st.days["2026-09-15"]], ["2026-09-01", 1, 1]);
    // 설정 화면: 이어진 이벤트
    await page.dblclick("#now"); await page.click('[data-t="event"]');
    assert.match(await page.innerText("#sheet .evstate"), /진행 중 — [\s\S]*이어진 이벤트 — 9월 1일부터 한 이벤트로 \(지난 방문 · 기한 · 도전 중인 손님 그대로\)/);
    await page.click("#sheet .x");

    // 견줌 ① 예전(끊김) — 전 기간 기록이 없다고 보면 모두 '도전 시작'이었음
    await cfg([]);
    await page.click('.slot[data-s="870"]');
    assert.strictEqual(await label(ids.a), "이벤트 도전 시작");
    assert.strictEqual(await label(ids.c), "이벤트 도전 시작", "네이버 지난 예약도 지금 시작일(10/5)부터만 봤음");
    // 견줌 ② 기한(20일)보다 오래 쉬고 연 이벤트 (9/1 ~ 9/14 → 10/5) — 따로
    await cfg([{ from: "2026-09-01", to: "2026-09-14" }]);
    await page.click('.slot[data-s="870"]');
    assert.strictEqual(await label(ids.a), "이벤트 도전 시작", "21일 넘게 쉰 뒤 새로 연 이벤트는 이어지지 않음");
    // ③ 기한 안에 잠깐 쉬었다 연 이벤트 (9/1 ~ 9/30 → 10/5 · 4일 쉼) — 이어짐 (해가 바뀌는 날 꺼졌다 다음 날 다시 켠 경우)
    await cfg([{ from: "2026-09-01", to: "2026-09-30" }]);
    await page.click('.slot[data-s="870"]');
    assert.strictEqual(await label(ids.a), "이벤트 도전 성공");
    // ④ 여러 번 이어 켠 이벤트 (8/1 ~ 8/31 → 9/1 ~ 10/4 → 10/5)
    await page.evaluate(() => window.__deskTest.evLine({ at: "2026-08-30 10:00", day: "2026-08-30", no: "old-e", k: "x", name: "고은아", phone: "01055550003", prev: 1, n: 2, base: 1, st: "안내", due: "2026-09-19" }, "2026-08-01"));
    await cfg([{ from: "2026-08-01", to: "2026-08-31" }, { from: "2026-09-01", to: "2026-10-04" }]);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.evsPayload().revisit.from), "2026-08-01", "두 번 이어진 것도 첫 시작일부터");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("이어지는 이벤트 — 새 기간 적용: 종료일(10/4)이 지난 다음 날 시작일을 새로 정해 켜면 전 장부는 지난 이벤트로 남고 이어짐 알림", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.evaluate(() => {
      const T = window.__deskTest;
      T.evLoadCfg({ ver: 2, on: true, from: "2026-09-01", to: "2026-10-04", days: 20, gift: "수제돈까스", past: [] });
      T.evLine({ at: "2026-09-20 11:00", day: "2026-09-20", no: "old-a", k: "x", name: "나시험", phone: "01090001111", prev: 1, n: 2, base: 1, st: "안내", due: "2026-10-04" }, "2026-09-01");
      T.setNow(830);
    });
    await page.dblclick("#now"); await page.click('[data-t="event"]');
    assert.match(await page.innerText("#sheet .evstate"), /끝남/, "종료일 10/4 가 지나 끝남");
    await page.fill("#ev-from", "2026-10-05");
    await page.fill("#ev-to", "2026-11-30");
    await page.fill("#ev-gift", "더블함박스테이크");
    await page.click("#sheet [data-act=evApply]");
    assert.match(await page.textContent("#toast"), /이벤트 .* — 전 기간에서 이어져요 \(도전 중인 손님 · 기한 그대로 · 9월 1일부터 한 이벤트\)/);
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.EV_().past), [{ from: "2026-09-01", to: "2026-10-04" }]);
    await page.click("#sheet .x");
    const id = await page.evaluate(() => { const T = window.__deskTest; return T.addBooking(T.today(), "14:30", "나*험", "***-****-1111", 1, { prevDone: 2 }); });
    await page.click('.slot[data-s="870"]');
    const lab = () => page.evaluate((x) => document.querySelector(`.res[data-id="${x}"] .visits`).innerText.trim(), id);
    assert.strictEqual(await lab(), "이벤트 도전 성공");
    // '전 이벤트에서 이어 보기' (기본 켬) — 일부러 새로 시작하는 이벤트면 끄기 → 따로 · 다시 켜면 이어짐
    await page.dblclick("#now"); await page.click('[data-t="event"]');
    assert.match(await page.innerText("#sheet .evlink"), /전 이벤트\(9월 1일 ~ 10월 4일\)에서 이어 보기/);
    assert.ok(await page.isChecked("#ev-link"));
    await page.uncheck("#ev-link");
    assert.match(await page.textContent("#toast"), /전 이벤트와 따로 봐요/);
    assert.doesNotMatch(await page.innerText("#sheet .evstate"), /이어진 이벤트/);
    await page.click("#sheet .x");
    assert.strictEqual(await lab(), "이벤트 도전 시작", "따로 보면 새 도전");
    await page.dblclick("#now"); await page.click('[data-t="event"]');
    await page.check("#ev-link");
    assert.match(await page.textContent("#toast"), /전 이벤트\(9월 1일부터\)에서 이어 봐요/);
    await page.click("#sheet .x");
    assert.strictEqual(await lab(), "이벤트 도전 성공");
    assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("astanakiz-visitevent")).past), [{ from: "2026-09-01", to: "2026-10-04" }]);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("이어지는 이벤트 — 고치기 전에 '도전 시작'으로 입장한 오늘 손님: 카드 '쿠폰 안 나감' · 설정 화면 목록 · 입장권 다시 출력은 성공 쿠폰", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const cfg = (past) => page.evaluate((p) => { const T = window.__deskTest; T.evLoadCfg({ ver: 2, on: true, from: "2026-10-05", to: "2026-11-30", days: 20, gift: "더블함박스테이크", past: p }); T.setNow(860); }, past);
    await page.evaluate(() => window.__deskTest.evLine({ at: "2026-09-25 11:00", day: "2026-09-25", no: "old-f", k: "x", name: "오하늘", phone: "01055550004", prev: 2, n: 3, base: 2, st: "안내", due: "2026-10-04" }, "2026-09-01"));
    // 고치기 전처럼 끊긴 채(전 이벤트 기록 없음)로 입장 → 장부에 '안내'
    await cfg([]);
    const id = await page.evaluate(() => { const T = window.__deskTest; return T.addBooking(T.today(), "14:30", "오하늘", "010-5555-0004", 1, { prevDone: 3 }); });
    await page.click('.slot[data-s="870"]');
    await page.click(`.res[data-id="${id}"]`);
    for (let i = 0; i < 6 && !(await page.$("#enter-done:not([disabled])")); i++) await page.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    await page.click("#enter-done");
    const lab = () => page.evaluate((x) => document.querySelector(`.res[data-id="${x}"] .visits`).innerText.replace(/\s+/g, " ").trim(), id);
    assert.strictEqual(await lab(), "이벤트 도전 시작");
    // 이어 봄 → 성공인데 쿠폰이 안 나감
    await cfg([{ from: "2026-09-01", to: "2026-10-04" }]);
    await page.click('.slot[data-s="870"]');
    assert.strictEqual(await lab(), "이벤트 도전 성공 쿠폰 안 나감");
    await page.dblclick("#now"); await page.click('[data-t="event"]');
    assert.match(await page.innerText("#sheet .evmisslist"), /오늘 쿠폰을 못 받은 손님 1명 — .*도전 성공: 오하늘 14:30 \(안에 있으면 열쇠 창 \[입장권 다시 출력\]/);
    await page.click("#sheet .x");
    // 입장권 다시 출력(지금 판정)은 성공 쿠폰
    assert.strictEqual(await page.evaluate(() => { const T = window.__deskTest, h = T.holders().find((x) => x.name === "오하늘"); return T.evOf(h).st; }), "성공");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
