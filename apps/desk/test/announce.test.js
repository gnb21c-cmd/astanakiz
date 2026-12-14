/* 안내 방송 (사장님 11/07): POS PC 스피커 → 매장 방송 · 웹 음성 합성(Windows 한국어 음성)
   - [퇴장 안내 방송] (열쇠판 위 · 숫자 = 분홍 열쇠 수) = 누른 순간 분홍 열쇠 번호를 모아 읽음 (빨강 · 직원 열쇠 뺌) · 알림음 → 멘트 · 되풀이
   - 골든벨이 울리면 배경음악과 함께 골든벨 멘트 자동 · 알림창 [골든벨 방송 다시] · 열쇠는 무제한
   - 운영 설정 → 안내 방송: 멘트 · 목소리 · 빠르기 · 되풀이 · 끄기 (다시 켜도 그대로) · 사무실 PC 에서는 퇴장 안내 방송 못 함
   음성 합성은 시험 브라우저에 목소리가 없어 '읽은 글을 남기는 가짜'로 바꿔 끼움
   12/11 사장님: 기본은 소리 파일(GPT 목소리 · 띵동 · 종소리 — 아래 '소리 파일' 시험) · 예전 기계음은 목소리 'Windows 기계음'(voiceSet: "tts") 으로 남김 → 위 시험들은 기계음으로 */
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
async function open(browser) {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  page.errs = [];
  page.on("pageerror", (e) => page.errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => {
    window.__said = []; window.__cancel = 0;
    const voices = [{ name: "Microsoft Zira - English", lang: "en-US", voiceURI: "zira" }, { name: "Microsoft Heami - Korean", lang: "ko-KR", voiceURI: "heami" }, { name: "Google 한국의", lang: "ko-KR", voiceURI: "google-ko" }];
    const fake = { getVoices: () => voices, speak: (u) => { window.__said.push({ text: u.text, voice: u.voice && u.voice.name, rate: u.rate, lang: u.lang }); u.__t = setTimeout(() => u.onend && u.onend(), 120); fake.cur = u; }, cancel: () => { window.__cancel++; if (fake.cur) { clearTimeout(fake.cur.__t); const u = fake.cur; fake.cur = null; if (u.onerror) u.onerror(); } }, addEventListener: () => {} };
    Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  });
  await page.goto(DESK);
  return page;
}
const said = (p) => p.evaluate(() => window.__said.map((x) => x.text));

test("퇴장 안내 방송: 누른 순간 분홍 열쇠만 (빨강 · 직원 열쇠 뺌) · 알림음 → 멘트 · 숫자 = 분홍 열쇠 수 · 방송 중 [방송 멈춤]", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("astanakiz-announce", JSON.stringify({ auto: false, voiceSet: "tts" })); }); // 수동 단추만 (자동은 아래 시험)
    await page.reload();
    const pink = await page.$$eval("#keys .key.pink", (e) => e.map((x) => Number(x.dataset.k)).sort((a, b) => a - b));
    const red = await page.$$eval("#keys .key.red", (e) => e.map((x) => Number(x.dataset.k)));
    assert.ok(pink.length >= 2 && red.length >= 1, `체험판 13:50 분홍 ${pink} · 빨강 ${red}`);
    assert.strictEqual((await page.textContent("#ann-btn")).replace(/\s+/g, " ").trim(), `퇴장 안내 방송 ${pink.length}`);
    await page.click("#ann-btn");
    assert.strictEqual((await page.textContent("#ann-btn")).trim(), "방송 멈춤", "방송 중");
    await page.waitForFunction(() => window.__said.length === 1, null, { timeout: 10000 });
    const s = await page.evaluate(() => window.__said[0]);
    assert.strictEqual(s.text, `퇴장 안내드립니다. ${pink.map((k) => `${k}번`).join(", ")} 고객님 이용 시간이 끝났습니다. 다음 손님 입장을 위해 열쇠 반납해 주세요.`);
    for (const k of red) assert.ok(!s.text.includes(` ${k}번`) && !s.text.startsWith(`${k}번`), `빨강 ${k}번은 뺌`);
    assert.deepStrictEqual([s.voice, s.lang, s.rate], ["Microsoft Heami - Korean", "ko-KR", 0.95], "한국어 목소리 (해미 먼저)");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.state().chimes), 1, "멘트 앞 알림음");
    await page.waitForFunction(() => /퇴장 안내 방송/.test(document.getElementById("ann-btn").textContent));
    // 직원 열쇠(손님과 안 이은 서비스 키)는 분홍이 돼도 안 부름
    const staffPink = await page.evaluate(() => { const T = window.__deskTest, h = T.holders().find((x) => x.svc && !x.of); return h ? h.keys : []; });
    for (const k of staffPink) assert.ok(!(await page.evaluate(() => window.__deskTest.ann.pink())).includes(k));
    // 방송 중 누르면 멈춤
    await page.evaluate(() => { const A = window.__deskTest.ann.ANN; A.repeat = 3; A.chime = false; });
    await page.click("#ann-btn");
    await page.waitForFunction(() => window.__said.length === 2);
    await page.click("#ann-btn");
    assert.match(await page.textContent("#toast"), /방송을 멈췄어요/);
    await page.waitForTimeout(1500);
    assert.strictEqual(await page.evaluate(() => window.__said.length), 2, "멈춘 뒤 되풀이 안 함");
    // 분홍이 없으면 단추가 꺼짐
    await page.evaluate(() => window.__deskTest.setNow(600));
    assert.strictEqual(await page.isDisabled("#ann-btn"), true);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("골든벨: 울리는 순간 배경음악과 함께 골든벨 멘트 자동 · [골든벨 방송 다시] · 열쇠 무제한 · 끄면 안 함", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("astanakiz-announce", JSON.stringify({ auto: false, voiceSet: "tts" })); });
    await page.reload();
    await page.evaluate(() => window.__deskTest.setNow(1050)); // 17:30 — 열쇠 19개 · 남은 예약 2장 → 골든벨
    assert.ok(await page.isVisible("#golden"));
    await page.waitForFunction(() => window.__said.length === 1, null, { timeout: 15000 });
    assert.deepStrictEqual(await said(page), ["지금부터 모든 고객의 퇴장 시간 제한이 없어집니다. 자유로이 퇴장하시며 열쇠만 꼭 반납해 주세요."]);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.state().bgms), 1, "배경음악");
    assert.strictEqual(await page.$$eval("#keys .key.pink, #keys .key.red", (e) => e.length), 0, "열쇠 무제한");
    await page.waitForFunction(() => !window.__deskTest.ann.state().busy, null, { timeout: 15000 });
    await page.click("[data-act=annGolden]");
    await page.waitForFunction(() => window.__said.length === 2, null, { timeout: 15000 });
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.state().bgms), 2);
    // 골든벨 자동 방송을 끄면 안 함
    const p2 = await open(browser);
    await p2.evaluate(() => { localStorage.clear(); localStorage.setItem("astanakiz-announce", JSON.stringify({ golden: false, auto: false, voiceSet: "tts" })); });
    await p2.reload();
    await p2.evaluate(() => window.__deskTest.setNow(1050));
    assert.ok(await p2.isVisible("#golden"));
    await p2.waitForTimeout(3000);
    assert.deepStrictEqual(await said(p2), []);
    assert.deepStrictEqual(page.errs.concat(p2.errs), []);
  } finally {
    await browser.close();
  }
});

