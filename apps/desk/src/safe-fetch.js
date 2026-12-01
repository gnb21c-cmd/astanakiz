"use strict";
/** 인터넷 요청 (12/01 — net.fetch 대신): 키즈 POS 에 'A JavaScript error occurred in the main process · RangeError: init["status"] must be in the range of 200 to 599'
    Electron 의 net.fetch 는 서버(또는 중간 장비)가 200~599 밖의 상태 번호를 주면 응답을 만들다 앱 본체 안쪽에서 오류를 내고,
    그 오류는 우리 try/catch 까지 오지 않아 오류 창이 뜸 → net.request 로 직접 받아 상태 번호를 우리가 읽음 (이상한 번호 = 받지 못함 · 다음 차례에 다시)
    돌려주는 것: { status, ok, headers.get(이름), text(), json() } · signal(AbortController) · onData(받은 바이트, 전체) */
function safeFetch(url, { method = "GET", headers = {}, body = null, signal = null, onData = null, net = null } = {}) {
  if (!net) ({ net } = require("electron")); // 시험은 가짜 net
  return new Promise((resolve, reject) => {
    let done = false, req = null;
    const fail = (e) => { if (done) return; done = true; try { if (req) req.abort(); } catch (x) { /* 이미 끝남 */ } reject(e); };
    const aborted = () => { const e = new Error("응답 없음"); e.name = "AbortError"; return e; };
    if (signal && signal.aborted) { fail(aborted()); return; }
    try {
      req = net.request({ url, method, redirect: "follow" });
      for (const [k, v] of Object.entries(headers || {})) req.setHeader(k, v);
    } catch (e) { fail(e); return; }
    if (signal) signal.addEventListener("abort", () => fail(aborted()), { once: true });
    req.on("response", (res) => {
      const status = Number(res.statusCode) || 0, hd = res.headers || {};
      const get = (k) => { const v = hd[String(k).toLowerCase()]; return Array.isArray(v) ? v[0] : v == null ? null : String(v); };
      const total = Number(get("content-length")) || 0, chunks = [];
      let got = 0;
      res.on("data", (c) => { chunks.push(Buffer.from(c)); got += c.length; if (onData) try { onData(got, total); } catch (x) { /* 표시만 */ } });
      res.on("end", () => {
        if (done) return;
        done = true;
        const buf = Buffer.concat(chunks);
        resolve({ status, ok: status >= 200 && status < 300, headers: { get }, text: async () => buf.toString("utf8"), json: async () => JSON.parse(buf.toString("utf8")) });
      });
      res.on("aborted", () => fail(new Error("응답이 중간에 끊김")));
      res.on("error", (e) => fail(e));
    });
    req.on("error", (e) => fail(e));
    try { if (body != null) req.write(body); req.end(); } catch (e) { fail(e); }
  });
}
module.exports = { safeFetch };
