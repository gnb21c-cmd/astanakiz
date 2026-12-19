/* 골든벨 (사용자 지시 10/9): 1시간 50분 제한이 있는 날 16:00 이후 ① 안에 있는 열쇠 20개 이하 ② 남은 예약 5장 이하 — 둘 다이면
   근무자에게 알림창 + 그때부터 모든 손님 무제한 (지금 열쇠 · 새로 들어오는 손님 · 시간 색 · 초과요금 없음) */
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
const MSG = "골든벨 울려주세요~!! 지금 시간부터 모든 고객 시간제한 없는 무제한 이용임을 알려주세요~~!!";

test("골든벨: 16:00 이후 열쇠 20개 이하 → 알림창 · 모든 열쇠 무제한 (색 · 초과요금 없음) · 한 번만", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK); // 체험판 10/5(휴일 · 시간제) · 열쇠 19개 사용 중
    const used = () => page.evaluate(() => window.__deskTest.holders().reduce((a, h) => a + h.keys.length, 0));
    const colors = () => page.$$eval("#keys .key.pink, #keys .key.red", (e) => e.length);
    assert.strictEqual(await used(), 19);
    await page.evaluate(() => window.__deskTest.setNow(959)); // 15:59
    assert.ok(await page.isHidden("#golden"), "16:00 전에는 안 뜸");
    assert.ok((await colors()) > 0, "반납 시간 지난 열쇠는 아직 분홍 · 빨강");

    await page.evaluate(() => window.__deskTest.setNow(960)); // 16:00 — 열쇠 19개지만 남은 예약(15:30~) 9장 > 5
    assert.ok(await page.isHidden("#golden"), "남은 예약이 5장보다 많으면 아직");
    await page.evaluate(() => window.__deskTest.setNow(1050)); // 17:30 — 남은 예약 18:00 · 18:30 2장
    assert.ok(await page.isVisible("#golden"), "알림창");
    assert.match(await page.textContent("#golden-sub"), /열쇠 19개 · 남은 예약 2장/);
    assert.strictEqual((await page.innerText("#golden .gmsg")).replace(/\s+/g, " ").trim(), MSG);
    assert.strictEqual(await colors(), 0, "모든 열쇠 무제한 → 시간 색 없음");
    const uses = await page.evaluate(() => window.__deskTest.holders().map((h) => window.__deskTest.useOf(h)));
    assert.ok(uses.every((m) => m == null), "열쇠마다 무제한");
    assert.match(await page.textContent("#date"), /골든벨/, "날짜 밑에 골든벨 무제한 표시");
    // 현장 판매 가능: 안 온 지난 예약(14:00 등)이 무제한으로 자리를 계속 막지 않음
    assert.ok(+(await page.$eval("#key-stat b:nth-of-type(2)", (e) => e.textContent)) > 0, "현장 가능 > 0");
    // 반납 시간이 지났던 손님(찟재명)도 초과요금 없음
    await page.click("#golden [data-act=goldenOk]");
    assert.ok(await page.isHidden("#golden"));
    await page.click('.key[data-k="4"]');
    assert.doesNotMatch(await page.textContent("#sheet"), /초과/);
    // 10/9 현장: 골든벨 뒤 열쇠 창에 시간 바꾸기 줄이 아예 없어 '없다'고 보임 → 줄은 보이고 버튼만 잠김 + 까닭
    assert.ok(await page.isVisible("#sheet .mvrow"), "무제한이어도 ◀ ▶ 변경 +1타임 줄은 보임");
    assert.deepStrictEqual(await page.$$eval("#sheet .mvrow button:not(.svcbtn)", (b) => b.map((x) => x.disabled)), [true, true, true, true], "무제한이라 바꿀 반납 시각 없음 → 잠김");
    assert.ok(!(await page.isDisabled("#sheet .mvrow .svcbtn")), "[서비스 키]는 무제한이어도 줄 수 있음 (10/16)");
    assert.match((await page.textContent("#sheet .mvwhy")).replace(/\s+/g, " "), /골든벨 무제한/);
    const s0 = await page.$eval("#sold b", (e) => +e.textContent);
    await page.$eval("#sheet [data-act=plusSlot]", (e) => e.click());
    assert.strictEqual(await page.$eval("#sold b", (e) => +e.textContent), s0, "잠긴 +1타임은 판매수 그대로");
    await page.click("#sheet [data-act=close] >> nth=0");
    await page.evaluate(() => window.__deskTest.setNow(1080));
    assert.ok(await page.isHidden("#golden"), "한 번만");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("골든벨: 열쇠가 20개보다 많으면 기다렸다가 반납으로 20개가 되면", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    await page.goto(DESK);
    await page.evaluate(() => { window.__deskTest.walkin("01011112222", [40, 41], 1040); window.__deskTest.setNow(1050); }); // 17:30 · 남은 예약 2장 · 열쇠 21개
    assert.ok(await page.isHidden("#golden"), "21개 → 아직");
    assert.ok(await page.$("#keys .key.red"), "아직 시간제");
    await page.click('.key[data-k="41"]');
    await page.click("#sheet [data-act=returnKey][data-k='41']");
    assert.ok(await page.isVisible("#golden"), "반납해서 20개 → 알림창");
  } finally {
    await browser.close();
  }
});

