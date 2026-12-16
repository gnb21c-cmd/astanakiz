/* 예약 없는 손님 (사장님 11/28 — 4장 예약 → 2장 환불 · 2장 100% 수수료 취소 → 예약은 없지만 2장처럼 입장)
   - 예약자 명단 위 [+ 예약 없음]: 이름 · 전화 · 장수 · 날짜 · 시간 → 그 시간 명단에 '예약 없음' 카드 → 카드를 눌러 평소처럼 입장 (열쇠 · 입장권)
   - 네이버 실적이 없어 시간표 숫자 · 총 판매수에 안 셈 · 입장권 목록에는 '예약 없음 · 이름'으로 따로
   - 재방문 이벤트 장부: 입장한 날 방문 한 줄 (man) → 그날부터 20일 · 기한 안에 네이버 예약으로 다시 오면 도전 성공
   - 지난 날짜 = 카드 없이 장부 · 고객 데이터베이스만 · 현장입장 창에서 그 자리 등록 · 입장 · 입장 전 등록 지우기
   체험판 2026-10-05 · 지어낸 손님 */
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
const EVCFG = { ver: 2, on: true, from: "2026-09-10", to: "2026-10-31", days: 20, gift: "수제돈까스" };
const sp = (t) => String(t || "").replace(/\s+/g, " ").trim();

async function open(browser) {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  await page.addInitScript((cfg) => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.clear(); localStorage.setItem("astanakiz-visitevent", JSON.stringify(cfg)); } }, EVCFG);
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(DESK);
  return page;
}
async function register(page, o) {
  await page.click("[data-act=manOpen]");
  assert.match(await page.textContent("#sheet-title"), /예약 없는 손님 등록/);
  if (o.day) await page.fill("#man-day", o.day);
  await page.selectOption("#man-slot", String(o.slot));
  await page.fill("#man-name", o.name);
  await page.fill("#man-phone", o.phone);
  await page.selectOption("#man-qty", String(o.qty));
  if (o.note) await page.fill("#man-note", o.note);
  await page.click("[data-act=manSave]");
}
const pickKeys = async (page) => { for (let i = 0; i < 12 && !(await page.$("#enter-done:not([disabled])")); i++) await page.click(".kpick button:not([disabled]):not(.on) >> nth=0"); };