test("운영 설정 → 안내 방송: 멘트 · 목소리 · 되풀이 · 끄기 (다시 켜도 그대로) · 시험 방송 · 사무실 PC 는 퇴장 안내 방송 못 함", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("astanakiz-announce", JSON.stringify({ auto: false, voiceSet: "tts" })); });
    await page.reload();
    await page.dblclick("#now");
    await page.click('[data-t="announce"]');
    assert.match(await page.textContent('[data-t="announce"]'), /안내 방송\s*켜짐 · 골든벨/);
    assert.match(await page.textContent("#setbody"), /이 PC 한국어 음성 2개/);
    assert.deepStrictEqual(await page.$$eval("#ann-voice option", (e) => e.map((x) => x.textContent)), ["Microsoft Heami - Korean (ko-KR)", "Google 한국의 (ko-KR)"], "한국어 목소리만");
    await page.selectOption("#ann-voice", "google-ko");
    await page.selectOption("#ann-rep", "2");
    await page.uncheck("#ann-chime");
    await page.fill("#ann-exit", "{열쇠} 손님 반납 시간입니다.");
    await page.waitForTimeout(800);
    await page.click("[data-act=annTest][data-k=exit]");
    await page.waitForFunction(() => window.__said.length === 2, null, { timeout: 10000 });
    assert.deepStrictEqual(await page.evaluate(() => window.__said.map((x) => [x.text, x.voice])), [["3번, 12번 손님 반납 시간입니다.", "Google 한국의"], ["3번, 12번 손님 반납 시간입니다.", "Google 한국의"]], "고친 멘트 · 고른 목소리 · 두 번");
    // 다시 켜도 그대로
    await page.reload();
    assert.deepStrictEqual(await page.evaluate(() => { const A = window.__deskTest.ann.ANN; return [A.repeat, A.chime, A.exitText]; }), [2, false, "{열쇠} 손님 반납 시간입니다."]);
    assert.strictEqual(await page.evaluate(() => localStorage.getItem("astanakiz-annvoice")), "google-ko");
    // 끄면 열쇠판 위 단추가 없어짐
    await page.dblclick("#now");
    await page.click('[data-t="announce"]');
    await page.uncheck("#ann-on");
    await page.click("#sheet [data-act=close] >> nth=0");
    assert.strictEqual(await page.isHidden("#ann-btn"), true);
    // 사무실 PC (미리 보기): 퇴장 안내 방송 · 골든벨 방송은 막힘 · 시험 방송은 됨
    await page.evaluate(() => { window.__deskTest.ann.ANN.on = true; window.__deskTest.sync.demo(true); });
    assert.strictEqual(await page.isHidden("#ann-btn"), true, "사무실 PC 에는 단추 없음");
    assert.deepStrictEqual(await page.evaluate(() => ["annExit", "annGolden", "annTest", "annStop"].map((a) => window.__deskTest.sync.gate(a))), [false, false, true, true]);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("자동 퇴장 안내 (사장님 11/07): 분홍이 되는 순간(1시간 50분) 한 번 · 5분 뒤(1시간 55분) 그 순간 분홍인 열쇠만 한 번 더 · 같은 때 열쇠는 한 멘트 · 빨강은 안 부름 · 다시 켜도 또 안 부름 · 수동 단추도", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("astanakiz-announce", JSON.stringify({ voiceSet: "tts" })); });
    await page.reload(); // 체험판 13:50 — 2 · 24 · 25 · 26번 반납 시각 13:50 (막 분홍)
    const idle = () => page.waitForFunction(() => !window.__deskTest.ann.state().busy, null, { timeout: 15000 });
    const heard = async (n) => { await page.waitForFunction((x) => window.__said.length >= x, n, { timeout: 15000 }); await idle(); return (await said(page))[n - 1]; };
    const list = (ks) => `퇴장 안내드립니다. ${ks.map((k) => `${k}번`).join(", ")} 고객님 이용 시간이 끝났습니다. 다음 손님 입장을 위해 열쇠 반납해 주세요.`;
    assert.strictEqual(await heard(1), list([2, 24, 25, 26]), "13:50 분홍이 되는 순간 — 네 열쇠 한 멘트");
    for (const m of [831, 832, 834]) { await page.evaluate((x) => window.__deskTest.setNow(x), m); await page.waitForTimeout(1300); }
    assert.strictEqual((await said(page)).length, 1, "13:51 ~ 13:54 는 조용");
    // 13:54 에 24번(조아인 24 · 25 중 하나) · 26번(한지안) 반납 → 13:55 에는 그 순간 분홍인 2 · 25번만 (사장님 11/07)
    await page.evaluate(() => { const T = window.__deskTest, of = (k) => T.holders().find((h) => h.keys.includes(k)).id; T.returnKeys(of(24), [24]); T.returnKeys(of(26), [26]); });
    await page.evaluate(() => window.__deskTest.setNow(835));
    assert.strictEqual(await heard(2), list([2, 25]), "13:55 (1시간 55분) — 그 순간 분홍인 열쇠만 (반납한 24 · 26번 빼고)");
    await page.evaluate(() => window.__deskTest.setNow(836)); await page.waitForTimeout(1300);
    assert.strictEqual((await said(page)).length, 2, "세 번째는 없음");
    await page.evaluate(() => window.__deskTest.setNow(860)); // 14:20 — 3 · 27 · 28번(네이버) · 29번(현장) 분홍 / 2 · 24 … 은 빨강
    assert.strictEqual(await heard(3), list([3, 27, 28, 29]), "14:20 — 빨강이 된 2 · 25번은 안 부름");
    await page.evaluate(() => window.__deskTest.setNow(865));
    assert.strictEqual(await heard(4), list([3, 27, 28, 29]));
    // 수동: 근무자가 언제든 — 그 순간 분홍 열쇠 모두
    await page.click("#ann-btn");
    assert.strictEqual(await heard(5), list([3, 27, 28, 29]));
    // 다시 켜도(같은 날) 이미 부른 것은 또 안 부름 — 체험판은 13:50 으로 돌아감
    await page.reload();
    await page.waitForTimeout(3500);
    assert.deepStrictEqual(await said(page), [], "다시 켜도 13:50 첫 방송을 또 하지 않음");
    // 자동을 끄면 안 함 · 사무실 PC(미리 보기)도 안 함
    await page.evaluate(() => { window.__deskTest.ann.ANN.auto = false; window.__deskTest.setNow(890); });
    await page.waitForTimeout(2500);
    assert.deepStrictEqual(await said(page), [], "자동을 끄면 14:50 에도 조용");
    await page.evaluate(() => { window.__deskTest.ann.ANN.auto = true; window.__deskTest.sync.demo(true); window.__deskTest.setNow(890); });
    await page.waitForTimeout(2500);
    assert.deepStrictEqual(await said(page), [], "사무실 PC 는 자동 방송 안 함");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

