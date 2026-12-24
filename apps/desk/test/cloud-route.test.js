/* 보고 클라우드 길 — 서버 먼저, 안 되면 Firebase (사장님 2026-12-24 서버 우선 단계 6 · src/cloud-route.js)
   보고 시스템 cloudRoute.ts 와 같은 규칙: 서버 5초 · 끊김 · 5xx → Firebase · 그 뒤 2분은 바로 Firebase · 404 · 403 은 서버 답 · 주소가 비면 Firebase 만 */
const test = require("node:test");
const assert = require("node:assert");
const C = require("../src/cloud-route");

const FB = "https://firestore.googleapis.com/v1/projects/astana-report/databases/(default)/documents";
const res = (status) => ({ status, ok: status >= 200 && status < 300 });
/** 가짜 요청: 서버 주소면 serverAns(), Firebase 면 200 · 간 곳을 적어 둠 */
function fake(serverAns) {
  const hits = [];
  const fetch = async (url, init) => {
    hits.push(url.startsWith(FB) ? "firebase" : url);
    if (url.startsWith(FB)) return res(200);
    return serverAns(url, init);
  };
  return { hits, fetch };
}

test("주소 · 서버 주소가 비면 지금처럼 Firebase 만", async () => {
  assert.strictEqual(C.serverBaseOf("https://gw.astana.co.kr/"), "https://gw.astana.co.kr/cloud/v1/projects/astana-report/databases/(default)/documents", "앞부분만 바꿈 (끝 / 는 뺌)");
  assert.strictEqual(C.serverBaseOf("  "), "");
  const k = fake(async () => { throw new Error("부르면 안 됨"); });
  const go = C.cloudRouter({ server: "", firebaseBase: FB, fetch: k.fetch });
  const r = await go("/boards/K/deskLive/now", { method: "PATCH" });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(k.hits, ["firebase"]);
  assert.strictEqual(go.way(), "firebase");
});

test("서버 먼저: 200 · 404 · 403 은 서버 답 그대로 (Firebase 안 감)", async () => {
  let ans = 200;
  const k = fake(async () => res(ans));
  const go = C.cloudRouter({ server: "https://gw.astana.co.kr", firebaseBase: FB, fetch: k.fetch });
  assert.strictEqual((await go("/boards/K/deskSync/pos")).status, 200);
  assert.deepStrictEqual(k.hits, ["https://gw.astana.co.kr/cloud/v1/projects/astana-report/databases/(default)/documents/boards/K/deskSync/pos"]);
  assert.strictEqual(go.way(), "server");
  ans = 404;
  assert.strictEqual((await go("/boards/K/deskSync/office")).status, 404, "아직 안 쓴 문서 = 서버 답");
  ans = 403;
  assert.strictEqual((await go("/boards/K/deskLive/now")).status, 403, "권한 = 서버 답");
  assert.ok(!k.hits.includes("firebase"));
});

test("서버가 503(서버 길 꺼짐) · 5xx · 끊김 · 이상한 번호면 Firebase → 2분은 바로 Firebase → 그 뒤 다시 서버", async () => {
  let t = 1000000, ans = () => res(503);
  const k = fake(async () => ans());
  const go = C.cloudRouter({ server: "https://gw.astana.co.kr", firebaseBase: FB, fetch: k.fetch, now: () => t });
  assert.strictEqual((await go("/boards/K/deskLive/now")).status, 200, "Firebase 답");
  assert.strictEqual(go.way(), "firebase");
  assert.strictEqual(k.hits.length, 2, "서버 한 번 → Firebase 한 번");
  t += 60000;
  await go("/boards/K/deskLive/now");
  assert.deepStrictEqual(k.hits.slice(2), ["firebase"], "2분 안에는 서버를 안 기다림");
  t += 61000;
  ans = () => res(200);
  await go("/boards/K/deskLive/now");
  assert.strictEqual(go.way(), "server", "2분 뒤 다시 서버");
  // 끊김
  ans = () => { throw new Error("ECONNRESET"); };
  t += 1;
  await go("/boards/K/deskStats/revisit");
  assert.strictEqual(go.way(), "firebase");
  // 이상한 번호 (safe-fetch 가 0 을 줌)
  t += 3 * 60000;
  ans = () => res(0);
  await go("/boards/K/deskStats/revisit");
  assert.strictEqual(go.way(), "firebase");
  t += 3 * 60000;
  ans = () => res(500);
  await go("/boards/K/deskStats/revisit");
  assert.strictEqual(go.way(), "firebase");
});

test("서버가 5초 넘게 답이 없으면 Firebase · 부른 쪽 시간(15초)이 다 되면 오류 그대로", async () => {
  const slow = (url, init) => new Promise((resolve, reject) => { init.signal.addEventListener("abort", () => { const e = new Error("응답 없음"); e.name = "AbortError"; reject(e); }); });
  const k = fake(slow);
  const go = C.cloudRouter({ server: "https://gw.astana.co.kr", firebaseBase: FB, fetch: k.fetch, timeoutMs: 50 });
  const t0 = Date.now();
  const outer = new AbortController();
  const r = await go("/boards/K/deskSync/pos", { signal: outer.signal });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(go.way(), "firebase");
  assert.ok(Date.now() - t0 < 2000, "서버를 정한 만큼만 기다림");
  // 부른 쪽이 먼저 멈춤 → Firebase 로 넘기지 않고 오류
  const k2 = fake(slow);
  const go2 = C.cloudRouter({ server: "https://gw.astana.co.kr", firebaseBase: FB, fetch: k2.fetch, timeoutMs: 5000 });
  const o2 = new AbortController();
  setTimeout(() => o2.abort(), 30);
  await assert.rejects(go2("/boards/K/deskSync/pos", { signal: o2.signal }), /응답 없음/);
  assert.ok(!k2.hits.includes("firebase"));
});
