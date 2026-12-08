/* 왼쪽 위 버튼 셋 (2.48 · 사장님 12/04): 직원 사이 전달은 카톡으로 — 예전 근무자 메모 상자(메모 · 전달 · 접수 · 완료)는 없앰
   ① 연락처: 이름 · 전화번호 · 비고 (비상시 서로 연락)
   ② 분실키: 열쇠 45개 → 가져간 손님(예약 날짜 · 시각 · 이름) · 반납 일정 · 톡톡 안내 → [예비키 사용] / [예비키 없음] → [분실 등록]
      예비키 없음 = 열쇠판 X · 누를 수 없음 (입장 창 · 현장입장 · 현장 가능 수에서도 빠짐) · 찾으면 [찾음 · 반납됨]
   ③ 직원소통 (12/08 · 예전 출근시확인): 누구나 씀 — 글쓴이 ▼ 에서 내 이름을 고르고 씀 → 읽은 사람이 이름을 누르면 '홍길동 확인'(회색 글씨) · 근무자 등록은 이 이름으로만
   지어낸 손님 · 근무자만 */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const M = require("../src/staff-memo");
const S = require("../src/desk-sync");
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  ({ chromium } = require("/opt/node-tools/node_modules/playwright"));
}
const DESK = "file://" + path.join(__dirname, "..", "..", "..", "prototype", "desk.html");
const launch = () => chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const sp = (t) => String(t || "").replace(/\s+/g, " ").trim();

async function open(browser) {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.clock.install({ time: new Date("2026-10-05T13:50:00") });
  await page.goto(DESK);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  return page;
}
const boxes = (page) => page.$$eval("#memo-boxes .mbox", (e) => e.map((x) => x.querySelector(".mname").textContent + (x.querySelector(".mcnt") ? `(${x.querySelector(".mcnt").textContent}${x.querySelector(".mcnt.new") ? "!" : ""})` : "")));
async function staff(page, names) {
  await page.dblclick("#now");
  await page.click("[data-t=staff]");
  for (const n of names) { await page.click("[data-act=staffAdd]"); await page.keyboard.type(n); }
  await page.clock.runFor(700);
  await page.click("#sheet [data-act=close]");
}