/* ───── 소리 파일 방송 (사장님 12/11 — "기계음이 아닌 파일을 저장해 두고 그때그때 불러와 송출" · 여성 · 남성 목소리) ─────
   퇴장 = 띵동 → 분홍 열쇠 번호들 → "다시 안내드립니다." → 번호들 → "퇴장 시간이 되었습니다. 다음 예약분 입장을 위해 퇴장과 열쇠 반납 바랍니다."
   골든벨 = 종소리(빵빠레 · 국악 차임) → 멘트 → 종소리
   목소리: 여성(nova · 기본) · 남성(cedar) — 사장님이 고른 견본 목소리
   소리는 시험 브라우저에서 '튼 파일 이름만 남기는 가짜 Audio' 로 (진짜 파일이 열리는지는 맨 아래 시험) */
async function openFiles(browser, setup) {
  const page = await open(browser);
  await page.addInitScript(() => {
    window.__audio = []; window.__audioFail = [];
    window.Audio = function (src) {
      const a = this; a.src = src || ""; a.volume = 1;
      a.play = () => {
        const rel = String(a.src).replace(/^.*manual\/sound\//, ""); // 데스크는 재생기 하나에 src 만 바꿔 틂
        window.__audio.push(rel);
        a.__t = setTimeout(() => (window.__audioFail.includes(rel) ? a.onerror && a.onerror() : a.onended && a.onended()), 30);
        return Promise.resolve();
      };
      a.pause = () => clearTimeout(a.__t);
    };
  });
  await page.evaluate((v) => { localStorage.clear(); localStorage.setItem("astanakiz-announce", JSON.stringify(v)); }, setup);
  await page.reload();
  return page;
}
const played = (p) => p.evaluate(() => window.__audio.slice());
const idleOf = (p) => p.waitForFunction(() => !window.__deskTest.ann.state().busy, null, { timeout: 20000 });
/** 퇴장 안내 한 번: 번호들 → 다시 안내 → 번호들 → 멘트 (띵동 빼고) */
const exitSeq = (ks, v = "woman") => { const n = ks.map((k) => `${v}/${k}.mp3`); return [...n, `${v}/again.mp3`, ...n, `${v}/exit.mp3`]; };
/** 아키 목소리 (사장님 12/11 · 기본): 앞 소리 → 첫 안내 → 번호들 → 다시 한 번 안내 → 번호들 → 마지막 안내 → 끝 차임 (띵동 없음) */
const akiSeqLen = (ks) => akiSeq(ks).length;
const akiSeq = (ks, times = 1) => ["aki/intro.mp3", "aki/start.mp3", ...Array.from({ length: times }, () => exitSeq(ks, "aki")).flat(), "aki/outro.mp3"];

test("아키 목소리 (사장님 12/11 · 기본): 퇴장 = 앞 소리 → 첫 안내 → 번호들 → 다시 한 번 안내 → 번호들 → 마지막 안내 → 끝 차임 (띵동 없이) · 알림음 끄면 말만 · 골든벨 = 종소리 → 아키 골든벨 멘트 → 종소리", async () => {
  const browser = await launch();
  try {
    const page = await openFiles(browser, { auto: false });
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.ANN.voiceSet), "aki", "기본 = 아키 목소리");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.ANN.chime), true, "알림음이 켜져 있어도");
    const pink = await page.$$eval("#keys .key.pink", (e) => e.map((x) => Number(x.dataset.k)).sort((a, b) => a - b));
    assert.ok(pink.length >= 2);
    assert.match(await page.getAttribute("#ann-btn", "title"), /^분홍 열쇠 .*번 — 누르면 앞 소리 → "아스타나 키즈 아키입니다\. 이용 시간이 종료된 열쇠 번호 안내드립니다\." → .*번 → "다시 한 번 안내드립니다\." → .*번 → "다음 이용객의 입장을 위해 퇴장해 주시고, 퇴장하실 때는 열쇠 반납하는 것을 잊지 마세요\." → 끝 차임$/);
    await page.click("#ann-btn");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), akiSeq(pink), "앞 소리 → 첫 안내 → 번호들 → 다시 한 번 → 번호들 → 마지막 안내 → 끝 차임");
    assert.deepStrictEqual(await said(page), [], "기계음은 안 씀");
    assert.match(await page.evaluate(() => window.__deskTest.ann.state().last.text), /^아스타나 키즈 아키입니다.*다시 한 번 안내드립니다.*열쇠 반납하는 것을 잊지 마세요\.$/);
    // 되풀이 두 번 → 앞 소리 · 첫 안내 · 끝 차임은 한 번, 그 사이 전부 두 번
    await page.evaluate(() => { window.__deskTest.ann.ANN.repeat = 2; window.__audio = []; });
    await page.click("#ann-btn");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), akiSeq(pink, 2));
    // 앞 소리 · 끝 차임 파일을 못 틀어도 말은 그대로 (기계음 없음)
    await page.evaluate(() => { window.__deskTest.ann.ANN.repeat = 1; window.__audio = []; window.__audioFail = ["aki/intro.mp3", "aki/outro.mp3"]; });
    await page.click("#ann-btn");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), akiSeq(pink));
    assert.deepStrictEqual(await said(page), [], "앞뒤 소리는 기계음으로 안 바꿈");
    // 알림음을 끄면 앞 소리 · 끝 차임 없이 말만
    await page.evaluate(() => { window.__deskTest.ann.ANN.chime = false; window.__audio = []; window.__audioFail = []; });
    await page.click("#ann-btn");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), akiSeq(pink).slice(1, -1));
    await page.evaluate(() => { window.__deskTest.ann.ANN.chime = true; });
    // 첫 안내 파일을 못 틀면 그 말만 기계음, 나머지는 파일
    await page.evaluate(() => { window.__deskTest.ann.ANN.repeat = 1; window.__audio = []; window.__audioFail = ["aki/start.mp3"]; });
    await page.click("#ann-btn");
    await idleOf(page);
    assert.deepStrictEqual(await said(page), ["아스타나 키즈 아키입니다. 이용 시간이 종료된 열쇠 번호 안내드립니다."]);
    assert.deepStrictEqual(await played(page), akiSeq(pink));
    // 골든벨 = 종소리 → 아키 골든벨 멘트 → 종소리
    await page.evaluate(() => { const A = window.__deskTest.ann.ANN; A.golden = true; window.__audio = []; window.__audioFail = []; });
    await page.evaluate(() => window.__deskTest.setNow(1050));
    assert.ok(await page.isVisible("#golden"));
    await page.waitForFunction(() => window.__audio.length === 3, null, { timeout: 15000 });
    await idleOf(page);
    assert.deepStrictEqual(await played(page), ["bell.mp3", "aki/golden.mp3", "bell.mp3"]);
    assert.match(await page.evaluate(() => window.__deskTest.ann.state().last.text), /^아스타나 키즈 아키입니다\. 현재 아스타나 키즈에 머무르고 계시는 모든 고객님들의 이용 시간 제한이 없어졌어요\..*감사합니다\.$/);
    // 운영 설정: 아키 · 여성 · 남성 · 기계음 · 안내 줄
    await page.click("[data-act=goldenOk]");
    await page.dblclick("#now");
    await page.click('[data-t="announce"]');
    assert.match(await page.textContent('[data-t="announce"]'), /안내 방송\s*켜짐 · 아키 목소리 · 골든벨/);
    assert.deepStrictEqual(await page.$$eval("#ann-set option", (e) => e.map((x) => x.value)), ["aki", "woman", "man", "tts"], "아키 · 여성 · 남성 · 예전 기계음");
    assert.match(await page.textContent("#ann-exit-line"), /^앞 소리\(6초\) → "아스타나 키즈 아키입니다\. 이용 시간이 종료된 열쇠 번호 안내드립니다\." → "3번" → "12번" \(분홍 열쇠 번호 차례로\) → "다시 한 번 안내드립니다\." → "3번" → "12번" → "다음 이용객의 .*잊지 마세요\." → 끝 차임$/);
    assert.match(await page.textContent("label:has(#ann-chime)"), /안내 앞뒤 알림 소리 \(앞 소리 6초 · 끝 차임\)/);
    await page.evaluate(() => { window.__audio = []; });
    await page.click('[data-act=annHear][data-f="intro"]');
    await page.waitForTimeout(200);
    await page.click('[data-act=annHear][data-f="outro"]');
    await page.waitForTimeout(200);
    assert.deepStrictEqual(await played(page), ["aki/intro.mp3", "aki/outro.mp3"], "앞 소리 듣기 · 끝 차임 듣기");
    // 알림음 칸을 끄면 안내 줄에서도 빠짐
    await page.uncheck("#ann-chime");
    await page.waitForFunction(() => /^"아스타나/.test(document.getElementById("ann-exit-line").textContent));
    assert.doesNotMatch(await page.textContent("#ann-exit-line"), /끝 차임/);
    await page.check("#ann-chime");
    await page.waitForFunction(() => /^앞 소리/.test(document.getElementById("ann-exit-line").textContent));
    assert.match(await page.textContent("#ann-golden-line"), /^종소리 → "아스타나 키즈 아키입니다\. 현재 아스타나 키즈에/);
    await page.evaluate(() => { window.__audio = []; });
    await page.click("[data-act=annTest][data-k=exit]");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), akiSeq([3, 12]), "시험 방송도 아키");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("다른 소리 줄이기 (사장님 12/14 — 유튜브 캐롤 등): 방송 전 페이드 아웃이 끝난 뒤 방송 · 끝나면 페이드 인 · 멈추면 되돌림 · 이어받으면 맨 끝에 한 번 · 끄면 안 함", async () => {
  const browser = await launch();
  try {
    const page = await openFiles(browser, { auto: false });
    // 앱 본체 대신: 줄이기는 0.3초 걸려 끝남 · 부른 때의 재생 수를 기록
    await page.evaluate(() => { window.__duck = []; window.__annDuck = (on) => { window.__duck.push([on ? "줄임" : "되돌림", window.__audio.length]); return new Promise((r) => setTimeout(() => r({ ok: true }), on ? 300 : 0)); }; });
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.ANN.duck), true, "기본 켜짐");
    const pink = await page.$$eval("#keys .key.pink", (e) => e.map((x) => Number(x.dataset.k)).sort((a, b) => a - b));
    await page.click("#ann-btn");
    await page.waitForTimeout(150);
    assert.deepStrictEqual(await played(page), [], "줄이는 동안은 방송 안 함");
    await idleOf(page);
    assert.deepStrictEqual(await page.evaluate(() => window.__duck), [["줄임", 0], ["되돌림", akiSeqLen(pink)]].map(([a, b]) => [a, b]), "앞 소리 전에 줄이고 · 끝 차임 뒤에 되돌림");
    // 방송 중 [방송 멈춤] → 되돌림
    await page.evaluate(() => { window.__duck = []; window.__audio = []; });
    await page.click("#ann-btn");
    await page.waitForFunction(() => window.__audio.length >= 2);
    await page.click("#ann-btn");
    await page.waitForFunction(() => window.__duck.length === 2);
    assert.deepStrictEqual((await page.evaluate(() => window.__duck)).map((x) => x[0]), ["줄임", "되돌림"]);
    // 퇴장 안내 중 골든벨이 이어받으면 사이에 키우지 않고 골든벨이 끝난 뒤 한 번만
    await page.evaluate(() => { window.__duck = []; window.__audio = []; window.__deskTest.ann.ANN.golden = true; });
    await page.click("#ann-btn");
    await page.waitForFunction(() => window.__audio.length >= 2);
    await page.evaluate(() => window.__deskTest.setNow(1050));
    await page.waitForFunction(() => window.__audio.includes("aki/golden.mp3"), null, { timeout: 15000 });
    await idleOf(page);
    const d = await page.evaluate(() => window.__duck);
    assert.deepStrictEqual(d.map((x) => x[0]), ["줄임", "되돌림"], "이어받아도 한 번씩");
    assert.strictEqual(d[1][1], await page.evaluate(() => window.__audio.length), "골든벨 끝 종소리까지 나간 뒤 되돌림");
    await page.click("[data-act=goldenOk]");
    // 설정: 칸 · 끄면 안 줄임 · 다시 켜도 그대로
    await page.dblclick("#now");
    await page.click('[data-t="announce"]');
    assert.match(await page.textContent("label:has(#ann-duck)"), /방송할 때 다른 소리\(유튜브 음악 등\) 줄이기/);
    assert.ok(await page.isChecked("#ann-duck"));
    await page.uncheck("#ann-duck");
    await page.evaluate(() => { window.__duck = []; window.__audio = []; });
    await page.click("[data-act=annTest][data-k=exit]");
    await idleOf(page);
    assert.ok((await played(page)).length > 0, "방송은 그대로");
    assert.deepStrictEqual(await page.evaluate(() => window.__duck), [], "끄면 안 줄임");
    await page.reload();
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.ANN.duck), false);
    assert.deepStrictEqual(page.errs, []);
    // 줄이기가 안 끝나도(본체가 답하지 않음) 4초 뒤 방송은 나감 · 기계음 방송도 줄임
    const p2 = await openFiles(browser, { auto: false, voiceSet: "tts" });
    await p2.evaluate(() => { window.__duck = []; window.__annDuck = (on) => { window.__duck.push(on ? "줄임" : "되돌림"); return on ? new Promise(() => {}) : Promise.resolve({ ok: true }); }; });
    await p2.click("#ann-btn");
    await p2.waitForFunction(() => window.__duck.includes("되돌림"), null, { timeout: 20000 });
    assert.deepStrictEqual(await p2.evaluate(() => window.__duck), ["줄임", "되돌림"]);
    assert.ok((await said(p2)).length > 0, "4초 기다린 뒤 방송");
    assert.deepStrictEqual(p2.errs, []);
  } finally {
    await browser.close();
  }
});

