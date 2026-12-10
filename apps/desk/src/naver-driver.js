/* 네이버 예약관리(스마트플레이스 파트너센터)를 읽고 조작하는 코드 (네이버 페이지 안에서 실행됨)
   실제 화면(2026-10-05 저장본) 기준:
   - 예약 목록 booking-list-view: 날짜 "이전 26. 10. 5.월 다음"
       줄마다 a[class*=contents-user](상태·예약자·전화번호·예약번호) + a[class*=contents-booking](이용일시·상품·수량·결제상태), data-tst_click_link = 예약번호
   - 예약현황 booking-calendar-view: 날짜 "이전 2026. 10. 5. 월 다음"
       머리(Calendar__inner-header) = 상품 이름, 줄(Calendar__week-cell-daily-row) = 시간, 칸 = "오전"+"10:00" + 버튼(title 예약가능/잔여예약/확정/이용완료, span.number)
       확정·이용완료 버튼 → 오른쪽 "예약정보": 탭(BookingListTab) 확정 n / 완료 n, 카드(List__contents-box): 이름 밑 "완료 11, 취소 2", Summary__item-title/dsc 쌍
   - 클래스 이름 뒤의 해시(__VGAjs 등)는 네이버가 바꿀 수 있어 [class*="앞부분"] 으로 찾는다
   - 칸이 좁으면 시각에 오전·오후가 빠짐 → 영업시간(10:00~19:30)으로 봄: 1:00 = 13:00 (다른 세션의 실제 수집에서 확인)
   - 오른쪽 예약정보 목록은 스크롤되는 칸이고 내려야 카드가 더 나옴 → scrollCards 로 끝까지
   - 칸을 누르면 표가 새로 그려짐 → 다른 칸을 누르기 전에 열린 목록을 닫음(closePanel)
   - 예약이 1건인 칸의 [확정]을 누르면 목록(탭 · 카드) 대신 오른쪽에 '예약 상세정보'가 바로 뜸 (현장 화면 10/6)
       상태 동그라미(확정) · 이름 · 처음 온 손님은 '완료 n' 대신 '신규예약' · 예약자/전화번호/예약번호/상품/이용일시/수량 · [예약취소] [이용완료] · 오른쪽 위 X
       → 상세정보도 카드 한 장으로 읽고, 칸의 이름표는 글자로 찾음
   - 판매 수량 바꾸기 (현장 화면 10/6): 칸의 하늘색 [예약가능 n](예약이 있으면 [잔여예약 n]) → 오른쪽 '예약정보 · 예약가능 n · 예약가능 설정'
       상품 · 적용날짜 · 적용회차(오전 10:00) · 수량(입력칸 '회차당 수량', 지금 수량이 들어 있음) · 예약현황 0 / 10 · [변경취소] [설정변경]
   - 대리예약 (현장 화면 10/8): 예약자 옆 '대리예약' 스티커 + '방문자' 줄에 "박소희(010-2785-4295)"
   - 입금대기 (현장 화면 10/8): 결제를 안 한 예약은 [이용완료] 없이 [예약취소]만 길게 있음 → 자동 취소 대상(데스크가 정함)
   - 결제한 예약 취소 (현장 화면 10/26, BC 쓰리아웃 전액 취소): 카드의 [예약취소] → 오른쪽이 '예약 취소' 화면 → 환불기준 '선택항목 전체 적용'의
       ○ 전액환불을 누르고(기본은 ● 동의된 환불기준 = 이용 당일 0% 환불) → 맨 아래 초록 [예약 취소] → 확인 창 없이 바로 취소.
       전액환불이 켜진 것을 확인하지 못하면 [예약 취소]를 누르지 않음
   - 이용완료는 두 단계 (현장 화면 10/6): 카드의 [이용완료] → 오른쪽이 '이용완료' 화면("이용완료 시 사용자에게 이용완료 알림이 발송됩니다.")으로 바뀜 → 맨 아래 초록 [이용완료]: window.confirm 이면 자동 확인, 화면 안 창이면 "하시겠습니까" 글자 옆 [확인] */