test("예약 없는 손님: 미리 등록 → 그 시간 '예약 없음' 카드 → 입장(열쇠 · 입장권) · 시간표 · 총 판매수 그대로 · 입장권 목록에 따로 · 장부 도전 시작(20일) · 고객 데이터베이스", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    await page.click('.slot[data-s="840"]');
    const before = { sold: sp(await page.textContent("#sold")), sum: sp(await page.textContent("#slot-sum")), slot: sp(await page.textContent('.slot[data-s="840"]')) };
    await register(page, { slot: 840, name: "구본희", phone: "010-2468-1357", qty: 2, note: "4장 중 2장 수수료 취소" });
    assert.strictEqual(await page.evaluate(() => document.getElementById("overlay").hidden), true, "등록하면 창 닫힘");
    const card = sp(await page.textContent('.res:has-text("구본희")'));
    assert.match(card, /예약 없음/, "카드 배지");
    assert.match(card, /이벤트 도전 시작/, "장부에 없는 손님 = 도전 시작");
    assert.match(card, /010-2468-1357/, "전체 번호");
    assert.strictEqual(sp(await page.textContent('.slot[data-s="840"]')), before.slot, "시간표 숫자에 안 셈");
    assert.strictEqual(sp(await page.textContent("#slot-sum")), before.sum);
    // 입장 창: 예약 없는 손님 · 예약시간 변경 없음 · 등록 지우기
    await page.click('.res:has-text("구본희")');
    assert.match(await page.textContent("#sheet-title"), /예약 없는 손님/);
    const sheet = sp(await page.textContent("#sheet"));
    assert.match(sheet, /네이버 예약은 취소\(4장 중 2장 수수료 취소\)/);
    assert.match(sheet, /예약 없음 · 4장 중 2장 수수료 취소/, "결제상태 자리에 사유");
    assert.strictEqual(await page.$("#sheet .mvrow"), null, "예약시간 변경 없음");
    assert.ok(await page.$("#sheet [data-act=manDel]"), "입장 전엔 등록 지우기");
    await page.evaluate(() => { const T = window.__deskTest; T.PRINT_().sel = "POS-80C (USB001)"; T.PRINT_().mode = "win"; }); // 프린터를 고른 것처럼
    await pickKeys(page);
    await page.click("#enter-done");
    const h = await page.evaluate(() => { const T = window.__deskTest, x = T.holders().find((y) => y.name === "구본희"); return { keys: x.keys.slice(), manual: !!x.manual, status: x.status, v: T.keyVals(x) }; });
    assert.strictEqual(h.keys.length, 2, "2장 = 열쇠 2개");
    assert.ok(h.manual);
    assert.strictEqual(h.status, "완료");
    assert.strictEqual(h.v._이벤트, true, "입장권 = 재방문 이벤트 안내");
    assert.strictEqual(h.v._성공, false);
    assert.strictEqual(h.v.다음기한, "10월 25일", "오늘부터 20일");
    assert.ok(await page.evaluate(() => window.__deskTest.lastPrint() && window.__deskTest.lastPrint().kind === "enter"), "입장권 출력");
    assert.match(sp(await page.textContent("#toast")), /구본희님 입장 \(예약 없음 · 판매 아님\) · 열쇠 .* · 이벤트 도전 시작 · 10\/25까지 · 입장권 출력/);
    // 열쇠판에 올라감
    await page.waitForSelector(`#keys .key[data-k='${h.keys[0]}'].in`);
    // 총 판매수 · 시간표 그대로
    assert.strictEqual(sp(await page.textContent("#sold")), before.sold, "총 판매수에 안 셈");
    assert.strictEqual(sp(await page.textContent('.slot[data-s="840"]')), before.slot);
    // 입장권 목록: 따로
    const rows = await page.evaluate(() => window.__deskTest.man.rows());
    assert.deepStrictEqual(rows.filter((r) => r.man), [{ name: "예약 없음 · 구본희", qty: 2, man: true }]);
    await page.click("#sold");
    assert.match(sp(await page.textContent("#sheet")), /예약 없음 2장은 판매 아님 · 따로/);
    await page.keyboard.press("Escape");
    // 장부: 그날 방문 한 줄 (man · 네이버 순번 없음)
    const L = await page.evaluate(() => window.__deskTest.evLog().people);
    const p = L["m:구희1357"];
    assert.ok(p, Object.keys(L).join(", "));
    assert.deepStrictEqual(p.visits.map((v) => [v.day, v.st, v.due, v.man]), [["2026-10-05", "안내", "2026-10-25", 1]]);
    assert.strictEqual(p.base, null, "네이버 기준 없음");
    assert.strictEqual(p.phone, "01024681357");
    // 고객 데이터베이스
    const db = await page.evaluate(() => window.__deskTest.cdb());
    const c = Object.values(db.c).find((x) => x.nm === "구*희" && x.p4 === "1357");
    assert.ok(c, "고객 데이터베이스에 남음");
    assert.strictEqual(c.ph, "01024681357");
    assert.deepStrictEqual(c.v.map((v) => [v[0], v[2]]), [["2026-10-05", 2]]);
    // 네이버를 다시 불러와도 카드는 남음 (열쇠 · 입장 그대로)
    await page.evaluate(() => { const T = window.__deskTest; T.naverApply(T.today(), { slots: [{ time: "14:00", product: "평일 무제한 / 휴일 1시간 50분 입장권", cap: 17, conf: 1, done: 0 }], bookings: [{ no: "7300001", time: "14:00", name: "새손님", phone: "010-1212-3434", qty: 1, status: "확정", doneCount: 0, product: "평일 무제한 / 휴일 1시간 50분 입장권", qtyText: "4인 입장권 1", pay: "결제완료" }] }); });
    const cards = await page.evaluate(() => window.__deskTest.man.cards());
    assert.deepStrictEqual(cards.map((x) => [x.name, x.status, x.keys.length]), [["구본희", "완료", 2]]);
    // 등록 목록: 입장함 · 못 지움
    await page.click("[data-act=manOpen]");
    const list = sp(await page.textContent("#sheet .manlist"));
    assert.match(list, /오늘 14:00\s*구본희 010-2468-1357 · 2장 · 4장 중 2장 수수료 취소\s*입장함/);
    assert.strictEqual(await page.$("#sheet .manlist [data-act=manDel]"), null, "입장한 손님은 못 지움");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("예약 없는 손님: 지난 날짜 = 카드 없이 장부 · 고객 데이터베이스만 → 기한 안 네이버 예약(가린 정보)으로 오면 이벤트 도전 성공 · 마일리지 셈은 네이버 이용완료만", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    await register(page, { day: "2026-09-28", slot: 840, name: "한서윤", phone: "01097531234", qty: 2 });
    assert.match(sp(await page.textContent("#toast")), /한서윤님 9\/28 방문을 기록했어요/);
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.cards("2026-09-28").concat(window.__deskTest.man.cards())), [], "지난 날짜는 카드 없음");
    let p = (await page.evaluate(() => window.__deskTest.evLog().people))["m:한윤1234"];
    assert.ok(p);
    assert.deepStrictEqual(p.visits.map((v) => [v.day, v.st, v.due, v.man]), [["2026-09-28", "", "", 1]], "방문만 (그날 영수증은 안 나갔으니 안내 · 성공 없음)");
    const db = await page.evaluate(() => window.__deskTest.cdb());
    assert.ok(Object.values(db.c).some((x) => x.p4 === "1234" && x.nm === "한*윤" && x.v.some((v) => v[0] === "2026-09-28")), "고객 데이터베이스 (9/28)");
    // 목록: 장부에 적음 · 못 지움
    await page.click("[data-act=manOpen]");
    assert.match(sp(await page.textContent("#sheet .manlist")), /9\/28 14:00\s*한서윤 010-9753-1234 · 2장\s*지난 방문 · 장부에 적음/);
    assert.strictEqual(await page.$("#sheet .manlist [data-act=manDel]"), null);
    await page.keyboard.press("Escape");
    // 오늘 네이버 예약 (가린 이름 · 번호) — 9/28 + 20일 안 → 도전 성공
    const id = await page.evaluate(() => { const T = window.__deskTest; return T.addBooking(T.today(), "16:30", "한*윤", "***-****-1234", 1, { prevDone: 5 }); });
    await page.click('.slot[data-s="990"]');
    assert.match(sp(await page.textContent(`.res[data-id="${id}"]`)), /이벤트 도전 성공/);
    await page.click(`.res[data-id="${id}"]`);
    await page.click(".kpick button:not([disabled]) >> nth=0");
    await page.fill("#e-mid", "9753");
    await page.click("#enter-done");
    p = (await page.evaluate(() => window.__deskTest.evLog().people))["m:한윤1234"];
    assert.deepStrictEqual(p.visits.map((v) => [v.day, v.st, v.man]), [["2026-09-28", "", 1], ["2026-10-05", "성공", 0]]);
    assert.strictEqual(p.base, 5, "네이버 기준은 네이버 예약 줄에서");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.evSub("한*윤")), 1, "마일리지에서 뺄 수 = 네이버 이용완료 1건 (예약 없는 방문은 안 셈)");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("예약 없는 손님: 현장입장 창에서 그 자리 등록 · 입장 (총 판매수 · 현장 인원 그대로) · 미리 등록은 입장 전에 지울 수 있음 · 잘못 넣으면 안내", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    const sold0 = sp(await page.textContent("#sold"));
    const walk0 = await page.evaluate(() => window.__deskTest.holders().filter((h) => h.walk).length);
    await page.click("#keys .key[data-k='5']");
    await page.click("#sheet [data-act=manWalk]");
    assert.match(await page.textContent("#sheet-title"), /현장입장 · 예약 없는 손님/);
    assert.ok(await page.isDisabled("#w-done"), "이름 · 전화 전엔 못 누름");
    await page.fill("#w-manname", "오세진");
    for (const n of "11223344") await page.click(`#sheet [data-act=kp][data-k="${n}"]`);
    await page.click("#sheet [data-act=qty][data-d='1']");
    assert.ok(!(await page.isDisabled("#w-done")));
    await page.click("#w-done");
    const cards = await page.evaluate(() => window.__deskTest.man.cards());
    assert.deepStrictEqual(cards.map((x) => [x.name, x.slot, x.qty, x.status, x.keys.length]), [["오세진", 810, 2, "완료", 2]], "13:30 타임 카드 · 열쇠 2개 (5번부터)");
    assert.ok(cards[0].keys.includes(5));
    assert.strictEqual(sp(await page.textContent("#sold")), sold0, "총 판매수 그대로");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.holders().filter((h) => h.walk).length), walk0, "현장입장자로 안 셈");
    const L = await page.evaluate(() => window.__deskTest.evLog().people);
    assert.deepStrictEqual(L["m:오진3344"].visits.map((v) => [v.day, v.st, v.man]), [["2026-10-05", "안내", 1]]);
    // 미리 등록 (내일 10:30) → 내일 명단에 카드 → 입장 전 지우기
    await register(page, { day: "2026-10-06", slot: 630, name: "남궁민", phone: "01055556666", qty: 1 });
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.cards("2026-10-06").map((x) => [x.name, x.slot, x.status])), [["남궁민", 630, "확정"]]);
    assert.match(sp(await page.textContent('.res:has-text("남궁민")')), /예약 없음/, "명단이 그날 · 그 시간으로");
    await page.click('.res:has-text("남궁민")');
    assert.match(sp(await page.textContent("#sheet")), /이용일\(10\/06\)에 입장 처리할 수 있어요/);
    await page.click("#sheet [data-act=manDel]");
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.cards("2026-10-06")), []);
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.list().map((g) => g.name)), ["오세진"]);
    // 잘못 넣으면 안내 · 등록 안 됨
    for (const [q, why] of [[{ name: "", phone: "01011112222", qty: 1, day: "2026-10-05", slot: 840 }, /이름/], [{ name: "가나", phone: "0101111", qty: 1, day: "2026-10-05", slot: 840 }, /전화번호/], [{ name: "가나", phone: "01011112222", qty: 11, day: "2026-10-05", slot: 840 }, /장수/], [{ name: "가나", phone: "01011112222", qty: 1, day: "2026-08-01", slot: 840 }, /날짜/], [{ name: "가*나", phone: "01011112222", qty: 1, day: "2026-10-05", slot: 840 }, /\*/]]) {
      const r = await page.evaluate((x) => window.__deskTest.man.add(x), q);
      assert.strictEqual(r.ok, false);
      assert.match(r.why, why);
    }
    // 다시 켜도 등록은 그대로 (체험판 = 이 브라우저 · 앱은 settings.json) — 저장소에 들어간 것을 본 뒤 다시 엶 (여러 시험이 함께 돌 때 바로 다시 열면 가끔 못 읽음)
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem("astanakiz-manual") || "{}").list || []).length === 1);
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForFunction(() => window.__deskTest && window.__deskTest.man.list().length > 0, null, { timeout: 5000 }).catch(() => {});
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.list().map((g) => [g.name, g.day, g.slot, g.qty])), [["오세진", "2026-10-05", 810, 2]]);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("예약 없는 손님: 사무실 PC 는 현장 POS 화면 그대로 ('예약 없음' 카드 · 입장 전 · 입장함 · 이벤트) · 사무실에서도 등록 창을 엶", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext();
    const A = await ctx.newPage({ viewport: { width: 1024, height: 768 } });
    A.errs = [];
    A.on("pageerror", (e) => A.errs.push(e.message));
    A.on("dialog", (d) => d.accept());
    await A.addInitScript((cfg) => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.clear(); localStorage.setItem("astanakiz-visitevent", JSON.stringify(cfg)); } }, EVCFG);
    await A.goto(DESK);
    await register(A, { slot: 840, name: "구본희", phone: "01024681357", qty: 2 });
    await register(A, { slot: 840, name: "윤하람", phone: "01080801212", qty: 1 });
    await A.click('.res:has-text("구본희")');
    await pickKeys(A);
    await A.click("#enter-done");
    const snap = await A.evaluate(() => JSON.stringify(window.__deskTest.sync.snap()));
    const B = await ctx.newPage({ viewport: { width: 1024, height: 768 } });
    B.errs = [];
    B.on("pageerror", (e) => B.errs.push(e.message));
    await B.goto(DESK);
    await B.evaluate(() => window.__deskTest.sync.demo(true));
    await B.evaluate((s) => window.__deskTest.sync.apply(JSON.parse(s), window.__deskTest.today() + " 13:50:00"), snap);
    await A.click('.slot[data-s="840"]'); await B.click('.slot[data-s="840"]');
    const names = (p) => p.$$eval("#res .res", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()).filter((t) => /예약 없음/.test(t)));
    const a = await names(A), b = await names(B);
    assert.strictEqual(a.length, 2);
    assert.deepStrictEqual(b, a, "사무실에도 같은 카드");
    assert.ok(b.some((t) => t.includes("구본희") && t.includes("이벤트 도전 시작")));
    assert.strictEqual(await B.textContent('.slot[data-s="840"]'), await A.textContent('.slot[data-s="840"]'), "시간 칸 숫자 그대로");
    await B.click("[data-act=manOpen]");
    assert.match(await B.textContent("#sheet-title"), /예약 없는 손님 등록/, "사무실에서도 등록 창");
    assert.match(await B.textContent("#sheet .banner"), /사무실 PC 에서 등록하면 현장 POS 명단에도 바로/);
    assert.deepStrictEqual(A.errs, []);
    assert.deepStrictEqual(B.errs, []);
  } finally {
    await browser.close();
  }
});