test("늦은 골든벨 (사장님 12/12): 19:30 부터 울리면 방송 안 함 · 무제한 · 알림창은 그대로 · [골든벨 방송 다시]는 됨 · 설정으로 바꿈", async () => {
  const browser = await launch();
  try {
    const page = await openFiles(browser, { auto: false });
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.ANN.goldenUntil), "19:30", "기본 19:30");
    assert.deepStrictEqual(await page.evaluate(() => [1169, 1170, 1230].map((m) => window.__deskTest.ann.timeOk(m))), [true, false, false], "19:29 방송 · 19:30 부터 안 함");
    // 19:30 에 조건이 맞아 울림 → 알림창 · 무제한은 그대로, 방송은 없음
    await page.evaluate(() => { window.__audio = []; window.__deskTest.setNow(1170); });
    assert.ok(await page.isVisible("#golden"), "알림창은 뜸");
    assert.strictEqual(await page.evaluate(() => window.__deskTest.golden().at), 1170, "무제한 시작");
    assert.match(await page.textContent("#golden-sub"), /19:30 이후라 골든벨 방송은 안 해요/);
    await page.waitForTimeout(800);
    assert.deepStrictEqual(await played(page), [], "종소리 · 멘트 없음");
    // 근무자가 [골든벨 방송 다시]를 누르면 그때는 방송
    await page.click("[data-act=annGolden]");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), ["bell.mp3", "aki/golden.mp3", "bell.mp3"]);
    await page.click("[data-act=goldenOk]");
    // 설정: 늦은 골든벨 칸 · 바꾸면 다시 켜도 그대로
    await page.dblclick("#now");
    await page.click('[data-t="announce"]');
    assert.deepStrictEqual(await page.$$eval("#ann-guntil option", (e) => e.map((x) => x.value)), ["19:00", "19:30", "20:00", "20:30", "none"]);
    await page.selectOption("#ann-guntil", "20:00");
    await page.waitForTimeout(300);
    await page.reload();
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.ANN.goldenUntil), "20:00");
    assert.deepStrictEqual(page.errs, []);
    // 20:00 으로 바꾼 PC 에서는 19:30 골든벨도 방송
    const p2 = await openFiles(browser, { auto: false, goldenUntil: "20:00" });
    await p2.evaluate(() => { window.__audio = []; window.__deskTest.setNow(1170); });
    assert.ok(await p2.isVisible("#golden"));
    assert.doesNotMatch(await p2.textContent("#golden-sub"), /방송은 안 해요/);
    await p2.waitForFunction(() => window.__audio.length === 3, null, { timeout: 15000 });
    await idleOf(p2);
    assert.deepStrictEqual(await played(p2), ["bell.mp3", "aki/golden.mp3", "bell.mp3"]);
    // '늘 방송'이면 늦게 울려도 방송 · 잘못 저장된 값은 기본 19:30
    assert.deepStrictEqual(await p2.evaluate(() => { const A = window.__deskTest.ann.ANN; A.goldenUntil = "none"; const r = window.__deskTest.ann.timeOk(1300); return r; }), true);
    const p3 = await openFiles(browser, { auto: false, goldenUntil: "25:00" });
    assert.strictEqual(await p3.evaluate(() => window.__deskTest.ann.ANN.goldenUntil), "19:30");
    assert.deepStrictEqual(p2.errs, []);
  } finally {
    await browser.close();
  }
});

