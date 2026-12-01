/* V2.0 (사장님 10/21) — 새 디자인 · 시계로 운영 설정 · 열쇠 테두리 · 메모장 · 근무자 메뉴얼
   - 시계를 1.5초 안에 두 번 누르면 운영 설정 (버튼은 없앰) · 왼쪽 메뉴 7개 · 긴 설명은 [?]
   - 열쇠판: 띠지 · 글씨 없음 — 네이버 흰색 테두리 · 현장 파랑 테두리 · 서비스 흰 점선
   - 메모장(10/21 다시): 시간표 위 상자 = 근무자마다 + 관리자 · 숫자 = 완료 안 한 것 · 전달(받을 사람 고름 · 관리자는 모두) [접수] · [완료] · 지난 기록 · 전체 기록 · 찾기
   - 평일 [오늘 수량조절](10/21): 비수기 평일에 체크하면 그날만 수량 자동조절
   - 현장 [결제 완료 · 열쇠 등록](10/21): ③ POS에 다녀와야 눌림 · [이벤트 입장]은 POS 없이
   - 열쇠 창 [입장권 다시 출력](10/21): 감열지가 끊겼을 때 · 네이버 · 현장 · 이벤트 (서비스 키 없음)
   - 근무자 메뉴얼: 맨 위 버튼 · 차례 · 그림 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const M = require("../src/staff-memo");

let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  ({ chromium } = require("/opt/node-tools/node_modules/playwright"));
}
const DESK = "file://" + path.join(__dirname, "..", "..", "..", "prototype", "desk.html");
const launch = () => chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

test("메모 파일(2번 모양): 모르는 칸 · 틀린 값은 버림 · 길이 · 줄 수 제한(끝난 것부터) · 1번 모양(평일 ↔ 주말 전달)은 전달로 · 저장 · 깨지면 bak 에서", () => {
  const d = M.clean({
    v: 2, admin: " 사장님 ", pw: "x",
    staff: [{ id: "a1", name: " 김민지 ", grp: "주말" }, { id: "a1", name: "중복" }, { id: "BAD!", name: "x" }, { id: "admin", name: "관리자 흉내" }, { id: "b2", name: "가".repeat(40) }],
    notes: [{ id: "n1", who: "a1", text: "냉장고 확인", at: "2026-10-21 12:10", done: "2026-10-21 15:00" }, { id: "n2", who: "", text: "주인 없음" }],
    msgs: [
      { id: "m1", from: "admin", to: ["a1", "b2", "a1", "BAD!"], text: " 단체 20명 ", at: "2026-10-21 13:40", st: { a1: { ack: "2026-10-21 13:45", done: "" }, zz: { ack: "2026-10-21 13:45" } } },
      { id: "m2", from: "a1", to: [], text: "받는 사람 없음" }, { id: "m3", from: "a1", to: ["b2"], text: "  " }, { id: "m1", from: "a1", to: ["b2"], text: "같은 번호" },
      { id: "m4", from: "a1", to: ["b2"], text: "완료만 눌러도 접수", at: "2026-10-21 14:00", st: { b2: { done: "2026-10-21 14:10" } } },
    ],
  });
  assert.strictEqual(d.v, 2);
  assert.strictEqual(d.admin, "사장님");
  assert.deepStrictEqual(d.staff, [{ id: "a1", name: "김민지" }, { id: "b2", name: "가".repeat(M.NAME_MAX) }], "같은 번호 · 틀린 번호 · 관리자 번호는 근무자가 아님");
  assert.deepStrictEqual(d.notes, [{ id: "n1", who: "a1", text: "냉장고 확인", at: "2026-10-21 12:10", done: "2026-10-21 15:00" }]);
  assert.deepStrictEqual(d.msgs, [
    { id: "m1", from: "admin", to: ["a1", "b2"], text: "단체 20명", at: "2026-10-21 13:40", st: { a1: { ack: "2026-10-21 13:45", done: "" } } },
    { id: "m4", from: "a1", to: ["b2"], text: "완료만 눌러도 접수", at: "2026-10-21 14:00", st: { b2: { ack: "2026-10-21 14:10", done: "2026-10-21 14:10" } } },
  ]);
  assert.strictEqual(d.pw, undefined);
  assert.strictEqual(M.clean({ notes: [{ id: "n1", who: "a1", text: "가".repeat(999) }] }).notes[0].text.length, M.TEXT_MAX);
  assert.strictEqual(M.clean({}).admin, "관리자");
  // 넘치면 끝난 것부터 오래된 순으로 뺌
  const many = Array.from({ length: M.LIMIT.msgs + 2 }, (_, i) => ({ id: "m" + i, from: "a1", to: ["b2"], text: "t" + i, st: i === 5 || i === 9 ? { b2: { ack: "2026-10-21 10:00", done: "2026-10-21 10:00" } } : {} }));
  const kept = M.clean({ staff: [], msgs: many }).msgs.map((m) => m.id);
  assert.strictEqual(kept.length, M.LIMIT.msgs);
  assert.ok(!kept.includes("m5") && !kept.includes("m9") && kept.includes("m0"), "완료 안 된 전달은 남기고 끝난 것을 뺌");
  // 1번 모양 (V2.0 처음): 평일 ↔ 주말 전달 → 쓴 사람 빼고 모든 근무자에게 · 확인한 것은 접수 · 완료
  const old = M.clean({ v: 1, staff: [{ id: "a1", name: "민지", grp: "평일" }, { id: "b2", name: "하늘", grp: "주말" }, { id: "c3", name: "서준", grp: "주말" }],
    hand: [{ id: "h1", dir: "평일→주말", text: "단체", by: "a1", at: "2026-10-21 13:40", ok: "2026-10-21 16:27", okBy: "b2" }, { id: "h2", dir: "주말→평일", text: "용지", by: "", at: "2026-10-21 13:41", ok: "" }], notes: [] });
  assert.deepStrictEqual(old.msgs, [
    { id: "h1", from: "a1", to: ["b2", "c3"], text: "단체", at: "2026-10-21 13:40", st: { b2: { ack: "2026-10-21 16:27", done: "2026-10-21 16:27" }, c3: { ack: "2026-10-21 16:27", done: "2026-10-21 16:27" } } },
    { id: "h2", from: "", to: ["a1", "b2", "c3"], text: "용지", at: "2026-10-21 13:41", st: {} },
  ]);
  assert.deepStrictEqual(old.staff, [{ id: "a1", name: "민지" }, { id: "b2", name: "하늘" }, { id: "c3", name: "서준" }], "평일 / 주말 나눔은 안 씀");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sm-"));
  assert.deepStrictEqual(M.load(dir), M.empty());
  M.save(dir, d);
  assert.deepStrictEqual(M.load(dir), d);
  M.save(dir, M.clean({ ...d, notes: [] })); // 앞 파일 → bak
  fs.writeFileSync(path.join(dir, M.FILE), "{깨짐");
  assert.deepStrictEqual(M.load(dir), d, "깨지면 bak (바로 앞 저장) 에서");
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith("staff-memo.broken-")), "깨진 파일은 지우지 않고 옆에");
  fs.writeFileSync(path.join(dir, M.FILE), JSON.stringify({ v: 1, staff: [{ id: "a1", name: "민지" }], hand: [], notes: [] }));
  assert.deepStrictEqual(M.load(dir).staff, [{ id: "a1", name: "민지" }], "1번 모양 파일도 읽음");
});

test("시계를 1.5초 안에 두 번 → 운영 설정 (버튼 없음) · 왼쪽 메뉴 9개 · 긴 설명은 [?] · 예전 탭 이름도 받음", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.clock.install({ time: new Date("2026-10-05T13:50:00") });
    await page.goto(DESK);
    assert.strictEqual(await page.$(".top button:has-text('운영 설정')"), null, "맨 위 운영 설정 버튼 없음");
    const top = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { clockRight: r("#now").right, manualLeft: r("[data-act=manual]").right <= r("#sold").left, last: [...document.querySelectorAll(".top .rgrp > *")].pop().id }; });
    assert.deepStrictEqual([top.manualLeft, top.last], [true, "now"], "시계가 맨 오른쪽 · [근무자 메뉴얼]은 총 판매수 왼쪽 ([바탕화면]은 뺌)");
    // 한 번만 → 안 열림 · 1.5초 넘겨 두 번째 → 안 열림
    await page.click("#now");
    await page.clock.runFor(1600);
    await page.click("#now");
    assert.ok(await page.isHidden("#overlay"), "1.5초가 넘으면 안 열림");
    await page.clock.runFor(2000);
    await page.click("#now");
    await page.clock.runFor(700);
    await page.click("#now");
    assert.ok(await page.isVisible("#sheet .setnav"), "1.5초 안 두 번 → 운영 설정");
    assert.deepStrictEqual(await page.$$eval("#sheet .setnav button span", (e) => e.map((x) => x.textContent)), ["비성수기 설정", "프린터 설정", "프린트물 설정", "재방문 이벤트", "근무자 등록", "API 연결 설정", "네이버 설정", "고객 세부 관리", "기타", "안내 방송", "두 PC 연결"]); // 고객 세부 관리 (사장님 10/26) · 재방문 이벤트 따로 (11/05) · 두 PC 연결 (11/06) · 안내 방송 (11/07)
    // 긴 설명은 숨김 → [?] 를 누르면 보임
    const q = page.locator("#setbody .qhelp").first();
    const t = page.locator("#setbody .qtext").first();
    assert.ok(await t.isHidden());
    await q.click();
    assert.ok(await t.isVisible());
    assert.strictEqual(await q.getAttribute("aria-expanded"), "true");
    // 네이버 설정 = 기준(대상 상품 · 재고 · 기간) + 매일 재고 열기 + 판매 수량 자동조절 + 입금대기 자동 취소
    await page.click("[data-t=naver]");
    const nv = (await page.textContent("#setbody")).replace(/\s+/g, " ");
    assert.match(nv, /기준.*대상 상품.*주간 1시간 50분 입장권.*야간자유 입장권.*예전 이름 '평일 무제한 \/ 휴일 1시간 50분 입장권'이어도 찾아 열어요.*회차당 기본 재고.*열어 둘 기간.*네이버 재고 자동 오픈.*매시 5 · 15 · 25 · 35 · 45 · 55분에 네이버 판매 수량 자동 조절.*입금대기 예약 자동 취소/);
    // 예전 탭 이름 (rules · cap · event · link · survey) → 새 메뉴
    for (const [old, now, psub] of [["cap", "naver"], ["survey", "etc"], ["link", "api"], ["rules", "season"], ["event", "event", "event"]]) {
      await page.evaluate((o) => { window.__deskTest.sheet.tab = o; window.__deskTest.renderSheet(); }, old);
      assert.strictEqual(await page.getAttribute("#sheet .setnav [aria-current=page]", "data-t"), now, old);
      if (psub) assert.ok(await page.isVisible("#ev-from"), "event → 재방문 이벤트 (11/05 왼쪽 메뉴 따로)");
    }
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("열쇠판: 띠지 · 사은권 표시 없이 테두리로 — 네이버 흰색 · 현장 파랑 · 서비스 흰 점선", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, colorScheme: "dark" });
    await page.goto(DESK);
    const st = await page.evaluate(() => {
      const css = (el) => { const c = getComputedStyle(el); return [c.borderTopStyle, c.borderTopColor]; };
      const nv = document.querySelector('.key[data-k="6"]'), wk = document.querySelector('.key[data-k="29"]');
      const sv = document.createElement("button"); sv.className = "key in svc"; document.getElementById("keys").append(sv);
      const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim(), walk = getComputedStyle(document.documentElement).getPropertyValue("--walk").trim();
      return { nv: css(nv), wk: css(wk), sv: css(sv), wkCls: wk.classList.contains("walk"), ink, walk, strips: document.querySelectorAll("#keys .key .strip, #keys .key .tag").length };
    });
    const rgb = (h) => `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`;
    assert.deepStrictEqual(st.nv, ["solid", rgb(st.ink)], "네이버 = 흰색 실선");
    assert.ok(st.wkCls);
    assert.deepStrictEqual(st.wk, ["solid", rgb(st.walk)], "현장 = 파랑 실선");
    assert.deepStrictEqual(st.sv, ["dashed", rgb(st.ink)], "서비스 = 흰 점선");
    assert.strictEqual(st.strips, 0, "띠지 · 꼬리표 없음");
  } finally {
    await browser.close();
  }
});

test("메모장(사람마다 상자): 근무자 등록 → 상자 · 관리자는 모두에게 · 받을 사람 고르기 · [접수] · [완료] · 숫자 · 지난 기록 · 전체 기록 · 찾기 · 다시 켜도 그대로", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.clock.install({ time: new Date("2026-10-05T13:50:00") });
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const boxes = () => page.$$eval(".mbox", (e) => e.map((x) => x.querySelector(".mname").textContent + (x.querySelector(".mcnt") ? `(${x.querySelector(".mcnt").textContent}${x.querySelector(".mcnt.new") ? "새" : ""})` : "")));
    assert.deepStrictEqual(await boxes(), ["관리자"], "근무자가 없으면 관리자 상자만");
    const pos = await page.evaluate(() => { const b = document.getElementById("memo-boxes").getBoundingClientRect(), p = document.querySelector(".leftcol .panel").getBoundingClientRect(); return b.bottom <= p.top && Math.abs(b.left - p.left) < 2; });
    assert.ok(pos, "상자 = 시간표 위");
    // 운영 설정 → 근무자 등록: 이름 · 별칭 · 성 → 상자가 늘어남
    await page.dblclick("#now");
    await page.click("[data-t=staff]");
    for (const n of ["민지", "서준", "하늘"]) { await page.click("[data-act=staffAdd]"); await page.keyboard.type(n); }
    await page.fill("#memo-admin", "사장님");
    await page.clock.runFor(700);
    assert.match(await page.textContent("#sheet .setnav [data-t=staff]"), /3명 \+ 관리자/);
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await boxes(), ["민지", "서준", "하늘", "사장님"], "근무자마다 하나 + 관리자");
    // 관리자: 처음부터 모든 근무자에게 → 쓰고 Enter
    await page.click(".mbox.adm");
    assert.deepStrictEqual(await page.$$eval(".mto button.on", (e) => e.map((x) => x.textContent)), ["모두", "민지", "서준", "하늘"]);
    await page.fill("#memo-msg", "토요일 단체 20명 — 열쇠 미리 빼 두기");
    await page.keyboard.press("Enter");
    assert.match(await page.textContent(".mitem.sent"), /토요일 단체 20명.*민지 아직.*서준 아직.*하늘 아직/s);
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await boxes(), ["민지(1새)", "서준(1새)", "하늘(1새)", "사장님"], "쓴 것이 없어도 받은 전달 수 · 새 전달은 칠함");
    // 민지: 내 메모 · 하늘에게만 전달 · 관리자 전달 [접수]
    await page.click(".mbox:has-text('민지')");
    await page.fill("#memo-new", "카페 냉장고 온도 확인");
    await page.keyboard.press("Enter");
    await page.click("[data-act=memoSend]");
    assert.match(await page.textContent("#toast"), /받을 사람을 먼저 골라 주세요/);
    await page.click(".mto button:has-text('하늘')");
    await page.fill("#memo-msg", "영수증 용지 주문 부탁");
    await page.keyboard.press("Enter");
    await page.click(".mitem.fresh [data-act=memoAck]");
    assert.match(await page.textContent("#memo-body"), /토요일 단체 20명.*사장님 → 3명 · 13:50 · 13:50 접수/s);
    assert.match(await page.textContent("[data-act=memoTab][data-t=now]"), /지금 2/);
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await boxes(), ["민지(2)", "서준(1새)", "하늘(2새)", "사장님"], "접수하면 칠하지 않음 · 완료 전까지 셈");
    // 하늘: 받은 전달 둘 다 [완료] (알리기만 한 것은 바로) → 숫자 없어짐 · 지난 기록
    await page.click(".mbox:has-text('하늘')");
    while (await page.$(".mitem [data-act=memoFin]")) await page.click(".mitem [data-act=memoFin] >> nth=0");
    await page.click("[data-act=memoTab][data-t=past]");
    assert.match(await page.textContent("#memo-body"), /영수증 용지 주문 부탁.*받은 전달 · 민지.*13:50 완료/s);
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await boxes(), ["민지(2)", "서준(1새)", "하늘", "사장님"]);
    // 보낸 사람이 봄: 민지가 보낸 전달은 하늘 완료 → 지난 기록 · 관리자 보낸 전달은 사람마다
    await page.click(".mbox.adm");
    assert.match(await page.textContent(".mitem.sent"), /민지 접수.*서준 아직.*하늘 완료/s);
    // 전체 전달 기록 (모두 같이 봄)
    await page.click("[data-act=memoTab][data-t=all]");
    assert.match(await page.textContent("#memo-body"), /영수증 용지 주문 부탁.*민지 → 하늘.*하늘 완료.*토요일 단체 20명.*사장님 → 민지, 서준, 하늘/s);
    await page.click("#sheet [data-act=close]");
    // 민지: 내 메모 완료 → 지난 기록 → 되돌리기 · 찾기
    await page.click(".mbox:has-text('민지')");
    await page.click(".mitem:has-text('카페 냉장고') [data-act=memoDone]");
    await page.click("[data-act=memoTab][data-t=past]");
    assert.match(await page.textContent("#memo-body"), /카페 냉장고 온도 확인.*내 메모 · 13:50 씀 · 13:50 완료/s);
    await page.fill("#memo-q", "냉장고");
    assert.match(await page.textContent("#memo-body"), /'냉장고' 1개.*카페 냉장고 온도 확인.*내 메모/s);
    await page.fill("#memo-q", "영수증");
    assert.match(await page.textContent("#memo-body"), /'영수증' 1개.*전달 민지 → 하늘.*하늘 완료/s);
    await page.fill("#memo-q", "");
    await page.click("[data-act=memoUndo]");
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await boxes(), ["민지(2)", "서준(1새)", "하늘", "사장님"], "되돌리면 다시 셈");
    // 다시 켜도 그대로 (체험판 = 이 브라우저 · 앱 = staff-memo.json)
    await page.reload();
    assert.deepStrictEqual(await boxes(), ["민지(2)", "서준(1새)", "하늘", "사장님"]);
    // 근무자를 더하면 상자가 하나 늘어남
    await page.dblclick("#now");
    await page.click("[data-t=staff]");
    await page.click("[data-act=staffAdd]");
    await page.keyboard.type("주말2");
    await page.clock.runFor(700);
    await page.click("#sheet [data-act=close]");
    assert.deepStrictEqual(await boxes(), ["민지(2)", "서준(1새)", "하늘", "주말2", "사장님"]);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("맨 위 [오늘 수량조절] 스위치: 설정과 상관없이 그날만 켜고 끔 · 평일(무제한)에 켜면 같은 수량 조절 · 다음 날은 기본(평일 꺼짐 · 시간제인 날 = 설정) (사장님 10/21)", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    const open = async (day) => {
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errs.push(e.message));
      await page.addInitScript((d) => { window.__today = d; }, day);
      await page.goto(DESK);
      return page;
    };
    const state = (page) => page.evaluate(() => { const cb = document.getElementById("capforce-on"); const p = window.__deskTest.capPlan(); return { on: cb.checked, disabled: cb.disabled, look: getComputedStyle(document.querySelector("#capforce .cfknob")).width, skip: p.skip || "", refresh: document.getElementById("refresh-at").textContent }; });
    let page = await open("2026-10-06"); // 화요일 · 비수기 평일 (무제한)
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    let s = await state(page);
    assert.deepStrictEqual([s.on, s.disabled, s.look], [false, false, "24px"], "스위치 모양 · 설정에서 자동조절이 꺼져 있어도 누를 수 있음");
    assert.match(s.skip, /비수기 평일\(무제한\)이라 조절하지 않아요 — 사람이 몰리면 맨 위 \[오늘 수량조절\]을 켜요/);
    assert.ok(!/수량조절/.test(s.refresh));
    const pos = await page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return { afterDrawer: r("#capforce").left >= r("[data-act=drawer]").right, beforeCurtain: r("#capforce").right <= r(".curtain-tab").left }; });
    assert.deepStrictEqual(pos, { afterDrawer: true, beforeCurtain: true }, "환전 오픈 오른쪽 · 커튼 손잡이에 안 가림");
    // 켬 → 그날만 시간제인 날과 같은 계획 (손님은 그대로 무제한 · 계획은 1시간 50분 머문다고 봄) — 설정의 자동조절은 꺼진 채
    await page.click("#capforce");
    assert.match(await page.textContent("#toast"), /오늘 네이버 판매 수량 자동조절을 켰어요 — 10분마다 .*손님 이용은 그대로 무제한 · 내일은 기본으로/);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.RULES.capAuto.on), false, "설정은 그대로");
    const p = await page.evaluate(() => { const p = window.__deskTest.capPlan(); return { skip: p.skip || "", slots: p.slots.map((x) => x.t), worst: p.plan.map((c) => [c.to, c.mainUsed]), present: window.__deskTest.capPresent().map((x) => x.to) }; });
    assert.strictEqual(p.skip, "");
    assert.ok(p.slots.length && p.slots.every((t) => t < 18 * 60), "18:00 전 타임만");
    assert.ok(p.present.length && p.present.every(Number.isFinite), "안에 있는 무제한 손님도 끝이 있다고 봄 (계속 있으면 10분마다 다시)");
    assert.ok(p.worst.length && p.worst.every(([to, b]) => Number.isFinite(to) && to >= b), `예약 밑으로 안 줄임 ${p.worst}`);
    await page.waitForFunction(() => /수량조절 \d\d:\d\d/.test(document.getElementById("refresh-at").textContent), null, { timeout: 70000 }); // 매시 5분 단위 차례가 바로 한 번 (지난 차례를 늦게라도)
    assert.match((await state(page)).refresh, /수량조절 \d\d:\d\d/);
    assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("astanakiz-capauto")).today), { day: "2026-10-06", on: true }, "그날 날짜로 저장 (다시 켜도 그날은 그대로)");
    await page.reload();
    assert.strictEqual((await state(page)).on, true);
    // 끔 → 멈춤
    await page.click("#capforce");
    assert.match(await page.textContent("#toast"), /오늘 수량조절을 껐어요 \(오늘만\)/);
    s = await state(page);
    assert.deepStrictEqual([s.on, !!s.skip], [false, true]);
    await page.click("#capforce"); // 다시 켜 둠 → 다음 날 확인
    await page.close();
    // 다음 날(수요일)은 다시 꺼진 상태
    page = await open("2026-10-07");
    s = await state(page);
    assert.deepStrictEqual([s.on, s.disabled], [false, false]);
    assert.match(s.skip, /비수기 평일/);
    await page.close();
    // 시간제인 날(토요일): 기본 = 설정 (꺼짐) → 스위치로 그날만 켬 · 설정을 켜면 기본이 켜짐 → 스위치로 그날만 끔
    page = await open("2026-10-10");
    s = await state(page);
    assert.deepStrictEqual([s.on, s.disabled, s.skip], [false, false, ""], "설정이 꺼져 있으면 꺼짐 (계획은 볼 수 있음)");
    await page.click("#capforce");
    assert.strictEqual((await state(page)).on, true, "설정과 상관없이 켬");
    await page.close();
    page = await open("2026-10-11"); // 일요일 · 설정 켬
    await page.dblclick("#now"); await page.click("[data-t=naver]"); await page.check("#cap-on"); await page.click("#sheet [data-act=close]");
    assert.strictEqual((await state(page)).on, true, "시간제인 날 기본 = 설정 켜짐");
    await page.click("#capforce");
    s = await state(page);
    assert.deepStrictEqual([s.on, /수량조절/.test(s.refresh)], [false, false], "그날만 끔 (자동조절 안 돎)");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.RULES.capAuto.on), true, "설정은 그대로 켜짐");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("예약자 카드: 이름만 굵게 · 나머지는 보통 글씨 · 글씨 한 단계 작게 · 결제완료 칸이 윗줄에 안 겹침 (사장님 10/21)", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    await page.goto(DESK);
    await page.click('.slot[data-s="840"]');
    const r = await page.evaluate(() => [...document.querySelectorAll("#res .res")].map((c) => {
      const leaves = [...c.querySelectorAll("*")].filter((e) => e.childElementCount === 0 && e.textContent.trim());
      const nm = c.querySelector(".name");
      const bold = leaves.filter((e) => +getComputedStyle(e).fontWeight >= 600 && !nm.contains(e) ? true : false).map((e) => e.textContent.trim());
      const nameBold = +getComputedStyle(nm).fontWeight >= 700;
      const dds = [...c.querySelectorAll(".kv dd")].map((d) => d.getBoundingClientRect());
      const paid = c.querySelector(".kv .badge.paid").getBoundingClientRect();
      const above = dds[dds.length - 2];
      return { bold, nameBold, kv: getComputedStyle(c.querySelector(".kv")).fontSize, name: getComputedStyle(nm).fontSize, overlap: paid.top < above.bottom - 0.5 };
    }));
    assert.ok(r.length >= 3);
    for (const c of r) assert.deepStrictEqual(c, { bold: [], nameBold: true, kv: "11.5px", name: "14.5px", overlap: false });
  } finally {
    await browser.close();
  }
});

test("현장 [이벤트 입장] (사장님 10/21): 운영 설정 → 기타 이름 → 버튼 '한가위 이벤트 입장' · 결제 없이 열쇠 등록 · 입장권 구분 · 총 판매수에는 안 셈 · 목록 · 폰 실시간 따로", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // 이름이 없으면 [이벤트 입장]
    await page.click(".key[data-k='32']");
    assert.strictEqual((await page.textContent("#w-event")).trim(), "이벤트 입장");
    assert.ok(await page.isDisabled("#w-event"), "전화번호 전에는 못 누름");
    const sizes = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { ev: r("#w-event"), done: r("#w-done") }; });
    assert.ok(sizes.ev.right <= sizes.done.left && Math.abs(sizes.ev.width - sizes.done.width) < 2 && Math.abs(sizes.ev.top - sizes.done.top) < 1, "왼쪽 이벤트 입장 · 오른쪽 결제 완료 (반씩)");
    await page.click("#sheet [data-act=close]");
    // 운영 설정 → 기타 → 현장 이벤트 이름
    await page.dblclick("#now");
    await page.click("[data-t=etc]");
    await page.fill("#wev-name", "한가위");
    assert.strictEqual(await page.textContent("#wev-preview"), "[한가위 이벤트 입장]");
    await page.click("#sheet [data-act=close]");
    const sold0 = await page.textContent("#sold");
    const live0 = await page.evaluate(() => window.__deskTest.liveSnap().walk);
    await page.click(".key[data-k='32']");
    assert.strictEqual((await page.textContent("#w-event")).trim(), "한가위 이벤트 입장");
    for (const k of "12345678") await page.click(`.keypad [data-k="${k}"]`);
    await page.click("#w-event");
    assert.match(await page.textContent("#toast"), /한가위 이벤트 입장 \(결제 없음 · 총 판매수에는 안 셈\) · 열쇠 32번 등록/);
    assert.strictEqual(await page.textContent("#sold"), sold0, "총 판매수 그대로");
    assert.match(await page.getAttribute("#sold", "title"), /이벤트 입장 1명은 판매 아님/);
    assert.match(await page.textContent(".key[data-k='32']"), /32한가위/, "열쇠판 칸 = 이벤트 이름");
    const w = await page.evaluate(() => { const h = window.__deskTest.holders().find((x) => x.keys.includes(32)); return { ev: h.ev, walk: h.walk, pos: h.posNo, kv: window.__deskTest.keyVals(h)["구분"] }; });
    assert.deepStrictEqual(w, { ev: "한가위", walk: true, pos: "", kv: "한가위 이벤트" }, "입장권 구분 = '한가위 이벤트' · POS 번호 없음");
    const live = await page.evaluate(() => window.__deskTest.liveSnap().walk);
    assert.deepStrictEqual([live.tickets, live.event], [live0.tickets, (live0.event || 0) + 1], "폰 실시간: 현장 구매(입장료)에는 안 셈 · event 따로");
    // 입장권 목록: '한가위 이벤트 입장' · 1명 · 이벤트 · 합계에서 빠짐
    await page.click("#sold");
    assert.match((await page.textContent("#sheet .soldlist")).replace(/\s+/g, " "), /^한가위 이벤트 입장 ?32번 ?13:50 입장 ?1명 · 이벤트/);
    assert.match(await page.textContent("#sheet .help"), /\(이벤트 입장 1명은 판매 아님 · 따로\)/);
    // 이름을 바꿔도 이미 들어온 손님은 그때 이름 그대로
    await page.click("#sheet [data-act=close]");
    await page.dblclick("#now"); await page.click("[data-t=etc]"); await page.fill("#wev-name", ""); await page.click("#sheet [data-act=close]");
    assert.match(await page.textContent(".key[data-k='32']"), /한가위/);
    await page.click(".key[data-k='33']");
    assert.strictEqual((await page.textContent("#w-event")).trim(), "이벤트 입장");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("현장 [결제 완료 · 열쇠 등록]은 ③ POS에 다녀와야 눌림 · [POS로 이동] 초록(판매 가능) · 빨강(판매 불가 → 안 넘어감) · 이벤트 입장은 전화번호만 · 결제 뒤 수를 바꾸면 다시 POS (사장님 10/21)", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const disabled = (s) => page.evaluate((x) => document.querySelector(x).disabled, s);
    await page.click(".key[data-k='32']");
    for (const k of "12345678") await page.click(`.keypad [data-k="${k}"]`);
    assert.ok(!(await page.isDisabled("#w-event")), "이벤트 입장 = POS 없이 바로");
    assert.ok(await page.isDisabled("#w-done"), "POS에 다녀오기 전엔 결제 완료 잠김");
    assert.match(await page.getAttribute("#sheet [data-act=pay]", "class"), /\bgo\b/, "판매 가능 = 초록");
    const green = await page.$eval("#sheet [data-act=pay]", (b) => [getComputedStyle(b).backgroundColor, getComputedStyle(document.documentElement).getPropertyValue("--naver").trim()]);
    assert.notStrictEqual(green[0], "rgba(0, 0, 0, 0)");
    assert.match(await page.getAttribute("#w-done", "title"), /POS로 이동/);
    assert.match(await page.textContent("#sheet .wguide"), /③ POS에 다녀와야 눌려요/);
    // 잠금을 억지로 풀어 눌러도 등록 안 됨
    await page.evaluate(() => { const b = document.getElementById("w-done"); b.disabled = false; b.click(); });
    assert.match(await page.textContent("#toast"), /③ \[POS로 이동\]에서 결제하고 돌아와 주세요/);
    assert.ok(!(await page.evaluate(() => window.__deskTest.holders().some((h) => h.keys.includes(32)))), "등록 안 됨");
    await page.evaluate(() => window.__deskTest.renderSheet()); // 억지로 푼 것을 되돌림
    assert.ok(await page.isDisabled("#w-done"));
    // ③ POS로 이동 → POS 화면에 있는 동안은 그대로 → 돌아오면 눌림
    await page.click("#sheet [data-act=pay]");
    assert.ok(await page.isVisible("#pos"));
    assert.ok(await disabled("#w-done"), "POS에 있는 동안은 잠김");
    await page.click("#pos [data-act=posDone]");
    assert.ok(!(await page.isDisabled("#w-done")), "돌아오면 결제 완료");
    assert.match(await page.textContent("#sheet [data-act=pay]"), /1장 결제하기 ✓/);
    assert.match(await page.textContent("#sheet .wguide li:nth-child(5)"), /결제 완료/);
    // 결제 뒤 입장권 수를 바꾸면 다시 POS
    await page.click("#sheet [data-act=qty][data-d='1']");
    assert.ok(await page.isDisabled("#w-done"), "수가 바뀌면 다시 잠김");
    assert.ok(!(await page.isDisabled("#w-event")));
    assert.match(await page.textContent("#sheet [data-act=pay]"), /2장 결제하기 \(결제한 1장과 달라요 — 다시\)/);
    await page.click("#sheet [data-act=qty][data-d='-1']");
    assert.ok(!(await page.isDisabled("#w-done")), "결제한 수로 되돌리면 그대로");
    await page.click("#sheet [data-act=qty][data-d='1']");
    await page.click("#sheet [data-act=pay]"); await page.click("#pos [data-act=posDone]");
    assert.match(await page.textContent("#sheet [data-act=pay]"), /2장 결제하기 ✓/);
    const ks = await page.$$eval("#sheet .bigkey", (e) => e.map((x) => x.textContent.trim()));
    assert.strictEqual(ks.length, 2);
    await page.click("#w-done");
    assert.match(await page.textContent("#toast"), new RegExp(`현장입장자 · 열쇠 ${ks.join(", ")}번 등록`));
    // 새 손님은 처음부터 다시 (앞 손님 결제가 이어지지 않음)
    await page.click(".key[data-k='40']");
    for (const k of "87654321") await page.click(`.keypad [data-k="${k}"]`);
    assert.ok(await page.isDisabled("#w-done"), "새 창은 다시 POS부터");
    await page.click("#sheet [data-act=close]");
    // 판매 불가(빨강): 예약 손님 자리 → [POS로 이동] 빨강 · 눌러도 POS로 안 넘어감 · 결제 완료 잠김 · 이벤트 입장은 전화번호만 있으면
    await page.evaluate(() => { const T = window.__deskTest.today(); window.__deskTest.addBooking(T, "14:00", "단체예약", "01011112222", 40, {}); });
    await page.click(".key[data-k='41']");
    assert.match(await page.textContent("#sheet .banner"), /지금은 판매 불가/);
    assert.match(await page.getAttribute("#sheet [data-act=pay]", "class"), /\bno\b/, "판매 불가 = 빨강");
    assert.strictEqual(await page.getAttribute("#sheet [data-act=pay]", "aria-disabled"), "true");
    assert.match(await page.textContent("#sheet [data-act=pay]"), /\(판매 불가\)/);
    const red = await page.$eval("#sheet [data-act=pay]", (b) => getComputedStyle(b).backgroundColor);
    assert.notStrictEqual(red, green[0], "초록과 다른 색");
    await page.click("#sheet [data-act=pay]", { force: true }); // 빨강도 눌리기는 함 (안내만)
    assert.ok(await page.isHidden("#pos"), "POS로 안 넘어감");
    assert.match(await page.textContent("#toast"), /지금은 판매 불가 — POS로 넘어가지 않아요/);
    assert.ok(await page.isDisabled("#w-event"), "전화번호 전");
    for (const k of "11223344") await page.click(`.keypad [data-k="${k}"]`);
    assert.ok(!(await page.isDisabled("#w-event")), "판매 불가여도 이벤트 입장은 전화번호만 있으면");
    assert.ok(await page.isDisabled("#w-done"), "결제 완료는 잠김");
    await page.click("#w-event");
    assert.match(await page.textContent("#toast"), /이벤트 입장 \(결제 없음 · 총 판매수에는 안 셈\) · 열쇠 41번 등록/);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("현장 결제 완료(앱): 실제 POS 창으로 갔다가 데스크가 다시 앞으로 와야 눌림 · POS 창을 못 찾으면 작업표시줄로 다녀와도 됨", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      window.__pos = { ok: true, n: 0 };
      const cfg = { build: "2.1" };
      window.desk = {
        naver: { load: async (day) => ({ ok: true, day, slots: [], bookings: [] }), complete: async () => ({ ok: true }) },
        state: { load: (day) => localStorage.getItem("test-state-" + day), save: (day, json) => localStorage.setItem("test-state-" + day, json) },
        config: { get: async () => cfg, set: async (patch) => { Object.assign(cfg, patch); return { ok: true }; } },
        pos: { show: async () => { window.__pos.n++; return window.__pos.ok ? { ok: true } : { ok: false, why: "POS 창을 찾지 못함" }; } },
      };
    });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 15000 });
    const back = () => page.evaluate(() => window.dispatchEvent(new Event("focus"))); // POS를 최소화 → 데스크가 다시 앞으로
    await page.click(".key[data-k='44']");
    for (const k of "12345678") await page.click(`.keypad [data-k="${k}"]`);
    assert.ok(await page.isDisabled("#w-done"));
    await back();
    assert.ok(await page.isDisabled("#w-done"), "POS에 안 가고 데스크만 다시 눌러도 그대로 잠김");
    await page.click("#sheet [data-act=pay]");
    await page.waitForFunction(() => window.__pos.n === 1);
    assert.ok(await page.isHidden("#pos"), "앱은 가짜 POS 화면 없음");
    assert.ok(await page.isDisabled("#w-done"), "POS로 넘어간 동안은 잠김");
    await back();
    assert.ok(!(await page.isDisabled("#w-done")), "POS에서 돌아오면 결제 완료");
    // POS 창을 못 찾은 경우: 안내 → 작업표시줄에서 POS를 열고 돌아오면 됨
    await page.click("#sheet [data-act=qty][data-d='1']");
    assert.ok(await page.isDisabled("#w-done"));
    await page.evaluate(() => (window.__pos.ok = false));
    await page.click("#sheet [data-act=pay]");
    await page.waitForFunction(() => window.__pos.n === 2);
    assert.match(await page.textContent("#toast"), /POS 창을 찾지 못했어요 — 작업표시줄에서 POS를 열어 결제하고 데스크로 돌아오세요/);
    assert.ok(await page.isDisabled("#w-done"));
    await back();
    assert.ok(!(await page.isDisabled("#w-done")), "다녀오면 결제 완료");
    await page.click("#w-done");
    assert.match(await page.textContent("#toast"), /현장입장자 · 열쇠 44, \d+번 등록/);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("열쇠 창 [입장권 다시 출력] (사장님 10/21 · 감열지가 끊겼을 때): 네이버 · 현장 · 이벤트 모두 · 서비스 키는 없음 · 방문 횟수 기다리는 중이면 한 번은 안내 · 한 번 더 누르면 출력", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // 네이버 손님 (열쇠 2개)
    const nv = await page.evaluate(() => { const h = window.__deskTest.holders().find((x) => !x.walk && !x.svc && x.keys.length > 1); return { name: h.name, keys: h.keys }; });
    await page.click(`.key[data-k='${nv.keys[0]}']`);
    assert.strictEqual((await page.textContent("#sheet [data-act=reprint]")).trim(), "입장권 다시 출력");
    const pos = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { b: r("#sheet [data-act=reprint]"), dd: r("#sheet .whorow"), x: r("#sheet .x") }; });
    assert.ok(Math.abs(pos.b.right - pos.dd.right) < 2 && pos.b.top < pos.x.bottom + 40, "예약자 줄 오른쪽 끝 (닫기 아래)");
    await page.click("#sheet [data-act=reprint]");
    assert.strictEqual(await page.textContent("#toast"), `다시 출력 — ${nv.name}님 열쇠 ${nv.keys.join(", ")}번 · 프린터를 아직 고르지 않아 출력 못 함 (운영 설정 → 프린터 설정)`);
    assert.ok(await page.isVisible("#sheet [data-act=reprint]"), "창은 그대로");
    await page.click("#sheet [data-act=close]");
    // 현장 · 이벤트 손님
    const wk = await page.evaluate(() => window.__deskTest.holders().find((x) => x.walk && !x.svc).keys[0]);
    await page.click(`.key[data-k='${wk}']`);
    await page.click("#sheet [data-act=reprint]");
    assert.match(await page.textContent("#toast"), new RegExp(`^다시 출력 — 현장 열쇠 ${wk}번 · `));
    await page.click("#sheet [data-act=close]");
    await page.click(".key[data-k='32']");
    for (const k of "12345678") await page.click(`.keypad [data-k="${k}"]`);
    await page.click("#w-event");
    await page.click(".key[data-k='32']");
    await page.click("#sheet [data-act=reprint]");
    assert.match(await page.textContent("#toast"), /^다시 출력 — 이벤트 열쇠 32번 · /);
    await page.click("#sheet [data-act=close]");
    // 서비스 키(판매 아님)는 입장권이 없음
    await page.click(".key[data-k='33']");
    await page.click("#sheet [data-act=svcWalk]");
    await page.fill("#w-svcname", "이직원");
    await page.click("#w-done");
    await page.click(".key[data-k='33']");
    assert.match(await page.textContent("#sheet-title"), /서비스 키/);
    assert.strictEqual(await page.$("#sheet [data-act=reprint]"), null);
    await page.click("#sheet [data-act=close]");
    // 네이버 방문 횟수를 기다리는 중(곧 저절로 출력) → 두 번 나가지 않게 기다림
    await page.evaluate((k) => { window.__deskTest.holders().find((x) => x.keys.includes(k)).printWaiting = true; }, nv.keys[0]);
    await page.click(`.key[data-k='${nv.keys[0]}']`);
    await page.click("#sheet [data-act=reprint]");
    assert.match(await page.textContent("#toast"), /방문 횟수를 확인한 뒤 곧 저절로 나와요 — 그래도 지금 출력하려면 한 번 더 누르세요/);
    await page.click("#sheet [data-act=reprint]");
    assert.match(await page.textContent("#toast"), new RegExp(`^다시 출력 — ${nv.name}님 열쇠`), "한 번 더 누르면 출력");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("[입장권 다시 출력](앱): 프린터로 그 손님 입장권을 다시 보냄 · 자동 출력을 꺼 둬도 · 실패하면 알림", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      window.__jobs = [];
      window.__printFail = false;
      const cfg = { build: "2.1", printMode: "com", comPort: "COM3", printForm: { auto: false } };
      window.desk = {
        naver: { load: async (day) => ({ ok: true, day, slots: [], bookings: [] }), complete: async () => ({ ok: true }) },
        state: { load: (day) => localStorage.getItem("test-state-" + day), save: (day, json) => localStorage.setItem("test-state-" + day, json) },
        config: { get: async () => cfg, set: async (patch) => { Object.assign(cfg, patch); return { ok: true }; } },
        print: { escpos: async (j) => { window.__jobs.push(j); return window.__printFail ? { ok: false, why: "용지 없음" } : { ok: true }; } },
      };
    });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 15000 });
    await page.evaluate(() => { const T = window.__deskTest; T.walkin("01055556666", [44, 45], 840, 840); T.setNow(845); });
    assert.strictEqual(await page.evaluate(() => window.__jobs.length), 0, "자동 출력 꺼짐");
    await page.click(".key[data-k='44']");
    await page.click("#sheet [data-act=reprint]");
    await page.waitForFunction(() => window.__jobs.length === 1);
    assert.strictEqual(await page.textContent("#toast"), "다시 출력 — 현장 열쇠 44, 45번 · 입장권 출력");
    const job = await page.evaluate(() => { const j = window.__jobs[0]; return { port: j.port, text: j.parts.map((p) => p.t || "").join("") }; });
    assert.strictEqual(job.port, "COM3");
    assert.match(job.text, /44, 45/);
    assert.match(job.text, /6666/);
    await page.evaluate(() => (window.__printFail = true));
    await page.click("#sheet [data-act=reprint]");
    await page.waitForFunction(() => /출력 실패: 용지 없음/.test(document.getElementById("toast").textContent));
    assert.strictEqual(await page.evaluate(() => window.__jobs.length), 2);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("이벤트 입장 수(앱): 매일 20:00 보고 시스템으로 한 번 · 이름별 · 숫자가 바뀌면 다시 · 실패하면 10분 뒤 · 손님 정보 없음", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date("2026-10-14T19:58:30") });
    await page.addInitScript(() => {
      window.__sent = [];
      window.__fail = false;
      const cfg = { build: "2.1", hasSurveyKey: true, surveyKeyTail: "abcd", walkEvent: { name: "한가위" } };
      window.desk = {
        naver: { load: async (day) => ({ ok: true, day, slots: [], bookings: [] }), complete: async () => ({ ok: true }) },
        state: { load: (day) => localStorage.getItem("test-state-" + day), save: (day, json) => localStorage.setItem("test-state-" + day, json) },
        config: { get: async () => cfg, set: async (patch) => { Object.assign(cfg, patch); return { ok: true }; } },
        eventStat: { send: async (job) => { window.__sent.push(job); return window.__fail ? { ok: false, code: 0, why: "인터넷 오류" } : { ok: true, code: 200 }; } },
      };
    });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 15000 });
    const evEnter = async (k, phone) => {
      await page.click(`.key[data-k='${k}']`);
      assert.strictEqual((await page.textContent("#w-event")).trim(), "한가위 이벤트 입장");
      for (const d of phone) await page.click(`.keypad [data-k="${d}"]`);
      await page.click("#w-event");
    };
    await evEnter(1, "11112222");
    assert.deepStrictEqual(await page.evaluate(() => window.__sent), [], "20:00 전에는 안 보냄");
    await page.clock.runFor(95000); // 20:00 지남
    await page.waitForFunction(() => window.__sent.length === 1);
    let job = (await page.evaluate(() => window.__sent))[0];
    const p1 = JSON.parse(job.json);
    assert.deepStrictEqual({ type: p1.type, day: p1.day, count: p1.count, names: p1.names }, { type: "astanakiz-event", day: "2026-10-14", count: 1, names: [{ name: "한가위", n: 1 }] });
    assert.ok(!/1111|2222|010/.test(job.json), "전화번호 · 손님 정보 없음");
    await page.clock.runFor(60000);
    assert.strictEqual(await page.evaluate(() => window.__sent.length), 1, "하루 한 번 (바뀐 게 없으면)");
    // 늦게 온 이벤트 손님 → 10초 안에 다시 (그날 숫자 고침)
    await evEnter(2, "33334444");
    await page.clock.runFor(12000);
    await page.waitForFunction(() => window.__sent.length === 2);
    assert.strictEqual(JSON.parse((await page.evaluate(() => window.__sent))[1].json).count, 2);
    // 실패하면 10분 뒤 다시 · 운영 설정 → 기타에 보임
    await page.evaluate(() => { window.__fail = true; });
    await evEnter(3, "55556666");
    await page.clock.runFor(12000);
    await page.waitForFunction(() => window.__sent.length === 3);
    await page.dblclick("#now"); await page.click("[data-t=etc]");
    assert.match(await page.textContent("#evs-row"), /오늘 3명 · 매일 20:00 .*실패: 인터넷 오류 — \d\d:\d\d 다시/);
    await page.click("#sheet [data-act=close]");
    await page.evaluate(() => { window.__fail = false; });
    await page.clock.runFor(5 * 60000);
    assert.strictEqual(await page.evaluate(() => window.__sent.length), 3, "10분이 안 됐으면 기다림");
    await page.clock.runFor(6 * 60000);
    await page.waitForFunction(() => window.__sent.length === 4);
    assert.strictEqual(JSON.parse((await page.evaluate(() => window.__sent))[3].json).count, 3);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("근무자 메뉴얼: 맨 위 버튼 → 차례 8개 · 그림이 뜸 · 차례를 누르면 그 자리로", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.click("[data-act=manual]");
    assert.match(await page.textContent("#sheet-title"), /근무자 메뉴얼/);
    assert.deepStrictEqual(await page.$$eval(".mannav button", (e) => e.map((x) => x.textContent)), ["① 화면 한눈에", "② 예약 손님 입장", "③ 현장 손님 입장", "④ 퇴장 · 열쇠 반납", "⑤ 마감 · 일괄 반납", "⑥ 주차등록", "⑦ 메모장", "⑧ 이럴 땐"]);
    await page.waitForFunction(() => [...document.querySelectorAll("#manual-body img")].every((i) => i.complete));
    const imgs = await page.$$eval("#manual-body img", (e) => e.map((i) => i.naturalWidth));
    assert.strictEqual(imgs.length, 7);
    assert.ok(imgs.every((w) => w > 200), `그림 ${imgs}`);
    assert.strictEqual(await page.$$eval("#man1 .mk", (e) => e.length), 9, "화면 번호 1~9");
    await page.click("[data-s=man4]");
    const top = await page.evaluate(() => document.getElementById("man4").getBoundingClientRect().top - document.getElementById("manual-body").getBoundingClientRect().top);
    assert.ok(Math.abs(top) < 10, `④ 가 맨 위로 ${top}`);
    assert.match(await page.textContent("#man4"), /\[n번 반납 · 퇴장\]/);
    // 11/27 최신화: 가린 손님 가운데 4자리 · 뒷 4자리 · 개인정보 인증 · 이용완료 되어 있음 · 손님 연락
    assert.match(await page.textContent("#man2"), /전화번호 가운데 4자리.*\[등록 완료\]/);
    assert.match(await page.textContent("#man2"), /전화번호 마지막 4자리/);
    assert.match(await page.textContent("#man1"), /개인정보.*보임.*가림·인증/);
    assert.match(await page.textContent("#man8"), /\[개인정보 조회\].*로그아웃 하지 않기.*\[새로고침\]/);
    assert.match(await page.textContent("#man8"), /이용완료 되어 있음/);
    assert.match(await page.textContent("#man8"), /손님에게 연락할 때.*사무실 PC 에서도/);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("근무자 이름 칸 (사장님 10/28): 글자 · 테두리 = 빈 열쇠 숫자와 같은 회색 · 관리자도", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    await page.goto(DESK);
    const r = await page.evaluate(() => {
      const free = [...document.querySelectorAll(".keys .key")].find((k) => !/\b(in|pink|red|walk|svc|void|bulk)\b/.test(k.className));
      const gray = getComputedStyle(free).color;
      // 체험판은 근무자 0명 → 근무자 칸과 같은 모양 하나를 관리자 칸 옆에 넣어 봄
      const adm = document.querySelector(".mbox.adm"), staff = document.createElement("button");
      staff.className = "mbox"; staff.innerHTML = '<span class="mname">근무자</span>'; adm.parentNode.insertBefore(staff, adm);
      return { gray, boxes: [...document.querySelectorAll(".mbox")].map((b) => ({ adm: b.classList.contains("adm"), c: getComputedStyle(b).color, bd: getComputedStyle(b).borderTopColor })) };
    });
    assert.ok(r.boxes.some((b) => b.adm) && r.boxes.some((b) => !b.adm), "근무자 · 관리자 칸");
    for (const b of r.boxes) assert.deepStrictEqual([b.c, b.bd], [r.gray, r.gray], `${b.adm ? "관리자" : "근무자"} 칸 색`);
  } finally {
    await browser.close();
  }
});

test("19:30 뒤 네이버 예약 (사장님 10/29 — 이벤트 때 늦게 온 손님이 20:00 예약): 시간표에 20:00 칸이 생기고 · 명단 · 입장 · 합 · 폰 현황에 들어감", async () => {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date("2026-10-29T19:52:00") });
    await page.addInitScript(() => {
      const BK = (no, time, name, phone) => ({ no, time, name, phone, qty: 1, qtyText: "1시간 50분 1", product: "1시간 50분", status: "확정", pay: "결제완료", doneCount: 3, cancelCount: 0 });
      window.desk = {
        naver: {
          load: async (day) => ({ ok: true, day, slots: day === "2026-10-29" ? [{ time: "19:00", product: "야간자유", cap: 10, conf: 0, done: 2 }, { time: "20:00", product: "야간자유", cap: 1, conf: 1, done: 0 }] : [], bookings: day === "2026-10-29" ? [BK("N20", "20:00", "늦은손님", "010-5555-2000")] : [] }),
          complete: async () => ({ ok: true }),
        },
        state: { load: () => null, save: () => {} },
        config: { get: async () => ({ build: "2.11" }), set: async () => ({ ok: true }) },
      };
    });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 15000 });
    const times = await page.$$eval("#slots .slot .t", (e) => e.map((x) => x.textContent.trim()));
    assert.deepStrictEqual(times.slice(-3), ["19:00", "19:30", "20:00"], "19:30 다음에 20:00 칸");
    assert.deepStrictEqual(await page.$$eval('.slot[data-s="1200"] .c', (e) => e.map((x) => x.textContent.trim())), ["0", "1", "0"], "20:00 완료 0 · 확정 1 · 잔여 0");
    assert.deepStrictEqual(await page.$$eval("#slot-sum span", (e) => e.slice(1, 3).map((x) => x.textContent.trim())), ["2", "1"], "오늘 합(완료 · 확정)에도");
    await page.click('.slot[data-s="1200"]');
    assert.deepStrictEqual(await page.$$eval(".res .name", (e) => e.map((x) => x.textContent.replace(/첫 방문/, "").trim())), ["늦은손님"]);
    const live = await page.evaluate(() => window.__deskTest.liveSnap().naver.slots.slice(-1)[0]);
    assert.deepStrictEqual(live, { t: "20:00", done: 0, conf: 1, left: 0, cap: 1 }, "폰 실시간 현황에도");
    // 다른 날(19:30 뒤 예약 없음)은 그대로 20칸
    await page.click('[data-act=day][data-d="1"]');
    await page.waitForTimeout(300);
    const t2 = await page.$$eval("#slots .slot .t", (e) => e.map((x) => x.textContent.trim()));
    assert.deepStrictEqual([t2.length, t2[0], t2[t2.length - 1]], [20, "10:00", "19:30"]);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
