/* 현장 손님 BC · 미납 기록 (사장님 2027-01-02) — "현장결제자는 전화번호만 받아 둠 → 그 번호를 BC 로 등록해 패널티를 내지 않고 간 것을 기록해 두고 다시 오면 청구"
   - 현장 손님(현장 구매 · 이벤트 입장)도 열쇠 창 · 고객 카드에서 BC ①②③ · 메모 · [+ 미납 기록](금액 · 내용) — 손님 열쇠 = 받은 전화번호 전체
   - 미납을 적으면 BC 가 없던 손님은 원아웃 · 같은 번호를 현장입장 창에 넣으면(또는 네이버 손님이 가운데 4자리를 넣으면) 맨 위 빨간 안내 → [받음]
   - 운영 설정 → 고객 세부 관리 → BC 관리 목록에 '현장 손님' · 미납 · [미납만] — 사무실 PC 는 보기만 */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  ({ chromium } = require("/opt/node-tools/node_modules/playwright"));
}
const N = require("../src/customer-notes");
const DESK = "file://" + path.join(__dirname, "..", "..", "..", "prototype", "desk.html");
const launch = () => chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const flat = (t) => String(t || "").replace(/\s+/g, " ").trim();

test("현장 손님 BC · 미납 (체험판): 열쇠 창 BC ① · 미납 기록 → 같은 번호로 현장입장 → 빨간 안내 · [받음] · 고객 카드 투아웃 · 네이버 손님 가운데 4자리로 이어짐 · BC 관리 목록", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK); // 체험판 10/5 13:50 · 현장 손님 29번(010-2665-9013) · 30 · 31번(010-8443-0217)
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const notes = () => page.evaluate(() => JSON.parse(localStorage.getItem("astanakiz-notes") || "{}"));

    // ① 열쇠 창 (현장 손님 29번): BC ①②③ · 메모 · 미납 칸
    await page.click(".key[data-k='29']");
    assert.match(flat(await page.innerText("#sheet .facts")), /현장입장자 · POS-\d+ 3자녀 BC 1 2 3/, "현장 손님도 이름 옆 BC ①②③");
    assert.ok(await page.$("#note-m"), "메모 칸");
    assert.match(flat(await page.innerText("#sheet .duecell")), /\+ 미납 기록/);
    await page.click('#sheet [data-act=bcSet][data-n="1"]');
    assert.match(await page.textContent("#toast"), /현장 손님 9013님 BC 원아웃/, "이름 대신 '현장 손님 + 뒷 4자리'");
    assert.ok(await page.evaluate(() => document.getElementById("sheet").classList.contains("bcred")), "열쇠 창 테두리 빨강");
    // [+ 미납 기록] → 열쇠 번호가 미리 채워짐 · 빈칸이면 안 됨 · 금액 + 내용
    await page.click("#sheet [data-act=dueForm]");
    assert.strictEqual(await page.inputValue("#due-w"), "29번 열쇠", "열쇠 번호 미리");
    await page.fill("#due-w", "");
    await page.click("#sheet [data-act=dueAdd]");
    assert.match(await page.textContent("#toast"), /금액이나 내용을 적어 주세요/);
    await page.fill("#due-a", "3,000원");
    assert.strictEqual(await page.inputValue("#due-a"), "3000", "금액은 숫자만 (쉼표 · 원은 빠짐)");
    await page.fill("#due-w", "초과요금 30분 · 29번 열쇠");
    await page.click("#sheet [data-act=dueAdd]");
    assert.match(await page.textContent("#toast"), /미납 기록: 현장 손님 9013 · 10\/5 · 초과요금 30분 · 29번 열쇠 · 3,000원 · 같은 번호로 다시 오면 청구 안내/);
    assert.match(flat(await page.innerText("#sheet .duecell")), /미납 1건 · 합계 3,000원 10\/5 · 초과요금 30분 · 29번 열쇠 · 3,000원 받음/);
    let n = await notes();
    assert.deepStrictEqual(Object.keys(n), ["01026659013"], "손님 열쇠 = 받은 전화번호 전체");
    assert.deepStrictEqual([n["01026659013"].bc, n["01026659013"].wk, n["01026659013"].nm, n["01026659013"].p4, n["01026659013"].du], [1, 1, "", "9013", [{ d: "2026-10-05", a: 3000, w: "초과요금 30분 · 29번 열쇠", pd: "" }]]);
    await page.click("#sheet [data-act=close]");

    // ② 같은 번호로 현장입장 → 맨 위 빨간 안내 (BC · 미납 · [받음]) · 창 테두리 빨강
    await page.click(".key[data-k='33']");
    assert.strictEqual(await page.$("#sheet .bcback"), null, "번호를 넣기 전엔 없음");
    for (const k of "2665901") await page.click(`.keypad [data-k="${k}"]`);
    assert.strictEqual(await page.$("#sheet .bcback"), null, "다 넣기 전엔 없음");
    await page.click('.keypad [data-k="3"]');
    assert.match(flat(await page.innerText("#sheet .bcback")), /⚠ BC 원아웃 손님 \(현장 손님\) 미납 1건 · 합계 3,000원 — 받을 돈은 POS에서 따로 결제하고 \[받음\] 10\/5 · 초과요금 30분 · 29번 열쇠 · 3,000원 받음/);
    assert.ok(await page.evaluate(() => document.getElementById("sheet").classList.contains("bcred")), "현장입장 창 테두리 빨강");
    assert.match(flat(await page.innerText("#sheet .wguide")), /예전에 패널티를 내지 않고 간 번호면 맨 위에 빨간 안내/);
    const fit = await page.evaluate(() => { const r = document.getElementById("sheet").getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0; });
    assert.ok(fit, "1024×768 에서 창이 화면 안");
    await page.click("#sheet .bcback [data-act=duePaid]");
    assert.match(await page.textContent("#toast"), /미납 받음: 현장 손님 9013 · 10\/5 · 초과요금 30분 · 29번 열쇠 · 3,000원 · 남은 미납 없음/);
    assert.match(flat(await page.innerText("#sheet .bcback")), /^⚠ BC 원아웃 손님 \(현장 손님\)$/, "받으면 미납 줄은 빠지고 BC 는 그대로");
    n = await notes();
    assert.match(n["01026659013"].du[0].pd, /^2026-10-05 13:50$/, "받은 때");
    // 다른 번호로 바꾸면 안내가 사라짐
    await page.click('.keypad [data-k="clr"]');
    for (const k of "12345678") await page.click(`.keypad [data-k="${k}"]`);
    assert.strictEqual(await page.$("#sheet .bcback"), null);
    assert.ok(!(await page.evaluate(() => document.getElementById("sheet").classList.contains("bcred"))));
    await page.click("#sheet [data-act=close]");

    // ③ 고객 카드 (입장권 목록 → 현장구매자 30 · 31번): BC 투아웃 · 미납 (분실이면 '미반납')
    await page.click("#sold");
    await page.click('#sheet .srow:has-text("현장구매자"):has-text("30, 31번")');
    assert.match(flat(await page.innerText("#sheet .reccard")), /현장구매자 3자녀 BC 1 2 3/);
    await page.click('#sheet [data-act=bcSet][data-n="2"]');
    assert.match(await page.textContent("#toast"), /현장 손님 0217님 BC 투아웃/);
    assert.ok(await page.evaluate(() => document.getElementById("sheet").classList.contains("bcred2")), "고객 카드 테두리 빨강 점선");
    await page.click("#sheet [data-act=dueForm]");
    assert.strictEqual(await page.inputValue("#due-w"), "30, 31번 열쇠");
    await page.fill("#due-a", "20000");
    await page.fill("#due-w", "30번 열쇠 미반납 (분실)");
    await page.click("#sheet [data-act=dueAdd]");
    assert.match(await page.textContent("#toast"), /미납 기록: 현장 손님 0217 · 10\/5 · 30번 열쇠 미반납 \(분실\) · 20,000원/);
    assert.doesNotMatch(await page.textContent("#toast"), /BC 원아웃으로 표시/, "이미 BC 면 그대로");
    await page.click("#sheet [data-act=close]");

    // ④ 네이버 손님(가려진 번호 · 뒷 4자리 0217)이 가운데 4자리 8443 을 넣으면 → 현장 손님 때 적은 BC · 미납 안내 · [받음]
    const id = await page.evaluate(() => { const T = window.__deskTest; const id = T.addBooking(T.today(), "14:30", "이*민", "***-****-0217", 1, {}); T.setNow(850); return id; });
    await page.click('.slot[data-s="870"]');
    await page.click(`.res[data-id="${id}"]`);
    assert.strictEqual(await page.$("#sheet .bcback"), null, "가운데 4자리를 넣기 전엔 모름");
    for (const d of "8443") await page.click(`#sheet [data-act=midKey][data-n="${d}"]`);
    assert.match(flat(await page.innerText("#sheet .bcback")), /⚠ BC 투아웃 손님 \(현장 손님\) 미납 1건 · 합계 20,000원 .* 30번 열쇠 미반납 \(분실\) · 20,000원 받음 이 번호로 적어 둔 손님 — 입장하면 이 예약에 이어져요/);
    await page.click("#sheet .bcback [data-act=duePaid]");
    assert.match(await page.textContent("#toast"), /미납 받음: 현장 손님 0217 · .* 남은 미납 없음/);
    n = await notes();
    assert.ok(n["01084430217"].du[0].pd, "가운데 4자리로 찾은 손님(현장 손님 메모)에 받음");
    assert.strictEqual(Object.keys(n).length, 2, "네이버 손님 이름 열쇠로 따로 만들지 않음");
    await page.click("#sheet [data-act=close]");

    // ⑤ 운영 설정 → 고객 세부 관리 → BC 관리: '현장 손님' · 미납 · [미납만] · 되돌리기(목록)
    await page.click(".key[data-k='29']");
    await page.click("#sheet [data-act=dueForm]");
    await page.fill("#due-w", "주차 정산 안 함");
    await page.click("#sheet [data-act=dueAdd]");
    await page.click("#sheet [data-act=close]");
    await page.dblclick("#now"); await page.click('[data-t="cust"]');
    assert.match(await page.textContent('[data-t="cust"]'), /BC 2명 · 미납 1/);
    const list = flat(await page.innerText("#sheet .bclist"));
    assert.match(list, /현장 손님 · 010-\*\*\*\*-0217/);
    assert.match(list, /현장 손님 · 010-\*\*\*\*-9013 · 미납 1건 .* 10\/5 · 주차 정산 안 함 받음/, "금액 없이 내용만도 · 목록에서 [받음]");
    await page.click("#sheet [data-act=bcDueF]");
    assert.strictEqual(await page.locator("#sheet .bclist .it").count(), 1, "[미납만]");
    await page.click("#sheet .bclist [data-act=duePaid]");
    assert.match(await page.textContent("#toast"), /미납 받음: 현장 손님 9013 · 10\/5 · 주차 정산 안 함/);
    assert.strictEqual(await page.locator("#sheet .bclist .it").count(), 0, "다 받으면 [미납만]에서 빠짐");
    await page.click("#sheet [data-act=bcDueF]");
    assert.strictEqual(await page.locator("#sheet .bclist .it").count(), 2);

    // ⑥ 다시 켜도 그대로 · 받은 것은 열쇠 창 미납 칸에 흐리게 + [되돌리기]
    await page.reload();
    await page.click(".key[data-k='29']");
    assert.match(flat(await page.innerText("#sheet .duecell")), /10\/5 · 초과요금 30분 · 29번 열쇠 · 3,000원 10\/5 받음 되돌리기/);
    await page.click("#sheet .duecell .dueit.paid >> nth=0 >> [data-act=dueUndo]");
    assert.match(await page.textContent("#toast"), /받음을 되돌렸어요 — 10\/5 · 초과요금 30분 · 29번 열쇠 · 3,000원 다시 미납/);
    assert.match(flat(await page.innerText("#sheet .duecell")), /미납 1건 · 합계 3,000원/);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("현장 손님 BC · 미납 (설치한 앱 흉내): 오늘 현장 손님 번호도 본체에 물음 · 보낼 때 전화번호 열쇠 + wk · du · 현장입장 창에 번호를 넣으면 본체에 묻고 안내 · 미납 없는 손님은 예전 모양 그대로", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date("2026-10-20T11:50:00") });
    await page.addInitScript(() => {
      window.__nt = { get: [], set: [] };
      const BK = (no, time, name, phone, done) => ({ no, time, name, phone, qty: 1, qtyText: "1시간 50분 1", product: "1시간 50분", status: "확정", pay: "결제완료", doneCount: done, cancelCount: 0 });
      // 본체에 이미 있는 현장 손님 메모 (예전에 적은 미납 2건 중 1건은 받음)
      const store = { "01055557777": { m: "", k3: false, bc: 1, bl: true, nm: "", p4: "7777", wk: 1, du: [{ d: "2026-10-12", a: 5000, w: "초과요금", pd: "" }, { d: "2026-10-01", a: 2000, w: "주차", pd: "2026-10-03 12:00" }], at: "2026-10-12 15:20" } };
      window.desk = {
        naver: { load: async (day) => ({ ok: true, day, slots: day === "2026-10-20" ? [{ time: "12:00", product: "1시간 50분", cap: 10, conf: 1, done: 0 }] : [], bookings: day === "2026-10-20" ? [BK("N1", "12:00", "김예나", "010-3134-6005", 2)] : [] }) },
        state: { load: () => null, save: () => {} },
        config: { get: async () => ({ build: "1.51" }), set: async () => ({ ok: true }) },
        notes: {
          get: async (j) => { window.__nt.get.push(j); const notes = {}; for (const k of j.keys) if (store[k]) notes[k] = store[k]; return { ok: true, notes }; },
          set: async (j) => { window.__nt.set.push(j); return { ok: true, note: Object.assign({}, j, { at: "2026-10-20 11:50" }) }; },
          list: async () => ({ ok: true, list: [] }),
        },
      };
    });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 15000 });
    const nt = () => page.evaluate(() => window.__nt);
    // 오늘 현장 손님 (열쇠 5번 · 010-2222-3333) → 그 번호도 한 번에 물음
    await page.evaluate(() => { const T = window.__deskTest; T.walkin("01022223333", [5], 11 * 60 + 40); T.setNow(11 * 60 + 50); });
    await page.waitForFunction(() => window.__nt.get.some((g) => g.keys.includes("01022223333")));
    // 미납 없는 네이버 손님 메모는 예전 모양 그대로 (du · wk 없음)
    await page.click('.slot[data-s="720"]');
    await page.click('.res:has-text("김예나")');
    await page.check("#note-k3");
    assert.deepStrictEqual((await nt()).set.pop(), { key: "01031346005", m: "", k3: true, bc: 0, bl: false, nm: "", p4: "", sk: [] });
    await page.click("#sheet [data-act=close]");
    // 현장 손님 열쇠 창: BC ① → 전화번호 열쇠 · 이름 없이 · wk
    await page.click(".key[data-k='5']");
    await page.click('#sheet [data-act=bcSet][data-n="1"]');
    let s = (await nt()).set.pop();
    assert.deepStrictEqual([s.key, s.bc, s.nm, s.p4, s.wk, s.du], ["01022223333", 1, "", "3333", 1, undefined]);
    await page.click("#sheet [data-act=dueForm]");
    await page.fill("#due-a", "4000");
    await page.fill("#due-w", "초과요금 · 5번 열쇠");
    await page.click("#sheet [data-act=dueAdd]");
    s = (await nt()).set.pop();
    assert.deepStrictEqual([s.key, s.wk, s.du], ["01022223333", 1, [{ d: "2026-10-20", a: 4000, w: "초과요금 · 5번 열쇠", pd: "" }]]);
    assert.ok(!JSON.stringify((await nt()).set).includes("현장입장자"), "현장 손님 이름(현장입장자)은 보내지 않음");
    await page.click("#sheet [data-act=close]");
    // 현장입장 창에 예전 미납 손님 번호 → 본체에 묻고 → 안내 (안 받은 1건만)
    await page.click(".key[data-k='9']");
    for (const k of "55557777") await page.click(`.keypad [data-k="${k}"]`);
    await page.waitForSelector("#sheet .bcback");
    assert.ok((await nt()).get.some((g) => g.keys.includes("01055557777")), "넣은 번호를 본체에 물음");
    assert.match(flat(await page.innerText("#sheet .bcback")), /⚠ BC 원아웃 손님 \(현장 손님\) 미납 1건 · 합계 5,000원 .* 10\/12 · 초과요금 · 5,000원 받음$/);
    await page.click("#sheet .bcback [data-act=duePaid]");
    s = (await nt()).set.pop();
    assert.deepStrictEqual([s.key, s.du.map((x) => x.pd)], ["01055557777", ["2026-10-20 11:50", "2026-10-03 12:00"]], "그 손님 미납에 받은 때 · 예전 받은 것은 그대로");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("본체 메모 파일: 미납(du) 정리 · 10건까지(받은 것부터 뺌) · 현장 손님(wk) · 목록에 안 받은 미납 손님 · 목록에서 [받음](patch) · BC 를 풀어도 받은 기록은 남음", () => {
  assert.deepStrictEqual(N.cleanDue([{ d: "2027-01-02", a: "3000.4", w: "  초과요금   30분 ", pd: "" }, { d: "어제", a: 1 }, { d: "2027-01-02", a: 0, w: " " }, null, { d: "2027-01-03", a: -5, w: "x", pd: "아무거나" }]),
    [{ d: "2027-01-02", a: 3000, w: "초과요금 30분", pd: "" }, { d: "2027-01-03", a: 0, w: "x", pd: "" }], "날짜 · 금액(음수 0) · 내용 · 받은 때 모양만");
  const many = Array.from({ length: 13 }, (_, i) => ({ d: "2027-01-01", a: 100 + i, w: "m" + i, pd: i % 2 ? "2027-01-05 10:00" : "" }));
  assert.deepStrictEqual(N.cleanDue(many).map((x) => x.w), ["m0", "m2", "m4", "m6", "m7", "m8", "m9", "m10", "m11", "m12"], "10건 — 받은 것 중 오래된 것부터 뺌");
  const d = { v: 1, notes: {} }, k = "0123456789abcdef";
  const n = N.set(d, k, { bc: 1, nm: "", p4: "5678", wk: 1, du: [{ d: "2027-01-02", a: 3000, w: "초과요금", pd: "" }] }, "2027-01-02 14:00");
  assert.deepStrictEqual([n.wk, n.p4, n.bcAt, n.du.length], [1, "5678", "2027-01-02", 1]);
  assert.deepStrictEqual(N.list(d).map((x) => [x.bc, x.wk, x.du.length]), [[1, 1, 1]]);
  assert.strictEqual(N.set(d, k, { m: "", bc: 0 }, "2027-01-02 14:01").du.length, 1, "BC 를 풀어도 미납은 남음");
  assert.deepStrictEqual(N.list(d).map((x) => [x.bc, x.du[0].pd]), [[0, ""]], "BC 가 없어도 안 받은 미납이면 목록에");
  const p = N.patch(d, k, { du: [{ d: "2027-01-02", a: 3000, w: "초과요금", pd: "2027-01-06 11:00" }] }, "2027-01-06 11:00");
  assert.strictEqual(p.du[0].pd, "2027-01-06 11:00", "목록에서 받음");
  assert.deepStrictEqual(N.list(d), [], "다 받으면 목록에서 빠짐 (BC 없음)");
  assert.ok(N.get(d, k), "받은 기록은 파일에 남음");
  assert.strictEqual(N.set(d, "fedcba9876543210", { m: "메모만", wk: 1 }, "x").wk, undefined, "BC · 미납 없이 메모만이면 현장 표시 안 둠");
  assert.deepStrictEqual(Object.keys(N.get(d, k)).sort(), ["at", "bc", "bl", "du", "k3", "m", "nm", "p4", "wk"]);
});
