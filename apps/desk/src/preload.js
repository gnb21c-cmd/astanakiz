/* 데스크 화면(desk.html)에서 쓰는 window.desk
   이것이 있으면 실제 아마노·POS 와 연결하고, 없으면(체험판) 예시 자료로 동작한다 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desk", {
  refocus: () => ipcRenderer.invoke("desk:refocus"), // 글 칸 커서 되살리기 (사장님 10/26)
  audioDuck: (on) => ipcRenderer.invoke("ann:duck", !!on), // 방송할 때 다른 소리(유튜브 등) 페이드 아웃 · 끝나면 페이드 인 (사장님 12/14)
  amano: {
    search: (day, no) => ipcRenderer.invoke("amano:search", { day, no }),
    select: (id) => ipcRenderer.invoke("amano:select", id),
    discount: (type) => ipcRenderer.invoke("amano:discount", type),
    job: (job) => ipcRenderer.invoke("amano:job", job), // 뒤에서 할인 등록 { day, no, id, carNo, type }
    remove: (index) => ipcRenderer.invoke("amano:remove", index),
    read: () => ipcRenderer.invoke("amano:read"),
    show: () => ipcRenderer.invoke("amano:show"),
    learn: (key) => ipcRenderer.invoke("amano:learn", key),
  },
  naver: {
    load: (day, only, o) => ipcRenderer.invoke("naver:load", day, only, o), // only = "14:00" 이면 그 시간 칸만 · o.probe = 근무자 새로고침 (가린 채 읽어 둔 손님 다시 확인 · 11/27)
    complete: (b) => ipcRenderer.invoke("naver:complete", b),
    cells: (day) => ipcRenderer.invoke("naver:cells", day), // 수량 관찰 기록 (11/13): 칸 숫자만
    custInfo: (job) => ipcRenderer.invoke("naver:custInfo", job), // 손님 확인: 이메일 · 지난 예약 이용완료 날짜 (11/26)
    setCap: (c) => ipcRenderer.invoke("naver:setCap", c),
    cancel: (b) => ipcRenderer.invoke("naver:cancel", b), // 입금대기 예약 취소 // 판매 수량 바꾸기 { day, product, time, n }
    cancelPaid: (b) => ipcRenderer.invoke("naver:cancelPaid", b), // BC 쓰리아웃 자동 전액 취소 (전액환불을 고른 뒤 [예약 취소] · 사장님 10/26)
    show: () => ipcRenderer.invoke("naver:show"),
    setHome: () => ipcRenderer.invoke("naver:setHome"),
    dump: () => ipcRenderer.invoke("naver:dump"),
    onStep: (cb) => ipcRenderer.on("naver:step", (_e, msg) => cb(msg)),
  },
  // 네이버 톡톡 상담 (키즈상담 · 카페상담): 새 메시지 수 · 상담 창 열기 (닫으면 데스크로)
  talk: {
    counts: () => ipcRenderer.invoke("talk:counts"),
    onCounts: (cb) => ipcRenderer.on("talk:counts", (_e, c) => cb(c)),
    open: (kind) => ipcRenderer.invoke("talk:open", kind),
    setup: (kind) => ipcRenderer.invoke("talk:setup", kind),
    setHome: (kind) => ipcRenderer.invoke("talk:setHome", kind),
    dump: (kind) => ipcRenderer.invoke("talk:dump", kind),
  },
  pos: { show: () => ipcRenderer.invoke("pos:show") },
  win: { minimize: () => ipcRenderer.invoke("win:minimize") }, // 데스크만 작업표시줄로 (맨 위 '통합 데스크 ver.n' 누르기)
  // 오늘의 열쇠 · 입장 기록 저장 (파일)
  state: {
    load: (day) => ipcRenderer.sendSync("state:load", day),
    save: (day, json) => ipcRenderer.send("state:save", day, json),
  },
  // 폰 실시간 현황 (10/16) — 보고 열쇠로 클라우드 deskLive/now 에 덮어씀 → { ok, code, why }
  live: { send: (job) => ipcRenderer.invoke("live:send", job) },
  // 재방문 간격 (사장님 10/19): 이 PC 방문 기록(해시) · 지난 기록 읽기 · 일수 모음 · 보고 앱으로
  history: {
    add: (job) => ipcRenderer.invoke("history:add", job),
    stats: (opts) => ipcRenderer.invoke("history:stats", opts),
    backfill: (job) => ipcRenderer.invoke("history:backfill", job),
    job: () => ipcRenderer.invoke("history:job"),
    stop: () => ipcRenderer.invoke("history:stop"),
    send: (job) => ipcRenderer.invoke("history:send", job),
    visits: (job) => ipcRenderer.invoke("history:visits", job), // 방문 기록 → 보고 앱 재방문 분석 (11/16) · 앱 본체가 만들어 보냄
  },
  // 이벤트 입장 수 (사장님 10/21): 매일 20:00 그날 현장 [이벤트 입장] 수를 보고 시스템으로 → { ok, code, why }
  eventStat: { send: (job) => ipcRenderer.invoke("event:send", job) },
  rental: { send: (job) => ipcRenderer.invoke("rental:send", job) }, // 대관 → 보고 앱 (11/10)
  capWatch: { add: (rec) => ipcRenderer.invoke("capwatch:add", rec) }, // 수량 관찰 기록 (11/13)
  revImg: { save: (job) => ipcRenderer.invoke("revimg:save", job), get: (left) => ipcRenderer.invoke("revimg:get", left), pick: (left) => ipcRenderer.invoke("revimg:pick", left), clear: (left) => ipcRenderer.invoke("revimg:clear", left) }, // 재방문 안내 이미지 (11/15) · 사장님 그림 '보낼사진_D-n' (11/16)
  // 재방문 안내 → 네이버 톡톡 보내기 (11/16): run({ dry, list:[{key, name, phone, left}], text:{5, 3} }) · 진행은 onProgress · 끝은 onDone
  talkSend: {
    run: (req) => ipcRenderer.invoke("talksend:run", req),
    status: () => ipcRenderer.invoke("talksend:status"),
    stop: () => ipcRenderer.invoke("talksend:stop"),
    setHome: () => ipcRenderer.invoke("talksend:setHome"),
    onProgress: (cb) => ipcRenderer.on("talksend:progress", (_e, v) => cb(v)),
    onDone: (cb) => ipcRenderer.on("talksend:done", (_e, v) => cb(v)),
  },
  // 새 판 저절로 바꾸기 (11/16): 상태 · [지금 확인] · [지금 바꾸기] · [30분 뒤에] · 바뀔 때마다 onState
  update: {
    status: () => ipcRenderer.invoke("update:status"),
    check: () => ipcRenderer.invoke("update:check"),
    apply: (o) => ipcRenderer.invoke("update:apply", o || {}), // { force: true } = 맨 위 [새 판 바로 적용] (12/01)
    later: () => ipcRenderer.invoke("update:later"),
    onState: (cb) => ipcRenderer.on("update:state", (_e, v) => cb(v)),
  },
  clip: (text) => ipcRenderer.invoke("clip:write", text), // 글 복사
  // 네이버 재고 자동 오픈 (사장님 10/20): 매일 오늘 + 30일 · 10:30 / 12:00 / 16:00 / 20:20 · [확인만] dry · [지금 한 번]
  stock: {
    run: (opts) => ipcRenderer.invoke("stock:run", opts),
    job: () => ipcRenderer.invoke("stock:job"),
    onDone: (cb) => ipcRenderer.on("stock:done", (_e, v) => cb(v)),
  },
  // 고객 메모 (사장님 10/20): 손님(전화번호)마다 메모 2줄 · 3자녀가정 · 블랙컨슈머 — 이 PC 에만 (해시로 찾음)
  notes: {
    get: (job) => ipcRenderer.invoke("notes:get", job),
    set: (job) => ipcRenderer.invoke("notes:set", job),
    list: () => ipcRenderer.invoke("notes:list"), // BC · 마일리지 SKIP 손님 목록 (사장님 10/26)
    patch: (job) => ipcRenderer.invoke("notes:patch", job), // 목록에서 { id, bc?, sk? }
  },
  // 현장 POS 고객 데이터베이스 (사장님 11/26): 데스크가 모은 손님 장부 글 그대로 — 이 PC 앱 폴더 customer-db.json 에만
  cdb: {
    load: () => ipcRenderer.invoke("cdb:load"),
    save: (text) => ipcRenderer.invoke("cdb:save", text),
    onSynced: (cb) => ipcRenderer.on("cdb:synced", (_e, v) => cb(v)), // 사무실 PC: 현장 POS 에서 고객 데이터베이스를 받음 (11/27)
  },
  // 근무자 메모장 (V2.0): 평일 ↔ 주말 전달 · 근무자마다 메모 — 이 PC 에만
  memo: {
    get: () => ipcRenderer.invoke("memo:get"),
    set: (d) => ipcRenderer.invoke("memo:set", d),
  },
  // 방문 이벤트 참여자 기록 (이용완료마다 한 줄 · 10/14) — 앱 폴더 + 바탕화면 '아스타나키즈-이벤트' 두 곳 · 지우지 않음
  ledger: {
    load: (from) => ipcRenderer.sendSync("ledger:load", from), // 두 곳을 합친 글 (빠진 쪽은 채움)
    add: (from, line) => ipcRenderer.sendSync("ledger:add", from, line), // → { app, desk } 저장됐나
    csv: (from, text) => ipcRenderer.send("ledger:csv", from, text), // 바탕화면 엑셀 정리본
    dirs: () => ipcRenderer.sendSync("ledger:dirs"),
    open: () => ipcRenderer.invoke("ledger:open"), // 바탕화면 폴더 열기
    onSynced: (cb) => ipcRenderer.on("ledger:synced", (_e, v) => cb(v)), // 사무실 PC: 현장 POS 에서 재방문 장부를 받음 (11/19)
  },
  print: {
    list: () => ipcRenderer.invoke("print:list"),
    html: (job) => ipcRenderer.invoke("print:html", job),
    cut: (name) => ipcRenderer.invoke("print:cut", name),
    ports: () => ipcRenderer.invoke("print:ports"),
    escpos: (job) => ipcRenderer.invoke("print:escpos", job),
    drawer: (job) => ipcRenderer.invoke("print:drawer", job), // 현금통 열기 (환전 오픈) { mode, port, baud, deviceName }
  },
  config: {
    get: () => ipcRenderer.invoke("config:get"),
    set: (patch) => ipcRenderer.invoke("config:set", patch),
  },
  // 두 PC 연결 (사장님 11/06): 현장 POS ↔ 사무실 PC — 역할 · 연결 코드 · 상태 · 키 현황 (desk-sync.js)
  sync: {
    role: () => ipcRenderer.sendSync("sync:role"), // 켤 때 역할 "pos" · "office" · ""
    get: () => ipcRenderer.invoke("sync:get"),
    set: (job) => ipcRenderer.invoke("sync:set", job), // { role } · { code } · { newCode: true }
    relaunch: () => ipcRenderer.invoke("sync:relaunch"),
    snap: (s) => ipcRenderer.send("sync:snap", s), // 현장 POS: 키 현황
    cmd: (act, args) => ipcRenderer.invoke("sync:cmd", { act, args }), // 사무실 PC: 현장 POS 에 시킴 (지난 예약 이용완료 처리 — 12/05) → { ok, id, why }
    ack: (id, ok, msg) => ipcRenderer.send("sync:ack", { id, ok, msg }), // 현장 POS: 사무실 명령 결과
    on: (ch, cb) => { if (["settings", "memo", "snap", "status", "cmd", "ack"].includes(ch)) ipcRenderer.on("sync:" + ch, (_e, v) => cb(v)); },
  },
});