test("예약 없는 손님: 사무실 PC 에서 등록 · 지운 것(두 PC 설정 manualGuests)을 받으면 현장 POS 명단에 바로 · 입장한 카드는 지워도 남음", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    const today = await page.evaluate(() => window.__deskTest.today());
    const g = (id, name, slot) => ({ id, day: today, slot, name, phone: "01033334444", qty: 3, note: "사무실 등록", at: today + " 13:40" });
    await page.evaluate((v) => window.__deskTest.sync.settings(["manualGuests"], { manualGuests: v }), { v: 1, list: [g("o1", "사무실등록", 900), g("o2", "먼저입장", 840)] });
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.cards().map((x) => [x.name, x.slot, x.qty, x.status]).sort()), [["먼저입장", 840, 3, "확정"], ["사무실등록", 900, 3, "확정"]]);
    await page.click('.slot[data-s="840"]');
    await page.click('.res:has-text("먼저입장")');
    await pickKeys(page);
    await page.click("#enter-done");
    // 사무실에서 둘 다 지움 → 입장 전 카드만 빠짐
    await page.evaluate(() => window.__deskTest.sync.settings(["manualGuests"], { manualGuests: { v: 1, list: [] } }));
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.cards().map((x) => [x.name, x.status])), [["먼저입장", "완료"]]);
    // 모양이 틀린 등록은 버림
    await page.evaluate(() => window.__deskTest.sync.settings(["manualGuests"], { manualGuests: { v: 1, list: [{ id: "b1", day: "2026-10-05", slot: 845, name: "x", phone: "010", qty: 0 }] } }));
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.list()), []);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("예약 없는 손님 (11/30 박은지): 미리 등록한 손님이 다른 타임에 와서 현장입장 창 [예약 없는 손님]으로 들어와도 그 등록으로 입장 — 새 등록 · 미입장 카드가 안 남음", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    // 13:30 에 미리 등록 (2장) — 손님은 체험판 지금(13:50) 와서 빈 열쇠 → 현장입장 창으로
    await register(page, { slot: 810, name: "박은지", phone: "01027520153", qty: 2, note: "4장 중 2장 취소" });
    await page.click("#keys .key[data-k='5']");
    await page.click("#sheet [data-act=manWalk]");
    const pre = sp(await page.textContent("#sheet .manpre"));
    assert.match(pre, /오늘 미리 등록한 손님\s*박은지 · 13:30 · 2장/, "오늘 미리 등록한 손님 단추");
    // ① 전화번호만 넣어도 같은 번호면 그 등록으로
    await page.fill("#w-manname", "박은지");
    for (const n of "27520153") await page.click(`#sheet [data-act=kp][data-k="${n}"]`);
    assert.match(sp(await page.textContent("#sheet")), /미리 등록한 손님 박은지 \(13:30 · 2장 · 4장 중 2장 취소\) — 이 등록으로 입장해요 .* 등록은 2장이에요/);
    assert.match(await page.textContent("#w-done"), /미리 등록한 손님 입장/);
    await page.click("#sheet [data-act=qty][data-d='1']");
    await page.click("#w-done");
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.list().map((g) => [g.name, g.slot, g.qty])), [["박은지", 810, 2]], "새 등록을 또 만들지 않음");
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.cards().map((x) => [x.name, x.slot, x.status, x.keys.length])), [["박은지", 810, "완료", 2]], "미입장 카드가 안 남음");
    // ② 다른 손님: 18:00 미리 등록 → 지금 와서 현장입장 창에서 단추로 고름 → 입장 타임 · 열쇠 수가 그 등록대로 · 등록은 지금 타임으로
    await register(page, { slot: 1080, name: "최다온", phone: "01055550000", qty: 3 });
    await page.click("#keys .key[data-k='20']");
    await page.click("#sheet [data-act=manWalk]");
    await page.click('#sheet [data-act=manPick]:has-text("최다온")');
    assert.strictEqual(await page.inputValue("#w-manname"), "최다온");
    assert.strictEqual(await page.inputValue("#w-phone"), "010-5555-0000");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.sheet.keys.length), 3, "열쇠 수 = 등록 장수");
    await page.click("#w-done");
    const g = await page.evaluate(() => window.__deskTest.man.list().find((x) => x.name === "최다온"));
    assert.strictEqual(g.slot, 810, "입장 타임은 실제로 들어온 타임 (13:30) — 18:00 부터 세면 늦게 퇴장");
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.cards().filter((x) => x.name === "최다온").map((x) => [x.slot, x.status, x.keys.length])), [[810, "완료", 3]]);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.man.list().length), 2);
    // ③ 예전처럼 이미 둘로 나뉜 경우 (미리 등록 + 새 등록 · 같은 번호): 한쪽이 입장하면 남은 카드는 명단에서 빠지고 등록 창에 '같은 날 다른 등록으로 입장'
    await page.evaluate(() => { const T = window.__deskTest; T.man.add({ day: T.today(), slot: 900, name: "윤서아", phone: "01012120000", qty: 2 }); T.man.add({ day: T.today(), slot: 960, name: "윤서아", phone: "01012120000", qty: 2 }); });
    await page.click('.slot[data-s="960"]');
    await page.click('.res:has-text("윤서아")');
    await pickKeys(page);
    await page.click("#enter-done");
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.cards().filter((x) => x.name === "윤서아").map((x) => [x.slot, x.status])), [[960, "완료"]], "15:00 미입장 카드는 빠짐");
    await page.click("[data-act=manOpen]");
    assert.match(sp(await page.textContent("#sheet .manlist")), /오늘 15:00\s*윤서아 010-1212-0000 · 2장\s*같은 날 다른 등록으로 입장\s*지우기/);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("예약 없는 손님 (12/16 이주아): 등록 창 날짜는 늘 오늘부터 (어제 명단을 보다가 열어도) · 지난 날짜면 빨간 안내 · 등록 때 한 번 더 묻고 [취소]면 등록 안 함 · 오늘로 고치면 그 시간 카드", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    await page.click('[data-act=day][data-d="-1"]'); // 어제 명단을 보다가
    await page.click("[data-act=manOpen]");
    assert.strictEqual(await page.inputValue("#man-day"), "2026-10-05", "어제를 보고 있어도 오늘 날짜");
    assert.strictEqual(await page.isVisible("#man-pastwarn"), false);
    await page.fill("#man-day", "2026-10-04");
    assert.ok(await page.isVisible("#man-pastwarn"), "지난 날짜 빨간 안내");
    assert.match(sp(await page.textContent("#man-pastwarn")), /지난 날짜 — 카드 · 열쇠 없이 장부에만 적어요/);
    await page.selectOption("#man-slot", "600");
    await page.fill("#man-name", "이주아");
    await page.fill("#man-phone", "010-3149-3153");
    page.removeAllListeners("dialog");
    let asked = "";
    page.once("dialog", (d) => { asked = d.message(); d.dismiss(); });
    await page.click("[data-act=manSave]");
    assert.match(asked, /10\/4는 지난 날짜예요[\s\S]*카드 · 열쇠 · 입장권 없이 장부에만[\s\S]*오늘 오신 손님이면 \[취소\]/);
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.list()), [], "[취소] — 등록 안 함");
    assert.match(await page.textContent("#sheet-title"), /예약 없는 손님 등록/, "창은 그대로");
    await page.fill("#man-day", "2026-10-05");
    assert.strictEqual(await page.isVisible("#man-pastwarn"), false);
    page.on("dialog", (d) => d.accept());
    await page.click("[data-act=manSave]");
    assert.match(sp(await page.textContent("#toast")), /이주아님 등록 — 오늘 10:00 명단에 '예약 없음' 카드/);
    assert.deepStrictEqual((await page.evaluate(() => window.__deskTest.man.cards())).map((c) => [c.name, c.slot, c.status]), [["이주아", 600, "확정"]]);
    assert.match(await page.textContent("#res-title"), /10:00 예약자/, "그 시간 명단으로 옮겨 보여 줌");
    assert.ok(await page.isVisible('.res:has-text("이주아")'));
    // 다음 날 명단을 보다가 열면 그날 (미리 등록)
    await page.click('[data-act=day][data-d="1"]');
    await page.click("[data-act=manOpen]");
    assert.strictEqual(await page.inputValue("#man-day"), "2026-10-06");
    await page.keyboard.press("Escape");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("예약 없는 손님 (12/16 사장님 — 데스크 내부 고객 정보와 비교): 고객 데이터베이스에만 이벤트 기간 방문이 있는 손님 → '예약 없음' 카드도 이벤트 도전 성공 · 입장하면 장부 '성공' · 다음 네이버 예약도 그 방문부터 기한", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext(); // 다음 날 창이 같은 저장소(장부 · 고객 데이터베이스)를 보게
    const page = await ctx.newPage({ viewport: { width: 1024, height: 768 } });
    page.errs = [];
    page.on("pageerror", (e) => page.errs.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.addInitScript((cfg) => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.clear(); localStorage.setItem("astanakiz-visitevent", JSON.stringify(cfg)); } }, EVCFG);
    await page.goto(DESK);
    // 데스크 고객 데이터베이스에만 있는 지난 방문 (9/25 · 장부에는 없음)
    await page.evaluate(() => window.__deskTest.cdbVisit({ day: "2026-09-25", no: "990001", qty: 1, name: "이주아", phone: "010-3149-3153", phoneFull: "01031493153" }));
    assert.strictEqual((await page.evaluate(() => window.__deskTest.evLog().people))["m:이아3153"], undefined, "장부에는 없음");
    await register(page, { slot: 840, name: "이주아", phone: "010-3149-3153", qty: 1 });
    const card = sp(await page.textContent('.res:has-text("이주아")'));
    assert.match(card, /예약 없음/);
    assert.match(card, /이벤트 도전 성공/, "9/25 + 20일 안 = 성공 (예전엔 장부만 봐서 '도전 시작')");
    await page.click('.res:has-text("이주아")');
    await pickKeys(page);
    await page.click("#enter-done");
    assert.match(sp(await page.textContent("#toast")), /이주아님 입장 \(예약 없음 · 판매 아님\) · 열쇠 .* · 이벤트 도전 성공 — 수제돈까스 드리세요/);
    let p = (await page.evaluate(() => window.__deskTest.evLog().people))["m:이아3153"];
    assert.deepStrictEqual(p.visits.map((v) => [v.day, v.st, v.man]), [["2026-10-05", "성공", 1]], "장부에 성공 한 줄 (예약 없음)");
    const db = await page.evaluate(() => window.__deskTest.cdb());
    assert.ok(Object.values(db.c).some((x) => x.p4 === "3153" && x.v.some((v) => v[0] === "2026-10-05") && x.v.some((v) => v[0] === "2026-09-25")), "고객 데이터베이스에 오늘 방문도");
    // 다음 날 네이버 예약(가린 정보) — 오늘 방문이 장부에 있어 '오늘 이미 방문'이 아니라 같은 날 ... → 다음 방문 기준이 오늘(10/5)부터
    const id = await page.evaluate(() => { const T = window.__deskTest; return T.addBooking(T.today(), "16:30", "이*아", "***-****-3153", 1, { prevDone: 2 }); });
    await page.click('.slot[data-s="990"]');
    assert.match(sp(await page.textContent(`.res[data-id="${id}"]`)), /오늘 이미 방문/, "같은 날 두 번째 = 오늘 이미 방문 (예약 없음 방문도 같은 손님으로)");
    assert.deepStrictEqual(page.errs, []);
    // 일주일 뒤(10/12) 같은 손님 네이버 예약 (가린 정보) — 10/5 예약 없음 방문의 기한(10/25) 안 → 이벤트 도전 성공
    await page.waitForTimeout(1200); // 고객 데이터베이스 저장 (0.8초 뒤)
    const p2 = await ctx.newPage({ viewport: { width: 1024, height: 768 } });
    p2.errs = [];
    p2.on("pageerror", (e) => p2.errs.push(e.message));
    await p2.addInitScript(() => { window.__today = "2026-10-12"; });
    await p2.goto(DESK);
    const id2 = await p2.evaluate(() => { const T = window.__deskTest; return T.addBooking(T.today(), "16:30", "이*아", "***-****-3153", 1, { prevDone: 3 }); });
    await p2.click('.slot[data-s="990"]');
    assert.match(sp(await p2.textContent(`.res[data-id="${id2}"]`)), /이벤트 도전 성공/, "다음 예약에도 예약 없음 방문이 기준");
    assert.deepStrictEqual(p2.errs, []);
  } finally {
    await browser.close();
  }
});

