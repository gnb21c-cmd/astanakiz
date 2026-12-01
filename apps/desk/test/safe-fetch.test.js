/* 인터넷 요청 (12/01 — 키즈 POS 'A JavaScript error occurred in the main process · RangeError: init["status"] must be in the range of 200 to 599')
   Electron 의 net.fetch 는 200~599 밖 상태 번호에 본체 안쪽에서 잡히지 않는 오류를 냄 → safe-fetch.js 는 net.request 로 직접 받아 상태 번호를 읽음
   여기서는 가짜 net 으로 동작만 (실제 Electron 비교는 빌드 때 앱 점검 smoke-fetch: 옛 방식 = 그 오류 2번 · 새 방식 = 0번) */
const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("events");
const { safeFetch } = require("../src/safe-fetch");

/** 가짜 net.request: plan = { status, headers, chunks, error, hang } */
function fakeNet(plan, seen = {}) {
  return {
    request(opts) {
      const req = new EventEmitter();
      seen.opts = opts; seen.headers = {}; seen.body = ""; seen.aborted = false;
      req.setHeader = (k, v) => { seen.headers[k] = v; };
      req.write = (b) => { seen.body += b; };
      req.abort = () => { seen.aborted = true; };
      req.end = () => setImmediate(() => {
        if (plan.error) { req.emit("error", new Error(plan.error)); return; }
        if (plan.hang) return;
        const res = new EventEmitter();
        res.statusCode = plan.status; res.headers = plan.headers || {};
        req.emit("response", res);
        for (const c of plan.chunks || []) res.emit("data", Buffer.from(c));
        res.emit("end");
      });
      return req;
    },
  };
}

test("safeFetch: 200~599 밖 번호(600 · 0)도 오류 없이 '받지 못함'(ok false) · 보통 응답 · 머리 · 글 · json · 보낸 내용", async () => {
  for (const status of [600, 999, 0, 103]) {
    const r = await safeFetch("https://x/a", { net: fakeNet({ status, chunks: ["{}"] }) });
    assert.strictEqual(r.ok, false, `상태 ${status}`);
    assert.strictEqual(r.status, status);
  }
  const seen = {};
  const r = await safeFetch("https://x/b", { method: "PATCH", headers: { "content-type": "application/json; charset=utf-8" }, body: '{"a":"한글"}', net: fakeNet({ status: 200, headers: { "content-length": ["12"], "x-a": "1" }, chunks: ['{"ok":', "true}"] }, seen) });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(await r.json(), { ok: true });
  assert.strictEqual(await r.text(), '{"ok":true}');
  assert.strictEqual(r.headers.get("Content-Length"), "12", "머리 이름은 대소문자 상관없이 · 여럿이면 첫째");
  assert.strictEqual(r.headers.get("x-b"), null);
  assert.deepStrictEqual([seen.opts.method, seen.opts.redirect, seen.headers["content-type"], seen.body], ["PATCH", "follow", "application/json; charset=utf-8", '{"a":"한글"}']);
  const r404 = await safeFetch("https://x/c", { net: fakeNet({ status: 404 }) });
  assert.deepStrictEqual([r404.ok, r404.status], [false, 404]);
});

test("safeFetch: 받는 만큼 onData · 연결 오류는 거절 · 시간이 다 되면(AbortController) AbortError 로 끝나고 요청을 끊음", async () => {
  const prog = [];
  await safeFetch("https://x/d", { onData: (got, total) => prog.push([got, total]), net: fakeNet({ status: 200, headers: { "content-length": "6" }, chunks: ["abc", "def"] }) });
  assert.deepStrictEqual(prog, [[3, 6], [6, 6]]);
  await assert.rejects(safeFetch("https://x/e", { net: fakeNet({ error: "net::ERR_NAME_NOT_RESOLVED" }) }), /ERR_NAME_NOT_RESOLVED/);
  const seen = {}, ac = new AbortController();
  const p = safeFetch("https://x/f", { signal: ac.signal, net: fakeNet({ hang: true }, seen) });
  setTimeout(() => ac.abort(), 20);
  await assert.rejects(p, (e) => e.name === "AbortError");
  assert.strictEqual(seen.aborted, true, "요청을 끊음");
  const ac2 = new AbortController(); ac2.abort();
  await assert.rejects(safeFetch("https://x/g", { signal: ac2.signal, net: fakeNet({ status: 200 }) }), (e) => e.name === "AbortError", "이미 끊긴 신호면 바로");
});
