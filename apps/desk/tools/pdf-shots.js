/* 인쇄용 직원 메뉴얼 (2.41~) — 체험판 화면을 찍어 docs/manual/img/*.png 로 남기고 docs/manual/manual.html 을 A4 PDF(staff-manual.pdf)로
   쓰는 법: apps/desk 에서  node tools/pdf-shots.js 2.41        (버전 = 사진 왼쪽 위 'ver.n' · 표지와 맞춤)
            ONLY=01,02 node tools/pdf-shots.js 2.41             (그 번호 사진만 다시 · PDF 는 늘 다시)
            PDF_ONLY=1 node tools/pdf-shots.js                   (사진은 그대로 · PDF 만)
   - 화면이 바뀌면 바뀐 사진만 다시 찍고 PDF 를 다시 만든다 (astanakiz CLAUDE.md) · 체험판 예시 손님만 나옴 (실제 손님 정보 없음)
   - 13(반납안내 커튼 그림)만 예전 사진 그대로 — 나머지는 모두 여기서 찍음 (27 = 예약 없는 손님 등록 창 · 2.43 · 29 = 고객 카드 분실시 정보등록 · 30 = 판매 수량 바꾸기 · 12/08) */
const path = require("path");
const fs = require("fs");
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  ({ chromium } = require("/opt/node-tools/node_modules/playwright"));
}

const ROOT = path.join(__dirname, "..", "..", "..");
const IMG = path.join(ROOT, "docs", "manual", "img");
const DESK = "file://" + path.join(ROOT, "prototype", "desk.html");
const MANUAL = "file://" + path.join(ROOT, "docs", "manual", "manual.html");
const VER = process.argv[2] || "";
const ONLY = (process.env.ONLY || "").split(",").map((x) => x.trim()).filter(Boolean);
const want = (name) => !process.env.PDF_ONLY && (!ONLY.length || ONLY.some((x) => name.startsWith(x)));
const EVENT = { ver: 2, on: true, from: "2026-09-10", to: "2026-11-30", days: 20, gift: "수제돈까스" };

const quiet = (page) => page.evaluate(() => { const t = document.getElementById("toast"); if (t) t.hidden = true; });
async function shot(page, name) {
  if (!want(name)) return;
  await page.waitForTimeout(250);
  await quiet(page);
  await page.screenshot({ path: path.join(IMG, name) });
  console.log("사진", name);
}
/** 앱처럼: 체험판 시간 버튼 숨김 · 버전 · 왼쪽 위 버튼 셋 (2.48: 근무자 3명 · 직원소통 글 · 연락처 — 지어낸 이름) */
async function prep(page) {
  await page.evaluate((v) => {
    document.querySelectorAll("[data-act=time]").forEach((x) => (x.hidden = true));
    const t = document.querySelector(".top .tag"); if (t && v) t.textContent = "ver." + v;
  }, VER);
  await page.dblclick("#now");
  await page.click("[data-t=staff]");
  for (const n of ["민지", "서준", "하늘"]) { await page.click("[data-act=staffAdd]"); await page.keyboard.type(n); }
  await page.waitForTimeout(700);
  await page.click("[data-act=close]");
  await page.click("[data-act=ntOpen]");
  await page.click("[data-act=ntWho]"); await page.click('[data-act=ntWhoPick]:has-text("서준")'); // 직원소통 (12/08): 글쓴이를 고르고 씀
  for (const t of ["영수증 용지 1롤 남음 — 월요일에 주문해 주세요", "토요일 10:00 어린이집 단체 20명 — 열쇠 미리 빼 두기"]) { await page.fill("#nt-text", t); await page.click("[data-act=ntAdd]"); }
  await page.click('.ntcard:has-text("단체") [data-act=ntRead]:has-text("민지")');
  await page.click("[data-act=close]");
  await page.click("[data-act=ctOpen]");
  for (const [n, p, x] of [["김매니저", "01012345678", "매니저 · 평일 오전"], ["이점장", "01098765432", "주말 마감 · 열쇠 담당"]]) { await page.fill("#ct-name", n); await page.fill("#ct-phone", p); await page.fill("#ct-note", x); await page.click("[data-act=ctSave]"); }
  await page.click("[data-act=close]");
  await quiet(page);
}
async function newDesk(browser, init) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, colorScheme: "dark" });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  page.errs = errs;
  await page.goto(DESK);
  await page.waitForTimeout(500);
  return page;
}
const setTab = async (page, t) => { await page.click(`[data-t=${t}]`); await page.waitForTimeout(300); };