test("아키 목소리 자동 퇴장 안내: 분홍이 되는 순간 그 번호들 · 5분 뒤 그 순간 분홍인 번호만", async () => {
  const browser = await launch();
  try {
    const page = await openFiles(browser, {});
    await page.waitForFunction(() => window.__audio.includes("aki/exit.mp3"), null, { timeout: 20000 });
    await idleOf(page);
    assert.deepStrictEqual(await played(page), akiSeq([2, 24, 25, 26]), "13:50 — 네 열쇠 한 방송");
    await page.evaluate(() => { const T = window.__deskTest, of = (k) => T.holders().find((h) => h.keys.includes(k)).id; T.returnKeys(of(24), [24]); T.returnKeys(of(26), [26]); window.__audio = []; });
    await page.evaluate(() => window.__deskTest.setNow(835));
    await page.waitForFunction(() => window.__audio.includes("aki/exit.mp3"), null, { timeout: 20000 });
    await idleOf(page); // 끝 차임까지
    assert.deepStrictEqual(await played(page), akiSeq([2, 25]), "13:55 — 반납한 24 · 26번 빼고");
    assert.deepStrictEqual(await said(page), []);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("소리 파일 (12/11): 퇴장 = 띵동 → 번호들 → 다시 안내드립니다 → 번호들 → 퇴장 멘트 · 되풀이 · 못 튼 번호만 기계음 · 멈춤 · 골든벨 = 종소리 → 멘트 → 종소리 · 여성 목소리", async () => {
  const browser = await launch();
  try {
    const page = await openFiles(browser, { auto: false, voiceSet: "woman" });
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.ANN.voiceSet), "woman", "여성 목소리 파일");
    const pink = await page.$$eval("#keys .key.pink", (e) => e.map((x) => Number(x.dataset.k)).sort((a, b) => a - b));
    assert.ok(pink.length >= 2);
    assert.match(await page.getAttribute("#ann-btn", "title"), /띵동 → .*번 → "다시 안내드립니다\." → .*번 → "퇴장 시간이 되었습니다\. 다음 예약분 입장을 위해 퇴장과 열쇠 반납 바랍니다\."/);
    await page.click("#ann-btn");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), ["chime.mp3", ...exitSeq(pink)], "띵동 → 번호들 → 다시 안내 → 번호들 → 퇴장 멘트");
    assert.deepStrictEqual(await said(page), [], "기계음은 안 씀");
    assert.match(await page.evaluate(() => window.__deskTest.ann.state().last.text), /다시 안내드립니다.*퇴장 시간이 되었습니다/);
    // 되풀이 두 번 · 알림음 끔 → 띵동 없이 두 번
    await page.evaluate(() => { const A = window.__deskTest.ann.ANN; A.repeat = 2; A.chime = false; window.__audio = []; });
    await page.click("#ann-btn");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), exitSeq(pink).concat(exitSeq(pink)));
    // 파일을 못 틀면 그 번호만 기계음 ("24번" — 두 번 부르니 두 번) · 나머지는 그대로 파일
    await page.evaluate((k) => { const A = window.__deskTest.ann.ANN; A.repeat = 1; window.__audio = []; window.__audioFail = [`woman/${k}.mp3`]; }, pink[1]);
    await page.click("#ann-btn");
    await idleOf(page);
    assert.deepStrictEqual(await said(page), [`${pink[1]}번`, `${pink[1]}번`], "못 튼 번호만 기계음");
    assert.deepStrictEqual(await played(page), exitSeq(pink), "멘트까지 이어서");
    // 방송 중 [방송 멈춤] → 뒤 조각은 안 틂
    await page.evaluate(() => { window.__audio = []; window.__audioFail = []; window.__deskTest.ann.ANN.repeat = 3; });
    await page.click("#ann-btn");
    await page.waitForFunction(() => window.__audio.length >= 1);
    await page.click("#ann-btn");
    assert.match(await page.textContent("#toast"), /방송을 멈췄어요/);
    await page.waitForTimeout(600);
    const n = (await played(page)).length;
    await page.waitForTimeout(600);
    assert.strictEqual((await played(page)).length, n, "멈춘 뒤 더 안 틂");
    assert.ok(n < exitSeq(pink).length * 3);
    // 골든벨: 17:30 열쇠 19개 · 남은 예약 2장 → 종소리 → 멘트 → 종소리 (배경음악 없음)
    await page.evaluate(() => { const A = window.__deskTest.ann.ANN; A.repeat = 1; A.golden = true; window.__audio = []; });
    await page.evaluate(() => window.__deskTest.setNow(1050));
    assert.ok(await page.isVisible("#golden"));
    await page.waitForFunction(() => window.__audio.length === 3, null, { timeout: 15000 });
    await idleOf(page);
    assert.deepStrictEqual(await played(page), ["bell.mp3", "woman/golden.mp3", "bell.mp3"]);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.state().bgms), 0, "배경음악 없음");
    // [골든벨 방송 다시] · 빵빠레로 바꾸면 빵빠레
    await page.evaluate(() => { window.__deskTest.ann.ANN.goldenSound = "fanfare"; window.__audio = []; });
    await page.click("[data-act=annGolden]");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), ["fanfare.mp3", "woman/golden.mp3", "fanfare.mp3"]);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("소리 파일 자동 퇴장 안내 (여성 목소리): 분홍이 되는 순간 그 번호들 · 5분 뒤 그 순간 분홍인 번호만 (한국어 기계음이 없어도 됨)", async () => {
  const browser = await launch();
  try {
    const page = await openFiles(browser, { voiceSet: "woman" });
    await page.waitForFunction(() => window.__audio.includes("woman/exit.mp3"), null, { timeout: 20000 });
    await idleOf(page);
    assert.deepStrictEqual(await played(page), ["chime.mp3", ...exitSeq([2, 24, 25, 26])], "13:50 — 네 열쇠 한 방송");
    await page.evaluate(() => { const T = window.__deskTest, of = (k) => T.holders().find((h) => h.keys.includes(k)).id; T.returnKeys(of(24), [24]); T.returnKeys(of(26), [26]); window.__audio = []; });
    await page.evaluate(() => window.__deskTest.setNow(835));
    await page.waitForFunction(() => window.__audio.includes("woman/exit.mp3"), null, { timeout: 20000 });
    assert.deepStrictEqual(await played(page), ["chime.mp3", ...exitSeq([2, 25])], "13:55 — 반납한 24 · 26번 빼고");
    assert.deepStrictEqual(await said(page), []);
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("운영 설정 → 안내 방송 (12/11): 여성 목소리 파일 · 띵동 · 골든벨 소리 듣기 · 정해진 멘트 · 골든벨 하는 날(모든 요일 · 평일만 · 휴일만) · 기계음을 고르면 예전 칸", async () => {
  const browser = await launch();
  try {
    const page = await openFiles(browser, { auto: false, voiceSet: "woman" });
    await page.dblclick("#now");
    await page.click('[data-t="announce"]');
    assert.match(await page.textContent('[data-t="announce"]'), /안내 방송\s*켜짐 · 여성 목소리 · 골든벨/);
    assert.deepStrictEqual(await page.$$eval("#ann-set option", (e) => e.map((x) => x.value)), ["aki", "woman", "man", "tts"], "아키 · 여성 · 남성 · 예전 기계음");
    assert.strictEqual(await page.$("#ann-voice"), null, "파일 목소리면 Windows 목소리 · 빠르기 칸 없음");
    assert.strictEqual(await page.$("#ann-exit"), null, "멘트는 정해진 파일");
    assert.match(await page.textContent("#ann-exit-line"), /띵동댕동 → "3번" → "12번" \(분홍 열쇠 번호 차례로\) → "다시 안내드립니다\." → "3번" → "12번" → "퇴장 시간이 되었습니다\. 다음 예약분 입장을 위해 퇴장과 열쇠 반납 바랍니다\."/);
    assert.match(await page.textContent("#ann-golden-line"), /^종소리 → "지금 시간부터 남아 계신 모든 분들의 이용 시간 제한이 없어집니다\. 자유로이 퇴장하시되 열쇠는 꼭 반납해 주세요\." → 종소리$/);
    // 소리 듣기
    await page.click('[data-act=annHear][data-f="chime"]');
    await page.selectOption("#ann-gsound", "gugak");
    await page.waitForTimeout(300);
    await page.click('[data-act=annHear][data-f="golden"]');
    await page.waitForTimeout(200);
    assert.deepStrictEqual(await played(page), ["chime.mp3", "gugak.mp3"]);
    assert.match(await page.textContent("#ann-golden-line"), /^국악 차임 → /);
    // 시험 방송 (3번, 12번) — 여성 · 남성으로 바꾸면 남성 파일
    await page.evaluate(() => { window.__audio = []; });
    await page.click("[data-act=annTest][data-k=exit]");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), ["chime.mp3", ...exitSeq([3, 12])]);
    await page.selectOption("#ann-set", "man");
    await page.waitForTimeout(300);
    assert.match(await page.textContent('[data-t="announce"]'), /켜짐 · 남성 목소리/);
    await page.evaluate(() => { window.__audio = []; });
    await page.click("[data-act=annTest][data-k=exit]");
    await idleOf(page);
    assert.deepStrictEqual(await played(page), ["chime.mp3", ...exitSeq([3, 12], "man")]);
    // 골든벨 하는 날
    const holi = await page.evaluate(() => /휴일/.test(window.__deskTest.liveSnap().dayKind));
    await page.selectOption("#ann-gdays", holi ? "weekday" : "holiday");
    await page.waitForTimeout(300);
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.dayOk(window.__deskTest.today())), false, "오늘은 고른 날이 아님");
    // 다시 켜도 그대로 (소리 · 날)
    await page.reload();
    assert.deepStrictEqual(await page.evaluate(() => { const A = window.__deskTest.ann.ANN; return [A.voiceSet, A.goldenSound, A.goldenDays]; }), ["man", "gugak", holi ? "weekday" : "holiday"]);
    // 예전에 저장한 어린이(체험판에 잠깐 있던 것)는 기본(아키)으로
    await page.evaluate(() => { const v = JSON.parse(localStorage.getItem("astanakiz-announce")); v.voiceSet = "kid"; localStorage.setItem("astanakiz-announce", JSON.stringify(v)); });
    await page.reload();
    assert.strictEqual(await page.evaluate(() => window.__deskTest.ann.ANN.voiceSet), "aki");
    // 고른 날이 아니면 17:30 조건이 돼도 골든벨 없음 · 모든 요일로 바꾸면 울림
    await page.evaluate(() => window.__deskTest.setNow(1050));
    await page.waitForTimeout(500);
    assert.strictEqual(await page.isVisible("#golden"), false, "고른 날이 아니라 골든벨 안 함");
    await page.evaluate(() => { window.__deskTest.ann.ANN.goldenDays = "all"; window.__deskTest.setNow(1051); });
    assert.ok(await page.isVisible("#golden"), "모든 요일이면 골든벨");
    await page.waitForFunction(() => window.__audio.includes("aki/golden.mp3"), null, { timeout: 15000 });
    // 기계음을 고르면 예전 칸 (Windows 목소리 · 빠르기 · 멘트 고치기 · 배경음악)
    await page.click("[data-act=goldenOk]");
    await page.dblclick("#now");
    await page.click('[data-t="announce"]');
    await page.selectOption("#ann-set", "tts");
    await page.waitForSelector("#ann-voice");
    assert.ok(await page.$("#ann-exit") && await page.$("#ann-gtext") && await page.$("#ann-bgm") && await page.$("#ann-rate"));
    assert.strictEqual(await page.$("#ann-gsound"), null);
    assert.ok(await page.$("#ann-gdays"), "골든벨 하는 날은 기계음에서도");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("골든벨 하는 날 규칙: 모든 요일 = 늘 · 평일만 = 토 · 일 · 공휴일 빼고 · 휴일만 = 토 · 일 · 공휴일", async () => {
  const browser = await launch();
  try {
    const page = await open(browser);
    const r = await page.evaluate(() => {
      const A = window.__deskTest.ann.ANN, out = {};
      for (const d of ["all", "weekday", "holiday"]) { A.goldenDays = d; out[d] = ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-25"].map((k) => window.__deskTest.ann.dayOk(k)); }
      return out;
    });
    assert.deepStrictEqual(r, { all: [true, true, true, true], weekday: [true, false, false, false], holiday: [false, true, true, true] }, "금 · 토 · 일 · 성탄절");
    assert.deepStrictEqual(page.errs, []);
  } finally {
    await browser.close();
  }
});

test("진짜 소리 파일: 아키 · 여성 · 남성 목소리 (번호 1 ~ 45 · 다시 안내 · 퇴장 · 골든벨 · 아키 첫 안내 · 앞 소리 · 끝 차임) + 띵동 · 종소리 · 빵빠레 · 국악 차임이 모두 열리고 길이가 알맞음", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(DESK);
    const r = await page.evaluate(async () => {
      const len = (rel) => new Promise((res) => { const a = new Audio("manual/sound/" + rel); a.preload = "metadata"; a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(-1); setTimeout(() => res(-2), 8000); });
      const out = {};
      for (const v of ["aki", "woman", "man"]) for (const n of [...Array.from({ length: 45 }, (_, i) => i + 1), "again", "exit", "golden", ...(v === "aki" ? ["start", "intro", "outro"] : [])]) out[`${v}/${n}`] = await len(`${v}/${n}.mp3`);
      for (const n of ["chime", "bell", "fanfare", "gugak"]) out[n] = await len(`${n}.mp3`);
      return out;
    });
    const bad = Object.entries(r).filter(([k, d]) => {
      const name = k.split("/").pop();
      const [lo, hi] = /^\d+$/.test(name) ? [0.3, 2.6] : name === "again" ? [0.6, 3] : name === "exit" ? [3, 9] : name === "golden" ? (k === "aki/golden" ? [15, 20] : [5, 14]) : [2, 7]; // 아키 골든벨은 긴 멘트 (17.8초)
      return !(d >= lo && d <= hi);
    });
    assert.strictEqual(Object.keys(r).length, 151);
    assert.deepStrictEqual(bad, [], "열리지 않거나 길이가 이상한 파일");
  } finally {
    await browser.close();
  }
});
