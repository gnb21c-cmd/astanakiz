/* 네이버 재고 자동 오픈 (사장님 10/20) — 매일 오늘 + 30일 날짜를 회차마다 재고 10개로 (두 상품 같은 날짜)
   1.54 (사장님 10/20 21:1x): 큰 달력을 읽어 확인하지 않고 바로 진행 — 이미 넣은 날이어도 그대로 10개로
     상품 일정/가격 주소 → [재고수정] → 작은 달력 "2026. 10." ▶ 로 그 달 → 날짜(버튼 data-tst_date="2026-11-19") → 아래 "2026.11.19" 확인
     → [다음] → "11.19(목) 날짜의 모든 회차를 수정하나요?" 확인 → [모든 회차] → "변경할 재고 수를 입력해주세요." 칸을 누르고 키보드로 10
     → [저장](켜졌는지 보고) → 창이 닫히고 다른 경고 창이 없으면 끝 ("수정되었습니다" 알림)
   2.16 (사장님 11/3 — 11/30 까지 열리다 12월부터 안 열림): 날짜 칸이 "2026.12.1" · 확인 창이 "12.1(화)" (한 자리 날은 앞 0 없음)인데
     "2026.12.01" · "12.01" 과 글자로 견줘 12/1 에서 멈췄음 (11월까지는 19 ~ 30일이라 몰랐음) → 숫자로 견줌
     · 사람처럼 큰 달력 › 로 그 달을 먼저 → 회차가 다 뜰 때까지 기다림 → [재고수정] (작은 달력은 큰 달력에 보이는 달로 열리고 화살표가 없음)
     · 달 넘기기는 화살표 모양 버튼만 (화살표가 없을 때 날짜 칸을 누르지 않게)
   2.17 (사장님 11/4 — 2.16 설치 뒤에도 안 열림: "큰 달력을 2026-12로 못 넘김: 달 넘기는 버튼을 못 찾음"): 큰 달력 › 는 그림 + 숨은 글 "다음"인데
     2.16 의 '화살표 모양만' 거름이 재고수정 창 [다음] 버튼과 같은 글이라 빼 버렸음 (10월엔 큰 달력을 안 넘기고 작은 달력 ▶ 를 눌러 몰랐음)
     → 큰 달력은 '이전' · '다음' 숨은 글 화살표도 누름 (재고수정 창이 안 열려 있을 때만) · 작은 달력은 달 글자 바로 옆 칸의 화살표만 (창 [다음] 은 안 누름)
     · 큰 달력을 못 넘기면 멈추지 않고 예전처럼 작은 달력 ▶ 로 · 날마다 상품 화면을 새로 열어 시작 · 날짜 칸이 그 날 하루가 아니면(기간 등) 한 번 더 눌러 하루로
   지난 기록: 1.53 은 큰 달력을 먼저 읽어 0/0 인 날만 열었는데 달을 넘기자마자 읽어 10월 19일을 11월 19일로 알고 '이미 열려 있음' (현장 10/20 20:55)
             1.52 는 상품 사진을 찾다 가게 사진 링크를 눌러 스마트플레이스 → 리뷰 작성자 MY플레이스 새 창 (현장 10/20 20:24)
   안전: 주소로만 움직임(예약상품 목록 …/bizes/{업체}/biz-items · 상품 …/biz-items/{번호}/schedules — 번호는 처음에 목록에서 이름으로 찾아 이 PC 설정에만)
         · 네이버 예약관리 밖 링크 · 새 창 링크는 안 누름 · 날짜 칸 · 확인 창 글자가 그 날짜일 때만 다음으로 · [저장]은 칸에 10이 들어가 켜졌을 때만
   installNaverStockDriver = 네이버 페이지 안에서 실행 (window.__naverStock) · NaverStock = Node 쪽 (앱: 숨은 네이버 창 · 시험: 가짜 화면) */