test("메모 파일: 연락처 · 분실키 · 공지 · 읽음 — 모르는 칸 · 틀린 값은 버림 · 예전 메모 · 전달은 그대로", () => {
  const d = M.clean({
    v: 2, staff: [{ id: "a1", name: "민지" }],
    notes: [{ id: "n1", who: "a1", text: "예전 메모", at: "2026-10-21 12:10", done: "" }],
    contacts: [{ id: "c1", name: " 김매니저 ", phone: "010-1234-5678", note: "평일 오전", at: "2026-12-04 10:00", x: 1 }, { id: "c1", name: "중복" }, { id: "c2", name: "  " }, { id: "BAD", name: "틀린 번호" }],
    lost: [
      { id: "l1", key: 12, day: "2026-12-04", time: "14:00", name: "홍길동", plan: "토요일에 가져옴", talk: 1, spare: "none", at: "2026-12-04 18:00", back: "" },
      { id: "l2", key: "7", day: "어제", time: "2시", name: "가".repeat(40), spare: "use", at: "2026-12-04 18:01" },
      { id: "l3", key: 99, spare: "use" }, { id: "l4", key: 0 },
    ],
    notices: [{ id: "o1", text: " 단체 20명 ", at: "2026-12-04 09:00", end: "" }, { id: "o2", text: "", at: "2026-12-04 09:00" }],
    reads: [{ n: "o1", who: "a1", at: "2026-12-04 09:30" }, { n: "o1", who: "a1", at: "2026-12-04 09:40" }, { n: "o1", who: "BAD!" }, { n: "o1", who: "admin", at: "2026-12-04 09:31" }],
  });
  assert.deepStrictEqual(d.notes.map((n) => n.text), ["예전 메모"], "예전 메모 · 전달은 파일에 그대로");
  assert.deepStrictEqual(d.contacts, [{ id: "c1", name: "김매니저", phone: "010-1234-5678", note: "평일 오전", at: "2026-12-04 10:00" }]);
  assert.deepStrictEqual(d.lost, [
    { id: "l1", key: 12, day: "2026-12-04", time: "14:00", name: "홍길동", plan: "토요일에 가져옴", talk: true, spare: "none", at: "2026-12-04 18:00", back: "" },
    { id: "l2", key: 7, day: "", time: "", name: "가".repeat(20), plan: "", talk: false, spare: "use", at: "2026-12-04 18:01", back: "" },
  ], "열쇠 번호 1 ~ 60 · 날짜 · 시각 모양 · 이름 20자");
  assert.deepStrictEqual(d.notices, [{ id: "o1", text: "단체 20명", at: "2026-12-04 09:00", end: "" }]);
  // 직원소통 글쓴이 (12/08) · 고객 카드 분실 등록의 전화번호 (12/08) — 있을 때만
  const d2 = M.clean({ v: 2, staff: [{ id: "a1", name: "민지" }], notices: [{ id: "o3", text: "물티슈", at: "2026-12-08 09:00", end: "", by: "a1", bn: "민지민지민지민지민지민지민지" }, { id: "o4", text: "용지", at: "2026-12-08 09:01", by: "BAD!", bn: "가짜" }],
    lost: [{ id: "l5", key: 3, name: "홍길동", phone: "010-1234-5678", spare: "none", at: "2026-12-08 18:00" }] });
  assert.deepStrictEqual(d2.notices.map((n) => [n.id, n.by, n.bn]), [["o3", "a1", "민지민지민지민지민지민지"], ["o4", undefined, undefined]], "글쓴이 id · 이름 12자 · 틀린 id 는 버림");
  assert.strictEqual(d2.lost[0].phone, "01012345678", "전화번호는 숫자만");
  assert.deepStrictEqual(d.reads, [{ id: "o1_a1", n: "o1", who: "a1", at: "2026-12-04 09:30" }, { id: "o1_admin", n: "o1", who: "admin", at: "2026-12-04 09:31" }], "공지마다 사람마다 한 줄");
  assert.deepStrictEqual(Object.keys(M.empty()).sort(), ["admin", "contacts", "lost", "msgs", "notes", "notices", "reads", "staff", "v"]);
});

test("두 PC: 연락처 · 분실키 · 공지가 양쪽으로 · 한 공지를 두 PC 에서 다른 사람이 읽어도 둘 다 남음 · 지운 것은 양쪽에서 빠짐", () => {
  const base = M.clean({ v: 2, staff: [{ id: "a1", name: "민지" }, { id: "b2", name: "서준" }], notices: [{ id: "o1", text: "단체", at: "2026-12-04 09:00" }], contacts: [{ id: "c1", name: "김매니저", phone: "01012345678", at: "2026-12-04 08:00" }] });
  let am = S.stampMemo(null, base, { su: 0, u: {}, gone: {} }, 1000), bm = JSON.parse(JSON.stringify(am));
  // 현장 POS(a): 민지 읽음 · 12번 분실 / 사무실(b): 서준 읽음 · 연락처 지움
  const a = M.clean({ ...base, reads: [{ n: "o1", who: "a1", at: "2026-12-04 09:30" }], lost: [{ id: "l1", key: 12, spare: "none", at: "2026-12-04 18:00" }] });
  am = S.stampMemo(base, a, am, 2000);
  const b = M.clean({ ...base, contacts: [], reads: [{ n: "o1", who: "b2", at: "2026-12-04 09:31" }] });
  bm = S.stampMemo(base, b, bm, 2000);
  const x = S.mergeMemo(a, am, b, bm, false), y = S.mergeMemo(b, bm, a, am, true);
  assert.deepStrictEqual(x.memo, y.memo, "양쪽이 같음");
  assert.deepStrictEqual(x.memo.reads.map((r) => r.id).sort(), ["o1_a1", "o1_b2"], "둘 다 읽음");
  assert.deepStrictEqual(x.memo.lost.map((l) => l.key), [12]);
  assert.deepStrictEqual(x.memo.contacts, [], "지운 연락처는 양쪽에서 빠짐");
  assert.deepStrictEqual(x.memo.notices.map((n) => n.id), ["o1"]);
});