function installNaverDriver() {
  if (window.__naver && window.__naver.v === 16) return true; // 16 = 오른쪽 예약정보 카드를 이름표 글자로도 찾음 (12/10 · 15 = 네이버 새 예약현황 표)

  const norm = (s) => String(s || "").replace(/\s+/g, "");
  const vis = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
  const textOf = (e) => norm(e.value || e.textContent);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clickables = (root = document) => $$("button, a, [role=button], [role=tab]", root).filter(vis);
  const press = (el) => {
    for (const type of ["mousedown", "mouseup", "click"]) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  };
  const to24 = (s) => {
    const m = String(s).replace(/\s+/g, "").match(/(오전|오후)?(\d{1,2}):(\d{2})/);
    if (!m) return null;
    let h = +m[2];
    if (m[1] === "오후" && h < 12) h += 12;
    if (m[1] === "오전" && h === 12) h = 0;
    if (!m[1] && h >= 1 && h <= 9) h += 12; // 오전·오후가 없으면 영업시간으로 (1:00 = 13:00)
    return `${String(h).padStart(2, "0")}:${m[3]}`;
  };
  const txt = (el) => (el ? el.textContent.trim().replace(/\s+/g, " ") : "");
  const cls = (root, part) => root.querySelector(`[class*="${part}"]`);

  // 날짜: "이전" 버튼 옆의 날짜 글자 ("2026. 10. 5. 월" 또는 "26. 10. 5.월")
  const prevBtn = () => clickables().find((b) => textOf(b).startsWith("이전") || (b.getAttribute("aria-label") || "").includes("이전"));
  const nextBtn = () => clickables().find((b) => textOf(b).startsWith("다음") || (b.getAttribute("aria-label") || "").includes("다음"));
  const readDate = () => {
    const b = prevBtn();
    let box = b && b.parentElement;
    for (let i = 0; i < 3 && box; i++, box = box.parentElement) {
      const m = box.textContent.match(/(\d{2,4})\.\s*(\d{1,2})\.\s*(\d{1,2})\./);
      if (m) return `${m[1].length === 2 ? "20" + m[1] : m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    }
    return null;
  };

  // 날짜 칸이 하루가 아니라 기간(한달 · 주간)인지 — "~" 가 있으면 기간
  const dateIsRange = () => {
    const b = prevBtn();
    let box = b && b.parentElement;
    for (let i = 0; i < 3 && box; i++, box = box.parentElement) if (/(\d{1,2})\.\s*(\d{1,2})\./.test(box.textContent)) return /~/.test(box.textContent);
    return false;
  };

  // 예약 목록
  const readList = () => {
    const booking = new Map($$('a[class*="contents-booking"]').map((a) => [a.getAttribute("data-tst_click_link"), a]));
    // 같은 줄이 고정 칸용으로 빈 복사본이 더 있음 → 내용 있는 줄만, 예약번호로 한 번씩
    const seen = new Set();
    return $$('a[class*="contents-user"]').filter((u) => {
      const no = u.getAttribute("data-tst_click_link");
      if (!u.children.length || !no || seen.has(no)) return false;
      seen.add(no);
      return true;
    }).map((u) => {
      const no = u.getAttribute("data-tst_click_link") || txt(cls(u, "book-number"));
      const b = booking.get(no) || u;
      const opt = cls(b, "BookingListView__option");
      const qtyEl = opt && opt.querySelector(".text-info");
      const host = cls(b, "BookingListView__host");
      return {
        no,
        status: txt(cls(u, "BookingListView__state")),
        name: (cls(u, "BookingListView__name") || {}).title || txt(cls(u, "BookingListView__name")),
        phone: txt(cls(u, "BookingListView__phone")),
        time: to24(txt(cls(b, "BookingListView__book-date"))),
        product: (host && (host.getAttribute("title") || txt(host))) || "",
        qty: qtyEl ? +txt(qtyEl) || 1 : 1,
        qtyText: opt ? txt(opt) : "",
        pay: txt(cls(b, "payment-state")),
      };
    });
  };

  /* 예약현황 표 (사장님 12/10 — 네이버 새 판 261210-1627 부터 표 모양이 바뀜: 보이는 화면은 같은데 칸 이름표가 달라 데스크가 칸을 못 찾아 불러오기 · 이용완료가 막힘)
     새 모양: CalendarTable__calendar-table (격자) 안에 차례로 [모서리][상품 이름 칸 × N] 다음 줄마다 [CalendarTable__label-cell(n회차)][CalendarTable__cell-slot × N]
       칸 = span[EpisodeTime__episode-time] "오후 5:00" + button[title=예약가능/잔여예약/확정/이용완료](span[CalendarStatusButton__count] 숫자)
     예전 모양 (~12/10 16:27): Calendar__inner-header 머리 · Calendar__week-cell-daily-row 줄 · 칸 안 .time · .text(오전/오후) · 버튼 .number — 두 모양 다 읽음 */
  const calTable = () => cls(document, "CalendarTable__calendar-table");
  // 예약현황 머리의 상품 이름 (맨 앞 '회차' 이름 칸은 뺌)
  const productHeads = () => {
    const t = calTable();
    if (t) return $$('[class*="CalendarTable__bizitem-title-cell"]', t).map((c) => c.getAttribute("title") || txt(c));
    const header = cls(document, "Calendar__inner-header");
    return header ? $$('[class*="Calendar__week-cell"]', header).filter((c) => !/week-label/.test(c.className)).map((c) => txt(c)) : [];
  };
  /** 시간 칸들 [{ c: 칸, i: 상품 차례 }] */
  const calCells = () => {
    const t = calTable(), out = [];
    if (t) {
      let i = -1;
      for (const ch of t.children) {
        const k = typeof ch.className === "string" ? ch.className : "";
        if (/CalendarTable__label-cell/.test(k)) i = 0;
        else if (/CalendarTable__cell-slot/.test(k)) { if (i >= 0) out.push({ c: ch, i }); i++; }
      }
      return out;
    }
    for (const row of $$('[class*="Calendar__week-cell-daily-row"]')) [...row.children].filter((c) => /Calendar__week-cell/.test(c.className)).forEach((c, i) => out.push({ c, i }));
    return out;
  };
  /** 칸의 시각 (24시) · 시각이 없는 빈칸이면 null */
  const cellTime = (c) => {
    const e = c.querySelector('[class*="EpisodeTime__episode-time"]');
    if (e) return to24(txt(e));
    const tEl = c.querySelector(".time");
    if (!tEl) return null;
    const ap = c.querySelector(".text");
    return to24((ap ? txt(ap) : "") + txt(tEl));
  };
  // 예약현황 칸
  const readSlots = () => {
    const products = productHeads();
    const out = [];
    for (const { c, i } of calCells()) {
      const time = cellTime(c);
      if (!time) continue;
      const n = (title) => {
        const b = c.querySelector(`button[title="${title}"]`);
        return b ? +txt(b.querySelector(".number") || b.querySelector('[class*="CalendarStatusButton__count"]')) || 0 : 0;
      };
      out.push({ product: products[i] || "", time, avail: n("예약가능") + n("잔여예약"), conf: n("확정"), done: n("이용완료"), apply: n("신청") });
    }
    return out;
  };
  const findSlotCell = (product, time) => {
    const products = productHeads();
    for (const { c, i } of calCells()) if (cellTime(c) === time && (!product || products[i] === product)) return c;
    return null;
  };

  // 예약 상세정보 (예약이 1건인 칸을 누르면 목록 대신 바로 뜸): '예약 상세정보' 글자에서 위로 올라가 예약번호 · 이용일시를 품은 칸
  const leafs = (root) => [...root.querySelectorAll("*")].filter((e) => !e.children.length && vis(e));
  const detailPanel = () => {
    const t = leafs(document).find((e) => norm(e.textContent) === "예약상세정보");
    for (let p = t && t.parentElement; p && p !== document.body; p = p.parentElement) {
      const x = norm(p.textContent);
      if (x.includes("예약번호") && x.includes("이용일시")) return p;
    }
    return null;
  };
  /* 오른쪽 예약정보 칸 (12/10 네이버 새 판: SideLayer__side-layer-container) · 달력 표 안의 것은 빼고 찾음
     네이버가 12/10 예약현황 표의 이름표를 통째로 바꿈 → 오른쪽 카드 이름표(List__contents-box · Summary__)도 언제든 바뀔 수 있어
     카드 이름표가 없으면 글자로 찾음: 글자가 딱 '예약번호'인 칸마다 위로 올라가 다른 '예약번호' · 탭 줄(확정 3 · 완료 1) · [닫기]를 품기 직전까지 = 카드 한 장
     목록 화면(탭 줄이 있음)일 때만 — '이용완료' 마지막 화면 · '예약 취소'(환불기준) 화면에도 예약자 · 예약번호가 있어 카드로 잘못 보면
     마지막 초록 [이용완료]를 '카드 안 단추'로 알고 안 누르거나 환불기준 화면을 못 찾음 → 그 화면들은 카드가 아님 */
  const sidePane = () => cls(document, "SideLayer__side-layer-container");
  const inCalendar = (e) => !!e.closest('[class*="CalendarTable"], [class*="Calendar__"], [class*="CalendarStatusButton"], [class*="DatePeriod"]');
  const labelsIn = (root, label) => [...root.querySelectorAll("*")].filter((e) => norm(e.textContent) === label && vis(e) && ![...e.children].some((c) => norm(c.textContent) === label));
  // 탭(확정 3 · 완료 1)이 둘 이상 · [닫기] = 카드 바깥 (카드 안의 '완료 3' 방문 횟수 링크는 하나뿐)
  const tabLike = (e) => /^(전체|신청|확정|완료|이용완료|취소|노쇼|예약가능)\d+$/.test(textOf(e));
  const closeLike = (e) => textOf(e) === "닫기" || /닫기|close/i.test(`${e.getAttribute("aria-label") || ""} ${e.getAttribute("title") || ""}`);
  const outerBox = (p) => { const cl = clickables(p); return cl.some(closeLike) || cl.filter(tabLike).length >= 2; };
  const cardsByLabel = () => {
    const side = sidePane();
    if (!side && !calTable() && !cls(document, "Calendar__inner-contents")) return []; // 예약현황 화면에서만 (예약자관리 목록 등은 아님)
    const root = side || document.body;
    if (!clickables(root).some((e) => !inCalendar(e) && tabLike(e))) return []; // 목록 화면이 아님 (상세정보 · 이용완료 · 예약 취소 화면)
    const ls = labelsIn(root, "예약번호").filter((l) => !inCalendar(l));
    const out = [];
    for (const l of ls) {
      let best = null;
      for (let p = l.parentElement; p && p !== root && p !== document.body; p = p.parentElement) {
        if (ls.some((x) => x !== l && p.contains(x)) || outerBox(p)) break;
        best = p;
      }
      if (!best || out.includes(best)) continue;
      const t = norm(best.textContent), bs = clickables(best).map(textOf);
      if (!/이용일시|예약자/.test(t) || /환불기준|알림이발송/.test(t)) continue; // 예약 취소 · 이용완료 화면 글자
      if (bs.includes("이용완료") && !bs.includes("예약취소")) continue; // 혼자 있는 [이용완료] = 마지막 화면의 초록 단추
      out.push(best);
    }
    return out;
  };
  // 예약정보 카드: 목록 카드들, 없으면 상세정보 한 장, 그래도 없으면 이름표 글자로 찾은 카드들
  const cards = () => {
    const list = $$('[class*="List__contents-box"]').filter(vis);
    if (list.length) return list;
    const d = detailPanel();
    return d ? [d] : cardsByLabel();
  };
  // 이름표(예약자 · 전화번호 …) 옆 값: 목록 카드의 Summary__item-title, 없으면 글자가 딱 그 이름표인 칸의 다음 칸
  const field = (card, label) => {
    const t = $$('[class*="Summary__item-title"]', card).find((e) => norm(e.textContent) === norm(label));
    if (t && t.nextElementSibling) return txt(t.nextElementSibling).replace(/,\s*$/, "");
    const l = [...card.querySelectorAll("*")].find((e) => vis(e) && norm(e.textContent) === norm(label) && ![...e.children].some((c) => norm(c.textContent) === norm(label)));
    if (!l) return "";
    const v = l.nextElementSibling || (l.parentElement && l.parentElement.nextElementSibling);
    return v ? txt(v).replace(/,\s*$/, "") : "";
  };
  // 방문 횟수: "완료 11, 취소 2" · 처음 온 손님은 "신규예약" → 0
  // 완료 실적 없이 취소(노쇼)만 한 손님은 '신규예약'도 '완료 n'도 없이 "취소 3"만 뜸 → 완료 0 (사용자 지시 10/8: 그동안 '확인 중'으로 남아 입장 뒤에야 채워졌음)
  // 못 찾으면 null (데스크에 '확인 중')
  const visitsIn = (t) => {
    if (/^신규예약/.test(norm(t))) return [0, 0];
    if (!/^(완료|취소|노쇼)\s*\d+/.test(t)) return null;
    const d = t.match(/^완료\s*(\d+)/), x = t.match(/취소\s*(\d+)/);
    return [d ? +d[1] : 0, x ? +x[1] : 0];
  };
  const visitsOf = (c) => {
    const m = visitsIn(txt(c.querySelector(".text-info-sub")));
    if (m) return m;
    // 상세정보는 "완료 2 >" · "신규예약 >" 처럼 글자 옆에 화살표 그림이 붙은 링크 → 그 요소의 자기 글자만 봄 (현장 10/6: 못 읽어 방문 횟수가 빠졌음)
    const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim().replace(/\s+/g, " ");
    for (const e of [...c.querySelectorAll("*")].filter(vis)) {
      if (e.closest("button")) continue;
      const t = own(e) || (!e.children.length ? txt(e) : "");
      if (!t) continue;
      const k = visitsIn(t);
      if (k) return k;
    }
    return [null, 0];
  };
  /* 부분취소 장수 (사장님 11/11 — 실제 예약 상세 화면): '결제/환불정보' → '환불정보' 아래 취소 건마다
       "2026. 11. 11.(수) 오전 11:09 취소완료" · 결제상태 환불완료 · 환불내역 "[평일할인]4인 입장권(12,000X1)" · 환불금액 …
     → '환불내역' 값의 "X n" 을 모두 더함 (X 가 없으면 1건 = 1장) · 결제 · 환불 정보가 없는 칸(목록 요약 카드)은 null = 모름 */
  const refundOf = (c) => {
    const all = norm(c.textContent);
    if (!/원결제금액|환불정보|결제\/환불/.test(all)) return null;
    let n = 0;
    for (const e of [...c.querySelectorAll("*")].filter((x) => vis(x) && norm(x.textContent) === "환불내역" && ![...x.children].some((y) => norm(y.textContent) === "환불내역"))) {
      const v = e.nextElementSibling || (e.parentElement && e.parentElement.nextElementSibling);
      const t = v ? txt(v) : "";
      if (!t) continue;
      const m = t.match(/[X×x]\s*(\d+)\s*\)?\s*$/) || t.match(/[X×x]\s*(\d+)\s*\)/);
      n += m ? +m[1] : 1;
    }
    return n;
  };
  /** 예약 상세의 '특이사항' (업체가 적어 둔 손님 메모) — 없거나 '-' 면 "" */
  const noteOf = (c) => { const t = field(c, "특이사항").replace(/\s+/g, " ").trim(); return /^[-–—]?$/.test(t) ? "" : t.slice(0, 300); };
  /** 예약자 이름 (사장님 12/01): 네이버 '예약자' 칸에는 이름 옆 '대리예약' 표시(테두리 글자)가 같이 들어 있어 글자로 읽으면 '홍길순대리예약'처럼 붙었음
      → 이름 끝의 표시 글자(대리예약 · 블랙리스트)는 뺌 (대리예약 · 블랙리스트는 proxy · black 으로 따로 읽음) */
  const nameOnly = (s) => String(s || "").replace(/(?:\s*(?:대리예약|블랙리스트))+\s*$/, "").trim();
  const readCard = (c) => {
    const [doneCount, cancelCount] = visitsOf(c);
    const isState = (e) => /^(확정|완료|이용완료|취소|신청|노쇼)$/.test(norm(e.textContent));
    // 상태 동그라미: 이름표가 바뀌면 글자로 — 목록 카드는 손님 칸 링크(a) 안에 있음 (12/10 · 단추 [이용완료]는 빼고)
    const badge = c.querySelector("[data-tst_booking_status]") || cls(c, "Summary__user-state") || leafs(c).find((e) => !e.closest("button, a") && isState(e)) || leafs(c).find((e) => !e.closest("button") && isState(e));
    const when = field(c, "이용일시");
    const qtyEl = (() => {
      const t = $$('[class*="Summary__item-title"]', c).find((e) => norm(e.textContent) === "수량");
      return t && t.nextElementSibling ? t.nextElementSibling.querySelector(".text-info") : null;
    })();
    return {
      no: field(c, "예약번호"),
      name: nameOnly(field(c, "예약자") || txt(cls(c, "Summary__name"))),
      phone: field(c, "전화번호"),
      product: field(c, "상품"),
      when,
      time: to24(when.replace(/^.*\)\s*/, "")),
      qty: qtyEl ? +txt(qtyEl) || 1 : +(field(c, "수량").match(/(\d+)\s*,?\s*$/) || [0, 1])[1] || 1,
      qtyText: field(c, "수량"),
      pay: field(c, "결제상태"),
      status: txt(badge),
      doneCount,
      cancelCount,
      canComplete: clickables(c).some((b) => textOf(b) === "이용완료"),
      canCancel: clickables(c).some((b) => textOf(b) === "예약취소"),
      proxy: leafs(c).some((e) => norm(e.textContent) === "대리예약"), // 대리예약 스티커
      visitor: field(c, "방문자"), // "박소희(010-2785-4295)"
      refund: refundOf(c), // 부분취소된 장수 (예약 상세의 환불정보 · 목록 카드면 null)
      // 네이버 블랙리스트 (사장님 11/16): 이름 옆 빨간 '블랙리스트' 표시 → 데스크가 BC 원아웃 · 예약 상세의 '특이사항'을 메모로
      black: leafs(c).some((e) => norm(e.textContent) === "블랙리스트"),
      detail: leafs(c).some((e) => norm(e.textContent) === "예약상세정보"), // 예약 상세정보 (목록 카드가 아님)
      note: leafs(c).some((e) => norm(e.textContent) === "예약상세정보") ? noteOf(c) : null, // 특이사항 (상세에만 · 목록 카드면 null = 모름)
      email: field(c, "이메일").replace(/\s+/g, ""), // 예약 상세의 이메일 "bl********@naver.com" (사장님 11/26 — 가린 이름 · 전화와 같이 견줌 · 목록 카드면 "")
    };
  };

  // 예약가능 설정 창: '예약가능 설정' 글자에서 위로 올라가 입력칸과 [설정변경]을 품은 칸
  const capPanel = () => {
    const t = leafs(document).find((e) => norm(e.textContent) === "예약가능설정");
    for (let p = t && t.parentElement; p && p !== document.body; p = p.parentElement) {
      if (p.querySelector("input") && clickables(p).some((b) => textOf(b) === "설정변경")) return p;
    }
    return null;
  };
  // 수량 입력칸: placeholder '회차당 수량', 없으면 '수량' 이름표 옆 입력칸, 그래도 없으면 창 안의 첫 숫자 칸
  const capInput = (panel) => {
    const ins = $$("input", panel).filter((i) => vis(i) && !/^(hidden|checkbox|radio)$/.test(i.type));
    const byPh = ins.find((i) => /수량/.test(i.placeholder || ""));
    if (byPh) return byPh;
    const lab = leafs(panel).find((e) => norm(e.textContent) === "수량");
    if (lab) for (let p = lab.parentElement, k = 0; p && p !== panel && k < 4; p = p.parentElement, k++) { const i = ins.find((x) => p.contains(x)); if (i) return i; }
    return ins[0] || null;
  };
  const capInfo = (panel) => {
    const val = (label) => { const l = leafs(panel).find((e) => norm(e.textContent) === label); const v = l && (l.nextElementSibling || (l.parentElement && l.parentElement.nextElementSibling)); return v ? txt(v) : ""; };
    const inp = capInput(panel);
    return { open: true, product: val("상품"), date: val("적용날짜"), time: to24(val("적용회차")), qty: inp ? +inp.value || 0 : null };
  };

  // 결제한 예약의 [예약취소] → 오른쪽이 '예약 취소' 화면으로 바뀜 (현장 화면 10/26, 아래로 스크롤):
  //   환불기준 · 선택항목 전체 적용(○ 전액환불 · ● 동의된 환불기준 = 기본, '이용 당일 0% 환불') · 상품주문번호별 적용(결제금액 정률 % · 정액 원) · 맨 아래 초록 [예약 취소]
  //   → '환불기준' 글자에서 위로 올라가 [예약 취소]를 품은 가장 작은 칸 (예약 카드를 품은 칸은 아님)
  const ownText = (root, label) => [...root.querySelectorAll("*")].find((e) => vis(e) && norm(e.textContent) === label && ![...e.children].some((c) => norm(c.textContent) === label));
  const refundPage = () => {
    const t = ownText(document, "환불기준");
    const cs = t ? cards() : [];
    for (let p = t && t.parentElement; p && p !== document.body; p = p.parentElement) {
      if (cs.some((c) => p.contains(c))) return null;
      if (clickables(p).some((b) => textOf(b) === "예약취소")) return p;
    }
    return null;
  };
  // 라디오 한 줄: 글자가 딱 그것(전액환불 · 동의된환불기준)인 요소 → 그 label 의 input, 없으면 가까운 칸에 하나뿐인 input[type=radio] · [role=radio]
  const optionOf = (root, label) => {
    const el = ownText(root, label);
    if (!el) return null;
    const lab = el.closest("label");
    let input = lab ? lab.control || lab.querySelector("input[type=radio], [role=radio]") : null;
    for (let p = el, k = 0; !input && p && p !== root && k < 3; p = p.parentElement, k++) {
      const ins = p.querySelectorAll("input[type=radio], [role=radio]");
      if (ins.length === 1) input = ins[0];
    }
    return { el, lab, input };
  };
  // 켜졌는지: input.checked · aria-checked · (둘 다 없으면) 클래스 checked/selected/active/on — 칸을 못 찾으면 null
  const isOn = (o) => {
    if (!o) return null;
    const i = o.input;
    if (i && i.tagName === "INPUT") return !!i.checked;
    if (i && i.hasAttribute("aria-checked")) return i.getAttribute("aria-checked") === "true";
    const c = [o.lab, o.el, o.el.parentElement].filter(Boolean).map((e) => (typeof e.className === "string" ? e.className : "")).join(" ");
    return /(^|[\s_-])(checked|selected|active|on)([\s_-]|$)/i.test(c);
  };
  // sure = 전액환불이 켜졌고 동의된 환불기준(0% 환불)은 꺼짐 — 동의된 환불기준 칸을 못 찾으면 전액환불이 진짜 라디오일 때만 (같은 묶음은 하나만 켜짐)
  const refundState = (p) => {
    const f = optionOf(p, "전액환불");
    const full = isOn(f), agreed = isOn(optionOf(p, "동의된환불기준"));
    return { open: true, full, agreed, sure: full === true && (agreed === false || (agreed === null && f.input && f.input.type === "radio")) };
  };
  const refundInfo = () => {
    const p = refundPage();
    return p ? refundState(p) : null;
  };

  /* 고객정보 '지난 예약' (사장님 11/26 — 네이버가 이름 · 전화를 가려 같은 손님인지 장부로 못 이을 때):
     예약 상세의 '완료 n >'(처음 온 손님 '신규예약 >')를 누르면 오른쪽이 '고객정보'(결제금액 · 재방문주기 · 리뷰내역 · 지난 예약)로 바뀜
     → 맨 아래 '지난 예약' 줄 "● 완료  2026. 2. 15.(일) 오후 6:30" (최근 것부터 몇 줄) · 오른쪽 위 [더보기 >] (최근이 취소뿐이면 눌러 더)
     글자로 찾음: '지난 예약' 머리 뒤의 '상태 + 날짜 · 시각' 줄들 (클래스 이름은 네이버가 바꿀 수 있어 안 봄) */
  const histHead = () => leafs(document).find((e) => norm(e.textContent) === "지난예약");
  const custRoot = () => {
    const h = histHead();
    if (!h) return null;
    for (let p = h.parentElement; p && p !== document.body; p = p.parentElement) {
      const x = norm(p.textContent);
      if (x.includes("고객정보") || x.includes("재방문주기") || x.includes("결제금액")) return p;
    }
    return h.parentElement;
  };
  const HIST_RE = /(이용완료|완료|예약취소|취소|노쇼|확정|신청)\s*(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s*(?:\([^)]*\))?\s*(오전|오후)?\s*(\d{1,2})\s*:\s*(\d{2})/g;
  const histInfo = () => {
    const root = custRoot();
    if (!root) return { found: false, rows: [], more: false };
    const all = root.innerText || root.textContent || "";
    const at = all.search(/지난\s*예약/);
    const t = at >= 0 ? all.slice(at) : all;
    const rows = [];
    for (const m of t.matchAll(HIST_RE)) {
      const st = /완료/.test(m[1]) ? "완료" : /취소/.test(m[1]) ? "취소" : m[1] === "노쇼" ? "노쇼" : "확정";
      let h = +m[6];
      if (m[5] === "오후" && h < 12) h += 12;
      if (m[5] === "오전" && h === 12) h = 0;
      rows.push({ st, day: `${m[2]}-${String(+m[3]).padStart(2, "0")}-${String(+m[4]).padStart(2, "0")}`, time: `${String(h).padStart(2, "0")}:${m[7]}` });
    }
    const more = clickables(root).some((e) => /^더보기/.test(textOf(e)));
    const empty = /지난예약.*(없습니다|없어요)/.test(norm(t).slice(0, 80));
    return { found: true, rows, more, empty, loading: $$('[class*="Loading__load_area"], .spinner', root).some(vis) };
  };

  window.confirm = () => true;
  window.alert = () => {};

  window.__naver = {
    v: 16,
    /** 목록 카드의 손님 칸(예약번호 링크)을 눌러 그 예약의 '예약 상세정보'를 엶 — [이용완료] · [예약취소] 단추는 누르지 않음 (부분취소 환불정보를 읽으려고 · 11/11) */
    openCard(no) {
      const list = $$('[class*="List__contents-box"]').filter(vis);
      const card = (list.length ? list : cardsByLabel()).find((c) => field(c, "예약번호") === String(no));
      if (!card) return { ok: false, why: "카드 없음" };
      const t = card.querySelector(`a[data-tst_click_link="${String(no).replace(/[^0-9A-Za-z_-]/g, "")}"]`) || cls(card, "Summary__name") || cls(card, "Summary__user-area") ||
        [...card.querySelectorAll("a")].find((a) => vis(a) && !/^tel:/i.test(a.getAttribute("href") || "") && !a.closest("button"));
      if (!t || t.closest("button") || /이용완료|예약취소/.test(textOf(t))) return { ok: false, why: "누를 곳 없음" };
      t.click();
      return { ok: true };
    },
    /** 예약 상세의 '완료 n >' · '신규예약 >' 링크를 눌러 '고객정보'를 엶 (사장님 11/26) — [이용완료] · [예약취소] 단추는 안 누름 */
    openCustomer() {
      if (histHead()) return { ok: true, already: true };
      const d = detailPanel();
      if (!d) return { ok: false, why: "예약 상세가 안 열림" };
      const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim().replace(/\s+/g, " ");
      const t = [...d.querySelectorAll("*")].filter(vis).find((e) => !e.closest("button") && /^(완료|취소|노쇼)\s*\d+|^신규예약/.test(own(e) || (!e.children.length ? txt(e) : "")));
      if (!t) return { ok: false, why: "'완료 n' 글자가 없음" };
      const a = t.closest("a, [role=button], [role=link]") || t;
      if (/이용완료|예약취소/.test(textOf(a))) return { ok: false, why: "누를 곳 없음" };
      press(a);
      return { ok: true };
    },
    /** 고객정보 '지난 예약' 줄들 { found, rows: [{ st: 완료 · 취소 · 노쇼 · 확정, day, time }], more(더보기 있음), empty } */
    history() {
      return histInfo();
    },
    /** 지난 예약 [더보기] */
    moreHistory() {
      const root = custRoot();
      const b = root && clickables(root).find((e) => /^더보기/.test(textOf(e)));
      if (!b) return { ok: false, why: "더보기 없음" };
      press(b);
      return { ok: true };
    },
    /** 고객정보 · 예약 상세를 닫음 (← · ×) — 다음 예약 칸을 누를 수 있게 */
    closeCustomer() {
      const root = custRoot() || detailPanel();
      if (!root) return { ok: true, had: false };
      const isClose = (e) => /닫기|close/i.test(`${e.getAttribute("aria-label") || ""} ${e.getAttribute("title") || ""} ${e.className && e.className.baseVal != null ? e.className.baseVal : e.className || ""}`) || /^[×✕x]$/i.test(textOf(e)) || textOf(e) === "닫기";
      let p = root;
      for (let i = 0; i < 4 && p && p !== document.body; i++, p = p.parentElement) {
        const b = clickables(p).find(isClose);
        if (b) { press(b); return { ok: true, had: true }; }
      }
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return { ok: true, had: true };
    },
    read() {
      const page = cls(document, "Calendar__inner-contents") || calTable() ? "calendar" : $$('a[class*="contents-user"]').length || cls(document, "BookingListView__root") ? "list" : "";
      const total = (document.body.innerText.match(/(\d+)\s*건\s*내려받기/) || [])[1];
      const date = readDate();
      const needLogin = !page && !!document.querySelector("input[type=password]");
      return {
        page,
        needLogin,
        date,
        dateRange: dateIsRange(),
        list: page === "list" ? readList() : [],
        slots: page === "calendar" ? readSlots() : [],
        cards: cards().map(readCard),
        cap: (() => { const p = capPanel(); return p ? capInfo(p) : null; })(), // 예약가능 설정 창
        refund: refundInfo(), // 결제한 예약의 '예약 취소' 화면 { full, agreed, sure } (전액환불 · 동의된 환불기준이 켜졌는지)
        cust: !!histHead(), // 손님 확인이 연 '고객정보' 창 (지난 예약)이 열려 있음 — 정리 때 닫음 (11/27)
        listTotal: total ? +total : null, // 예약 목록 위의 "124건"
        loading: $$('[class*="Loading__load_area"], .spinner').some(vis),
      };
    },
    /** 예약 목록은 아래로 내리면 더 불러옴 → 맨 아래로 */
    scrollMore() {
      const rows = $$('a[class*="contents-user"]').filter((u) => u.children.length);
      if (rows.length) rows[rows.length - 1].scrollIntoView({ block: "end" });
      window.scrollTo(0, document.documentElement.scrollHeight);
      window.dispatchEvent(new Event("scroll"));
      return { ok: true };
    },
    /** 오른쪽 예약정보 목록을 아래로 — 더 내려갔으면 more: true */
    scrollCards() {
      const first = cards()[0];
      let sc = null;
      for (let el = first && first.parentElement; el && el !== document.body; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight + 10 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) { sc = el; break; }
      }
      const all = cards();
      if (all.length) all[all.length - 1].scrollIntoView({ block: "end" });
      if (!sc) return { ok: true, more: false };
      const before = sc.scrollTop;
      sc.scrollTop = before + sc.clientHeight * 0.8;
      sc.dispatchEvent(new Event("scroll"));
      return { ok: true, more: sc.scrollTop > before };
    },
    /** 열린 예약정보 목록 닫기 — [닫기] 단추, 없으면 Esc */
    closePanel() {
      if (!cards().length) return { ok: true, had: false };
      const b = clickables().find((e) => textOf(e) === "닫기" || /닫기/.test(e.getAttribute("aria-label") || "") || /닫기/.test(e.getAttribute("title") || "")) ||
        clickables(detailPanel() || document).find((e) => /close/i.test(e.className && e.className.baseVal != null ? e.className.baseVal : e.className || ""));
      if (b) press(b);
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return { ok: true, had: true };
    },
    go(url) {
      location.href = url;
      return { ok: true };
    },
    stepDate(dir) {
      const b = dir < 0 ? prevBtn() : nextBtn();
      if (!b) return { ok: false, why: "네이버 화면에서 날짜 이동 버튼을 못 찾음" };
      press(b);
      return { ok: true };
    },
    /** 예약현황 칸의 버튼 누르기: kind = "확정" | "이용완료" */
    openSlot(product, time, kind) {
      const c = findSlotCell(product, time);
      if (!c) return { ok: false, why: `네이버 예약현황에서 ${time} 칸을 못 찾음` };
      const b = c.querySelector(`button[title="${kind}"]`);
      if (!b) return { ok: false, why: `${time} 칸에 '${kind}' 버튼이 없음` };
      press(b);
      return { ok: true };
    },
    /** 칸의 하늘색 [예약가능] (예약이 있으면 [잔여예약]) 누르기 → 오른쪽에 예약가능 설정 창 */
    openCap(product, time) {
      const c = findSlotCell(product, time);
      if (!c) return { ok: false, why: `네이버 예약현황에서 ${time} 칸을 못 찾음` };
      const b = c.querySelector('button[title="예약가능"]') || c.querySelector('button[title="잔여예약"]');
      if (!b) return { ok: false, why: `${time} 칸에 '예약가능' 버튼이 없음 (매진이면 네이버에서 직접)` };
      press(b);
      return { ok: true };
    },
    /** 예약가능 설정 창의 수량 칸에 n 넣기 (네이버 화면은 React → 값 넣는 함수로 넣고 input 알림) */
    setCapQty(n) {
      const p = capPanel();
      if (!p) return { ok: false, why: "예약가능 설정 창이 안 열림" };
      const inp = capInput(p);
      if (!inp) return { ok: false, why: "수량 입력칸을 못 찾음" };
      inp.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(inp, String(n));
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      inp.blur();
      return { ok: true, value: inp.value };
    },
    /** [설정변경] */
    saveCap() {
      const p = capPanel();
      const b = p && clickables(p).find((e) => textOf(e) === "설정변경");
      if (!b) return { ok: false, why: "[설정변경] 버튼을 못 찾음" };
      press(b);
      return { ok: true };
    },
    /** 예약가능 설정 창 닫기: [변경취소], 없으면 X */
    closeCap() {
      const p = capPanel();
      if (!p) return { ok: true, had: false };
      let box = p;
      for (let k = 0; k < 4 && box.parentElement && box.parentElement !== document.body; k++) box = box.parentElement;
      const b = clickables(p).find((e) => textOf(e) === "변경취소") || clickables(box).find((e) => /닫기/.test(e.getAttribute("aria-label") || "") || /close/i.test(typeof e.className === "string" ? e.className : ""));
      if (b) press(b);
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return { ok: true, had: true };
    },
    /** 예약번호 카드의 [예약취소] (입금대기 자동 취소) — 결제한 예약([이용완료]가 있는 카드)은 누르지 않음 */
    cancel(no, paidOk) {
      const card = cards().find((c) => field(c, "예약번호") === String(no));
      if (!card) return { ok: false, why: `예약번호 ${no} 카드를 못 찾음` };
      // paidOk = BC 쓰리아웃 자동 전액 취소에서만 (사장님 10/26 · 뒤이어 '예약 취소' 화면에서 전액환불) — 그 밖에는 결제한 예약을 안 누름
      if (!paidOk && clickables(card).some((e) => textOf(e) === "이용완료")) return { ok: false, paid: true, why: "결제한 예약([이용완료] 있음) — 취소 안 함" };
      const b = clickables(card).find((e) => textOf(e) === "예약취소");
      if (!b) return { ok: false, why: "[예약취소] 버튼이 없음" };
      b.setAttribute("data-astana-cancel", "1");
      press(b);
      return { ok: true };
    },
    /** 예약취소 뒤 확인 단계: 창 안의 [확인] · [예] · [예약취소] · [취소하기] (처음 누른 카드의 [예약취소]는 빼고)
        '예약 취소'(환불기준) 화면의 [예약 취소]는 여기서 절대 누르지 않음 — 전액환불을 확인한 뒤 submitRefund 로만 (기본 선택은 0% 환불) */
    cancelConfirm() {
      const boxSel = '[role=dialog], [role=alertdialog], [class*="odal"], [class*="ialog"], [class*="ayer"], [class*="opup"], [class*="lert"], [class*="onfirm"]';
      const rp = refundPage();
      const cs = cards();
      const ok = clickables().find((e) => {
        if (!["확인", "OK", "예", "예약취소", "취소하기", "예약취소하기"].includes(textOf(e)) || e.hasAttribute("data-astana-cancel")) return false;
        if (cs.some((c) => c.contains(e)) || (rp && rp.contains(e))) return false;
        const box = e.closest(boxSel);
        if (box) return true;
        for (let p = e.parentElement, i = 0; p && i < 6; p = p.parentElement, i++) if (/취소하시겠습니까|취소하면|취소 사유|취소사유|취소 시/.test(p.textContent)) return true;
        return false;
      });
      if (!ok) return { ok: true, clicked: false };
      const label = textOf(ok);
      press(ok);
      return { ok: true, clicked: true, label };
    },
    /** 결제한 예약 '예약 취소' 화면: ○ 전액환불 누르기 (기본은 ● 동의된 환불기준 = 이용 당일 0% 환불) — 켜졌는지를 돌려줌 */
    pickFullRefund() {
      const p = refundPage();
      if (!p) return { ok: false, why: "네이버 '예약 취소' 화면(환불기준)이 없음" };
      const o = optionOf(p, "전액환불");
      if (!o) return { ok: false, why: "'전액환불' 칸을 못 찾음" };
      if (isOn(o) !== true) {
        press(o.lab || o.el);
        if (isOn(o) !== true && o.input) o.input.click();
      }
      return { ok: true, full: isOn(o) === true };
    },
    /** '예약 취소' 화면 맨 아래 [예약 취소] — 누르기 직전에 다시 봐서 전액환불이 켜져 있고 동의된 환불기준이 꺼져 있을 때만 */
    submitRefund() {
      const p = refundPage();
      if (!p) return { ok: false, why: "네이버 '예약 취소' 화면(환불기준)이 없음" };
      if (!refundState(p).sure) return { ok: false, why: "전액환불이 골라지지 않음 — [예약 취소]를 누르지 않음" };
      const bs = clickables(p).filter((e) => textOf(e) === "예약취소" && !e.disabled);
      if (!bs.length) return { ok: false, why: "'예약 취소' 화면에 [예약 취소] 버튼이 없음" };
      press(bs[bs.length - 1]); // 맨 아래 초록 버튼
      return { ok: true };
    },
    /** 누르지 않고 물러날 때: '예약 취소' 화면의 X(닫기) · ‹(뒤로) — 날짜 이동 버튼(이전 · 다음)은 건드리지 않음 */
    closeRefund() {
      const p = refundPage();
      if (!p) return { ok: true, had: false };
      const tag = (e) => `${e.getAttribute("aria-label") || ""} ${e.getAttribute("title") || ""} ${typeof e.className === "string" ? e.className : ""}`;
      const near = (e) => !e.closest('[class*="Calendar"], [class*="DatePeriod"]');
      let b = null;
      for (let box = p, k = 0; !b && box && box !== document.body && k < 4; box = box.parentElement, k++) {
        const cs = clickables(box).filter(near);
        b = cs.find((e) => /닫기|close/i.test(tag(e))) || cs.find((e) => /뒤로|back/i.test(tag(e)));
      }
      if (b) press(b);
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return { ok: true, had: true };
    },
    /** 예약정보 탭: "확정" | "완료" */
    openTab(kind) {
      const re = new RegExp(`^${kind}\\d+$`);
      const t = $$('[class*="BookingListTab__item"] a, [class*="BookingListTab__item"]').find((e) => re.test(textOf(e))) ||
        clickables(sidePane() || document).find((e) => !inCalendar(e) && re.test(textOf(e)));
      if (!t) return { ok: false, why: `'${kind}' 탭을 못 찾음` };
      press(t);
      return { ok: true };
    },
    /** 예약번호 카드의 [이용완료] → 확인 창 [확인] */
    complete(no) {
      const card = cards().find((c) => field(c, "예약번호") === String(no));
      if (!card) return { ok: false, why: `예약번호 ${no} 카드를 못 찾음` };
      const b = clickables(card).find((e) => textOf(e) === "이용완료");
      if (!b) return { ok: false, why: "이용완료 버튼이 없음 (이미 완료됐거나 확정이 아님)" };
      press(b);
      window.__naver.confirm();
      return { ok: true };
    },
    /** 확인 창이 떠 있으면 [확인]: 창(dialog · modal · layer · popup · alert) 안의 확인 · OK · 예 · 이용완료 단추.
        예약 카드 · 상세정보 안의 [이용완료]는 빼고 (다시 누르면 같은 창만 또 뜸) */
    confirm() {
      const cs = cards();
      const inCard = (e) => cs.some((c) => c.contains(e));
      // 카드 · 상세정보의 [이용완료]는 옆에 [예약취소]가 있음 → 빼기. 마지막 '이용완료' 화면의 초록 [이용완료]는 혼자 있음 (현장 화면 10/6)
      const besideCancel = (e) => { for (let p = e.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) if (clickables(p).some((x) => textOf(x) === "예약취소")) return true; return false; };
      const boxSel = '[role=dialog], [role=alertdialog], [class*="odal"], [class*="ialog"], [class*="ayer"], [class*="opup"], [class*="lert"], [class*="onfirm"]';
      const ok = clickables().find((e) => {
        if (!["확인", "OK", "예", "이용완료", "이용완료처리", "완료"].includes(textOf(e)) || inCard(e) || besideCancel(e)) return false;
        const box = e.closest(boxSel);
        if (box && !inCard(box)) return true;
        for (let p = e.parentElement, i = 0; p && i < 6; p = p.parentElement, i++) if (/하시겠습니까|처리하|완료하|변경하|할까요|알림이 발송/.test(p.textContent)) return true;
        return false;
      });
      if (!ok) return { ok: true, clicked: false };
      const label = textOf(ok);
      press(ok);
      return { ok: true, clicked: true, label };
    },
  };
  return true;
}

const NAVER_DRIVER_SOURCE = installNaverDriver.toString();

if (typeof module !== "undefined") module.exports = { NAVER_DRIVER_SOURCE, installNaverDriver };
