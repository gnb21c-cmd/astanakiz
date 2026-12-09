/* 관리 페이지 — 사무실 PC 도 현장 POS 와 같게 (사장님 12/09 — "사무실 PC에서는 설정부분이 모두 동일하게 되어야 하는게 기본이고, BC 정보도 모두 보여야 하는데 보이지 않아.
   시계를 더블클릭해서 관리하는 관리페이지의 설정, 정보는 모두 사무실 PC에서도 보이게 관리, 수정, 현장에 적용되도록")
   - 현장 POS 에만 있는 관리 정보(BC · SKIP 손님 · 쓰리아웃 취소 기록 · 입금대기 취소 기록 · 톡톡 기록 · 재고 자동 오픈 · 보내기 상태 · 프린터 목록 · 아마노 주소)는
     현장 화면에 같이 실어 사무실 운영 설정에 그대로 (사무실 PC 자기 파일이 아님)
   - 사무실에서 고치면 현장 POS 에 명령 → 현장 POS 가 저장 · 적용 → 결과 · 바뀐 화면 (BC 내리기 · SKIP · 아마노 · 재고 · 재방문 간격 · 이벤트 입장 수 · 프린터 찾기)
   - 비밀번호 · 화면 로그인 · 칸 배우기 · 출력 · 현금통은 현장 POS 앞에서
   여기서는 설치한 앱 두 대처럼: A = 현장 POS · B = 사무실 PC (따로 된 브라우저 저장소 · window.desk 흉내 — 우편함 대신 시험이 화면 · 명령 · 결과를 날라 줌)
   손님은 지어낸 이름 · 번호 · 주소는 example */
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
const DAY = "2026-12-09";
const P = "주간 1시간 50분 입장권";
const SL = [["14:00", 10, 1, 0]].map(([time, cap, conf, done]) => ({ time, product: P, cap, conf, done }));

