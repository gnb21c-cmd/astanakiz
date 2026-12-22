/* 네이버 재고 자동 오픈 (사장님 10/20) — 가짜 예약상품 화면(mock/naver-stock.html, 사장님 사진 · 실제 화면 저장본 본뜸)에서
   1.54 (사장님 10/20 21:1x): 큰 달력을 읽어 확인하지 않고 바로 — 상품 일정/가격 주소 → [재고수정] → 작은 달력 ▶ → 날짜 → [다음] → [모든 회차] → 키보드로 10 → [저장]
   2.16 (사장님 11/3 — 11/30 까지 열리다 12월부터 안 열림): 작은 달력이 큰 달력에 보이는 달로 열리고 화살표가 없음 → 사람처럼 큰 달력 › 로 그 달 → 회차가 뜰 때까지 기다림 → [재고수정] → 날짜
     달 넘기기는 화살표 모양 버튼만 (날짜 칸을 잘못 누르지 않게)
     진짜 까닭(사장님 11/3 사진): 날짜 칸이 "2026.12.1" · 확인 창이 "12.1(화)" — 앞 0 이 없는데 "2026.12.01" · "12.01" 과 글자로 견줘 12/1 부터 멈췄음 → 숫자로 견줌
   - 두 상품 같은 날짜 · 이미 넣은 날도 10개로 · 어느 날을 열지(stockDays): 오늘 + 30일 · 이 PC 가 마지막으로 연 날 뒤부터 이어서 (7일까지)
   - 1.53 (현장 10/20 20:55): 큰 달력을 달 넘기자마자 읽어 10월 19일을 11월 19일로 알고 '이미 열려 있음' → 이제 큰 달력을 안 읽음
   - 1.52 (현장 10/20 20:24): 가게 사진 링크 → 스마트플레이스 → 리뷰 작성자 MY플레이스 새 창 → 주소로만 · 바깥 · 새 창 링크는 안 누름 */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { NaverStock, stockDays, stockDue, STOCK_PRODUCTS, stockCanon, stockNames, stockLastOpened, STOCK_LOGIN } = require("../src/naver-stock");

let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  ({ chromium } = require("/opt/node-tools/node_modules/playwright"));
}
const MOCK = "file://" + path.join(__dirname, "..", "mock", "naver-stock.html");
const CAL = "file://" + path.join(__dirname, "..", "mock", "naver.html") + "?view=calendar";
const P0 = "평일 무제한 / 휴일 1시간 50분 입장권", P1 = "야간자유 입장권";
const launch = () => chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

// 가짜 화면 주소 모양 (실제: …/bizes/{업체}/biz-items · …/biz-items/{상품}/schedules)
const URLS = { calendar: CAL, items: MOCK + "?view=items", schedule: MOCK + "?view=item&id={id}&tab=schedules" };
const PAT = { list: "[?&]view=items(?:&|$)", id: "[?&]view=item&id=(\\d+)" };
const mkStock = (page, o = {}) => {
  const learned = {};
  const st = new NaverStock((code) => page.evaluate(code), Object.assign({ urls: URLS, pat: PAT, onLearn: (n, id) => { learned[n] = id; }, type: (t) => page.keyboard.type(t) }, o));
  return { st, learned };
};
async function setup(browser, q = "", o = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(MOCK + "?view=items");
  await page.evaluate(() => localStorage.clear());
  await page.goto(MOCK + "?view=items&today=2026-10-20" + q);
  const { st, learned } = mkStock(page, o);
  const saves = () => page.evaluate(() => JSON.parse(localStorage.getItem("mockStockSaves") || "[]"));
  const caps = (id, day) => page.evaluate(([id, day]) => JSON.parse(localStorage.getItem("mockStock1")).stock[id][day].map((c) => c.cap), [id, day]);
  return { page, st, saves, learned, caps };
}