test("버튼 셋 · 연락처 · 직원소통: 시간표 위 [연락처][분실키][직원소통] · 연락처 추가 · 고치기 · 지우기 · 글쓴이 ▼ 고르고 글 → 이름을 눌러 '확인'(회색 글씨 · 민트 바탕 없음) · 숫자 · 끝내기 · 다시 켜도 그대로 · 예전 메모 창은 없음", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    assert.deepStrictEqual(await boxes(page), ["연락처", "분실키", "직원소통"]);
    assert.ok(await page.evaluate(() => { const b = document.getElementById("memo-boxes").getBoundingClientRect(), p = document.querySelector(".leftcol .panel").getBoundingClientRect(); return b.bottom <= p.top && b.height < 50; }), "시간표 위 한 줄");
    // 근무자 등록 = 직원소통 이름 (관리자 상자 글은 없음)
    await page.dblclick("#now");
    await page.click("[data-t=staff]");
    assert.match(sp(await page.textContent("#setbody")), /\[직원소통\]에서 글쓴이로 고르고 · 읽으면 누를 이름/);
    assert.strictEqual(await page.$("#memo-admin"), null, "관리자 상자 글은 없앰");
    await page.click("#sheet [data-act=close]");
    await staff(page, ["민지", "서준", "하늘"]);
    assert.deepStrictEqual(await boxes(page), ["연락처", "분실키", "직원소통"], "근무자를 넣어도 이름 상자는 안 생김");
    // ① 연락처
    await page.click("[data-act=ctOpen]");
    assert.match(await page.textContent("#sheet-title"), /연락처/);
    assert.match(sp(await page.textContent("#ct-list")), /아직 없어요/);
    await page.fill("#ct-name", "김매니저");
    await page.click("[data-act=ctSave]");
    assert.match(await page.textContent("#toast"), /전화번호를 넣어 주세요/, "번호 없이는 안 들어감");
    await page.fill("#ct-phone", "01012345678");
    await page.fill("#ct-note", "평일 오전");
    await page.keyboard.press("Enter");
    await page.fill("#ct-name", "이점장");
    await page.fill("#ct-phone", "02-123-4567");
    await page.click("[data-act=ctSave]");
    assert.deepStrictEqual(await page.$$eval(".ctrow", (e) => e.map((x) => [x.querySelector(".ctname").textContent, x.querySelector(".ctphone").textContent, x.querySelector(".ctnote").textContent])),
      [["김매니저", "010-1234-5678", "평일 오전"], ["이점장", "02-123-4567", ""]]);
    await page.click('.ctrow:has-text("이점장") [data-act=ctEdit]');
    assert.strictEqual(await page.inputValue("#ct-name"), "이점장");
    await page.fill("#ct-note", "주말 마감");
    await page.click("[data-act=ctSave]");
    assert.match(sp(await page.textContent(".ctrow:has-text('이점장')")), /주말 마감/);
    await page.click('.ctrow:has-text("김매니저") [data-act=ctDel]');
    assert.deepStrictEqual(await page.$$eval(".ctrow .ctname", (e) => e.map((x) => x.textContent)), ["이점장"]);
    await page.click("#sheet [data-act=close]");
    // ③ 직원소통 (12/08 — 예전 출근시확인)
    await page.click("[data-act=ntOpen]");
    assert.match(sp(await page.textContent("#sheet-title")), /^직원소통/);
    assert.match(sp(await page.textContent("#nt-body")), /지금 글이 없어요/);
    assert.ok(!/관리자/.test(sp(await page.textContent("#sheet"))) && !/관리자/.test(await page.getAttribute("#nt-text", "placeholder")), "'관리자' 글씨 없음 (직원이 쓰면 안 되는 것으로 보였음)");
    assert.strictEqual(await page.locator("[data-act=ntWhoPick]").count(), 0, "글쓴이 이름은 평소 접혀 있음");
    assert.strictEqual(sp(await page.textContent("[data-act=ntWho]")), "글쓴이 ▼");
    await page.fill("#nt-text", "오늘 16시 단체 20명 — 열쇠 미리 빼 두기");
    await page.click("[data-act=ntAdd]");
    assert.match(await page.textContent("#toast"), /글쓴이\(내 이름\)를 먼저 골라 주세요/, "글쓴이 없이는 안 올라감");
    assert.deepStrictEqual(await page.$$eval("[data-act=ntWhoPick]", (e) => e.map((x) => x.textContent)), ["민지", "서준", "하늘"], "고르라고 펼쳐짐");
    assert.strictEqual(await page.inputValue("#nt-text"), "오늘 16시 단체 20명 — 열쇠 미리 빼 두기", "쓰던 글 그대로");
    await page.click('[data-act=ntWhoPick]:has-text("서준")');
    assert.strictEqual(await page.locator("[data-act=ntWhoPick]").count(), 0, "고르면 다시 접힘");
    assert.strictEqual(sp(await page.textContent("[data-act=ntWho]")), "글쓴이 서준 ▼");
    await page.click("[data-act=ntAdd]");
    await page.fill("#nt-text", "영수증 용지 1롤 남음");
    await page.click("[data-act=ntAdd]");
    assert.match(sp(await page.locator(".ntcard").first().textContent()), /13:50 · 서준 · 아직 3명/, "글쓴이 이름");
    assert.deepStrictEqual(await page.$$eval(".ntcard .nttext", (e) => e.map((x) => x.textContent)), ["영수증 용지 1롤 남음", "오늘 16시 단체 20명 — 열쇠 미리 빼 두기"], "최근 것부터");
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await boxes(page), ["연락처", "분실키", "직원소통(2!)"], "아직 다 읽지 않은 공지 2");
    await page.click("[data-act=ntOpen]");
    const card = (t) => page.locator(".ntcard", { hasText: t });
    for (const n of ["민지", "서준", "하늘"]) await card("단체").locator(`[data-act=ntRead]:has-text("${n}")`).click();
    assert.match(sp(await card("단체").textContent()), /모두 확인/);
    await card("용지").locator('[data-act=ntRead]:has-text("서준")').click();
    assert.deepStrictEqual(await card("용지").locator("[data-act=ntRead]").allTextContents(), ["민지", "서준 확인", "하늘"], "'서준 확인'만 (시각 없음)");
    const look = await card("용지").locator('[data-act=ntRead]:has-text("서준")').evaluate((e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, color: c.color }; });
    const look0 = await card("용지").locator('[data-act=ntRead]:has-text("민지")').evaluate((e) => getComputedStyle(e).color);
    assert.strictEqual(look.bg, "rgba(0, 0, 0, 0)", "민트 바탕 없음");
    assert.notStrictEqual(look.color, look0, "확인한 이름은 회색 글씨 (안 읽은 이름과 다름)");
    assert.match(sp(await card("용지").textContent()), /아직 2명/);
    await card("용지").locator('[data-act=ntRead]:has-text("서준")').click(); // 잘못 누름 → 다시 눌러 취소 (확인 창)
    assert.match(sp(await card("용지").textContent()), /아직 3명/);
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await boxes(page), ["연락처", "분실키", "직원소통(1!)"]);
    // 끝내기 → 지난 공지 · 다시 걸기
    await page.click("[data-act=ntOpen]");
    await card("단체").locator("[data-act=ntEnd]").click();
    assert.deepStrictEqual(await page.$$eval(".ntcard .nttext", (e) => e.map((x) => x.textContent)), ["영수증 용지 1롤 남음"]);
    await page.click('[data-act=ntTab][data-v="1"]');
    assert.match(sp(await page.textContent("#nt-body")), /단체 20명.*13:50 끝냄/);
    await page.click("#sheet [data-act=close]");
    // 다시 켜도 그대로
    await page.clock.runFor(1000);
    await page.reload();
    assert.deepStrictEqual(await boxes(page), ["연락처", "분실키", "직원소통(1!)"]);
    const m = await page.evaluate(() => window.__deskTest.memo());
    assert.deepStrictEqual([m.contacts.map((c) => c.name), m.notices.length, m.reads.length, m.staff.map((s) => s.name)], [["이점장"], 2, 3, ["민지", "서준", "하늘"]]);
    assert.deepStrictEqual(m.notices.map((n) => n.bn), ["서준", "서준"], "글쓴이가 파일에 남음");
    // 예전 메모 창 · 동작은 없음
    assert.deepStrictEqual(await page.evaluate(() => ["memoOpen", "memoSend", "memoAdd"].map((a) => !!document.querySelector(`[data-act=${a}]`))), [false, false, false]);
    // 사무실 PC: 연락처 · 직원소통은 그대로 · 분실키는 보기만
    assert.deepStrictEqual(await page.evaluate(() => ["ctSave", "ntWho", "ntWhoPick", "ntAdd", "ntRead", "lkOpen", "lkPick"].map((a) => window.__deskTest.sync.gate(a))), [true, true, true, true, true, true, true]);
    for (const a of ["lkSave", "lkSpare", "lkBack", "lkDel", "lkRec", "lkRecKey", "lkRecSpare"]) {
      assert.strictEqual(await page.evaluate((x) => window.__deskTest.sync.gate(x), a), false, a);
      assert.match(await page.textContent("#toast"), /분실키 등록 · 반납은 현장 POS 에서/);
    }
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("분실키: 손님이 가진 열쇠를 분실 등록 → 그 열쇠 반납 처리 · 손님 정보 미리 채움 · 예비키 없음 = 열쇠판 X · 못 누름 · 입장 창에서도 못 고름 · 현장 가능 수에서 빠짐 · 예비키 사용 = '예비' · 찾음 → 다시", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    const h = await page.evaluate(() => { const x = window.__deskTest.holders().find((y) => !y.walk && !y.svc && y.keys.length === 1); return { name: x.name, k: x.keys[0], slot: x.slot }; });
    const free0 = await page.evaluate(() => window.__deskTest.freeKeys().length);
    await page.click("[data-act=lkOpen]");
    assert.match(sp(await page.textContent("#lk-body")), /잃어버린 열쇠 번호를 누르세요/);
    assert.strictEqual(await page.$$eval(".lkkey", (e) => e.length), 45);
    await page.click(`[data-act=lkPick][data-k="${h.k}"]`);
    assert.match(sp(await page.textContent("#lk-body")), new RegExp(`${h.k}번 분실 등록 지금 ${h.name}.*손님이 가진 열쇠예요 — 분실 등록하면 이 열쇠는 반납 처리돼요`));
    assert.deepStrictEqual(await page.evaluate(() => ["lk-day", "lk-time", "lk-name"].map((i) => document.getElementById(i).value)), ["2026-10-05", `${String(Math.floor(h.slot / 60)).padStart(2, "0")}:${String(h.slot % 60).padStart(2, "0")}`, h.name], "가진 손님으로 미리 채움");
    assert.ok(await page.isDisabled("[data-act=lkSave]"), "예비키를 고르기 전엔 등록 안 됨");
    await page.fill("#lk-plan", "토요일에 가져다 주신다고 함");
    await page.check("#lk-talk");
    await page.click('[data-act=lkSpare][data-v="none"]');
    assert.match(sp(await page.textContent("#lk-body")), /열쇠판에 X — 그 번호는 누를 수 없어요/);
    await page.click("[data-act=lkSave]");
    assert.match(sp(await page.textContent("#lk-body")), new RegExp(`${h.k}번 분실 · 예비키 없음 — 열쇠판 X`));
    assert.strictEqual(await page.inputValue("#lk-plan2"), "토요일에 가져다 주신다고 함");
    assert.ok(await page.isChecked("#lk-talk2"));
    await page.click("#sheet [data-act=close]");
    // 손님은 그 열쇠를 반납한 것으로 · 열쇠판 X · 못 누름
    assert.ok(!(await page.evaluate((k) => window.__deskTest.holders().some((x) => x.keys.includes(k)), h.k)), "그 열쇠는 반납 처리");
    const tile = await page.$eval(`.keys .key[data-k="${h.k}"]`, (e) => [e.className, e.disabled, e.textContent.replace(/\s+/g, "")]);
    assert.deepStrictEqual(tile, ["key gone", true, `${h.k}분실`]);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.freeKeys().length), free0, "반납된 열쇠도 X 라 빈 열쇠 수 그대로");
    assert.ok(!(await page.evaluate((k) => window.__deskTest.freeKeys().includes(k), h.k)));
    assert.match(await page.textContent("#key-stat"), /사용 \d+\/44 · 분실 1/);
    assert.deepStrictEqual(await boxes(page), ["연락처", "분실키(1!)", "직원소통"]);
    // 입장 창 열쇠 고르기에서도 못 고름
    await page.click('.slot[data-s="840"]');
    await page.click(".res:has-text('미입장') >> nth=0");
    assert.ok(await page.isDisabled(`.kpick button[data-k="${h.k}"]`), "입장 창에서 그 번호는 못 고름");
    await page.click("#sheet [data-act=close] >> nth=0");
    // 예비키 사용으로 바꿈 → 빈 열쇠 '예비' · 다시 씀
    await page.click("[data-act=lkOpen]");
    await page.click(`[data-act=lkPick][data-k="${h.k}"]`);
    await page.click('[data-act=lkSpare][data-v="use"]');
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await page.$eval(`.keys .key[data-k="${h.k}"]`, (e) => [e.className, e.disabled, e.textContent.replace(/\s+/g, "")]), ["key free spare", false, `${h.k}예비`]);
    assert.ok(await page.evaluate((k) => window.__deskTest.freeKeys().includes(k), h.k));
    assert.deepStrictEqual(await boxes(page), ["연락처", "분실키(1)", "직원소통"], "예비키 사용은 칠하지 않음");
    // 찾음 · 반납됨 → 지난 분실 기록 · 열쇠판 그대로
    await page.click("[data-act=lkOpen]");
    await page.click(`[data-act=lkPick][data-k="${h.k}"]`);
    await page.click("[data-act=lkBack]");
    assert.match(sp(await page.textContent("#lk-body")), /분실 중 0개/);
    assert.match(sp(await page.textContent(".lkpast")), new RegExp(`지난 분실 기록 1.*${h.k}번 ?13:50 찾음`));
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await page.$eval(`.keys .key[data-k="${h.k}"]`, (e) => e.className), "key free");
    assert.deepStrictEqual(await boxes(page), ["연락처", "분실키", "직원소통"]);
    // 빈 열쇠를 분실 등록 (손님 모름) → 잘못 등록 — 지우기
    await page.click("[data-act=lkOpen]");
    await page.click('[data-act=lkPick][data-k="45"]');
    assert.deepStrictEqual(await page.evaluate(() => ["lk-day", "lk-time", "lk-name"].map((i) => document.getElementById(i).value)), ["2026-10-05", "", ""]);
    await page.click('[data-act=lkSpare][data-v="none"]');
    await page.click("[data-act=lkSave]");
    assert.match(sp(await page.textContent(".lklist")), /45번 ?예비키 없음 — 열쇠판 X ?손님 모름/);
    await page.click("[data-act=lkDel]");
    assert.match(sp(await page.textContent("#lk-body")), /분실 중 0개/);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});