async function app(browser, role) {
  const ctx = await browser.newContext(); // 두 PC = 저장소가 따로
  const page = await ctx.newPage({ viewport: { width: 1024, height: 768 } });
  await page.clock.install({ time: new Date(`${DAY}T13:40:00`) });
  await page.addInitScript(([role, day, SL, P]) => {
    const pos = role === "pos";
    const subs = {};
    const fakeId = (k) => { let h = 7; for (const c of String(k)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h.toString(16) + "00000000000000000").slice(0, 16); };
    window.__fakeId = fakeId;
    window.__out = { snaps: [], cmds: [], acks: [], calls: [] };
    const call = (...a) => window.__out.calls.push(a);
    // 현장 POS 에만 있는 것 (사무실 PC 는 비어 있음)
    const notes = pos ? { [fakeId("01011112222")]: { bc: 2, nm: "가나다", p4: "2222", m: "큰소리 항의", bcAt: "2026-12-01" }, [fakeId("01033334444")]: { bc: 0, sk: [10], nm: "라마바", p4: "4444" } } : {};
    window.__notes = notes;
    if (pos) {
      localStorage.setItem("astanakiz-bc3-" + day, JSON.stringify([{ at: `${day} 10:01`, name: "사아자", day, time: "15:00", qty: 2, ok: true, auto: true }]));
      localStorage.setItem("astanakiz-unpaid-" + day, JSON.stringify([{ at: "10:05", name: "입금대기손님", time: "14:00", qty: 1, ok: true }]));
      localStorage.setItem("astanakiz-revtalklog", JSON.stringify({ "2026-12-08": { p: { k1: { n: "차*카", d: "5678", l: 8, s: "성공", at: "11:02" } }, t: { 8: 1 }, runs: [{ auto: true, at: "11:00" }] } }));
    }
    const cfg = pos
      ? { build: "2.53", hasSurveyKey: true, surveyKeyTail: "TEST", amanoUrl: "http://amano.example/login", amanoId: "deskid", posTitle: "OKPOS Program", hasAmanoPw: true, amanoSelectors: { carNo: "#car" }, naverUrl: "https://booking.example/start", comPort: "COM3", printMode: "com", revisit: { last: { at: "2026-12-08 20:00", ok: true } }, eventStat: { last: { at: "2026-12-08 20:00", ok: true, count: 3, auto: true } } }
      : { build: "2.53", hasSurveyKey: true, surveyKeyTail: "TEST" };
    window.desk = {
      naver: { load: async (d) => ({ ok: true, day: d, mask: "보임", slots: d === day ? SL : [], bookings: [] }), complete: async () => ({ ok: true }), setCap: async (c) => ({ ok: true, from: 10, to: c.n }) },
      amano: {},
      state: { load: () => null, save: () => {} },
      config: { get: async () => JSON.parse(JSON.stringify(cfg)), set: async (p) => { call("config.set", p); Object.assign(cfg, p); return { ok: true }; } },
      notes: {
        get: async ({ keys }) => ({ ok: true, notes: Object.fromEntries((keys || []).map((k) => [k, notes[fakeId(k)]]).filter(([, v]) => v)) }),
        set: async (j) => { call("notes.set", j); const id = fakeId(j.key), n = { m: j.m || "", k3: !!j.k3, bc: j.bc || 0, nm: j.nm || "", p4: j.p4 || "", sk: j.sk || [], at: `${day} 13:40` }; if (!n.m && !n.bc && !n.sk.length) delete notes[id]; else notes[id] = n; return { ok: true, note: n }; },
        list: async () => { call("notes.list"); return { ok: true, list: Object.entries(notes).filter(([, n]) => n.bc || (n.sk || []).length).map(([id, n]) => ({ id, bc: n.bc || 0, sk: n.sk || [], nm: n.nm || "", p4: n.p4 || "", m: n.m || "", bcAt: n.bcAt || "", r3: "", r3At: "", at: "" })) }; },
        patch: async (j) => { call("notes.patch", j); const n = notes[j.id]; if (!n) return { ok: false, why: "없음" }; if (j.bc != null) n.bc = j.bc; if (j.sk !== undefined) n.sk = j.sk; return { ok: true }; },
      },
      stock: {
        job: async () => ({ ok: true, cfg: { on: true, qty: 10, ahead: 30, products: [P] }, times: ["10:30", "12:00", "16:00", "20:20"], doneDay: pos ? day : "", last: pos ? { at: `${day} 10:30`, ok: true, auto: true, target: "2027-01-08", products: [{ name: P, done: ["2027-01-08"], missed: [] }] } : null, job: null }),
        run: async (o) => { call("stock.run", o); return { ok: true, cfg: { on: true, qty: 10, ahead: 30, products: [P] }, times: [], doneDay: day, last: null, job: { running: true, dry: !!(o && o.dry), step: "네이버 예약상품", at: `${day} 13:41`, products: [] } }; },
        onDone: () => {},
      },
      history: {
        job: async () => ({ ok: true, job: null, history: pos ? { days: 200, from: "2026-04-01", to: "2026-12-08" } : null }),
        stats: async () => ({ ok: true, stats: { history: { days: 200, from: "2026-04-01", to: "2026-12-08" }, recent: {}, past: {}, event: {} } }),
        send: async () => { call("history.send"); return { ok: true }; },
        visits: async () => ({ ok: true, none: true }),
        backfill: async () => { call("history.backfill"); return { ok: true, job: { running: true, day: "2026-12-08", done: 0, total: 30, visits: 0, from: "2026-04-01", to: "2026-12-08" } }; },
        stop: async () => { call("history.stop"); return { ok: true, job: null }; },
      },
      eventStat: { send: async () => { call("eventStat.send"); return { ok: true }; } },
      print: {
        list: async () => ({ ok: true, list: pos ? [{ name: "POS-80C", isDefault: false }] : [{ name: "사무실 프린터", isDefault: true }] }),
        ports: async () => { call("print.ports"); return { ok: true, list: pos ? [{ name: "USB Serial Port (COM5)", port: "COM5" }] : [{ name: "사무실 포트 (COM9)", port: "COM9" }] }; },
      },
      sync: {
        role: () => role, get: async () => ({ role, runRole: role, build: "2.53", hasKey: true, status: null }), set: async () => ({ ok: true }), relaunch: () => {},
        snap: (s) => window.__out.snaps.push(JSON.stringify(s)),
        cmd: async (act, args) => { const id = "c0ffee" + String(window.__out.cmds.length).padStart(6, "0"); window.__out.cmds.push({ id, act, args }); return { ok: true, id }; },
        ack: (id, ok, msg) => window.__out.acks.push({ id, ok, msg }),
        on: (ch, fn) => { subs[ch] = fn; },
      },
    };
    window.__syncSubs = subs;
  }, [role, DAY, SL, P]);
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(DESK);
  await page.waitForFunction(() => !!window.__deskTest);
  await page.evaluate(() => { const t = document.getElementById("toast"); window.__toasts = []; new MutationObserver(() => window.__toasts.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
  return page;
}
const live = (page) => page.evaluate(() => window.__syncSubs.status({ ready: true, same: true, why: "", getWhy: "", putWhy: "", peer: { build: "2.53", at: "2026-12-09 13:40:00", seen: Date.now(), active: true }, lastGet: 1, lastPut: 1 }));
const text = async (page, sel = "#sheet") => (await page.textContent(sel)).replace(/\s+/g, " ");

test("관리 페이지 (12/09): 사무실 PC 운영 설정 = 현장 POS 것 (BC · SKIP · 기록 · 재고 · 보내기 · 프린터 · 아마노) · 사무실에서 고치면 현장 POS 가 저장 · 적용 · 현장 POS 앞에서 할 일은 안내", async () => {
  const browser = await launch();
  try {
    const A = await app(browser, "pos");
    await A.waitForFunction(() => /불러옴/.test(document.getElementById("refresh-at").textContent), null, { timeout: 30000 });
    const B = await app(browser, "office");
    assert.strictEqual(await B.evaluate(() => window.__deskTest.sync.office()), true);
    await live(A); await live(B);
    await A.evaluate(() => { window.__deskTest.LIVE.last = { at: "13:39", ok: true, why: "" }; });
    /** 현장 화면을 사무실로 (현장 POS 가 BC 목록 · 설정을 다 읽은 뒤) */
    const pumpSnap = async () => {
      await A.waitForFunction(() => window.__out.snaps.length > 0 && /"cu":\[/.test(window.__out.snaps[window.__out.snaps.length - 1]) && /"api":\{/.test(window.__out.snaps[window.__out.snaps.length - 1]), null, { timeout: 15000 });
      const s = await A.evaluate(() => window.__out.snaps[window.__out.snaps.length - 1]);
      await B.evaluate((s) => window.__syncSubs.snap({ snap: JSON.parse(s), at: "2026-12-09 13:40:30" }), s);
    };
    const pump = async (n) => {
      await B.waitForFunction((n) => window.__out.cmds.length > n, n);
      const c = await B.evaluate((n) => window.__out.cmds[n], n);
      await A.evaluate((c) => window.__syncSubs.cmd(c), c);
      await A.waitForFunction((id) => window.__out.acks.some((a) => a.id === id), c.id, { timeout: 30000 });
      const a = await A.evaluate((id) => window.__out.acks.find((x) => x.id === id), c.id);
      await pumpSnap();
      await B.evaluate(([a, act]) => window.__syncSubs.ack({ id: a.id, act, ok: a.ok, msg: a.msg }), [a, c.act]);
      return { c, a };
    };
    // 현장 POS 가 BC 목록을 읽게 (사무실이 보고 있으면 현장 화면에 실음)
    await A.waitForFunction(() => window.__out.snaps.length > 0);
    await A.evaluate(() => window.__deskTest.sync.snap());
    await pumpSnap();
    await B.dblclick("#now");
    const tab = async (t) => { await B.click(`[data-act=setTab][data-t="${t}"]`); return text(B); };

    // ① 고객 세부 관리: 현장 POS 의 BC 손님 · 쓰리아웃 취소 기록 (사무실 PC 자기 메모 파일이 아님)
    let t = await tab("cust");
    assert.match(t, /가나다 · 010-\*\*\*\*-2222 · 큰소리 항의/, "현장 POS 의 BC 손님");
    assert.match(t, /쓰리아웃 자동 전액 취소 기록 오늘 · 현장 POS.*사아자 15:00 2장 전액 취소/);
    assert.match(t, /현장 POS 에 저장된 BC · SKIP 손님이에요/);
    assert.ok(!(await B.evaluate(() => window.__out.calls.some((c) => c[0] === "notes.list"))), "사무실 PC 는 자기 메모 파일을 안 읽음");
    assert.strictEqual(await B.$eval('[data-act=setTab][data-t="cust"] small', (e) => e.textContent), "BC 1명", "메뉴 옆 숫자도 현장 것");
    // BC 내리기 → 현장 POS 가 저장
    await B.click('#sheet [data-act=bcDown]');
    assert.match(await B.textContent("#toast"), /현장 POS 로 보냈어요/);
    let r = await pump(0);
    assert.deepStrictEqual([r.c.act, r.c.args.op], ["cust", "bcDown"]);
    assert.strictEqual(r.a.ok, true, r.a.msg);
    assert.deepStrictEqual(await A.evaluate((id) => window.__out.calls.filter((c) => c[0] === "notes.patch").map((c) => c[1]), await A.evaluate(() => window.__fakeId("01011112222"))), [{ id: await A.evaluate(() => window.__fakeId("01011112222")), bc: 1 }], "현장 POS 메모 파일에 원아웃으로");
    assert.match(await B.textContent("#toast"), /현장 POS 가 처리했어요 — 가나다 BC 원아웃/);
    assert.ok((await A.evaluate(() => window.__toasts)).some((x) => /^사무실 PC 에서 · 가나다 BC 원아웃/.test(x)), "현장 근무자에게도 알림");
    assert.match(await text(B), /가나다.*BC 풀기/, "사무실 목록도 바뀜 (원아웃 → [BC 풀기])");
    // 마일리지 SKIP: 등록 · 지우기
    await B.click('#sheet [data-act=csub][data-s="skip"]');
    assert.match(await text(B), /10번째\s*라마바 · 010-\*\*\*\*-4444/);
    await B.fill("#sk-name", "타파하"); await B.fill("#sk-phone", "010-5555-6666"); await B.fill("#sk-n", "20");
    await B.click("#sheet [data-act=skipAdd]");
    r = await pump(1);
    assert.deepStrictEqual(r.c.args, { day: DAY, op: "skipAdd", name: "타파하", phone: "01055556666", n: 20 });
    assert.strictEqual(r.a.ok, true, r.a.msg);
    assert.ok(await A.evaluate(() => window.__out.calls.some((c) => c[0] === "notes.set" && c[1].key === "01055556666" && JSON.stringify(c[1].sk) === "[20]")), "현장 POS 가 저장 (해시는 현장 POS 비밀값으로)");
    assert.match(await text(B), /20번째\s*타파하 · 010-\*\*\*\*-6666/);
    await B.click('#sheet [data-act=skipDel]:has-text("10번째")');
    r = await pump(2);
    assert.strictEqual(r.a.msg, "마일리지 SKIP 지움: 라마바 10번째");
    assert.ok(!/10번째\s*라마바/.test(await text(B)), "사무실 목록에서 빠짐");
    // BC 대응 스위치 = 두 PC 가 같이 쓰는 설정 (사무실에서 바로)
    assert.strictEqual(await B.evaluate(() => window.__deskTest.sync.gate("bcToggle")), true);

    // ② 네이버 설정: 현장 POS 재고 자동 오픈 상태 · 입금대기 취소 기록 · [지금 한 번 열기] → 현장 POS
    t = await tab("naver");
    assert.match(t, /오늘 끝남/, "현장 POS 재고 자동 오픈 상태");
    assert.match(t, /입금대기손님 14:00 1장 취소함/);
    await B.click("#sheet [data-act=stNow]");
    r = await pump(3);
    assert.deepStrictEqual([r.c.act, r.c.args.dry], ["stock", false]);
    assert.deepStrictEqual(await A.evaluate(() => window.__out.calls.filter((c) => c[0] === "stock.run").map((c) => c[1])), [{}], "현장 POS 가 재고 열기");
    assert.match(await B.textContent("#toast"), /현장 POS 가 처리했어요 — 재고 열기를 시작했어요/);
    assert.match(await text(B, "#st-text"), /여는 중/, "진행은 현장 화면으로");

    // ③ 기타: 폰 실시간 · 재방문 간격 · 이벤트 입장 수 = 현장 POS 상태 · [지금 보내기] → 현장 POS
    t = await tab("etc");
    assert.match(t, /현장 POS 마지막: 13:39 보냄/);
    assert.match(t, /기록 4\/1 ~ 12\/8 · 200일/);
    assert.match(t, /마지막 12-08 20:00 자동 보냄 \(3명\)/);
    await B.click("#sheet [data-act=hvSendNow]");
    r = await pump(4);
    assert.strictEqual(r.a.msg, "재방문 간격을 보고 앱으로 보냈어요");
    assert.ok(await A.evaluate(() => window.__out.calls.some((c) => c[0] === "history.send")));
    await B.click("#sheet [data-act=evsSendNow]");
    r = await pump(5);
    assert.match(r.a.msg, /이벤트 입장 수를 보고 앱으로 보냈어요/);
    assert.ok(!(await B.evaluate(() => window.__out.calls.some((c) => /history\.send|eventStat\.send/.test(c[0])))), "사무실 PC 는 직접 안 보냄");

    // ④ 재방문 이벤트: 톡톡 기록 = 현장 POS 것
    t = await tab("event");
    assert.match(t, /26\.12\.8 \(화\) 대상 1명.*차\*카\s*뒷번호 5678\s*D-8\s*성공 11:02/, "현장 POS 톡톡 기록 (사무실은 예전엔 '현장 POS 에만 있어요')");

    // ⑤ API 연결 설정: 현장 POS 값 · 주소 · 아이디 · POS 창 제목은 사무실에서 → 현장 POS (비밀번호는 안 보냄)
    t = await tab("api");
    assert.strictEqual(await B.inputValue("#cfg-url"), "http://amano.example/login");
    assert.strictEqual(await B.inputValue("#cfg-id"), "deskid");
    assert.match(await B.getAttribute("#cfg-pw", "placeholder"), /저장됨 — 바꾸기는 현장 POS 에서/);
    assert.strictEqual(await B.isDisabled("#cfg-pw"), true);
    assert.match(t, /차량번호 칸 ✓/, "배운 칸");
    assert.match(t, /시작 화면: https:\/\/booking\.example\/start/);
    assert.strictEqual(await B.isDisabled('[data-act="amanoShow"]'), true, "화면 보기는 현장 POS 앞에서");
    await B.fill("#cfg-pos", "OKPOS 새 창");
    await B.click("#sheet [data-act=cfgSave]");
    r = await pump(6);
    assert.deepStrictEqual(r.c.args, { day: DAY, amanoUrl: "http://amano.example/login", posTitle: "OKPOS 새 창", amanoId: "deskid" }, "비밀번호는 안 보냄");
    assert.deepStrictEqual(await A.evaluate(() => window.__out.calls.filter((c) => c[0] === "config.set" && c[1].posTitle).map((c) => c[1])), [{ amanoUrl: "http://amano.example/login", amanoId: "deskid", posTitle: "OKPOS 새 창" }]);
    assert.ok(!(await B.evaluate(() => window.__out.calls.some((c) => c[0] === "config.set" && c[1].posTitle))), "사무실 PC 자기 설정엔 안 씀");
    assert.strictEqual(await B.inputValue("#cfg-pos"), "OKPOS 새 창", "바뀐 현장 값");

    // ⑥ 프린터: 현장 POS 프린터 설정 · [포트 찾기]는 현장 POS 포트 · 고르면 두 PC 가 같이 쓰는 설정
    await B.evaluate(() => window.__syncSubs.settings({ keys: ["comPort", "printMode"], cfg: { comPort: "COM3", printMode: "com" } })); // 두 PC 연결 설정 (desk-sync — 처음 이을 때 현장 POS 설정을 받음)
    t = await tab("printer");
    assert.match(t, /현장 POS 프린터 설정이에요/);
    assert.match(t, /사용 중: COM3/);
    await B.click("#sheet [data-act=findPorts]");
    r = await pump(7);
    assert.deepStrictEqual([r.c.act, r.c.args.mode], ["printList", "com"]);
    assert.ok(await A.evaluate(() => window.__out.calls.some((c) => c[0] === "print.ports")), "현장 POS 가 포트를 찾음");
    assert.ok(!(await B.evaluate(() => window.__out.calls.some((c) => c[0] === "print.ports"))), "사무실 PC 포트는 안 찾음");
    assert.match(await text(B), /USB Serial Port \(COM5\)/);
    assert.ok(!/COM9/.test(await text(B)), "사무실 포트는 안 보임");
    await B.click('#sheet [data-act=pickPort][data-p="COM5"]');
    assert.ok(await B.evaluate(() => window.__out.calls.some((c) => c[0] === "config.set" && c[1].comPort === "COM5")), "고른 포트 = 두 PC 가 같이 쓰는 설정");
    await A.evaluate(() => window.__syncSubs.settings({ keys: ["comPort"], cfg: { comPort: "COM5", printMode: "com" } })); // 현장 POS 가 받음
    assert.strictEqual(await A.evaluate(() => window.__deskTest.PRINT.port), "COM5", "현장 POS 프린터 포트 바뀜");
    // 현장 POS 앞에서 할 일
    for (const [a, re] of [["testPrint", /출력은 현장 POS 에서/], ["drawer", /현금통은 현장 POS 에서/], ["amanoShow", /그 화면이 현장 POS 에 떠요/], ["learn", /그 화면이 현장 POS 에 떠요/]]) {
      assert.strictEqual(await B.evaluate((x) => window.__deskTest.sync.gate(x), a), false, a);
      assert.match(await B.textContent("#toast"), re, a);
    }
    assert.deepStrictEqual(A.errs.concat(B.errs), []);
  } finally {
    await browser.close();
  }
});

test("체험판 '사무실 PC 화면 미리 보기'에서도: BC 손님이 보이고 [내리기]를 누르면 현장 POS(이 화면) 메모에 저장", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(DESK);
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("astanakiz-notes", JSON.stringify({ "01077778888": { m: "", bc: 2, bl: true, nm: "체험손님", p4: "8888", bcAt: "2026-12-01" } })); });
    await page.reload();
    await page.waitForFunction(() => !!window.__deskTest);
    await page.evaluate(() => window.__deskTest.sync.demo(true));
    await page.dblclick("#now");
    await page.click('[data-act=setTab][data-t="cust"]');
    assert.match((await page.textContent("#sheet")).replace(/\s+/g, " "), /체험손님 · 010-\*\*\*\*-8888/);
    await page.click("#sheet [data-act=bcDown]");
    await page.waitForFunction(() => /현장 POS 가 처리했어요 — 체험손님 BC 원아웃/.test(document.getElementById("toast").textContent));
    assert.strictEqual(JSON.parse(await page.evaluate(() => localStorage.getItem("astanakiz-notes")))["01077778888"].bc, 1, "현장 POS(이 화면) 메모에 원아웃");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.sync.office()), true, "미리 보기 그대로");
    assert.deepStrictEqual(errs, []);
  } finally {
    await browser.close();
  }
});