(async () => {
  fs.mkdirSync(IMG, { recursive: true });
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    if (!process.env.PDF_ONLY) {
      // ── 현장 POS (체험판) ──
      const page = await newDesk(browser);
      await prep(page);
      await shot(page, "01-main.png");
      // 3장 · 네이버가 이름 · 번호를 가린 손님 (11/26~): 입장 창 가운데 4자리 칸 (지어낸 손님)
      const mid = await page.evaluate(() => { const T = window.__deskTest; return T.addBooking(T.today(), "14:00", "은*인", "***-****-1252", 1, { prevDone: 2 }); });
      await page.click('.slot[data-s="840"]');
      await page.click(`.res[data-id="${mid}"]`);
      await page.click(".kpick button:not([disabled]) >> nth=0");
      await shot(page, "02-enter.png");
      await page.keyboard.press("Escape");
      // 5장 · 현장입장 (빈 열쇠)
      await page.click(".key[data-k='5']");
      await shot(page, "07-walkin.png");
      await page.keyboard.press("Escape");
      // 4장 · 연속예약 (14:30 나연속 ★2타임) · 6장 열쇠 창 · 7장 주차 · 서비스 키
      await page.click('.slot[data-s="870"]');
      await shot(page, "03-chain.png");
      await page.click('.res:has-text("나연속")');
      await shot(page, "04-chain-enter.png");
      await page.keyboard.press("Escape");
      await page.click(".key[data-k='1']");
      await shot(page, "05-key-over.png");
      await page.keyboard.press("Escape");
      await page.click(".key[data-k='6']");
      await shot(page, "06-key.png");
      await page.click("#sheet [data-act=svcPick]");
      await shot(page, "19-svc-key.png");
      await page.keyboard.press("Escape");
      await page.click(".key[data-k='32']");
      await page.click("#sheet [data-act=svcWalk]");
      await page.fill("#w-svcname", "홍길동 매니저");
      await shot(page, "20-svc-walk.png");
      await page.keyboard.press("Escape");
      await page.click("#bulk-btn");
      await shot(page, "12-bulk.png");
      await page.keyboard.press("Escape");
      // 12장 · 왼쪽 위 버튼 셋 (2.48): 직원소통 · 분실키 (분실은 사진만 찍고 지움 — 다른 사진의 열쇠판은 그대로)
      await page.click("[data-act=ntOpen]");
      await shot(page, "21-memo.png");
      await page.click("[data-act=close]");
      if (want("28-lost.png")) {
        const TODAY_DEMO = await page.evaluate(() => window.__deskTest.today());
        await page.click("[data-act=lkOpen]");
        await page.click('[data-act=lkPick][data-k="44"]');
        await page.fill("#lk-day", TODAY_DEMO); await page.fill("#lk-time", "14:00"); await page.fill("#lk-name", "홍길동");
        await page.fill("#lk-plan", "토요일에 가져다 주신다고 함"); await page.check("#lk-talk");
        await page.click('[data-act=lkSpare][data-v="none"]'); await page.click("[data-act=lkSave]");
        await page.click('[data-act=lkPick][data-k="45"]');
        await page.fill("#lk-day", TODAY_DEMO); await page.fill("#lk-time", "15:30"); await page.fill("#lk-name", "김영희");
        await page.click('[data-act=lkSpare][data-v="none"]');
        await shot(page, "28-lost.png");
        await page.click('[data-act=lkPick][data-k="44"]'); await page.click("[data-act=lkDel]");
        await page.click("[data-act=close]");
      }
      // 3장 · 예약 없는 손님 (2.43 — 네이버 예약은 취소 · 수수료) 등록 창: 하나 등록해 두고 다음 손님을 적는 중 (지어낸 손님)
      if (want("27-man.png")) {
        const reg = async (o, save) => {
          await page.click("[data-act=manOpen]");
          await page.selectOption("#man-slot", String(o.slot));
          await page.fill("#man-name", o.name); await page.fill("#man-phone", o.phone);
          await page.selectOption("#man-qty", String(o.qty)); await page.fill("#man-note", o.note);
          if (save) await page.click("[data-act=manSave]");
        };
        await reg({ slot: 960, name: "윤하람", phone: "01080801212", qty: 1, note: "2장 중 1장 수수료 취소" }, true);
        await reg({ slot: 900, name: "구본희", phone: "01024681357", qty: 2, note: "4장 중 2장 수수료 취소" }, false);
        await shot(page, "27-man.png");
        await page.click("[data-act=close]");
      }
      // 12장 · 고객 카드 → 분실시 정보등록 (12/08): 입장권 목록에서 손님 줄 → 조치사항을 적는 중 (등록은 안 함 — 다른 사진의 열쇠판은 그대로)
      if (want("29-reclost.png")) {
        await page.click("#sold");
        await page.click(".soldlist .srow >> nth=0");
        await page.waitForSelector("#rl-note");
        await page.fill("#rl-note", "통화함 · 토요일에 가져다 주신다고 함 · 톡톡 안내함");
        await shot(page, "29-reclost.png");
        await page.click("#sheet [data-act=close] >> nth=0");
      }
      // 1장 · 잔여 칸 → 판매 수량 바꾸기 (12/08): 10 → 7 을 넣는 중 (바꾸지는 않음)
      if (want("30-cap.png")) {
        await page.click('.slot[data-s="840"] [data-act=capEdit]');
        await page.fill("#cap-new", "7");
        await shot(page, "30-cap.png");
        await page.click("#sheet [data-act=close] >> nth=0");
      }
      if (want("08-park.png")) {
        await page.fill("#car-q", "5514");
        await page.press("#car-q", "Enter");
        await page.waitForSelector("#cars [data-act=car]", { timeout: 15000 });
        await page.click("#cars [data-act=car] >> nth=0");
        await page.waitForSelector("#pcar [data-act=discount]", { timeout: 15000 });
        await page.click("#pcar [data-act=discount] >> nth=0");
        await page.waitForTimeout(150);
        await page.screenshot({ path: path.join(IMG, "08-park.png") });
        console.log("사진", "08-park.png");
      }
      // 12장 · 화면 안 근무자 메뉴얼
      await page.click("[data-act=manual]");
      await shot(page, "22-manual.png");
      await page.keyboard.press("Escape");
      // 운영 설정
      await page.dblclick("#now");
      await page.waitForTimeout(300);
      for (const [t, name] of [["season", "09-set-rules.png"], ["printer", "10-set-printer.png"], ["api", "11-set-link.png"], ["naver", "14-cap.png"], ["staff", "23-set-staff.png"], ["prints", "24-set-forms.png"]]) {
        await setTab(page, t);
        await shot(page, name);
      }
      // 11장 · 고객 세부 관리 → 고객 데이터베이스 (현장 POS 가 모은 손님 · 이름 '홍*동' 모양 · 뒷 4자리)
      await setTab(page, "cust");
      await page.click('[data-act=csub][data-s="db"]');
      await page.waitForTimeout(300);
      await shot(page, "25-set-db.png");
      await page.click("[data-act=close]");
      // 2.41 · 사무실 PC 에 보낼 현장 POS 화면 (사무실 PC 사진용)
      const snap0 = JSON.parse(await page.evaluate(() => JSON.stringify(window.__deskTest.sync.snap())));
      snap0.nm = { st: "보임", at: "13:50" }; // 맨 위 '개인정보 보임' 칩 (현장 POS 네이버 상태 그대로 보임)
      const snap = JSON.stringify(snap0);
      const memo = await page.evaluate(() => localStorage.getItem("astanakiz-staffmemo")); // 메모장도 두 PC 가 같이 (사무실 사진에 메모 상자)
      if (page.errs.length) console.log("오류(현장)", page.errs);

      // ── 재방문 이벤트 진행 중 (8장 사진) ──
      if (want("15-event.png")) {
        const ev = await newDesk(browser, { fn: (e) => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.setItem("astanakiz-visitevent", JSON.stringify(e)); } }, arg: EVENT });
        await prep(ev);
        await ev.dblclick("#now");
        await setTab(ev, "event");
        await shot(ev, "15-event.png");
        if (ev.errs.length) console.log("오류(이벤트)", ev.errs);
      }

      // ── 사무실 PC (11장 · 2.41 — 네이버를 읽지 않고 현장 POS 화면을 받아 그대로) ──
      if (want("26-office.png")) {
        const st = { ready: true, why: "", getWhy: "", putWhy: "", peer: { build: VER || "2.41", at: "2026-10-05 13:50:02", seen: Date.now(), active: true }, lastGet: 1, lastPut: 1 };
        const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, colorScheme: "dark" });
        await ctx.addInitScript(([s, m]) => {
          window.desk = {
            memo: { get: async () => ({ ok: true, memo: m ? JSON.parse(m) : null }), set: async () => ({ ok: true }) },
            naver: { load: async () => ({ ok: false, why: "사무실 PC 는 네이버를 쓰지 않아요" }), complete: async () => ({ ok: false }) },
            state: { load: () => null, save: () => {} },
            config: { get: async () => ({ build: "" }), set: async () => ({ ok: true }) },
            sync: { role: () => "office", get: async () => ({ role: "office", runRole: "office", build: "", hasKey: true, status: s }), set: async () => ({ ok: true }), relaunch: () => {}, snap: () => {}, on: () => {} },
          };
        }, [st, memo]);
        const off = await ctx.newPage();
        const errs = [];
        off.on("pageerror", (e) => errs.push(e.message));
        await off.clock.install({ time: new Date("2026-10-05T13:50:20") });
        await off.goto(DESK);
        await off.clock.runFor(1500);
        await off.evaluate(([s, v]) => {
          document.querySelectorAll("[data-act=time]").forEach((x) => (x.hidden = true));
          const t = document.querySelector(".top .tag"); if (t && v) t.textContent = "ver." + v;
          window.__deskTest.sync.apply(JSON.parse(s), "2026-10-05 13:50:12");
        }, [snap, VER]);
        await off.clock.runFor(1500);
        await off.click('.slot[data-s="840"]');
        await shot(off, "26-office.png");
        if (errs.length) console.log("오류(사무실)", errs);
      }
    }
    // ── PDF ──
    const pdfPage = await browser.newPage();
    await pdfPage.goto(MANUAL);
    await pdfPage.waitForTimeout(800);
    const out = path.join(ROOT, "docs", "manual", "staff-manual.pdf");
    await pdfPage.pdf({ path: out, format: "A4", printBackground: true, preferCSSPageSize: true });
    console.log("PDF", out, fs.statSync(out).size);
  } finally {
    await browser.close();
  }
})();