/* 사장님 11/07: 연속구매 손님(연속예약을 입장 때 함께 이용완료 · 이용 중 추가 예약 · [+1타임])이 열쇠를 가지고 안에 있으면 골든벨(무제한 · 방송)을 하지 않고
   그 손님이 퇴장(열쇠 반납)한 뒤 조건이 맞으면 그때 — 날짜 밑에 '골든벨 대기 (연속구매 n번 퇴장 뒤)' */
test("골든벨 대기: [+1타임] 산 손님이 안에 있으면 안 울림 → 그 열쇠 반납 뒤 울림", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.evaluate(() => window.__deskTest.setNow(900)); // 15:00 — 8번(권이준 13:30 입장) 반납 15:20
    await page.click('.key[data-k="8"]');
    await page.$eval("#sheet [data-act=plusSlot]", (e) => e.click()); // +1타임 → 17:10
    await page.click("#sheet [data-act=close] >> nth=0");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.longBuy(window.__deskTest.holders().find((h) => h.keys.includes(8)).id)), true, "연속구매 손님");
    await page.evaluate(() => window.__deskTest.setNow(1050)); // 17:30 — 열쇠 19개 · 남은 예약 2장 (조건은 됨)
    assert.ok(await page.isHidden("#golden"), "연속구매 손님이 안에 있어 안 울림");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.golden()), null);
    assert.ok(await page.$("#keys .key.red"), "아직 시간제 (분홍 · 빨강 그대로)");
    assert.match(await page.textContent("#date"), /골든벨 대기 \(연속구매 8번 퇴장 뒤\)/);
    // 그 손님이 반납 · 퇴장 → 다음에 조건을 볼 때 울림
    await page.evaluate(() => window.__deskTest.returnKeys(window.__deskTest.holders().find((h) => h.keys.includes(8)).id, [8])); // 초과요금 결제 뒤 반납
    assert.ok(await page.isVisible("#golden"), "연속구매 손님이 나간 뒤 골든벨");
    assert.doesNotMatch(await page.textContent("#date"), /골든벨 대기/);
    assert.match(await page.textContent("#date"), /골든벨 무제한 17:30~/);
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

test("골든벨 대기: 연속예약(15:00 · 17:00)을 입장 때 함께 이용완료한 손님이 안에 있으면 안 울림 → 반납 뒤 울림", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(DESK);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const id = await page.evaluate(() => { const T = window.__deskTest, d = T.today(); const a = T.addBooking(d, "15:00", "연속손님", "01088887777", 1, { prevDone: 2 }); T.addBooking(d, "17:00", "연속손님", "01088887777", 1, { prevDone: 2 }); T.setNow(895); return a; });
    await page.click('.slot[data-s="900"]');
    await page.click(`.res[data-id="${id}"]`);
    for (let i = 0; i < 4 && !(await page.$("#enter-done:not([disabled])")); i++) await page.click(".kpick button:not([disabled]):not(.on) >> nth=0");
    await page.click("#enter-done");
    const k = await page.evaluate((i) => window.__deskTest.bk(i).keys[0], id);
    assert.strictEqual(await page.evaluate((i) => window.__deskTest.longBuy(i), id), true, "17:00 예약이 함께 이용완료됨 = 연속구매");
    await page.evaluate(() => window.__deskTest.setNow(1050)); // 17:30 — 열쇠 20개 · 남은 예약 2장
    assert.ok(await page.isHidden("#golden"), "연속예약 손님이 안에 있어 안 울림");
    assert.match(await page.textContent("#date"), new RegExp(`골든벨 대기 \\(연속구매 ${k}번 퇴장 뒤\\)`));
    await page.evaluate(() => window.__deskTest.setNow(1060));
    assert.ok(await page.isHidden("#golden"), "계속 기다림");
    await page.evaluate((i) => window.__deskTest.returnKeys(i, window.__deskTest.bk(i).keys.slice()), id);
    await page.evaluate(() => window.__deskTest.setNow(1061));
    assert.ok(await page.isVisible("#golden"), "반납 뒤 골든벨");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});

