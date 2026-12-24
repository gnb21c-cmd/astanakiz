"use strict";
/* 보고 클라우드 길 — 서버 먼저, 안 되면 Firebase (사장님 2026-12-24 '서버 우선 · Firebase 비상' 단계 6 — 그룹웨어 docs/SERVER_FIRST.md 7장 · 데스크 docs/SERVER_SEND.md)
   - 사무실 서버(그룹웨어)가 Firestore REST v1 과 같은 모양의 길을 엶:
     https://gw.astana.co.kr/cloud/v1/projects/astana-report/databases/(default)/documents/boards/{보고 열쇠}/…
     = 지금 주소(https://firestore.googleapis.com/v1/…)의 앞부분만 바꾼 것 · 같은 몸통 · 같은 답 · 같은 보안 규칙
   - 보고 시스템 packages/core/src/cloudRoute.ts 와 같은 규칙:
     서버를 5초 기다림 · 끊김 · 5초 넘음 · 5xx(503 = 서버 길 꺼짐 포함)이면 Firebase 로 · 그 뒤 2분은 바로 Firebase ·
     404 · 403 같은 서버 답은 그대로 믿음 · **서버 주소가 비어 있으면 지금과 똑같이 Firebase 만**
   - 두 PC 우편함(deskSync)은 한 PC 만 서버로 가면 서로 늦게 볼 수 있음 → 서버 주소는 코드에 두고 새 판으로 두 PC 를 함께 바꿈 (main.js CLOUD_SERVER)
   이 파일은 Electron 없이 시험할 수 있게 요청 함수(fetch)를 밖에서 받음 */

const DOCS = "/v1/projects/astana-report/databases/(default)/documents";
const SERVER_TIMEOUT_MS = 5000;
const SERVER_DOWN_MS = 2 * 60 * 1000;

/** 서버 주소 → 서버의 문서 길 앞부분 ("" = 서버 안 씀) */
function serverBaseOf(server) {
  const s = String(server || "").trim().replace(/\/+$/, "");
  return s ? `${s}/cloud${DOCS}` : "";
}

/** o = { server, firebaseBase, fetch(url, init), now?, timeoutMs?, downMs? } → go(문서 길 "/boards/…", init) · go.way() = 마지막에 간 곳 "server" | "firebase" */
function cloudRouter(o) {
  const sbase = serverBaseOf(o.server), fbase = String(o.firebaseBase || ""), f = o.fetch;
  const now = o.now || (() => Date.now());
  let downUntil = 0, last = "firebase";
  async function go(rel, init) {
    init = init || {};
    if (sbase && now() >= downUntil) {
      const outer = init.signal || null, ac = new AbortController();
      const onAbort = () => ac.abort();
      if (outer) { if (outer.aborted) ac.abort(); else outer.addEventListener("abort", onAbort, { once: true }); }
      const timer = setTimeout(() => ac.abort(), o.timeoutMs == null ? SERVER_TIMEOUT_MS : o.timeoutMs);
      try {
        const r = await f(sbase + rel, Object.assign({}, init, { signal: ac.signal }));
        if (r && r.status >= 200 && r.status < 500) { last = "server"; return r; } // 404 · 403 도 서버 답을 믿음
      } catch (e) {
        if (outer && outer.aborted) throw e; // 부른 쪽 시간이 다 됨 → Firebase 도 못 감
      } finally {
        clearTimeout(timer);
        if (outer) outer.removeEventListener("abort", onAbort);
      }
      downUntil = now() + (o.downMs == null ? SERVER_DOWN_MS : o.downMs); // 2분은 바로 Firebase (매번 5초씩 기다리지 않게)
    }
    last = "firebase";
    return f(fbase + rel, init);
  }
  return Object.assign(go, { way: () => last, serverBase: () => sbase });
}

module.exports = { cloudRouter, serverBaseOf, DOCS, SERVER_TIMEOUT_MS, SERVER_DOWN_MS };