test("예약 없는 손님 (12/16): 사무실 PC 데스크 날짜가 현장 POS 와 다르면 등록을 막음 (그대로 등록하면 현장 POS 오늘 명단에 카드가 안 생김) · 날짜가 같아지면 등록", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    const snap = await page.evaluate(() => JSON.stringify(window.__deskTest.sync.snap()));
    await page.evaluate(() => window.__deskTest.sync.demo(true)); // 사무실 PC
    const s2 = JSON.parse(snap); s2.day = "2026-10-06"; // 현장 POS 는 벌써 다음 날
    await page.evaluate((s) => window.__deskTest.sync.apply(s, "2026-10-06 10:05:00"), s2);
    await page.click("[data-act=manOpen]");
    await page.selectOption("#man-slot", "600");
    await page.fill("#man-name", "이주아");
    await page.fill("#man-phone", "010-3149-3153");
    await page.click("[data-act=manSave]");
    assert.match(sp(await page.textContent("#toast")), /현장 POS 날짜\(10\/6\)와 이 PC 데스크 날짜\(10\/5\)가 달라요 — 두 PC 의 날짜 · 시계를 맞춘 뒤 등록해 주세요/);
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.man.list()), [], "등록 안 함");
    assert.match(await page.textContent("#sheet-title"), /예약 없는 손님 등록/, "창은 그대로 (쓴 것 남음)");
    // 날짜가 같은 현장 POS 화면을 받으면 등록됨
    await page.evaluate((s) => window.__deskTest.sync.apply(JSON.parse(s), "2026-10-05 13:50:00"), snap);
    await page.click("[data-act=manSave]");
    assert.deepStrictEqual((await page.evaluate(() => window.__deskTest.man.list())).map((g) => [g.name, g.day, g.slot]), [["이주아", "2026-10-05", 600]]);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