/* 골든벨 바로 울리기 (사장님 12/19 — "모든열쇠 무제한으로 임의변경하는 버튼 … 퇴장안내방송 박스와 재방문 안내 박스 사이에 … 누르면 골든벨 방송 나가면서 모든 열쇠가 무제한"
   · "사무실에서도 골든벨을 울릴수있어야해") — 소리는 가짜 재생기로 순서만 봄 */
async function openGold(browser, today) {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(e.message));
  await page.addInitScript((day) => {
    if (day) window.__today = day;
    if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.clear(); localStorage.setItem("astanakiz-announce", JSON.stringify({ auto: false })); }
    window.__audio = [];
    window.Audio = function (src) {
      const a = this; a.src = src || ""; a.volume = 1;
      a.play = () => { window.__audio.push(String(a.src).replace(/^.*manual\/sound\//, "")); a.__t = setTimeout(() => a.onended && a.onended(), 30); return Promise.resolve(); };
      a.pause = () => clearTimeout(a.__t);
    };
  }, today || "");
  await page.goto(DESK);
  return page;
}
const idle = (p) => p.waitForFunction(() => !window.__deskTest.ann.state().busy, null, { timeout: 20000 });

test("골든벨 바로 울리기 (12/19): [퇴장 안내 방송] 바로 오른쪽 단추 → 묻고 [확인]이면 골든벨 방송 + 모든 열쇠 무제한 · 알림창 '근무자가 울림' · 그날 저장 · 사무실 화면에 · [취소]면 아무 일 없음", async () => {
  const browser = await launch();
  try {
    const page = await openGold(browser);
    // 자리: [퇴장 안내 방송] 바로 오른쪽 · [재방문 안내] 앞
    assert.deepStrictEqual(await page.$$eval(".keyhead > *", (e) => e.map((x) => x.id).filter((id) => /ann-btn|gold-btn|rev-btn/.test(id))), ["ann-btn", "gold-btn", "rev-btn"]);
    const [a, g] = await Promise.all(["#ann-btn", "#gold-btn"].map((s) => page.locator(s).boundingBox()));
    assert.ok(g.x > a.x + a.width && g.x - (a.x + a.width) < 16 && Math.abs(g.y - a.y) < 6, "같은 줄 바로 옆");
    assert.strictEqual((await page.textContent("#gold-btn")).trim(), "골든벨 · 모두 무제한");
    assert.strictEqual(await page.isDisabled("#gold-btn"), false);
    assert.ok(await page.isHidden("#golden"), "13:50 — 아직 조건 안 됨");
    // [취소] → 아무 일 없음
    let asked = "";
    page.once("dialog", (d) => { asked = d.message(); d.dismiss(); });
    await page.click("#gold-btn");
    assert.match(asked, /지금 골든벨을 울릴까요\?[\s\S]*골든벨 방송이 나가요[\s\S]*지금 열쇠 19개와 앞으로 들어오는 손님 모두 무제한[\s\S]*되돌릴 수 없어요/);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.golden()), null);
    assert.deepStrictEqual(await page.evaluate(() => window.__audio), []);
    // [확인] → 골든벨
    page.once("dialog", (d) => d.accept());
    await page.click("#gold-btn");
    assert.ok(await page.isVisible("#golden"), "알림창");
    assert.match(await page.textContent("#golden-sub"), /^13:50 · 근무자가 울림 · 안에 있는 열쇠 19개 · 남은 예약 \d+장 → 지금 열쇠와 앞으로 들어오는 손님 모두 무제한/);
    assert.ok(await page.evaluate(() => window.__deskTest.holders().every((h) => window.__deskTest.useOf(h) == null)), "모든 열쇠 무제한");
    assert.strictEqual(await page.$$eval("#keys .key.pink, #keys .key.red", (e) => e.length), 0, "시간 색 없음");
    assert.match(await page.textContent("#date"), /골든벨 무제한 13:50~/);
    await idle(page);
    assert.deepStrictEqual(await page.evaluate(() => window.__audio), ["bell.mp3", "aki/golden.mp3", "bell.mp3"], "골든벨 방송 (종소리 → 멘트 → 종소리)");
    assert.strictEqual((await page.textContent("#gold-btn")).trim(), "골든벨 무제한 13:50~");
    assert.strictEqual(await page.isDisabled("#gold-btn"), true, "한 번만");
    assert.deepStrictEqual(await page.evaluate(() => { const g = window.__deskTest.golden(); return [g.at, g.manual, g.by]; }), [830, true, "pos"]);
    // 그날 저장 · 사무실 PC 로 보내는 화면에 같은 골든벨 (앱은 다시 켜도 그대로 — 체험판은 저장 안 함)
    assert.deepStrictEqual(await page.evaluate(() => window.__deskTest.sync.snap().g), { at: 830, keys: 19, rest: await page.evaluate(() => window.__deskTest.golden().rest), manual: true, by: "pos" });
    await page.click("[data-act=goldenOk]");
    assert.ok(await page.isHidden("#golden"));
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("골든벨 바로 울리기 (12/19 — 사무실에서도): 사무실 PC 에서 누르면 현장 POS 가 골든벨 방송 + 모든 열쇠 무제한 · 알림창 '사무실 PC 에서 울림' · 사무실에 결과", async () => {
  const browser = await launch();
  try {
    const page = await openGold(browser);
    await page.evaluate(() => window.__deskTest.sync.demo(true)); // 사무실 PC 화면 미리 보기 (보낸 명령을 이 화면이 현장 POS 로 처리)
    assert.strictEqual(await page.isDisabled("#gold-btn"), false, "사무실에서도 누름");
    let asked = "";
    page.once("dialog", (d) => { asked = d.message(); d.accept(); });
    await page.click("#gold-btn");
    assert.match(asked, /현장 POS 스피커로 골든벨 방송이 나가요/);
    assert.match(await page.textContent("#toast"), /현장 POS 로 보냈어요 — 골든벨이 울리면 알려 드려요/);
    await page.waitForFunction(() => /현장 POS 가 골든벨을 울렸어요/.test(document.getElementById("toast").textContent), null, { timeout: 5000 });
    assert.match(await page.textContent("#toast"), /현장 POS 가 골든벨을 울렸어요 — 13:50 골든벨 — 골든벨 방송 · 지금 열쇠 19개와 앞으로 들어오는 손님 모두 무제한/);
    assert.deepStrictEqual(await page.evaluate(() => { const g = window.__deskTest.golden(); return [g.at, g.by]; }), [830, "office"]);
    assert.match(await page.textContent("#golden-sub"), /13:50 · 사무실 PC 에서 울림/);
    await idle(page);
    assert.deepStrictEqual(await page.evaluate(() => window.__audio), ["bell.mp3", "aki/golden.mp3", "bell.mp3"], "현장 POS 가 방송");
    assert.strictEqual((await page.textContent("#gold-btn")).trim(), "골든벨 무제한 13:50~");
    assert.match(await page.getAttribute("#gold-btn", "title"), /사무실 PC 에서 울린 골든벨/);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("골든벨 바로 울리기 (12/19): 시간 제한이 없는 날(비수기 평일)은 단추를 못 누름", async () => {
  const browser = await launch();
  try {
    const page = await openGold(browser, "2026-10-06"); // 비수기 화요일 = 무제한인 날
    assert.strictEqual(await page.isDisabled("#gold-btn"), true);
    assert.match(await page.getAttribute("#gold-btn", "title"), /오늘은 시간 제한이 없는 날이에요/);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});