function installNaverStockDriver() {
  if (window.__naverStock && window.__naverStock.v === 5) return true;
  const norm = (s) => String(s || "").replace(/\s+/g, "");
  const vis = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  // 버튼 글자 (button 의 value 는 글자가 아님 — 1.54 현장 10/20 21:47 [모든 회차]를 못 찾음 · 입력칸만 value)
  const textOf = (e) => norm(e.tagName === "INPUT" ? e.value : e.textContent);
  const clickables = (root = document) => $$("button, a, [role=button], [role=tab]", root).filter(vis);
  // 상품 번호 · 예약상품 목록 주소 모양 (Node 가 window.__naverStockPat 로 넣을 수 있음 — 시험의 가짜 화면은 다른 모양)
  const PAT = () => window.__naverStockPat || { list: "/bizes/\\d+/biz-items/?(?:[?#]|$)", id: "/biz-items/(\\d+)" };
  const onList = () => new RegExp(PAT().list).test(location.href);
  const idOf = (href) => { const m = String(href || "").match(new RegExp(PAT().id)); return m ? m[1] : ""; };
  /** 네이버 예약관리 안에서 움직이는 것만: 다른 곳(스마트플레이스 · MY플레이스 …)으로 가는 링크 · 새 창 링크는 안 누름 */
  const inside = (el) => {
    const a = el.closest("a[href], [target]");
    if (!a) return true;
    if (String(a.getAttribute("target") || "").toLowerCase() === "_blank") return false;
    const h = a.getAttribute("href");
    if (!h || /^(#|javascript:)/i.test(h)) return true;
    try { const u = new URL(h, location.href); return u.protocol === location.protocol && u.host === location.host; } catch (e) { return false; }
  };
  const press = (el) => {
    if (!inside(el)) return false;
    for (const type of ["mousedown", "mouseup", "click"]) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    return true;
  };
  const OUT = "네이버 예약관리 밖으로 가는 링크라 안 누름";
  const off = (b) => !!(b.disabled || b.getAttribute("aria-disabled") === "true" || /(^|[\s_-])(disabled|dimmed)/i.test(String(b.getAttribute("class") || "")));
  /** 글이 re 에 맞는 가장 깊은 요소 (글이 여러 칸으로 나뉘어 있어도) */
  const deep = (re, root = document) => $$("*", root).filter((e) => vis(e) && re.test(norm(e.textContent)) && ![...e.children].some((c) => re.test(norm(c.textContent))));
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

  // 재고수정 창 (세 단계) — 제목 글에서 위로 올라가 [취소] · [다음] · [모든 회차] · [저장] 을 품은 칸
  const POP = [["period", /회차정보를수정할기간을선택/], ["scope", /(날짜|기간)의모든회차를수정/], ["qty", /변경할재고수를입력/]];
  const POP_BTN = /^(취소|다음|모든회차|특정회차선택|저장)$/;
  function popup() {
    for (const [kind, re] of POP) {
      const t = deep(re)[0];
      if (!t) continue;
      // 창 = 제목을 품은 대화 창(.modal-content · [role=dialog]) → 없으면 제목에서 위로 올라가 창 버튼 글자를 품은 칸
      let root = t.closest(".modal-content, .modal-dialog, [role=dialog]");
      if (!root) {
        root = t.parentElement || t;
        for (let p = t.parentElement; p && p !== document.body; p = p.parentElement) {
          root = p;
          if (clickables(p).some((b) => POP_BTN.test(textOf(b))) || deep(POP_BTN, p).length) break;
        }
      }
      return { kind, root, title: norm(t.textContent) };
    }
    return null;
  }
  const ym = (txt) => { const m = norm(txt).match(/^(\d{4})\.(\d{1,2})\.?$/); return m ? `${m[1]}-${m[2].padStart(2, "0")}` : ""; };
  /** 달 넘기는 화살표 버튼 (‹ › ◀ ▶ · 글자 없는 그림 버튼 · '이전' · '다음' 숨은 글) — 날짜 숫자는 아님 · strict 면 창 버튼 글([다음] 등)도 아님 */
  const arrowish = (b, strict) => {
    const t = textOf(b), a = norm(`${b.getAttribute("aria-label") || ""}${b.getAttribute("title") || ""}`);
    if (/\d/.test(t) || t.length > 12) return false;
    if (strict && POP_BTN.test(t)) return false;
    return /^[‹›<>◀▶◁▷〈〉«»←→]*$/.test(t) || /이전|다음|prev|next/i.test(t + a);
  };

  /** 예약상품 목록의 그 상품 카드: 이름에서 위로 올라가며 상품 링크(…/biz-items/번호)가 한 가지뿐인 칸 → { id, href } · 링크가 없으면 { el: 이름 }
      (사진은 보지 않음 — 1.52 는 사진을 찾다 가게 사진 링크를 눌렀음) */
  function cardOf(name) {
    const ts = deep(new RegExp(`^${escRe(norm(name))}$`));
    if (ts.length !== 1) return null; // 없거나 같은 이름이 둘이면 안 누름
    for (let p = ts[0]; p && p !== document.body; p = p.parentElement) {
      const links = $$("a[href]", p).concat(p.matches("a[href]") ? [p] : []).filter((a) => idOf(a.href) && inside(a));
      const ids = [...new Set(links.map((a) => idOf(a.href)))];
      if (ids.length === 1) return { id: ids[0], href: links[0].href, el: ts[0] };
      if (ids.length > 1) break; // 다른 카드까지 올라옴
    }
    return { id: "", href: "", el: ts[0] };
  }

  window.__naverStock = {
    v: 4,
    /** name: 지금 보는 상품이 이 상품인지 · 이 상품 카드가 있는지 · 재고수정 창 단계 */
    read(name) {
      const pop = popup();
      const inPop = (e) => !!(pop && pop.root.contains(e));
      const has = (txt) => clickables().some((b) => !inPop(b) && textOf(b) === norm(txt));
      const want = name ? norm(name) : "";
      const named = want ? deep(new RegExp(`^${escRe(want)}$`)).length : 0;
      const tabOn = has("일정/가격");
      // 재고수정 창이 아닌 다른 창(저장 뒤 경고 등) — 글이 있는 보이는 대화 창
      const modal = pop ? "" : ($$("[role=dialog], .modal-dialog").filter((e) => vis(e) && norm(e.textContent)).map((e) => e.textContent.replace(/\s+/g, " ").trim())[0] || "").slice(0, 80);
      const bigLab = deep(/^\d{4}\.\d{1,2}\.?$/).filter((e) => !inPop(e))[0];
      const st = {
        needLogin: !!document.querySelector("input[type=password]") && !tabOn && !has("예약상품"),
        bigMonth: bigLab ? ym(bigLab.textContent) : "", // 큰 달력 달 "2026.11" → "2026-11"
        slots: deep(/^\d+\/\d+개$/).filter((e) => !inPop(e)).length, // 큰 달력의 재고 칸 수 (회차가 다 떴는지)
        url: location.href,
        itemsTab: has("예약상품"),
        onItem: !!(want && named && tabOn), // 이 상품 설정 화면
        onList: onList(),
        card: !!(want && named === 1 && !tabOn && onList()), // 예약상품 목록(주소로 확인)에 이 상품 이름
        itemId: idOf(location.href), // 상품 화면이면 그 상품 번호
        stockOn: has("재고수정"),
        pop: null,
        modal,
        toast: (deep(/(수정|저장|변경)되었습니다/)[0] || { textContent: "" }).textContent.trim(),
      };
      if (pop) {
        const p = { kind: pop.kind, title: pop.title };
        const btn = (txt) => clickables(pop.root).find((b) => textOf(b) === norm(txt));
        if (pop.kind === "period") {
          const lab = deep(/^\d{4}\.\d{1,2}\.?$/, pop.root)[0];
          p.month = lab ? ym(lab.textContent) : "";
          // 날짜 칸: "2026.12.1" (한 자리 날 · 달은 앞 0 이 없을 수도) — 사장님 11/3
          const f = $$("input", pop.root).filter(vis).map((i) => i.value).concat(deep(/^\d{4}\.\d{1,2}\.\d{1,2}/, pop.root).map((e) => e.textContent)).map(norm).find((x) => /^\d{4}\.\d{1,2}\.\d{1,2}/.test(x));
          p.field = f || "";
          const nx = btn("다음");
          p.next = !!(nx && !off(nx));
        }
        if (pop.kind === "qty") {
          const inp = $$("input", pop.root).filter((i) => vis(i) && !/^(hidden|checkbox|radio)$/.test(i.type))[0];
          p.qty = inp ? String(inp.value) : null;
          const sv = btn("저장");
          p.save = !!(sv && !off(sv));
        }
        st.pop = p;
      }
      return st;
    },
    /** 글자가 txt 인 버튼 누르기 (재고수정 창이 열려 있으면 그 안에서) — 버튼이 아니면 그 글자가 쓰인 칸을 누름 (네이버 '모든 회차'는 보통 버튼이 아닐 수 있음) */
    click(txt) {
      const pop = popup();
      const root = pop && POP_BTN.test(norm(txt)) ? pop.root : document;
      const want = norm(txt), notOther = (x) => !(pop && root === document && pop.root.contains(x));
      // 같은 글 버튼이 여럿이면 글이 화면에 보이는 것 먼저 → 그다음 큰 것 (작은 달력 ▶ · 큰 달력 › 는 그림 + 숨은 글 '다음' · 창 아래 [다음]은 글이 보이는 넓은 버튼 · 사장님 11/4)
      const area = (x) => { const r = x.getBoundingClientRect(); return r.width * r.height; };
      const shown = (x) => [x, ...x.querySelectorAll("*")].some((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getBoundingClientRect().width > 2);
      let b = clickables(root).filter((x) => textOf(x) === want && notOther(x)).sort((x, y) => shown(y) - shown(x) || area(y) - area(x))[0];
      if (!b) {
        const re = new RegExp(`^${escRe(want)}$`);
        const t = deep(re, root).find(notOther);
        if (t) b = t.closest("button, a, label, li, [role], [tabindex], [class]") || t;
        if (b && !re.test(norm(b.textContent))) b = t; // 위 칸이 다른 글도 품으면 글자 칸 그대로
      }
      if (!b) {
        // 창 안에 보이는 버튼 · 글 (날짜 숫자 · 요일은 빼고) — 다음에 맞추려고 알림 · 진단에 남김
        const words = clickables(root).concat(deep(/^.{2,14}$/, root)).map((e) => e.textContent.replace(/\s+/g, " ").trim()).filter((w) => w && w.length <= 14 && !/^\d{1,2}$/.test(w) && !/^[일월화수목금토]$/.test(w));
        const seen = root === document ? "" : ` (창 안: ${[...new Set(words)].slice(0, 10).join(" · ")})`;
        return { ok: false, why: `[${txt}] 버튼을 못 찾음${seen}` };
      }
      if (off(b)) return { ok: false, why: `[${txt}] 버튼이 꺼져 있음` };
      if (!press(b)) return { ok: false, why: `[${txt}]: ${OUT}` };
      return { ok: true };
    },
    /** 예약상품 목록에서 그 상품: 카드 링크가 있으면 번호만 알려 줌(Node 가 주소로 감) · 없으면 이름을 누름 — 목록 화면이 아니면 아무것도 안 누름 */
    openItem(name) {
      if (!onList()) return { ok: false, why: "예약상품 목록 화면이 아님" };
      const c = cardOf(name);
      if (!c) return { ok: false, why: `예약상품에서 '${name}' 상품을 못 찾음` };
      if (c.id) return { ok: true, id: c.id, href: c.href };
      c.el.scrollIntoView({ block: "center" });
      if (!press(c.el)) return { ok: false, why: `'${name}': ${OUT}` };
      return { ok: true, pressed: true };
    },
    /** 재고수정 창의 작은 달력 달 넘기기 */
    popNav(dir) {
      const pop = popup();
      const lab = pop && deep(/^\d{4}\.\d{1,2}\.?$/, pop.root)[0];
      if (!lab) return { ok: false, why: "작은 달력의 달을 못 찾음" };
      return navNear(lab, dir, 1); // 달 글자 바로 옆 칸만 '다음' 숨은 글 화살표 (창 [다음] 버튼은 안 누름)
    },
    /** 일정/가격 큰 달력 달 넘기기 ("‹ 2026.11 ›") — 사람처럼 그 달을 먼저 (사장님 11/3) */
    bigNav(dir) {
      if (popup()) return { ok: false, why: "재고수정 창이 열려 있음" };
      const lab = deep(/^\d{4}\.\d{1,2}\.?$/)[0];
      if (!lab) return { ok: false, why: "큰 달력의 달을 못 찾음" };
      return navNear(lab, dir, Infinity); // 재고수정 창이 없으니 '이전' · '다음' 숨은 글 화살표도
    },
    /** 재고수정 창의 작은 달력에서 그 날짜 누르기 — 실제 네이버 날짜 버튼에는 data-tst_date="2026-11-19" (10/20 화면 저장본) · 없으면 숫자로
        (앞뒤 달의 흐린 날짜는 빼고 · 같은 숫자가 둘이면 15일부터는 뒤의 것) */
    popPick(d, full) {
      const pop = popup();
      if (!pop || pop.kind !== "period") return { ok: false, why: "기간 선택 창이 아님" };
      const exact = full && $$(`[data-tst_date="${String(full).replace(/[^0-9-]/g, "")}"]`, pop.root).filter((e) => vis(e) && !off(e))[0];
      if (exact) return press(exact) ? { ok: true, exact: true } : { ok: false, why: `${d}일: ${OUT}` };
      const re = new RegExp(`^${Number(d)}$`);
      let els = clickables(pop.root).filter((b) => textOf(b) === String(Number(d)) && !off(b));
      if (!els.length) els = deep(re, pop.root).filter((e) => !off(e) && !(e.closest("[class]") && off(e.closest("[class]"))));
      if (!els.length) return { ok: false, why: `작은 달력에서 ${d}일을 못 찾음` };
      if (!press(Number(d) >= 15 ? els[els.length - 1] : els[0])) return { ok: false, why: `${d}일: ${OUT}` };
      return { ok: true };
    },
    /** 재고 수 칸에 커서를 두고 안의 글을 다 고름 — 글자는 Node 가 실제 키보드로 침
        (사장님 10/20: 칸에 흐린 0 · 커서를 놓고 수를 써야 [저장]이 켜짐 · 비우면 "필수 입력 값입니다.") */
    focusQty() {
      const pop = popup();
      const inp = pop && pop.kind === "qty" && $$("input", pop.root).filter((i) => vis(i) && !/^(hidden|checkbox|radio)$/.test(i.type))[0];
      if (!inp) return { ok: false, why: "재고 수 입력칸을 못 찾음" };
      inp.scrollIntoView({ block: "center" });
      press(inp);
      inp.focus();
      try { inp.select(); } catch (e) { /* 고를 수 없는 칸 */ }
      return { ok: document.activeElement === inp };
    },
    /** 재고 수 넣기 — 키보드를 못 쓸 때 (네이버 화면은 React → 값 넣는 함수로 넣고 input 알림) */
    setQty(n) {
      const pop = popup();
      const inp = pop && $$("input", pop.root).filter((i) => vis(i) && !/^(hidden|checkbox|radio)$/.test(i.type))[0];
      if (!inp) return { ok: false, why: "재고 수 입력칸을 못 찾음" };
      inp.focus();
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      set.call(inp, String(n));
      inp.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: String(n) }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true };
    },
    reload() { location.reload(); return { ok: true }; },
    go(url) { location.href = url; return { ok: true }; },
  };
  /** 달 글자 옆 화살표: 같은 줄에서 글자 앞(이전) · 뒤(다음) 화살표 버튼 (날짜 칸은 안 누름 — 화살표가 없으면 못 찾음으로)
      words = 달 글자에서 몇 칸 위까지 '다음' · '이전' 같은 창 버튼 글의 화살표도 볼지 (그보다 멀면 창 [다음] · [취소] 는 뺌) */
  function navNear(lab, dir, words = 1) {
    let level = 0;
    for (let p = lab.parentElement; p && p !== document.body; p = p.parentElement) {
      level++;
      const bs = clickables(p).filter((b) => arrowish(b, level > words));
      if (!bs.length) continue;
      const after = bs.filter((b) => lab.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      const before = bs.filter((b) => lab.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING);
      const b = dir > 0 ? after[0] : before[before.length - 1];
      if (!b) continue;
      if (off(b)) return { ok: false, why: "달 넘기는 버튼이 꺼져 있음" };
      if (!press(b)) return { ok: false, why: `달 넘기기: ${OUT}` };
      return { ok: true };
    }
    return { ok: false, why: "달 넘기는 버튼을 못 찾음" };
  }
  return true;
}
const NAVER_STOCK_SOURCE = installNaverStockDriver.toString();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOGIN = "네이버에 로그인해 주세요 (로그인할 때 '로그인 상태 유지'를 꼭 체크)";
const dayMs = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const shiftDay = (d, n) => new Date(dayMs(d) + n * 86400000).toISOString().slice(0, 10);
const DOW = ["일", "월", "화", "수", "목", "금", "토"];

/** 어느 날을 열지 (상품 하나) — 확인하지 않고 바로 진행 (사장님 10/20 · 이미 넣은 날도 10개로)
    - 오늘 + ahead 하루 · 이 PC 가 마지막으로 연 날(last)이 있으면 그 다음 날부터 이어서 (POS 를 꺼서 못 연 날)
    - 한 번에 max 일까지 (더 오래 비었으면 앞쪽은 missed — 사람이 확인) · 지난 날은 안 함 · 건너뛸 날(skip) 빼고 */
/** 그 이름의 상품이 네이버에 없을 때의 실패 글 (setDayAny 가 다음 이름으로 넘어가는 까닭) */
const STOCK_NOT_FOUND = /이 안 보임|상품을 못 찾음|설정 화면이 안 열림/;
/* 네이버에서 이름을 바꾼 상품 (사장님 12/01 — '평일 무제한 / 휴일 1시간 50분 입장권' → '주간 1시간 50분 입장권'): 새 이름 → 예전 이름들
   재고 자동 오픈은 상품을 이름 전체로 찾으므로 네이버에서 언제 바꿔도 끊기지 않게: 지난번에 연 이름 → 새 이름 → 예전 이름 차례로 (보이는 이름으로 엶) */
const STOCK_PRODUCTS = ["주간 1시간 50분 입장권", "야간자유 입장권"];
const STOCK_ALIASES = { "주간 1시간 50분 입장권": ["평일 무제한 / 휴일 1시간 50분 입장권"] };
/** 설정에 예전 이름으로 남아 있어도 새 이름으로 */
const stockCanon = (n) => Object.keys(STOCK_ALIASES).find((k) => STOCK_ALIASES[k].includes(n)) || n;
/** 찾아볼 이름 차례: 지난번에 연 이름(use { 새 이름: 연 이름 }) → 새 이름 → 예전 이름 */
const stockNames = (name, use = {}) => [...new Set([use[name], name, ...(STOCK_ALIASES[name] || [])].filter(Boolean))];
/** 이 PC 가 마지막으로 연 날 (opened { 이름: 날짜 }) — 예전 이름으로 연 날도 이어받음 */
const stockLastOpened = (name, opened = {}) => [name, ...(STOCK_ALIASES[name] || [])].map((n) => opened[n] || "").sort().pop() || "";
function stockDays({ today, ahead = 30, last = "", skip = [], max = 7 }) {
  const D = shiftDay(today, ahead);
  if (last && last >= D) return { target: D, plan: [], missed: [], skipped: [] };
  let from = last ? shiftDay(last, 1) : D;
  if (from <= today) from = shiftDay(today, 1);
  const all = [];
  for (let d = from; d <= D; d = shiftDay(d, 1)) all.push(d);
  const keep = all.slice(-max);
  return { target: D, plan: keep.filter((d) => !skip.includes(d)), missed: all.slice(0, all.length - keep.length), skipped: keep.filter((d) => skip.includes(d)) };
}

/** 하루 네 번 기회(사장님 10/20: 10:30 → 실패하면 12:00 → 16:00 → 20:20) 중 지금 써야 할 것: 지난 때 중 아직 안 써 본 것 (늦게 켜면 지난 것들을 한 번에 — 한 번만 함)
    → 이번에 써 본 것으로 남길 번호들 (없으면 []) · 그날 성공했으면 부르지 않음 */
function stockDue({ minutes, tried = [], times = [[10, 30], [12, 0], [16, 0], [20, 20]] }) {
  return times.map(([h, m], i) => (minutes >= h * 60 + m && !tried.includes(i) ? i : -1)).filter((i) => i >= 0);
}

class NaverStock {
  constructor(exec, opts = {}) {
    this.exec = exec;
    this.onStep = opts.onStep || (() => {});
    this.onSnap = opts.onSnap || null;
    this.urls = opts.urls || null; // { calendar, items, schedule: "…/biz-items/{id}/schedules" } — 이 PC 네이버 예약관리 시작 주소에서 (코드에 주소 없음)
    this.pat = opts.pat || null; // 시험: 가짜 화면의 목록 · 상품 번호 주소 모양
    this.ids = Object.assign({}, opts.ids || {}); // 상품 이름 → 번호 (목록에서 찾은 것 · 앱은 settings.stockItems 에 남김)
    this.onLearn = opts.onLearn || (() => {});
    this.type = opts.type || null; // 실제 키보드로 글자 치기 (앱: 네이버 창 insertText · 시험: page.keyboard.type)
    this.slow = opts.slow || 1; // 시험에서 기다림을 줄일 때
    this.retryMs = opts.retryMs == null ? 3000 : opts.retryMs; // 실패한 뒤 다시 하기 전 쉼 (12/22)
    this.navSeq = 0; // go() 가 지금 화면에 붙이는 표시 번호
  }
  call(expr) {
    const pat = this.pat ? `window.__naverStockPat = ${JSON.stringify(this.pat)}; ` : "";
    return this.exec(`(() => { ${pat}(${NAVER_STOCK_SOURCE})(); return ${expr}; })()`);
  }
  /** 주소로 이동하고 새 화면이 실제로 뜰 때까지 기다림 (10/27) — 이동은 바로 시작되지 않아서 그 사이 옛 화면이 답함 (설치한 앱의 executeJavaScript)
      → 옛 화면을 읽고 옛 화면에서 상품을 누르면, 늦게 끝난 이동이 그 누름을 지워 '설정 화면이 안 열림' (전체 시험을 함께 돌릴 때 가끔)
      지금 화면에 표시를 붙이고 이동 → 표시가 없는 화면이 답할 때까지 (15초까지 · 못 바뀌면 다음 단계가 알아서 실패를 알림) */
  async go(url) {
    const mark = `nav${++this.navSeq}`;
    await this.exec(`window.__stockNav = ${JSON.stringify(mark)}`).catch(() => null);
    const r = await this.act(`window.__naverStock.go(${JSON.stringify(url)})`);
    for (const t0 = Date.now(); Date.now() - t0 < 15000 * this.slow; ) {
      if ((await this.exec("window.__stockNav || ''").catch(() => mark)) !== mark) break;
      await sleep(100);
    }
    return r;
  }
  schedUrl(id) { return id && this.urls && this.urls.schedule ? this.urls.schedule.replace("{id}", encodeURIComponent(id)) : ""; }
  step(msg) { try { this.onStep(msg); } catch (e) { /* 무시 */ } }
  async read(name) {
    for (let i = 0; i < 40; i++) {
      try { return await this.call(`window.__naverStock.read(${JSON.stringify(name || "")})`); } catch (e) { await sleep(250); } // 페이지 이동 중
    }
    throw new Error("네이버 화면을 읽을 수 없음");
  }
  /** pred(state) 가 맞을 때까지 기다림 */
  async until(name, pred, ms, why) {
    const t0 = Date.now();
    let s = null;
    while (Date.now() - t0 < ms * this.slow) {
      try { s = await this.call(`window.__naverStock.read(${JSON.stringify(name || "")})`); if (pred(s)) return { ok: true, state: s }; } catch (e) { /* 이동 중 */ }
      await sleep(300);
    }
    return { ok: false, why, state: s };
  }
  async act(expr) {
    const r = await this.call(expr).catch((e) => ({ ok: true, nav: String(e.message || e) })); // 누르자마자 페이지가 바뀌면 답이 없을 수 있음
    return r || { ok: true };
  }
  async snapOnly(label) { if (this.onSnap) try { await this.onSnap(label); } catch (e) { /* 진단 저장 실패는 무시 */ } }
  async fail(label, why) {
    if (this.onSnap) try { await this.onSnap(label); } catch (e) { /* 진단 저장 실패는 무시 */ }
    return { ok: false, why };
  }
  /** 그 상품의 설정(일정/가격) 화면으로: 아는 번호면 주소로 바로 → 아니면 예약상품 목록(주소로)에서 이름으로 찾아 카드 링크 주소로 (링크가 없으면 이름을 누름) */
  async openProduct(product) {
    const known = this.schedUrl(this.ids[product]);
    if (known) {
      this.step(`네이버 상품 열기: ${product}`);
      await this.go(known);
      const r = await this.until(product, (x) => x.onItem || x.needLogin, 20000, "");
      if (r.ok && r.state.needLogin) return { ok: false, why: LOGIN };
      if (r.ok) return r;
      delete this.ids[product]; // 번호가 바뀌었으면 목록에서 다시 찾음
    }
    this.step("네이버 예약상품 열기");
    if (this.urls && this.urls.items) await this.go(this.urls.items);
    else {
      // 예약관리 주소를 모름 (처음 설치) → 예약현황의 [예약상품] 탭 (예약관리 안 링크만 누름)
      const s = await this.read(product);
      if (!s.onList) {
        if (!s.itemsTab && this.urls && this.urls.calendar) { await this.go(this.urls.calendar); await this.until(product, (x) => x.itemsTab || x.needLogin, 20000, ""); }
        const k = await this.act(`window.__naverStock.click("예약상품")`);
        if (!k.ok) return this.fail("stock-items", `네이버 [예약상품]을 못 찾음 — ${k.why}`);
      }
    }
    let r = await this.until(product, (x) => x.card || x.needLogin, 30000, `예약상품에서 '${product}'이 안 보임`);
    if (r.ok && r.state.needLogin) return { ok: false, why: LOGIN };
    if (!r.ok) return this.fail("stock-items", r.why);
    this.step(`네이버 상품 열기: ${product}`);
    const k = await this.act(`window.__naverStock.openItem(${JSON.stringify(product)})`);
    if (!k.ok) return this.fail("stock-item", k.why);
    if (k.id) await this.go(this.schedUrl(k.id) || k.href);
    r = await this.until(product, (x) => x.onItem, 30000, `'${product}' 설정 화면이 안 열림`);
    if (!r.ok) return this.fail("stock-item", r.why);
    const id = k.id || r.state.itemId;
    if (id && this.ids[product] !== id) { this.ids[product] = id; try { this.onLearn(product, id); } catch (e) { /* 남기기 실패는 다음에 다시 찾음 */ } }
    return r;
  }
  /** 그 상품 일정/가격 화면에서 [재고수정]이 보일 때까지 */
  async toStock(product, fresh) {
    let s = await this.read(product);
    if (s.needLogin) return { ok: false, why: LOGIN };
    if (!s.onItem || fresh) { // fresh: 날마다 상품 화면을 새로 열어 시작 (사장님 11/4)
      const r = await this.openProduct(product);
      if (!r.ok) return r;
      s = r.state;
    }
    if (!s.stockOn) {
      this.step("네이버 [일정/가격]");
      const r0 = await this.act(`window.__naverStock.click("일정/가격")`);
      if (!r0.ok) return this.fail("stock-tab", r0.why);
      const r = await this.until(product, (x) => x.stockOn, 60000, "[재고수정] 버튼이 안 나옴 (네이버가 너무 느림)");
      if (!r.ok) return this.fail("stock-tab", r.why);
      s = r.state;
    }
    return { ok: true, state: s };
  }
  /** 큰 달력을 그 달로 (사장님 11/3: 사람처럼 › 로 넘기고 → 날짜별 회차가 다 뜰 때까지 기다림) — 재고수정 작은 달력은 큰 달력에 보이는 달로 열림
      큰 달력 달 글자를 못 찾으면 그대로 (예전처럼 작은 달력에서) */
  async toMonth(product, month) {
    let s = await this.read(product);
    if (!s.bigMonth || s.bigMonth === month) return { ok: true, state: s };
    for (let i = 0; i < 4 && s.bigMonth !== month; i++) {
      const was = s.bigMonth;
      this.step(`네이버 큰 달력 ${was.replace("-", ".")} → ${month.replace("-", ".")}`);
      const k = await this.act(`window.__naverStock.bigNav(${was < month ? 1 : -1})`);
      // 큰 달력을 못 넘기면 멈추지 않고 예전처럼 작은 달력 ▶ 로 (진단 화면은 남김 · 날짜 · 확인 창 글로 다시 확인하니 잘못 저장하지 않음)
      if (!k.ok) { await this.snapOnly("stock-month"); this.step(`큰 달력을 못 넘김(${k.why}) — 작은 달력에서`); return { ok: true, state: s, soft: true }; }
      const r = await this.until(product, (x) => !!x.bigMonth && x.bigMonth !== was, 15000, `큰 달력이 ${was}에서 안 넘어감`);
      if (!r.ok) { await this.snapOnly("stock-month"); this.step(`${r.why} — 작은 달력에서`); return { ok: true, state: r.state || s, soft: true }; }
      s = r.state;
    }
    if (s.bigMonth !== month) { this.step(`큰 달력이 ${s.bigMonth} — 작은 달력에서`); return { ok: true, state: s, soft: true }; }
    // 날짜별 회차가 다시 뜰 때까지: 달 글자만 먼저 바뀔 수 있어 조금 기다린 뒤 · [재고수정]이 보이고 재고 칸 수가 두 번 이어 같을 때 (20초까지)
    await sleep(1200 * this.slow);
    let prev = -1;
    for (const t0 = Date.now(); Date.now() - t0 < 20000 * this.slow; ) {
      const x = await this.read(product);
      if (x.bigMonth === month && x.stockOn && x.slots > 0 && x.slots === prev) return { ok: true, state: x };
      prev = x.bigMonth === month && x.stockOn ? x.slots : -1;
      await sleep(500 * this.slow);
    }
    return this.fail("stock-month", `${month.replace("-", ".")} 회차가 안 보임 — 네이버에 그 달 회차를 등록했는지 확인 (등록 전이면 먼저 + 회차 · 등록했으면 네이버가 느린 것)`);
  }
  /** 이름을 바꾼 상품 (사장님 12/01 — '평일 무제한 / 휴일 1시간 50분 입장권' → '주간 1시간 50분 입장권'): names 를 차례로 —
      앞 이름이 네이버에 없으면(목록에 안 보임 · 못 찾음 · 그 이름 화면이 안 열림) 다음 이름으로 · 다른 까닭의 실패는 그대로 · 연 이름은 used
      모두 안 되면: 목록에는 있었는데 화면이 안 열린 이름의 까닭을 남김 (뒤 이름의 '안 보임'이 앞 이름의 진짜 까닭을 가리지 않게) */
  async setDayAny({ names, day, qty = 10, dry = false }) {
    let r = { ok: false, why: "상품 이름이 없음" }, slow = null;
    for (const product of names || []) {
      r = await this.setDay({ product, day, qty, dry });
      if (r.ok) return Object.assign(r, { used: product });
      if (!STOCK_NOT_FOUND.test(String(r.why || ""))) return r;
      if (!slow && /설정 화면이 안 열림/.test(String(r.why || ""))) slow = r;
    }
    return slow || r;
  }
  /** 실패하면 그 자리에서 한 번 더 (사장님 12/22 — 10:30 자동에 주간 1시간 50분만 실패 · [지금 한 번 열기]로는 바로 됨: 일시적인 문제 · 예전엔 12:00 까지 닫혀 있었음)
      상품 화면을 새로 열어 처음부터 (setDay 가 날마다 새로 엶) · 로그인이 풀린 것은 다시 해도 같아 안 함 → setDayAny 결과 + retried(첫 번째 실패 까닭) */
  async setDayTry(o) {
    const r = await this.setDayAny(o);
    if (r.ok || String(r.why || "") === LOGIN) return r;
    this.step(`실패 — 한 번 더: ${r.why}`);
    if (this.retryMs) await sleep(this.retryMs);
    return Object.assign(await this.setDayAny(o), { retried: r.why });
  }
  /** 그 날짜를 회차마다 재고 qty 개로 — 확인하지 않고 바로 진행 (이미 넣은 날도) → { ok, done | dry | why }
      dry = 바꾸지 않고 '모든 회차' 확인 창(그 날짜)까지 가 보고 [취소] */
  async setDay({ product, day, qty = 10, dry = false }) {
    const month = day.slice(0, 7), d = +day.slice(8), dot = day.replace(/-/g, ".");
    // 날짜 글을 숫자로 견줌: 날짜 칸 "2026.12.1" · 확인 창 "12.1(화)" — 앞 0 이 없음 (사장님 11/3: "2026.12.01" 글자로 견줘 12/1 부터 멈췄음)
    const [Y, M, D] = day.split("-").map(Number);
    // 날짜 칸의 날짜가 모두 그 날 (기간 "2026.12.1 ~ 2026.12.2" 이면 아님 — 사장님 11/4)
    const fieldIs = (f) => { const ms = [...String(f || "").matchAll(/(\d{4})\.(\d{1,2})\.(\d{1,2})/g)]; return ms.length > 0 && ms.every((m) => +m[1] === Y && +m[2] === M && +m[3] === D); };
    const titleIs = (t) => { const m = String(t || "").match(/(\d{1,2})\.(\d{1,2})\(/); return !!m && +m[1] === M && +m[2] === D && /날짜의모든회차/.test(t); };
    let r = await this.toStock(product, true); // 날마다 상품 화면을 새로 열어 시작 (사장님 11/4: 같은 화면에서 이어서 둘째 날을 열다 멈췄음)
    if (!r.ok) return r;
    r = await this.toMonth(product, month); // 큰 달력을 그 달로 (사장님 11/3)
    if (!r.ok) return r;
    const base = r.state.modal; // 원래 떠 있던 창(공지 등)은 저장 뒤 경고로 안 봄
    this.step(`네이버 [재고수정] ${product} ${day}${dry ? " (확인만)" : ` → ${qty}개`}`);
    let k = await this.act(`window.__naverStock.click("재고수정")`);
    if (!k.ok) return this.fail("stock-edit", k.why);
    r = await this.until(product, (x) => x.pop && x.pop.kind === "period" && !!x.pop.month, 15000, "기간 선택 창이 안 열림");
    if (!r.ok) return this.fail("stock-edit", r.why);
    // 작은 달력: 이번 달로 열림 → ▶ 로 그 달까지 (보통 한 번)
    let s = r.state;
    for (let i = 0; i < 4 && s.pop.month !== month; i++) {
      const was = s.pop.month;
      k = await this.act(`window.__naverStock.popNav(${s.pop.month < month ? 1 : -1})`);
      if (!k.ok) return this.cancel(product, "stock-period", k.why);
      r = await this.until(product, (x) => x.pop && x.pop.kind === "period" && x.pop.month !== was, 5000, "작은 달력이 안 넘어감");
      if (!r.ok) return this.cancel(product, "stock-period", r.why);
      s = r.state;
    }
    if (s.pop.month !== month) return this.cancel(product, "stock-period", `작은 달력을 ${month}로 못 넘김`);
    k = await this.act(`window.__naverStock.popPick(${d}, ${JSON.stringify(day)})`);
    if (!k.ok) return this.cancel(product, "stock-period", k.why);
    r = await this.until(product, (x) => x.pop && x.pop.kind === "period" && fieldIs(x.pop.field) && x.pop.next, 5000, `날짜 칸이 ${dot} 가 아님`);
    if (!r.ok && r.state && r.state.pop && r.state.pop.kind === "period") {
      // 날짜 칸이 그 날 하루가 아님 (앞서 고른 날과 이어져 기간이 됨 등) → 그 날짜를 한 번 더 눌러 하루로 (사장님 11/4)
      this.step(`날짜 칸이 ${r.state.pop.field || "빈칸"} — ${d}일을 한 번 더 누름`);
      k = await this.act(`window.__naverStock.popPick(${d}, ${JSON.stringify(day)})`);
      if (!k.ok) return this.cancel(product, "stock-period", k.why);
      r = await this.until(product, (x) => x.pop && x.pop.kind === "period" && fieldIs(x.pop.field) && x.pop.next, 5000, `날짜 칸이 ${dot} 가 아님`);
    }
    if (!r.ok) return this.cancel(product, "stock-period", `${r.why} (${(r.state && r.state.pop && r.state.pop.field) || "빈칸"})`);
    k = await this.act(`window.__naverStock.click("다음")`);
    if (!k.ok) return this.cancel(product, "stock-period", k.why);
    r = await this.until(product, (x) => x.pop && x.pop.kind === "scope", 10000, "'모든 회차' 창이 안 나옴");
    if (!r.ok) return this.cancel(product, "stock-scope", r.why);
    if (!titleIs(r.state.pop.title)) return this.cancel(product, "stock-scope", `확인 창 날짜가 다름: ${r.state.pop.title}`);
    if (dry) { await this.cancel(product, null, ""); return { ok: true, dry: true }; }
    k = await this.act(`window.__naverStock.click("모든 회차")`);
    if (!k.ok) return this.cancel(product, "stock-scope", k.why);
    r = await this.until(product, (x) => x.pop && x.pop.kind === "qty", 10000, "재고 수 입력 창이 안 나옴");
    if (!r.ok) return this.cancel(product, "stock-qty", r.why);
    // 사람처럼: 칸을 누르고 키보드로 10 → [저장]이 켜졌는지 · 안 되면 값 넣는 함수로 한 번 더
    const okQty = (x) => x.pop && x.pop.kind === "qty" && x.pop.qty === String(qty) && x.pop.save;
    r = { ok: false };
    if (this.type) {
      const f = await this.act("window.__naverStock.focusQty()");
      if (f.ok) { await this.type(String(Number(qty))); r = await this.until(product, okQty, 4000, ""); }
    }
    if (!r.ok) {
      k = await this.act(`window.__naverStock.setQty(${Number(qty)})`);
      if (!k.ok) return this.cancel(product, "stock-qty", k.why);
      r = await this.until(product, okQty, 5000, `재고 칸에 ${qty}이 안 들어감 ([저장]이 안 켜짐)`);
    }
    if (!r.ok) return this.cancel(product, "stock-qty", r.why);
    k = await this.act(`window.__naverStock.click("저장")`);
    if (!k.ok) return this.cancel(product, "stock-qty", k.why);
    r = await this.until(product, (x) => !x.pop, 15000, "저장 뒤 창이 안 닫힘");
    if (!r.ok) return this.fail("stock-save", r.why);
    // 저장 뒤 경고 창(네이버가 거절)이 뜨면 실패 · "수정되었습니다" 알림은 보이면 남김
    const t = await this.until(product, (x) => !!x.toast || (!!x.modal && x.modal !== base), 3000, "");
    if (t.ok && !t.state.toast && t.state.modal && t.state.modal !== base) return this.fail("stock-save", `저장 뒤 네이버 알림: ${t.state.modal}`);
    return { ok: true, done: true, toast: !!(t.ok && t.state.toast) };
  }
  /** 끝나면 예약현황으로 (주소를 알면 주소로 · 아니면 [예약현황] 탭) — 데스크 불러오기 · 이용완료는 예약현황에서 */
  async back() {
    const r = this.urls && this.urls.calendar ? await this.act(`window.__naverStock.go(${JSON.stringify(this.urls.calendar)})`) : await this.act(`window.__naverStock.click("예약현황")`);
    await sleep(1500);
    return r;
  }
  /** 창을 닫고 실패로 (취소 버튼이 없는 창이면 페이지를 다시 불러옴 — 저장 전이라 바뀐 것 없음) · label 이 없으면 닫기만
      진단 화면은 닫기 전에 (1.54: 닫은 뒤에 남겨 문제 창이 안 보였음) */
  async cancel(product, label, why) {
    if (label && this.onSnap) try { await this.onSnap(label); } catch (e) { /* 진단 저장 실패는 무시 */ }
    const c = await this.act(`window.__naverStock.click("취소")`);
    if (!c.ok) await this.act("window.__naverStock.reload()");
    if (!label) { await this.until(product, (x) => !x.pop, 5000, ""); return { ok: true }; }
    return { ok: false, why };
  }
}

module.exports = { STOCK_LOGIN: LOGIN, NaverStock, NAVER_STOCK_SOURCE, installNaverStockDriver, stockDays, stockDue, shiftDay, DOW, STOCK_PRODUCTS, STOCK_ALIASES, STOCK_NOT_FOUND, stockCanon, stockNames, stockLastOpened };