test("어느 날을 열지: 처음엔 오늘 + 30일 하나 · 이 PC 가 마지막으로 연 날 뒤부터 이어서 · 오래 비면 7일만(앞쪽은 직접) · 건너뛸 날", () => {
  const T = "2026-10-20";
  assert.deepStrictEqual(stockDays({ today: T }), { target: "2026-11-19", plan: ["2026-11-19"], missed: [], skipped: [] }, "처음 (기록 없음)");
  assert.deepStrictEqual(stockDays({ today: T, last: "2026-11-18" }).plan, ["2026-11-19"], "어제 연 다음 날");
  assert.deepStrictEqual(stockDays({ today: T, last: "2026-11-19" }).plan, [], "오늘 것 이미 엶");
  assert.deepStrictEqual(stockDays({ today: T, last: "2026-11-16" }).plan, ["2026-11-17", "2026-11-18", "2026-11-19"], "POS 를 꺼서 못 연 날까지");
  const far = stockDays({ today: T, last: "2026-11-05" });
  assert.deepStrictEqual([far.plan[0], far.plan.length, far.missed], ["2026-11-13", 7, ["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12"]]);
  assert.deepStrictEqual(stockDays({ today: T, last: "2026-09-01" }).plan.slice(-1), ["2026-11-19"], "아주 오래전 기록이어도 오늘 + 30일은 오늘");
  const sk = stockDays({ today: T, last: "2026-11-17", skip: ["2026-11-18"] });
  assert.deepStrictEqual([sk.plan, sk.skipped], [["2026-11-19"], ["2026-11-18"]]);
});

test("하루 네 번 기회: 10:30 → 실패하면 12:00 → 16:00 → 20:20 · 늦게 켜면 지난 것 한 번 · 다 써 보면 그날은 끝", () => {
  const at = (h, m) => h * 60 + m;
  assert.deepStrictEqual(stockDue({ minutes: at(10, 29) }), [], "10:30 전엔 안 함");
  assert.deepStrictEqual(stockDue({ minutes: at(10, 30) }), [0]);
  assert.deepStrictEqual(stockDue({ minutes: at(11, 59), tried: [0] }), [], "실패 뒤 12:00 까지 기다림");
  assert.deepStrictEqual(stockDue({ minutes: at(12, 0), tried: [0] }), [1]);
  assert.deepStrictEqual(stockDue({ minutes: at(16, 0), tried: [0, 1] }), [2]);
  assert.deepStrictEqual(stockDue({ minutes: at(20, 20), tried: [0, 1, 2] }), [3]);
  assert.deepStrictEqual(stockDue({ minutes: at(23, 0), tried: [0, 1, 2, 3] }), [], "네 번 다 써 보면 그날은 끝");
  assert.deepStrictEqual(stockDue({ minutes: at(13, 10) }), [0, 1], "13:10 에 켬 → 지난 10:30 · 12:00 을 한 번에 (한 번만 함) · 다음은 16:00");
  assert.deepStrictEqual(stockDue({ minutes: at(15, 0), tried: [0, 1] }), []);
  // 스위치를 켤 때는 지난 때를 써 본 것으로 남김 (앱 본체 stockArm) → 18:40 에 켜면 바로 안 하고 20:20 에 처음
  const armed = stockDue({ minutes: at(18, 40) });
  assert.deepStrictEqual(armed, [0, 1, 2]);
  assert.deepStrictEqual(stockDue({ minutes: at(20, 19), tried: armed }), [], "20:20 전엔 안 함");
  assert.deepStrictEqual(stockDue({ minutes: at(20, 20), tried: armed }), [3], "20:20 에 처음");
});

test("재고 넣기: 두 상품 같은 날짜(11/19) · 큰 달력 › 한 번 · 키보드로 10 · 이미 넣은 날도 그대로 진행 · 확인만은 '모든 회차' 창까지 가 보고 취소", async () => {
  const browser = await launch();
  try {
    const { page, st, saves, learned, caps } = await setup(browser);
    // 확인만: 바꾸지 않음
    const dry = await st.setDay({ product: P0, day: "2026-11-19", qty: 10, dry: true });
    assert.ok(dry.ok && dry.dry, dry.why);
    assert.deepStrictEqual(await saves(), [], "확인만은 저장 안 함");
    assert.strictEqual((await st.read(P0)).pop, null, "창은 [취소]로 닫음");
    for (const p of [P0, P1]) {
      const r = await st.setDay({ product: p, day: "2026-11-19", qty: 10 });
      assert.ok(r.ok && r.done && r.toast, `${p}: ${r.why}`);
    }
    assert.deepStrictEqual(await saves(), [{ id: 0, from: "2026-11-19", to: "2026-11-19", n: 10 }, { id: 1, from: "2026-11-19", to: "2026-11-19", n: 10 }]);
    assert.deepStrictEqual(await caps(1, "2026-11-19"), [10, 10, 10, 10]);
    assert.deepStrictEqual(learned, { [P0]: "0", [P1]: "1" }, "상품 번호: 카드 링크(0) · 링크 없는 카드는 이름을 눌러 간 주소(1)");
    // 이미 넣은 날(11/18 = 10)도 확인하지 않고 그대로 진행 (사장님 10/20)
    const r = await st.setDay({ product: P0, day: "2026-11-18", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    assert.strictEqual((await saves()).length, 3);
    assert.ok(/view=item&id=0&tab=schedules/.test(page.url()), "아는 번호는 일정/가격 주소로 바로 " + page.url());
    assert.strictEqual(browser.contexts()[0].pages().length, 1, "새 창 없음");
  } finally {
    await browser.close();
  }
});

test("재고 넣기: 예약현황 화면에서 시작 · 큰 달력 › 두 번(12/1) · 네이버가 느려도 · 달력 글자만 먼저 바뀌어도 · 로그인 안 됨이면 알려 줌", async () => {
  const browser = await launch();
  try {
    const { page, st, saves } = await setup(browser, "&slow=1&stale=1");
    await page.goto(CAL);
    const r = await st.setDay({ product: P0, day: "2026-12-01", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    assert.deepStrictEqual(await saves(), [{ id: 0, from: "2026-12-01", to: "2026-12-01", n: 10 }]);
    await page.goto(MOCK + "?login=need");
    const l = await st.setDay({ product: P0, day: "2026-11-19", qty: 10 });
    assert.match(l.why, /로그인/);
  } finally {
    await browser.close();
  }
});

test("현장 11/3 (사장님 사진): 날짜 칸 '2026.12.1' · 확인 창 '12.1(화)' (앞 0 없음) — 11/3 에 12/1 · 12/2 · 12/3 두 상품 · 큰 달력 › 로 넘긴 뒤 · 다음 날은 그 달 그대로", async () => {
  const browser = await launch();
  try {
    const { page, st, saves, caps } = await setup(browser);
    await page.evaluate(() => localStorage.setItem("mockStockToday", "2026-11-03"));
    await page.goto(MOCK + "?view=items");
    for (const d of ["2026-12-01", "2026-12-02", "2026-12-03"]) {
      const r = await st.setDay({ product: P0, day: d, qty: 10 });
      assert.ok(r.ok && r.done, `${d}: ${r.why}`);
    }
    const r1 = await st.setDay({ product: P1, day: "2026-12-01", qty: 10 });
    assert.ok(r1.ok && r1.done, r1.why);
    assert.deepStrictEqual(await saves(), ["2026-12-01", "2026-12-02", "2026-12-03"].map((d) => ({ id: 0, from: d, to: d, n: 10 })).concat([{ id: 1, from: "2026-12-01", to: "2026-12-01", n: 10 }]));
    assert.deepStrictEqual(await caps(0, "2026-12-01"), Array(16).fill(10));
    assert.deepStrictEqual((await caps(0, "2026-11-01")).slice(0, 1), [10], "11월은 그대로 (잘못 누른 날 없음)");
    assert.strictEqual((await saves()).filter((x) => x.from < "2026-12-01").length, 0, "12월 앞 날짜로 저장한 것 없음");
    // 같은 달(11/20)도: 큰 달력이 12월에 있으면 ‹ 로 돌아옴
    const back = await st.setDay({ product: P0, day: "2026-11-20", qty: 10 });
    assert.ok(back.ok && back.done, back.why);
  } finally {
    await browser.close();
  }
});

test("같은 상품 여러 날을 이어서 (사장님 11/4: 2.16 설치 뒤 12/1 만 열리고 12/2 부터 안 열림) — 재고수정 기간 달력이 앞서 고른 날을 기억해도: 날마다 상품 화면을 새로 열어 시작 · 기간이면 한 번 더 눌러 하루로 · 기간으로는 저장 안 함", async () => {
  const browser = await launch();
  try {
    const { page, st, saves } = await setup(browser);
    await page.evaluate(() => { localStorage.setItem("mockStockToday", "2026-11-04"); localStorage.setItem("mockStockKeep", "2"); }); // 새로 열어도 앞서 고른 날을 기억하는 가장 나쁜 경우
    await page.goto(MOCK + "?view=items");
    for (const p of [P0, P1]) for (const d of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]) {
      const r = await st.setDay({ product: p, day: d, qty: 10 });
      assert.ok(r.ok && r.done, `${p} ${d}: ${r.why}`);
    }
    const sv = await saves();
    assert.ok(sv.every((x) => x.from === x.to), "기간으로 저장한 것 없음 " + JSON.stringify(sv));
    assert.deepStrictEqual(sv.map((x) => `${x.id} ${x.from}`), ["0 2026-12-01", "0 2026-12-02", "0 2026-12-03", "0 2026-12-04", "1 2026-12-01", "1 2026-12-02", "1 2026-12-03", "1 2026-12-04"]);
  } finally {
    await browser.close();
  }
});

test("사장님 11/4 (2.16 '큰 달력을 2026-12로 못 넘김: 달 넘기는 버튼을 못 찾음'): 큰 달력 › 는 그림 + 숨은 글 '다음' — 누름 · 큰 달력 화살표를 못 찾아도 멈추지 않고 10월처럼 작은 달력 ▶ 로", async () => {
  const browser = await launch();
  try {
    const { page, st, saves } = await setup(browser);
    await page.evaluate(() => localStorage.setItem("mockStockToday", "2026-11-04"));
    await page.goto(MOCK + "?view=items");
    const r = await st.setDay({ product: P0, day: "2026-12-02", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    await page.evaluate(() => localStorage.setItem("mockStockNoBigNav", "1"));
    const r2 = await st.setDay({ product: P1, day: "2026-12-02", qty: 10 });
    assert.ok(r2.ok && r2.done, r2.why);
    assert.deepStrictEqual(await saves(), [{ id: 0, from: "2026-12-02", to: "2026-12-02", n: 10 }, { id: 1, from: "2026-12-02", to: "2026-12-02", n: 10 }]);
  } finally {
    await browser.close();
  }
});

test("작은 달력 예전 모양(이번 달로 열리고 ◀ ▶)이어도 그대로 · 화살표가 없는데 다른 달로 열리면 날짜를 누르지 않고 실패로 알림", async () => {
  const browser = await launch();
  try {
    const { page, st, saves } = await setup(browser);
    await page.evaluate(() => localStorage.setItem("mockStockPopOld", "1"));
    const r = await st.setDay({ product: P0, day: "2026-11-19", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    assert.deepStrictEqual(await saves(), [{ id: 0, from: "2026-11-19", to: "2026-11-19", n: 10 }]);
    await page.evaluate(() => localStorage.setItem("mockStockNoArrow", "1"));
    await page.goto(MOCK + "?view=items");
    const bad = await st.setDay({ product: P0, day: "2026-11-20", qty: 10 });
    assert.strictEqual(bad.ok, false);
    assert.match(bad.why, /달 넘기는 버튼을 못 찾음/);
    assert.strictEqual((await saves()).length, 1, "잘못된 날짜로 저장하지 않음");
    assert.strictEqual((await st.read(P0)).pop, null, "창은 닫음");
  } finally {
    await browser.close();
  }
});

test("회차를 아직 등록하지 않은 달(사장님 11/3: 1월 회차 아직 — 12/2 부터 목표가 1/1)은 그 달 회차를 먼저 등록하라고 알림 · 아무것도 저장 안 함", async () => {
  const browser = await launch();
  try {
    const { st, saves } = await setup(browser, "", { slow: 0.3 });
    const r = await st.setDay({ product: P0, day: "2027-02-03", qty: 10 }); // 가짜 화면은 10월부터 100일(1/8)까지만 회차
    assert.strictEqual(r.ok, false);
    assert.match(r.why, /2027\.02 회차가 안 보임 — 네이버에 그 달 회차를 등록했는지/);
    assert.deepStrictEqual(await saves(), []);
  } finally {
    await browser.close();
  }
});

test("현장 10/20 (1.52): 스마트플레이스 첫 화면 · 가게 사진 링크 · 리뷰 작성자 새 창 링크 — 안 누르고 주소로 예약상품 · 상품 · 번호가 틀리면 다시 찾음", async () => {
  const browser = await launch();
  try {
    const { page, saves } = await setup(browser);
    const ctx = page.context();
    await page.goto(MOCK + "?view=home");
    const { st, learned } = mkStock(page);
    assert.deepStrictEqual(await st.call(`window.__naverStock.openItem(${JSON.stringify(P1)})`), { ok: false, why: "예약상품 목록 화면이 아님" }, "목록이 아니면 아무것도 안 누름");
    assert.strictEqual((await st.read(P1)).card, false);
    const r = await st.setDay({ product: P1, day: "2026-11-19", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    assert.deepStrictEqual(await saves(), [{ id: 1, from: "2026-11-19", to: "2026-11-19", n: 10 }]);
    assert.deepStrictEqual(learned, { [P1]: "1" });
    assert.strictEqual(ctx.pages().length, 1, "새 창(MY플레이스) 없음");
    await page.goto(MOCK + "?view=items");
    const out = await st.call(`window.__naverStock.click("아스타나키즈")`);
    assert.ok(!out.ok && /밖/.test(out.why), JSON.stringify(out));
    assert.ok(/view=items/.test(page.url()), "그대로 예약상품 목록");
    assert.strictEqual(ctx.pages().length, 1);
    // 남겨 둔 번호가 틀리면(상품이 바뀜) → 목록에서 다시 찾아 고침 · 다른 상품을 바꾸지 않음
    const w = mkStock(page, { ids: { [P0]: "1" } });
    const r2 = await w.st.setDay({ product: P0, day: "2026-11-19", qty: 10 });
    assert.ok(r2.ok && r2.done, r2.why);
    assert.deepStrictEqual((await saves()).slice(-1), [{ id: 0, from: "2026-11-19", to: "2026-11-19", n: 10 }]);
    assert.deepStrictEqual(w.learned, { [P0]: "0" });
  } finally {
    await browser.close();
  }
});

test("재고 수 칸: 커서를 놓고 키보드로 쳐야 [저장]이 켜지는 칸 (사장님 10/20 사진) — 키보드로 10 · 키보드가 없으면 못 넣었다고 알리고 저장 안 함", async () => {
  const browser = await launch();
  try {
    const { page, saves } = await setup(browser, "&strict=1");
    const snaps = [];
    const { st: noKeys } = mkStock(page, { type: null, onSnap: async (label) => snaps.push([label, ((await page.evaluate(() => document.body.innerText)).match(/변경할 재고 수를 입력해주세요/) || [""])[0]]) });
    const bad = await noKeys.setDay({ product: P1, day: "2026-11-19", qty: 10 });
    assert.ok(!bad.ok && /재고 칸에 10이 안 들어감/.test(bad.why), JSON.stringify(bad));
    assert.deepStrictEqual(snaps, [["stock-qty", "변경할 재고 수를 입력해주세요"]], "진단 화면은 창을 닫기 전에 (문제 창이 보이게)");
    assert.deepStrictEqual(await saves(), [], "저장 안 누름");
    assert.strictEqual((await noKeys.read(P1)).pop, null, "창은 [취소]로 닫음");
    const { st } = mkStock(page);
    const r = await st.setDay({ product: P1, day: "2026-11-19", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    assert.deepStrictEqual(await saves(), [{ id: 1, from: "2026-11-19", to: "2026-11-19", n: 10 }]);
  } finally {
    await browser.close();
  }
});

test("[저장] 뒤 네이버가 거절하는 경고 창이 뜨면 성공이 아님 (원래 떠 있던 창은 상관없음)", async () => {
  const browser = await launch();
  try {
    const { st, saves } = await setup(browser, "&reject=1");
    const r = await st.setDay({ product: P0, day: "2026-11-19", qty: 10 });
    assert.ok(!r.ok && /저장 뒤 네이버 알림: 재고 수량은 예약된 수량보다/.test(r.why), JSON.stringify(r));
    assert.deepStrictEqual(await saves(), []);
  } finally {
    await browser.close();
  }
});

test("현장 10/20 21:47 (1.54): '모든 회차'가 value 붙은 버튼이거나 버튼이 아닌 칸이어도 누름 · 못 찾으면 창 안 글자를 알려 줌", async () => {
  const browser = await launch();
  try {
    const { page, st, saves } = await setup(browser, "&opt=div");
    const r = await st.setDay({ product: P0, day: "2026-11-19", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    assert.deepStrictEqual(await saves(), [{ id: 0, from: "2026-11-19", to: "2026-11-19", n: 10 }]);
    // value 붙은 버튼 (기본 가짜 화면): 글자로 찾음
    await page.evaluate(() => localStorage.removeItem("mockStockOpt"));
    const r2 = await st.setDay({ product: P1, day: "2026-11-19", qty: 10 });
    assert.ok(r2.ok && r2.done, r2.why);
    // 없는 글자 → 창 안에 보이는 글자를 알려 줌
    await st.until(P1, (x) => x.stockOn && !x.pop, 5000, "");
    await st.call(`window.__naverStock.click("재고수정")`);
    assert.ok((await st.until(P1, (x) => x.pop && x.pop.kind === "period", 5000, "")).ok);
    const miss = await st.call(`window.__naverStock.click("저장")`);
    assert.ok(!miss.ok && /창 안: .*취소/.test(miss.why), JSON.stringify(miss));
  } finally {
    await browser.close();
  }
});

test("주소 이동은 새 화면이 뜰 때까지 기다림 (10/27: 이동이 늦게 시작되면 그 사이 옛 화면을 읽고 옛 화면에서 상품을 눌러, 늦게 끝난 이동에 지워져 '설정 화면이 안 열림' — 전체 시험을 함께 돌릴 때 가끔)", async () => {
  const browser = await launch();
  try {
    const { page, saves } = await setup(browser); // 이미 예약상품 목록 화면 (카드가 보임)
    // 네이버가 느릴 때처럼: 주소 이동이 1.5초 뒤에 시작 (그동안 옛 화면이 그대로 답함 — 설치한 앱의 executeJavaScript 처럼)
    const late = () => { window.__lateGo = (u) => { setTimeout(() => { location.href = u; }, 1500); return { ok: true }; }; };
    await page.addInitScript(late);
    await page.evaluate(late);
    const exec = (code) => page.evaluate(code.replace(/window\.__naverStock\.go\(/g, "window.__lateGo("));
    const st = new NaverStock(exec, { urls: URLS, pat: PAT, type: (t) => page.keyboard.type(t) });
    await st.go(URLS.items + "&moved=1");
    assert.match(await page.evaluate(() => location.search), /moved=1/, "go() 가 끝나면 이미 새 화면");
    const r = await st.setDay({ product: P1, day: "2026-11-19", qty: 10 });
    assert.ok(r.ok && r.done, JSON.stringify(r));
    assert.deepStrictEqual(await saves(), [{ id: 1, from: "2026-11-19", to: "2026-11-19", n: 10 }]);
  } finally {
    await browser.close();
  }
});

test("상품 이름을 바꿔도 (사장님 12/01 — '평일 무제한 / 휴일 1시간 50분 입장권' → '주간 1시간 50분 입장권'): 차례로 찾아 보이는 이름으로 엶 · 바꾸기 전 · 바꾼 뒤(아는 번호가 예전 이름이어도) · 다른 실패는 다음 이름으로 안 넘어감", async () => {
  const NEW = "주간 1시간 50분 입장권";
  const browser = await launch();
  try {
    // 네이버에서 아직 안 바꿈: 새 이름은 없음 → 예전 이름으로
    let { st, saves } = await setup(browser, "", { slow: 0.15 });
    let r = await st.setDayAny({ names: [NEW, P0], day: "2026-11-19", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    assert.strictEqual(r.used, P0, "예전 이름으로 엶");
    assert.deepStrictEqual((await saves()).map((x) => x.id), [0]);
    // 네이버에서 바꾼 뒤: 지난번 연 이름(예전) · 그 번호를 알고 있어도 → 새 이름으로
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(MOCK + "?view=items&today=2026-10-20&rename=1");
    const m = mkStock(page, { slow: 0.15, ids: { [P0]: "0" } });
    r = await m.st.setDayAny({ names: [P0, NEW], day: "2026-11-20", qty: 10 });
    assert.ok(r.ok && r.done, r.why);
    assert.strictEqual(r.used, NEW, "새 이름으로 엶");
    assert.deepStrictEqual(m.learned, { [NEW]: "0" }, "새 이름의 상품 번호를 남김");
    assert.deepStrictEqual((await page.evaluate(() => JSON.parse(localStorage.getItem("mockStockSaves") || "[]"))).map((x) => [x.id, x.from]), [[0, "2026-11-20"]]);
    // 두 이름 모두 없으면 그 까닭 그대로
    r = await m.st.setDayAny({ names: ["없는 상품"], day: "2026-11-21", qty: 10 });
    assert.ok(!r.ok && /없는 상품/.test(r.why), r.why);
    // 다른 까닭(네이버가 저장을 거절)은 다음 이름으로 안 넘어감
    ({ st, saves } = await setup(browser, "&reject=1", { slow: 0.15 }));
    r = await st.setDayAny({ names: [P0, NEW], day: "2026-11-19", qty: 10 });
    assert.ok(!r.ok && !r.used, "실패");
    assert.doesNotMatch(r.why, /안 보임|못 찾음/, r.why);
  } finally {
    await browser.close();
  }
});

test("이름을 바꾼 상품 (사장님 12/01): 설정의 예전 이름은 새 이름으로 · 찾아볼 차례(지난번에 연 이름 먼저) · 마지막으로 연 날은 예전 이름으로 연 날도 이어받음", () => {
  const NEW = "주간 1시간 50분 입장권";
  assert.deepStrictEqual(STOCK_PRODUCTS, [NEW, P1]);
  assert.deepStrictEqual([P0, NEW, P1, "다른 상품"].map(stockCanon), [NEW, NEW, P1, "다른 상품"]);
  // 업데이트 바로 뒤 (지난번 기록 없음): 새 이름 → 예전 이름
  assert.deepStrictEqual(stockNames(NEW, {}), [NEW, P0]);
  // 네이버에서 아직 안 바꿔 예전 이름으로 열었음 → 다음에도 예전 이름 먼저 (날마다 새 이름부터 헛걸음하지 않게)
  assert.deepStrictEqual(stockNames(NEW, { [NEW]: P0 }), [P0, NEW]);
  // 바꾼 뒤 새 이름으로 열었음 → 새 이름 먼저
  assert.deepStrictEqual(stockNames(NEW, { [NEW]: NEW }), [NEW, P0]);
  assert.deepStrictEqual(stockNames(P1, {}), [P1]);
  // 업데이트 전에는 예전 이름으로 남김 → 새 이름이 이어받음 (같은 날을 다시 열지 않음 · 빈 날도 안 생김)
  assert.strictEqual(stockLastOpened(NEW, { [P0]: "2026-12-31", [P1]: "2026-12-31" }), "2026-12-31");
  assert.strictEqual(stockLastOpened(NEW, { [P0]: "2026-12-31", [NEW]: "2027-01-02" }), "2027-01-02");
  assert.strictEqual(stockLastOpened(NEW, {}), "");
  assert.strictEqual(stockLastOpened(P1, { [P0]: "2026-12-31" }), "");
  const pl = stockDays({ today: "2026-12-02", ahead: 30, last: stockLastOpened(NEW, { [P0]: "2026-12-31" }) });
  assert.deepStrictEqual(pl.plan, ["2027-01-01"], "업데이트 다음 날: 예전 이름으로 연 12/31 뒤 1/1 하나만");
});

test("이름을 차례로 찾다 모두 안 되면: 목록에는 있었는데 화면이 안 열린 이름의 까닭을 남김 · 다른 까닭은 바로 그대로", async () => {
  const NEW = "주간 1시간 50분 입장권";
  const run = async (whys, names = [NEW, P0]) => {
    const st = new NaverStock(async () => ({}), {}), tried = [];
    st.setDay = async ({ product }) => { tried.push(product); const why = whys[product]; return why ? { ok: false, why } : { ok: true, done: true }; };
    return { r: await st.setDayAny({ names, day: "2026-11-19", qty: 10 }), tried };
  };
  let { r, tried } = await run({ [NEW]: `'${NEW}' 설정 화면이 안 열림`, [P0]: `예약상품에서 '${P0}'이 안 보임` });
  assert.deepStrictEqual([r.ok, r.why, tried], [false, `'${NEW}' 설정 화면이 안 열림`, [NEW, P0]]);
  ({ r, tried } = await run({ [NEW]: `예약상품에서 '${NEW}'이 안 보임`, [P0]: `예약상품에서 '${P0}'이 안 보임` }));
  assert.deepStrictEqual([r.why, tried], [`예약상품에서 '${P0}'이 안 보임`, [NEW, P0]]);
  ({ r, tried } = await run({ [NEW]: "네이버 로그인이 필요함" }));
  assert.deepStrictEqual([r.why, tried], ["네이버 로그인이 필요함", [NEW]], "로그인 · 저장 거절 같은 까닭은 다음 이름으로 안 넘어감");
  ({ r, tried } = await run({ [NEW]: `예약상품에서 '${NEW}'이 안 보임` }));
  assert.deepStrictEqual([r.ok, r.used, tried], [true, P0, [NEW, P0]]);
  ({ r } = await run({}, []));
  assert.deepStrictEqual([r.ok, r.why], [false, "상품 이름이 없음"]);
});

test("실패하면 그 자리에서 한 번 더 (사장님 12/22 — 10:30 자동에 주간만 실패 · [지금 한 번 열기]로는 됨): 두 번째에 되면 성공 · 두 번 다 안 되면 실패(두 까닭) · 로그인이 풀렸으면 다시 안 함 · 처음에 되면 한 번만", async () => {
  const mk = (answers) => {
    const st = new NaverStock(() => null, { retryMs: 0 });
    const calls = [], steps = [];
    st.onStep = (m) => steps.push(m);
    st.setDayAny = async (o) => { calls.push(o.day); return Object.assign({}, answers[Math.min(calls.length, answers.length) - 1]); };
    return { st, calls, steps };
  };
  const o = { names: ["주간 1시간 50분 입장권"], day: "2027-01-21", qty: 10 };
  let m = mk([{ ok: false, why: "[재고수정] 버튼이 안 나옴 (네이버가 너무 느림)" }, { ok: true, done: true, used: "주간 1시간 50분 입장권" }]);
  let r = await m.st.setDayTry(o);
  assert.deepStrictEqual([r.ok, r.retried, m.calls.length], [true, "[재고수정] 버튼이 안 나옴 (네이버가 너무 느림)", 2], "두 번째에 됨 — 첫 번째 까닭은 남김");
  assert.match(m.steps.join(" | "), /실패 — 한 번 더: \[재고수정\] 버튼이 안 나옴/);
  m = mk([{ ok: false, why: "첫째" }, { ok: false, why: "둘째" }]);
  r = await m.st.setDayTry(o);
  assert.deepStrictEqual([r.ok, r.why, r.retried, m.calls.length], [false, "둘째", "첫째", 2], "두 번 다 안 되면 실패 (다음 때 12:00 에 또)");
  m = mk([{ ok: false, why: STOCK_LOGIN }]);
  r = await m.st.setDayTry(o);
  assert.deepStrictEqual([r.ok, r.retried, m.calls.length], [false, undefined, 1], "로그인이 풀린 것은 다시 해도 같음");
  m = mk([{ ok: true, done: true }]);
  r = await m.st.setDayTry(o);
  assert.deepStrictEqual([r.ok, r.retried, m.calls.length], [true, undefined, 1], "처음에 되면 한 번만");
});

test("실패하면 한 번 더 — 가짜 네이버 화면: 처음 [저장]을 네이버가 거절(일시적) → 상품 화면을 새로 열어 다시 → 회차마다 10개로 저장 · 계속 거절하면 두 번 해 보고 실패", async () => {
  const browser = await launch();
  try {
    let { st, saves, caps } = await setup(browser, "&rejectOnce=1", { retryMs: 0 });
    const r = await st.setDayTry({ names: [P0], day: "2026-11-19", qty: 10 });
    assert.ok(r.ok && r.done, JSON.stringify(r));
    assert.match(String(r.retried), /저장 뒤 네이버 알림: 재고 수량은 예약된 수량보다/, "첫 번째는 거절");
    const sv = await saves();
    assert.strictEqual(sv.length, 1, "다시 해서 한 번 저장");
    assert.ok((await caps(sv[0].id, "2026-11-19")).every((c) => c >= 10), "회차마다 10개");
    await browser.close();
    const b2 = await launch();
    try {
      ({ st, saves } = await setup(b2, "&reject=1", { retryMs: 0 }));
      const r2 = await st.setDayTry({ names: [P0], day: "2026-11-19", qty: 10 });
      assert.ok(!r2.ok && /저장 뒤 네이버 알림/.test(r2.why) && /저장 뒤 네이버 알림/.test(String(r2.retried)), JSON.stringify(r2));
      assert.deepStrictEqual(await saves(), []);
    } finally {
      await b2.close();
    }
  } finally {
    await browser.close().catch(() => {});
  }
});

