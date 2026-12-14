/* CGA EMS — online server.
   Aik office password se login, aur sara data aik jagah (DATA_DIR/db.json) taake har browser
   par wahi data nazar aaye. Sirf aik npm package: @anthropic-ai/sdk (v61, AI assignments) — Node 18+.

   Environment:
     EMS_PASSWORD  (zaroori) office ka password, kam az kam 8 characters
     DATA_DIR      data ka folder (Render disk: /var/data). Default: ./data
     PORT          default 3000
     ANTHROPIC_API_KEY  (v61, optional) AI assignments — iske baghair assignments khud likh kar haath se mark hote hain
*/
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const PASSWORD = process.env.EMS_PASSWORD || "";
const DB_FILE = path.join(DATA_DIR, "db.json");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const FILES_DIR = path.join(DATA_DIR, "files");     // v27: expense receipts (tasveer / PDF)
const FEE_RCPT_DIR = path.join(DATA_DIR, "fee-receipts");   // v43: parents ki app se bheji fee receipts
const MAX_FILE = 8 * 1024 * 1024;
const FILE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
const EXT_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };
const KEEP_BACKUPS = 45;                      // din
const MAX_BODY = 60 * 1024 * 1024;            // photos ke saath bhi kaafi
const SESSION_DAYS = 30;

if (PASSWORD.length < 8) {
  console.error("Set EMS_PASSWORD (at least 8 characters). Render: service → Environment.");
  process.exit(1);
}
fs.mkdirSync(BACKUP_DIR, { recursive: true });
fs.mkdirSync(FILES_DIR, { recursive: true });
fs.mkdirSync(FEE_RCPT_DIR, { recursive: true });

/* ---------- session cookie: password badalte hi purane login khud khatam ---------- */
const SECRET_FILE = path.join(DATA_DIR, ".secret");
if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
const SIGN_KEY = crypto.createHash("sha256").update(fs.readFileSync(SECRET_FILE, "utf8") + "|" + PASSWORD).digest();
const sign = (s) => crypto.createHmac("sha256", SIGN_KEY).update(s).digest("base64url");
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
/* v31: do roles — "exec" (Executive, office password = EMS_PASSWORD) aur "admin" (password Executive
   EMS ki Settings se rakhta hai; PBKDF2 hash DB.settings.adminAuth mein). Admin ka token us hash ke
   tag se bandha hai — password badla to sab admin logins khatam. */
/* v32: teesra role "feeadmin" — admin jaisa, magar Fee / Billing bhi (password settings.feeAdminAuth).
   Aam "admin" ko fees ka koi data nahi jata. */
const ROLE_AUTH = { admin: "adminAuth", feeadmin: "feeAdminAuth" };
function newToken(role, tag) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  if (ROLE_AUTH[role]) return `${role}.${exp}.${tag}.${sign(`ems|${role}|${exp}|${tag}`)}`;
  return `${exp}.${sign("ems|" + exp)}`;
}
function cookies(req) {
  const out = {};
  String(req.headers.cookie || "").split(";").forEach((c) => {
    const i = c.indexOf("=");
    if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return out;
}
/* v36: Teacher — har teacher ka apna Login ID + password (Executive Settings → Logins se rakhta hai;
   PBKDF2 hash employee.login mein). Token mein teacher ki id; password badla ya login band → token khatam. */
function teacherToken(e) {
  const exp = Date.now() + SESSION_DAYS * 864e5, tag = e.login.hash.slice(0, 12);
  return `teacher.${e.id}.${exp}.${tag}.${sign(`ems|teacher|${e.id}|${exp}|${tag}`)}`;
}
/* v102: Admin / Fee Admin ke apne naam wale login (har shakhs ka Login ID + password) — token mein employee id */
const STAFF_ROLES = ["admin", "feeadmin"];
/* v105: staff ki shift (coordinator) — Morning / Evening; khali = dono. Doosri shift ki student attendance / class attendance /
   classes-taken na bheji jati hai na un ke save se badalti hai */
const SHIFTS = ["Morning", "Evening"];
const scopeOf = (sid) => { const e = sid && ((dbNow() || {}).employees || []).find((x) => x.id === sid); return e && SHIFTS.includes(e.scope) ? e.scope : ""; };
const shiftMap = (d) => new Map((d.students || []).map((st) => [st.id, st.shift]));
function scopeData(d, scope) {
  const sm = shiftMap(d), att = {};
  Object.entries(d.attendance || {}).forEach(([dt, day]) => { const o = {}; Object.entries(day || {}).forEach(([sid, r]) => { if (sm.get(sid) === scope) o[sid] = r; }); att[dt] = o; });
  d.attendance = att;
  d.classAtt = (d.classAtt || []).filter((c) => c && c.shift === scope);
  d.classLog = Object.fromEntries(Object.entries(d.classLog || {}).map(([dt, day]) => [dt, Object.fromEntries(Object.entries(day || {}).filter(([k]) => k.startsWith(scope + "|")))]));
  return d;
}
const STAFF_LABEL = { admin: "Admin", feeadmin: "Fee Admin" };
function staffToken(e) {
  const exp = Date.now() + SESSION_DAYS * 864e5, tag = e.login.hash.slice(0, 12);
  return `staff.${e.id}.${exp}.${tag}.${sign(`ems|staff|${e.id}|${exp}|${tag}`)}`;
}
const staffById = (id) => ((dbNow() || {}).employees || []).find((e) => e.id === id && STAFF_ROLES.includes(e.access) && e.login && e.login.hash);
const teacherById = (id) => ((dbNow() || {}).employees || []).find((e) => e.id === id && e.category === "Teacher" && e.login && e.login.hash);
/* v78: → {e} ya {why} — "noid" (ye Login ID kisi ka nahi), "off" (employee Teacher category mein nahi), "pw" (password ghalat) */
const teacherKey = (user) => String(user || "").trim().toLowerCase().replace(/\s+/g, "");
function teacherLogin(user, pw) {
  const u = teacherKey(user);
  const any = u && ((dbNow() || {}).employees || []).find((x) => x.login && x.login.hash && x.login.user === u);
  if (!any) return { why: "noid" };
  /* v102: naam wala staff login — employee.access "admin" / "feeadmin" (Executive Settings → Logins se) */
  const role = STAFF_ROLES.includes(any.access) ? any.access : any.category === "Teacher" ? "teacher" : null;
  if (!role) return { why: "off", e: any };
  const a = any.login, p = String(pw || "");
  const h = crypto.pbkdf2Sync(p, Buffer.from(a.salt, "hex"), +a.iter || 100000, 32, "sha256").toString("hex");
  if (safeEq(h, a.hash)) return { ok: true, e: any, role };
  /* phone keyboard ne aakhir mein space laga di ho */
  if (p !== p.trim() && safeEq(crypto.pbkdf2Sync(p.trim(), Buffer.from(a.salt, "hex"), +a.iter || 100000, 32, "sha256").toString("hex"), a.hash)) return { ok: true, e: any, role };
  return { why: "pw", e: any };
}
/* → {role, tid} ya null */
function authed(req) {
  const parts = String(cookies(req).ems_s || "").split(".");
  if (parts.length === 2) {                                   // Executive (purana format bhi yahi)
    const [exp, sig] = parts;
    return !!exp && !!sig && +exp > Date.now() && safeEq(sig, sign("ems|" + exp)) ? { role: "exec" } : null;
  }
  if (parts.length === 4 && ROLE_AUTH[parts[0]]) {
    const [role, exp, tag, sig] = parts;
    if (!(+exp > Date.now()) || !safeEq(sig, sign(`ems|${role}|${exp}|${tag}`))) return null;
    const a = roleAuth(role);
    return a && a.hash.startsWith(tag) ? { role } : null;
  }
  if (parts.length === 5 && parts[0] === "staff") {
    const [, sid, exp, tag, sig] = parts;
    if (!(+exp > Date.now()) || !safeEq(sig, sign(`ems|staff|${sid}|${exp}|${tag}`))) return null;
    const e = staffById(sid);
    return e && e.login.hash.startsWith(tag) ? { role: e.access, sid, scope: SHIFTS.includes(e.scope) ? e.scope : "" } : null;
  }
  if (parts.length === 5 && parts[0] === "teacher") {
    const [, tid, exp, tag, sig] = parts;
    if (!(+exp > Date.now()) || !safeEq(sig, sign(`ems|teacher|${tid}|${exp}|${tag}`))) return null;
    const e = teacherById(tid);
    return e && e.login.hash.startsWith(tag) ? { role: "teacher", tid } : null;
  }
  return null;
}
function roleAuth(role) {
  const d = dbNow();
  const a = d && d.settings && d.settings[ROLE_AUTH[role]];
  return a && a.hash && a.salt ? a : null;
}
function rolePwOk(role, pw) {
  const a = roleAuth(role);
  if (!a || String(pw).length < 8) return false;
  const h = crypto.pbkdf2Sync(String(pw), Buffer.from(a.salt, "hex"), +a.iter || 100000, 32, "sha256").toString("hex");
  return safeEq(h, a.hash);
}
/* ================= v44: FEE ADMIN — 4 digit code =================
   Executive Settings se code rakhta hai (PBKDF2 hash settings.feeAdminCode). Jab tak Fee Admin code nahi
   likhta, server use Admin jaisa data deta hai (fees, receipts, income/expense nahi). Code sahi → 30 minute
   ke liye "ems_u" cookie, jo isi login aur isi code se bandhi hai. */
const UNLOCK_MIN = 30;
const feeCode = () => { const c = ((dbNow() || {}).settings || {}).feeAdminCode; return c && c.hash && c.salt ? c : null; };
const sessSig = (req) => String(cookies(req).ems_s || "").split(".").pop();
function feeUnlocked(req) {
  const c = feeCode(); if (!c) return { on: true, exp: 0, gated: false };
  const [exp, tag, sig] = String(cookies(req).ems_u || "").split(".");
  const ok = !!exp && +exp > Date.now() && c.hash.startsWith(tag || "x") && !!sig && safeEq(sig, sign(`unlock|${exp}|${tag}|${sessSig(req)}`));
  return { on: ok, exp: ok ? +exp : 0, gated: true };
}
function codeOk(code) {
  const c = feeCode(); if (!c || !/^\d{4}$/.test(String(code))) return false;
  const h = crypto.pbkdf2Sync(String(code), Buffer.from(c.salt, "hex"), +c.iter || 100000, 32, "sha256").toString("hex");
  return safeEq(h, c.hash);
}

/* Admin / Fee Admin ko hisaab-kitaab nahi jata: income/expense, salaries, teacher pay, login hashes.
   Aam Admin ko fees bhi nahi: challans, students ki monthly fee, one-time charges, subject fees. */
const redactCache = {};
const keyOf = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
/* v102: staff KPIs / to-do — har shakhs ko sirf apne (sid); bina naam wale shared admin login ko kisi ke nahi */
const { feeCountStats } = require("./fee-stats");
/* v120: staff ko fee collection ki sirf ginti (challans issued / wasool) — is aur pichle mahine ki, shift-wise */
function feeStatsFor(d) {
  const today = pktToday(), cur = today.slice(0, 7), [y, mo] = cur.split("-").map(Number), prev = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  const sm = new Map((d.students || []).map((st) => [st.id, st.shift]));
  const endP = new Set((d.students || []).filter((st) => st && st.feeMonthEnd).map((st) => st.id)), isEnd = (id) => endP.has(id);   // v162
  return { [cur]: feeCountStats(d.fees, (id) => sm.get(id), cur, today, isEnd), [prev]: feeCountStats(d.fees, (id) => sm.get(id), prev, today, isEnd) };
}
function withStaff(text, sid) {
  if (!text.startsWith("{") || text === "{}") return text;
  const d = dbNow() || {};
  /* v120: apne kaam + jo kaam is ne doosron ko diye (from) */
  /* v164: naam wale staff login ko saare staff ke KPIs (sirf dekhne ko — badalna sirf Executive, keepProtected) */
  const k = sid ? (d.staffKpis || []).filter((x) => x && x.sid) : [], t = sid ? (d.staffTasks || []).filter((x) => x && (x.sid === sid || x.from === sid)) : [];
  return text.slice(0, -1) + `,"staffKpis":${JSON.stringify(k)},"staffTasks":${JSON.stringify(t)},"feeStats":${JSON.stringify(feeStatsFor(d))}}`;
}
function dataFor(role, tid, sid) {
  if (role === "exec") return state.dataText;
  if (role !== "teacher") {
    const sc = scopeOf(sid);
    if (!sc) return withStaff(redacted(role, tid), sid);
    const ck = `${role}|${sc}`, c = redactCache[ck];
    if (!(c && c.v === state.version)) redactCache[ck] = { v: state.version, text: JSON.stringify(scopeData(JSON.parse(redacted(role, tid)), sc)) };
    return withStaff(redactCache[ck].text, sid);
  }
  return redacted(role, tid);
}
function redacted(role, tid) {
  const ck = role === "teacher" ? "teacher:" + tid : role;
  const c = redactCache[ck];
  if (c && c.v === state.version) return c.text;
  if (role === "teacher") {
    redactCache[ck] = { v: state.version, text: JSON.stringify(teacherView(JSON.parse(state.dataText) || {}, tid)) };
    return redactCache[ck].text;
  }
  const d = JSON.parse(state.dataText) || {};
  /* v44: Fee Admin (code se khula) ko Income / Expense bhi — salaries ke baghair */
  d.txns = role === "feeadmin" ? (d.txns || []).filter((t) => t.category !== SALARY_CAT) : [];
  d.classCosts = {};
  if (d.settings) { delete d.settings.adminAuth; delete d.settings.feeAdminAuth; delete d.settings.feeAdminCode; }
  (d.employees || []).forEach((e) => { delete e.salary; delete e.login; });
  delete d.staffKpis; delete d.staffTasks;                 // v102: withStaff apne wale jorta hai
  if (role === "admin") {
    d.fees = []; d.feeReceipts = [];
    (d.students || []).forEach((st) => { delete st.monthlyFee; delete st.charges; (st.subjects || []).forEach((x) => { delete x.fee; }); });
  }
  redactCache[ck] = { v: state.version, text: JSON.stringify(d) };
  return redactCache[ck].text;
}

/* ---------- v36: teacher ko sirf apni classes — tests, marks aur Evening class attendance ----------
   Teacher ki classes = Employees mein assign ki gayi (shift + class) + jin students ke subject par wo teacher laga hai. */
/* v48: Evening bacha 2 classes mein (course + course2) */
const O_MORNING = ["O1", "O2"];            // v94: Morning O Levels — subject-wise jaise Evening
const stuClasses = (st) => [st.course, st.shift === "Evening" ? st.course2 : ""].filter(Boolean);
/* v155: online bacha (mode Online) "Online|class" mein bhi — server ki taraf ijazat khuli rakhi (onsite bhi), list client tay karta hai */
const isOnlineSt = (st) => !!st && (st.mode === "Online" || st.shift === "Online");   // v190
const stuIn = (st, sh, c) => (sh === "Online" ? isOnlineSt(st) : st.shift === sh) && stuClasses(st).includes(c);
const stuKeyShift = (st) => (isOnlineSt(st) ? "Online" : st.shift);
/* v79: teacher sirf apni shift ki classes — Evening teacher ko Morning ki class kabhi nahi (chahe kisi Morning bache ke subject par
   us ka naam laga ho), aur ulta. Both / Online → dono shifts. */
const teachShifts = (e) => (!e || !e.shift ? ["Morning", "Evening"] : e.shift === "Morning" ? ["Morning"] : e.shift === "Evening" ? ["Evening"] : ["Morning", "Evening"]);
function teacherClasses(d, tid) {
  const me = (d.employees || []).find((e) => e.id === tid) || {}, ok = teachShifts(me);
  const cls = new Set((me.assignments || []).filter((a) => ok.includes(a.shift)).map((a) => a.shift + "|" + a.course));
  (d.students || []).forEach((st) => { const on = isOnlineSt(st); if (!on && !ok.includes(st.shift)) return;
    (st.subjects || []).forEach((x) => { if (x.teacherId === tid) stuClasses(st).forEach((c) => cls.add((on ? "Online" : st.shift) + "|" + c)); }); });   // v155
  return cls;
}
/* v46: teacher ke subjects har class mein — assignment ka subject, student ke subject par laga teacher,
   Create Exam mein chuna teacher, ya us ke naam ka test. Kisi class ki assignment bina subject ho → us class ke sab subjects. */
function teacherSubjects(d, tid, cls) {
  const me = (d.employees || []).find((e) => e.id === tid) || {};
  const map = new Map(), all = new Set();
  const add = (k, subj) => { if (!subj || (cls && !cls.has(k))) return; if (!map.has(k)) map.set(k, new Set()); map.get(k).add(keyOf(subj)); };
  (me.assignments || []).forEach((a) => { const k = a.shift + "|" + a.course; if (a.subject) add(k, a.subject); else all.add(k); });
  (d.students || []).forEach((st) => (st.subjects || []).forEach((x) => { if (x.teacherId === tid) stuClasses(st).forEach((c) => add(stuKeyShift(st) + "|" + c, x.name)); }));
  Object.entries((d.settings || {}).subjTeacher || {}).forEach(([key, t]) => { if (t !== tid) return; const [sh, c, sk] = key.split("|"); add(sh + "|" + c, sk); });
  (d.tests || []).forEach((t) => { if (t.teacherId === tid) add(t.shift + "|" + t.course, t.subject); });
  /* v60: class ke subjects kahin se bhi maloom hon to sirf wohi (bina-subject assignment ab poori class nahi kholti);
     kuch bhi maloom na ho tab hi poori class */
  return (k) => (map.has(k) ? map.get(k) : null);      // null = poori class
}
const subjHit = (set, name) => { const n = keyOf(name); for (const k of set) if (n === k || n.includes(k) || k.includes(n)) return true; return false; };
/* v87: Employees → Assign mein jo class + subject teacher ko diya hai us ka paper / homework us teacher ko hamesha — chahe paper par
   koi aur (purana / ghalat yaad rakha) teacher laga ho. Bina subject wali assignment par sirf bina-teacher papers (pehle jaisa). */
const asgCovers = (me, sh, c, subj) => !!me && (me.assignments || []).some((a) => a.shift === sh && a.course === c
  && teachShifts(me).includes(a.shift) && !!a.subject && (!subj || subjHit(new Set([keyOf(a.subject)]), subj)));
const meOf = (d, tid) => (d.employees || []).find((e) => e.id === tid) || null;
const testSeen = (t, tid, cls, me) => !!t && cls.has(t.shift + "|" + t.course) && (!t.teacherId || t.teacherId === tid || asgCovers(me, t.shift, t.course, t.subject));
const OWN_SH = ["Evening", "Online"];   // v194: Morning class attendance teachers ke paas nahi (v180 wapas)                         // v155: teacher apne test / class attendance Evening aur Online classes mein
const TEST_SH = ["Morning", "Evening", "Online"];             // v161: Morning teachers bhi apne test bana sakte hain
const testOwn = (t, tid, cls) => !!t && t.by === "teacher" && t.teacherId === tid && TEST_SH.includes(t.shift) && cls.has(t.shift + "|" + t.course);
const catOwn = (c, tid, cls) => !!c && c.teacherId === tid && OWN_SH.includes(c.shift || "Evening") && cls.has((c.shift || "Evening") + "|" + c.course);
/* v69: homework — teacher apni classes ka homework dekhta hai; apna banaya poora badal sakta hai,
   admin wale (bina teacher) mein sirf receival (done) update kar sakta hai, kisi aur teacher ka nahi chhoo sakta */
/* v70: teacher ko sirf is mahine ke active students — client wala activeIn / inMonth (roster + join + status) */
function activeNow(d) {
  const m = pktToday().slice(0, 7), RM = new Set();
  (d.students || []).forEach((s) => { if (s.roster) Object.keys(s.roster).forEach((k) => RM.add(k)); });
  const rm = [...RM].sort(), has = RM.has(m), lastR = rm.filter((k) => k < m).pop();
  const today = pktToday();
  return (s) => {
    if (s.joinMonth && m < s.joinMonth) return false;
    if (s.status === "Freeze" && (!s.statusSince || String(s.statusSince).slice(0, 10) <= today)) return false;   // v174: frozen bacha teacher ko nahi
    if (has) return !!(s.roster && s.roster[m] === "Active") || (s.joinMonth === m && !(s.roster && s.roster[m]) && s.status === "Active");
    if (lastR && s.roster && Object.keys(s.roster).length && !s.roster[lastR] && !Object.keys(s.roster).some((k) => k > lastR)) return false;
    if (s.doj && s.doj.slice(0, 7) > m) return false;
    return s.status === "Active" || !!(s.statusSince && s.statusSince.slice(0, 7) > m);
  };
}
const ptmSeen = (x, cls) => !!x && Array.isArray(x.classes) && x.classes.some((c) => cls.has("Morning|" + c));
const hwSeen = (h, tid, cls, me) => !!h && cls.has(h.shift + "|" + h.course) && (!h.teacherId || h.teacherId === tid || asgCovers(me, h.shift, h.course, h.subject));
/* v116: Skill Development groups (sirf Morning) — admin group banata hai, teacher lagata hai, bache (kisi bhi class ke) daalta hai.
   Teacher sirf apne group(s) ke bachon ki progress bharta hai — report card ke peeche wale page par chhapti hai. */
const PJ_STATUS = ["Upcoming", "In progress", "Completed"];
const dOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
function cleanProjects(L, me) {
  return (Array.isArray(L) ? L : []).filter((p) => p && p.id && String(p.title || "").trim()).slice(0, 100).map((p) => ({
    id: String(p.id).slice(0, 40), title: String(p.title).trim().slice(0, 200), detail: String(p.detail || "").slice(0, 1500),
    start: dOk(p.start), due: dOk(p.due), status: PJ_STATUS.includes(p.status) ? p.status : "Upcoming", doneOn: dOk(p.doneOn),
    outcome: String(p.outcome || "").slice(0, 1500), by: String(p.by || (me && me.name) || "").slice(0, 80), at: String(p.at || "").slice(0, 30) }));
}
/* v131: Skill Development — har class (period) ka update; id = date */
function cleanLessons(L, old, me) {
  const dOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
  const prev = new Map((Array.isArray(old) ? old : []).map((x) => [x.date, x]));
  const seen = new Set();
  return (Array.isArray(L) ? L : []).filter((x) => x && dOk(x.date) && !seen.has(x.date) && seen.add(x.date)).slice(-400).map((x) => {
    const rec = { id: x.date, date: x.date, status: x.status === "Cancelled" ? "Cancelled" : "Held", topic: String(x.topic || "").slice(0, 1500),
      work: String(x.work || "").slice(0, 500), next: String(x.next || "").slice(0, 500) };
    const o = prev.get(x.date);
    if (o && ["status", "topic", "work", "next"].every((k) => (o[k] || "") === rec[k])) return o;     // badla nahi
    return { ...rec, by: (me && me.name) || "", at: new Date().toISOString() };
  });
}
const myGroups = (d, tid) => (d.skillGroups || []).filter((g) => g && g.tid === tid);
const SK_LEVELS = ["Excellent", "Very Good", "Good", "Developing", "Needs Support"];
function teacherView(d, tid) {
  const cls = teacherClasses(d, tid), me = meOf(d, tid);
  const tests = (d.tests || []).filter((t) => testSeen(t, tid, cls, me));
  const ids = new Set(tests.map((t) => t.id));
  const s = d.settings || {}, subjOf = teacherSubjects(d, tid, cls);
  /* sirf apne subjects ke students — aur un ke subjects mein se sirf apne */
  /* jin classes mein teacher hai un mein se kisi mein bhi — aur un ke subjects mein se sirf apne */
  const keys = (st) => stuClasses(st).flatMap((c) => isOnlineSt(st) ? ["Online|" + c, st.shift + "|" + c] : [st.shift + "|" + c]).filter((k) => cls.has(k));   // v155
  /* v70: subject jis par koi aur teacher laga ho wo kabhi nahi; bina-subject class mein baqi sab, warna sirf apne */
  /* v87: bache ke subject par koi aur teacher laga ho magar Employees → Assign mein ye class + subject is teacher ka hai → is ka bhi */
  const mine = (st) => { const sets = keys(st).map(subjOf), L = (st.subjects || []).filter((x) => !x.teacherId || x.teacherId === tid
      || keys(st).some((k) => { const [sh, c] = k.split("|"); return asgCovers(me, sh, c, x.name); }));
    if (!sets.length || sets.some((x) => !x)) return L;
    return L.filter((x) => x.teacherId === tid || sets.some((set) => subjHit(set, x.name))); };
  const act = activeNow(d), today = pktToday(), since = new Date(Date.now() + 5 * 3600e3 - 7 * 864e5).toISOString().slice(0, 10);
  /* v94: Morning O1 / O2 bhi subject-wise (Evening ki tarah); baqi Morning classes poori. Subjects darj na hon to bacha dikhao. */
  const wholeK = (k) => k.startsWith("Morning|") && !O_MORNING.includes(k.slice(8));
  const noSubjO = (st) => st.shift === "Morning" && !(st.subjects || []).length && keys(st).some((k) => O_MORNING.includes(k.slice(8)));
  const grps = myGroups(d, tid), grpS = new Set(grps.flatMap((g) => g.studentIds || []));
  const students = (d.students || []).filter((st) => act(st) && ((keys(st).length && (keys(st).some((k) => wholeK(k) || !subjOf(k)) || noSubjO(st) || mine(st).length)) || grpS.has(st.id)));
  /* teacher ke apne subjects — Create test / homework ki list mein sirf yehi */
  const mySub = new Set();
  [...cls].forEach((k) => { const x = subjOf(k); if (x) x.forEach((v) => mySub.add(v)); });
  students.forEach((st) => mine(st).forEach((x) => mySub.add(keyOf(x.name))));
  ((d.employees || []).find((e) => e.id === tid) || {}).assignments?.forEach((a) => { if (a.subject) mySub.add(keyOf(a.subject)); });
  return {
    /* v60: Morning class ke sab bache khud (class se); Evening mein sirf apne subject wale (client wahi hisaab lagata hai) */
    students: students.map((st) => ({
      id: st.id, name: st.name, regNo: st.regNo, course: st.course, course2: st.course2, shift: st.shift, status: st.status, mode: st.mode, onlineType: st.onlineType || "",
      statusSince: st.statusSince, doj: st.doj, joinMonth: st.joinMonth, roster: st.roster, group: st.group,
      subjects: mine(st).map((x) => ({ name: x.name, teacherId: x.teacherId || "" })),
      hasSubj: (st.subjects || []).length > 0 })),      // v84: bache ke subjects maloom hain (teacher ko sirf apne wale bheje jate hain)
    /* v46: apni KPI checklist aur class audits — live KPI ke liye (sirf parhne ko) */
    kpis: (d.kpis || []).filter((k) => k.teacherId === tid),
    employees: (d.employees || []).filter((e) => e.id === tid).map((e) => e.id === tid      // v70: sirf apna record
      ? { id: e.id, name: e.name, category: e.category, shift: e.shift, teach: e.teach, assignments: (e.assignments || []).filter((a) => teachShifts(e).includes(a.shift) || (a.shift === "Online" && cls.has("Online|" + a.course))), online: !!e.online, schedule: e.schedule || {},
          /* v60: har class mein teacher ke subjects (null = subject maloom nahi, poori class) */
          scope: Object.fromEntries([...cls].map((k) => { const x = subjOf(k); return [k, x ? [...x] : null]; })) }
      : { id: e.id, name: e.name, category: e.category, shift: e.shift, online: !!e.online }),
    tests, exams: (d.exams || []).filter((e) => ids.has(e.testId)),
    classAtt: (d.classAtt || []).filter((c) => catOwn(c, tid, cls)),
    /* v71: admin ka "class li / nahi li" record — sirf is teacher ki entries (key = shift|class|subject|teacherId); teacherMerge ise nahi leta */
    classLog: Object.fromEntries(Object.entries(d.classLog || {}).map(([dt, day]) => [dt, Object.fromEntries(Object.entries(day || {}).filter(([k, v]) => k.endsWith("|" + tid) || (v && v.sub === tid)))])   // v133: substitute wali classes bhi
      .filter(([, day]) => Object.keys(day).length)),
    subjects: (d.subjects || []).filter((x) => x && mySub.has(keyOf(x.name))),       // sirf wahi subject, milte-julte nahi
    /* v70: inquiry ki demo class jo is teacher ke saath rakhi gayi — sirf naam / class / waqt (phone nahi) */
    inquiries: (d.inquiries || []).filter((i) => i && i.demo && i.demo.teacherId === tid && String(i.demo.date || "") >= since)
      .map((i) => ({ id: i.id, name: i.name, course: i.course, shift: i.shift, mode: i.mode, stage: i.stage, date: i.date, log: [], demo: i.demo })),
    fees: [], txns: [], homework: (d.homework || []).filter((h) => hwSeen(h, tid, cls, me)), inventory: [], issues: [], attendance: {},
    /* v41: sirf apni staff attendance — dekhne ke liye; teacherMerge ise kabhi nahi leta */
    empAttendance: Object.fromEntries(Object.entries(d.empAttendance || {}).filter(([, day]) => day && day[tid]).map(([dt, day]) => [dt, { [tid]: day[tid] }])),
    /* v92: PTM — sirf Morning, sirf apni classes; apni entries (haazri + remarks); parents ka feedback sirf admin ke liye */
    ptms: (d.ptms || []).filter((x) => ptmSeen(x, cls)).map((x) => ({ id: x.id, title: x.title, date: x.date, from: x.from || "", to: x.to || "",
      shift: "Morning", note: x.note || "", classes: (x.classes || []).filter((c) => cls.has("Morning|" + c)),
      entries: Object.fromEntries(Object.entries(x.entries || {}).filter(([k]) => k.endsWith("|" + tid))), feedback: {} })),
    /* v106: teacher ke bheje hue student remarks / issues (Executive approve karta hai) — sirf apne */
    stuNotes: (d.stuNotes || []).filter((n) => n && n.tid === tid),
    holidays: (d.holidays || []).filter((h) => h && h.from),                                            // v160: public holidays (sirf dekhne ko)
    skillGroups: grps,
    syllabus: (d.syllabus || []).filter((x) => x && x.tid === tid),                                     // v143: apne syllabus trackers
    concerns: (d.concerns || []).filter((c) => c && c.assignTo === tid),                                // v134: sirf is teacher ko assign kiye hue                                                                                  // v116
    skillDev: (d.skillDev || []).filter((x) => x && grps.some((g) => g.id === x.groupId)),
    classCosts: {}, parentAccess: [], studentAccess: [], parentMsgs: [], audits: (d.audits || []).filter((a) => a.teacherId === tid), counters: d.counters || {},
    settings: { name: s.name, addr: s.addr, phone: s.phone, logo: s.logo, latePolicy: s.latePolicy, absZero: s.absZero },
  };
}
/* Teacher ke save se sirf us ke apne hisse badalte hain — baaki sab server wala hi rehta hai */
function teacherMerge(data, tid) {
  const cur = JSON.parse(state.dataText) || {};
  const cls = teacherClasses(cur, tid), me = meOf(cur, tid);
  const arr = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === "object" && y.id) : []);
  const curTests = arr(cur.tests), curById = new Map(curTests.map((t) => [t.id, t]));
  const tests = curTests.filter((t) => !testOwn(t, tid, cls))
    .concat(arr(data.tests).filter((t) => testOwn(t, tid, cls) && (!curById.has(t.id) || testOwn(curById.get(t.id), tid, cls)))
      .map((t) => { const o = curById.get(t.id), x = { ...t }; delete x.marksDue; if (o && o.marksDue) x.marksDue = o.marksDue; return x; }));   // v93: deadline sirf admin
  /* v181: exam paper (admin ka banaya) — paper ka teacher sirf syllabus likh / badal sakta hai */
  { const newT = new Map(arr(data.tests).map((t) => [t.id, t]));
    const paperMine = (t) => t.examId && cls.has(t.shift + "|" + t.course) && (t.teacherId === tid || !t.teacherId || asgCovers(me, t.shift, t.course, t.subject));
    tests.forEach((t, i) => { if (testOwn(t, tid, cls) || !paperMine(t)) return; const n = newT.get(t.id);
      if (!n || typeof n.syllabus !== "string" && n.syllabus !== undefined) return;
      const v = String(n.syllabus || "").trim().slice(0, 4000); if (v === String(t.syllabus || "")) return;
      const x = { ...t, sylAt: new Date().toISOString(), sylBy: tid }; if (v) x.syllabus = v; else delete x.syllabus; tests[i] = x; }); }
  const outIds = new Set(tests.map((t) => t.id));
  const gone = new Set(curTests.filter((t) => !outIds.has(t.id)).map((t) => t.id));        // teacher ne apna test hataya
  const testOf = new Map(tests.map((t) => [t.id, t]));
  const stu = new Map((cur.students || []).map((st) => [st.id, st]));
  const vis = (e) => { const t = e && testOf.get(e.testId); return !!t && testSeen(t, tid, cls, me); };
  /* v153: bacha abhi is class mein ho, ya paper mein haath se shamil (include), ya paper ki tareekh par class history mein ye class */
  const wasIn = (st, t) => (st.classHist || []).some((h) => h && h.course === t.course && (h.shift || st.shift) === t.shift);
  const fits = (e) => { const t = testOf.get(e.testId), st = stu.get(e.studentId);
    return !!st && (stuIn(st, t.shift, t.course) || (Array.isArray(t.include) && t.include.includes(st.id)) || wasIn(st, t)); };
  const curEx = arr(cur.exams), curExById = new Map(curEx.map((e) => [e.id, e]));
  /* v93: marks ka pehla waqt (deadline / KPI) server tay karta hai — teacher badal nahi sakta */
  const curByStu = new Map(curEx.map((e) => [e.testId + "|" + e.studentId, e]));
  const stamp = (e) => { const o = curExById.get(e.id) || curByStu.get(e.testId + "|" + e.studentId);
    const first = o ? o.firstAt || o.savedAt || "" : new Date().toISOString();
    return { ...e, firstAt: first || undefined }; };
  /* v153: jo marks teacher badal hi nahi sakta (bacha is waqt class mein nahi — e.g. ghalti se doosri class mein) wo server wale hi rehte hain.
     Pehle aise marks teacher ke har save par mit jate the. */
  const exams = curEx.filter((e) => !gone.has(e.testId) && (!vis(e) || !fits(e)))
    .concat(arr(data.exams).filter((e) => vis(e) && fits(e) && (!curExById.has(e.id) || vis(curExById.get(e.id)))).map(stamp));
  const curCa = arr(cur.classAtt), curCaById = new Map(curCa.map((c) => [c.id, c]));
  const classAtt = curCa.filter((c) => !catOwn(c, tid, cls))
    .concat(arr(data.classAtt).filter((c) => catOwn(c, tid, cls) && (!curCaById.has(c.id) || catOwn(curCaById.get(c.id), tid, cls))));
  /* v69: homework */
  const inCls = (h) => new Set((cur.students || []).filter((st) => stuIn(st, h.shift, h.course)).map((st) => st.id));
  const cleanDone = (h, done) => { const ok = inCls(h), out = {};
    if (done && typeof done === "object") for (const k of Object.keys(done)) if (ok.has(k) && done[k]) out[k] = typeof done[k] === "string" ? done[k].slice(0, 10) : true;
    return out; };
  /* v153: jo bacha is waqt class mein nahi us ka purana "done" / "absent" server wala hi rahe (teacher ke save se na mitay) */
  const keepOut = (h, cleaned, old) => { const ok = inCls(h), out = { ...cleaned };
    if (old && typeof old === "object") for (const k of Object.keys(old)) if (!ok.has(k) && old[k]) out[k] = old[k];
    return out; };
  /* v173: quality — sirf jama shuda bachon ki, sirf maloom codes */
  const HWQ = new Set(["good", "incomplete", "poor", "messy", "copied"]);
  const cleanQ = (h, q, done) => { const ok = inCls(h), out = {};
    if (q && typeof q === "object") for (const k of Object.keys(q)) if (ok.has(k) && done[k] && HWQ.has(q[k])) out[k] = q[k];
    return out; };
  const withQ = (o, h, n, old) => { const q = keepOut(h, cleanQ(h, n.quality, o.done), old); if (Object.keys(q).length) o.quality = q; else delete o.quality; return o; };
  const curHw = arr(cur.homework), newHw = new Map(arr(data.homework).map((h) => [h.id, h]));
  const homework = [];
  curHw.forEach((h) => {
    if (!hwSeen(h, tid, cls, me)) return homework.push(h);
    const n = newHw.get(h.id);
    if (!n) { if (h.teacherId !== tid) homework.push(h); return; }               // apna hi delete ho sakta hai
    if (h.teacherId === tid && hwSeen(n, tid, cls)) return homework.push(withQ({ ...n, teacherId: tid, by: "teacher", done: keepOut(n, cleanDone(n, n.done), h.done), absent: keepOut(n, cleanDone(n, n.absent), h.absent) }, n, n, h.quality));
    homework.push(withQ({ ...h, done: keepOut(h, cleanDone(h, n.done), h.done), absent: keepOut(h, cleanDone(h, n.absent), h.absent), checkedOn: n.checkedOn || h.checkedOn }, h, n, h.quality));   // sirf receival (v132: + absent)
  });
  const curIds = new Set(curHw.map((h) => h.id));
  newHw.forEach((n) => { if (!curIds.has(n.id) && hwSeen({ ...n, teacherId: tid }, tid, cls)) homework.push(withQ({ ...n, teacherId: tid, by: "teacher", done: cleanDone(n, n.done), absent: cleanDone(n, n.absent) }, n, n, null)); });
  /* v92: PTM — teacher sirf apni entries ("<studentId>|<tid>") apni Morning classes ke bachon ke liye; PTM khud admin ka */
  const newPtm = new Map(arr(data.ptms).map((x) => [x.id, x]));
  const ptms = arr(cur.ptms).map((x) => {
    const n = newPtm.get(x.id);
    if (!n || !ptmSeen(x, cls)) return x;
    const mine = new Set((cur.students || []).filter((st) => st.shift === "Morning" && st.status !== "Left"
      && (x.classes || []).some((c) => cls.has("Morning|" + c) && stuIn(st, "Morning", c))).map((st) => st.id));
    const entries = Object.fromEntries(Object.entries(x.entries || {}).filter(([k]) => !k.endsWith("|" + tid)));
    Object.entries(n.entries && typeof n.entries === "object" ? n.entries : {}).forEach(([k, v]) => {
      const [sid, t] = k.split("|");
      if (t !== tid || !mine.has(sid) || !v || typeof v !== "object") return;
      entries[k] = { met: v.met === "Y" ? "Y" : v.met === "N" ? "N" : "", who: String(v.who || "").slice(0, 30), remark: String(v.remark || "").slice(0, 1000),
        at: String(v.at || "").slice(0, 30), tname: String(v.tname || "").slice(0, 80) };
    });
    return { ...x, entries };
  });
  /* v106: remark / issue requests — teacher naya bhej sakta hai (apni classes ke bache), apna pending badal / hata sakta hai;
     faisla (approve / reject) sirf Executive ka */
  const stuOk = (sid) => { const st = (cur.students || []).find((x) => x.id === sid); return !!st && st.status !== "Left" && stuClasses(st).some((c) => cls.has(st.shift + "|" + c)); };
  const NT = ["Behaviour", "Issue", "Remark", "Appreciation", "Academic concern"];
  const curN = arr(cur.stuNotes), newN = new Map(arr(data.stuNotes).map((n) => [n.id, n]));
  const stuNotes = [];
  curN.forEach((n) => {
    if (n.tid !== tid || n.status !== "pending") return stuNotes.push(n);
    const x = newN.get(n.id); if (!x) return;                                   // apna pending hataya
    stuNotes.push({ ...n, type: NT.includes(x.type) ? x.type : n.type, note: String(x.note || n.note).slice(0, 1500) });
  });
  newN.forEach((x, id) => { if (curN.some((n) => n.id === id) || !stuOk(x.studentId) || String(x.note || "").trim().length < 3) return;
    const st = (cur.students || []).find((y) => y.id === x.studentId);
    stuNotes.push({ id, studentId: st.id, studentName: st.name, tid, byName: (me && me.name) || "", type: NT.includes(x.type) ? x.type : "Remark",
      note: String(x.note).trim().slice(0, 1500), at: new Date().toISOString(), status: "pending" }); });
  /* v116: Skill Development Progress — sirf apne group(s) ke bache; id = "<studentId>|<YYYY-MM>|<groupId>"; groups khud admin ke */
  const gr = myGroups(cur, tid), gOf = new Map(gr.map((g) => [g.id, g]));
  const skOk = (x) => { const g = gOf.get(x.groupId); return !!g && (g.studentIds || []).includes(x.studentId); };
  const newSk = new Map(arr(data.skillDev).map((x) => [x.id, x]));
  const skillDev = arr(cur.skillDev).filter((x) => !gOf.has(x.groupId) || (!newSk.has(x.id) && x.tid !== tid));   // apna hi hata sakta hai
  newSk.forEach((x) => {
    if (!skOk(x) || !/^\d{4}-\d{2}$/.test(String(x.month || "")) || x.id !== x.studentId + "|" + x.month + "|" + x.groupId) return;
    const ratings = {};
    Object.entries(x.ratings && typeof x.ratings === "object" ? x.ratings : {}).slice(0, 30).forEach(([k, v]) => { if (SK_LEVELS.includes(v)) ratings[String(k).slice(0, 80)] = v; });
    const note = String(x.note || "").slice(0, 1500), o = arr(cur.skillDev).find((y) => y.id === x.id);
    if (o && o.note === note && JSON.stringify(o.ratings || {}) === JSON.stringify(ratings)) return skillDev.push(o);     // badla nahi — likhne wala wohi
    skillDev.push({ id: x.id, studentId: x.studentId, month: x.month, groupId: x.groupId, ratings, note, tid, by: (me && me.name) || "", at: new Date().toISOString() });
  });
  /* v119: group ke projects — teacher sirf apne group(s) ke projects badal sakta hai (group ka naam / bache / teacher admin ka) */
  const newG = new Map(arr(data.skillGroups).map((g) => [g.id, g]));
  const skillGroups = arr(cur.skillGroups).map((g) => (g.tid === tid && newG.has(g.id) ? { ...g, projects: cleanProjects(newG.get(g.id).projects, me), lessons: cleanLessons(newG.get(g.id).lessons, g.lessons, me) } : g));
  const concerns = concernMerge(cur, data, tid, (me && me.name) || "");      // v134
  /* v143: syllabus tracker — teacher sirf apni class (Shift|Class) ke apne tracker bana / badal / hata sakta hai */
  const curSy = arr(cur.syllabus), newSy = new Map(arr(data.syllabus).filter((x) => x && x.id).map((x) => [x.id, x]));
  const syllabus = curSy.filter((x) => x.tid !== tid || newSy.has(x.id)).map((x) => (x.tid === tid ? cleanSyllabus(newSy.get(x.id), tid, me) : x)).filter(Boolean);
  newSy.forEach((x, id) => { if (!curSy.some((y) => y.id === id) && cls.has(String(x.shift) + "|" + String(x.course))) { const c = cleanSyllabus(x, tid, me); if (c) syllabus.push(c); } });
  /* v170: teacher apne audit par sirf "parh liya" (seenByTeacher) likh sakta hai — baqi audit server wala hi */
  const seenA = new Map(arr(data.audits).filter((x) => x.teacherId === tid && /^\d{4}-\d{2}-\d{2}$/.test(String(x.seenByTeacher || ""))).map((x) => [x.id, x.seenByTeacher]));
  const audits = arr(cur.audits).map((x) => (x.teacherId === tid && !x.seenByTeacher && seenA.has(x.id) ? { ...x, seenByTeacher: seenA.get(x.id) } : x));
  /* v188: teacher apni ONLINE classes ka timetable khud rakhta hai — sirf apne record ki "Online" assignments (jin online classes mein us ke bache hain) */
  { const me0 = (cur.employees || []).find((e) => e.id === tid), nw = arr(data.employees).find((e) => e.id === tid) || (Array.isArray(data.employees) ? data.employees.find((e) => e && e.id === tid) : null);
    if (me0 && nw && Array.isArray(nw.assignments)) {
      const okT = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || "")), clean = [];
      nw.assignments.forEach((a) => { if (!a || a.shift !== "Online" || !cls.has("Online|" + a.course) || clean.length >= 40) return;
        const dl = (Array.isArray(a.dayList) ? a.dayList : []).map(Number).filter((d) => d >= 0 && d <= 6);
        const slots = {}; if (a.slots && typeof a.slots === "object") Object.entries(a.slots).forEach(([d, sl]) => { if (dl.includes(+d) && sl && okT(sl.from)) slots[d] = { from: sl.from, to: okT(sl.to) ? sl.to : "" }; });
        if (!dl.length || !okT(a.from)) return;
        const one = a.stu && (cur.students || []).find((st) => st.id === a.stu && isOnlineSt(st) && (st.subjects || []).some((x) => x.teacherId === tid));   // v189: one-to-one bacha
        if (a.stu && !one) return;
        clean.push({ course: a.course, shift: "Online", ...(a.subject ? { subject: String(a.subject).slice(0, 60) } : {}), ...(one ? { stu: one.id, stuName: String(one.name || "").slice(0, 60) } : {}), dayList: dl, days: String(a.days || "").slice(0, 40), from: a.from, to: okT(a.to) ? a.to : "", ...(Object.keys(slots).length ? { slots } : {}) }); });
      me0.assignments = (me0.assignments || []).filter((a) => a.shift !== "Online").concat(clean); } }
  return Object.assign(cur, { tests, exams, classAtt, homework, ptms, stuNotes, skillDev, skillGroups, concerns, syllabus, audits });
}
/* Admin ke save mein chhupaye hue hisse server wale hi rehte hain */
const SALARY_CAT = "Salary & Wages";
/* v134: parent concerns — naya concern / assign / close sirf Executive; jis ko assign hua (who) wo sirf apne concern par
   status (Open / In progress / Resolved), naye updates aur resolution likh sakta hai */
function concernMerge(cur, data, who, meName) {
  const arrC = (v) => (Array.isArray(v) ? v : []);
  const nw = new Map(arrC(data.concerns).filter((c) => c && c.id).map((c) => [c.id, c])), cl = (v, n) => String(v || "").slice(0, n);
  return arrC(cur.concerns).map((c) => {
    const n = nw.get(c.id);
    if (!who || !n || c.assignTo !== who || c.status === "Closed") return c;
    const st = ["Open", "In progress", "Resolved"].includes(n.status) ? n.status : c.status;
    const old = arrC(c.updates), add = arrC(n.updates).slice(old.length, old.length + 20).filter((u) => u && String(u.note || "").trim())
      .map((u) => ({ at: new Date().toISOString(), by: meName || "", note: cl(u.note, 1500) }));
    const x = { ...c, status: st, updates: old.concat(add).slice(-200) };
    if (st === "Resolved") Object.assign(x, { resolution: cl(n.resolution, 1500) || c.resolution || "", resolvedOn: cl(n.resolvedOn, 10) || c.resolvedOn || "", resolvedBy: meName || "" });
    return x;
  });
}
/* v143: syllabus tracker ka record saaf karo (teacher ka bheja hua) */
function cleanSyllabus(x, tid, me) {
  if (!x || !x.id) return null;
  const cl = (v, n) => String(v == null ? "" : v).slice(0, n), mo = (v) => (/^\d{4}-\d{2}$/.test(String(v || "")) ? String(v) : ""), dt = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
  const fileOk = (f) => f && /^[a-f0-9]{24}\.(jpg|png|webp|pdf)$/.test(String(f.file || ""));
  const files = (L) => (Array.isArray(L) ? L : []).filter(fileOk).slice(0, 10).map((f) => ({ file: f.file, name: cl(f.name, 120), type: cl(f.type, 40) }));
  const targets = {};
  Object.entries(x.targets && typeof x.targets === "object" ? x.targets : {}).slice(0, 24).forEach(([m, t]) => { if (mo(m) && t) targets[m] = { text: cl(t.text, 3000), files: files(t.files) }; });
  return { id: cl(x.id, 40), tid, tname: (me && me.name) || cl(x.tname, 80), shift: x.shift === "Evening" ? "Evening" : "Morning", course: cl(x.course, 60), subject: cl(x.subject, 80),
    year: cl(x.year, 12), planFiles: files(x.planFiles), targets, updatedAt: new Date().toISOString(),
    /* v145: books / topicals / notes / links — parents dekhte hain */
    resources: (Array.isArray(x.resources) ? x.resources : []).filter((r) => r && String(r.title || "").trim()).slice(0, 200).map((r) => ({
      id: cl(r.id, 30), kind: ["book", "topical", "notes", "link"].includes(r.kind) ? r.kind : "notes", title: cl(r.title, 200), detail: cl(r.detail, 1500),
      url: /^https?:\/\/[^\s"'<>]+$/i.test(String(r.url || "").trim()) ? String(r.url).trim().slice(0, 500) : "", topicId: cl(r.topicId, 30), files: files(r.files), at: cl(r.at, 10) })),
    topics: (Array.isArray(x.topics) ? x.topics : []).filter((t) => t && String(t.t || "").trim()).slice(0, 400).map((t) => ({
      id: cl(t.id, 30), t: cl(t.t, 300), m: mo(t.m), s: ["done", "part", "not"].includes(t.s) ? t.s : "", d: dt(t.d), c: cl(t.c, 1000) })) };
}
/* v187: inquiry se aaya "Trial" bacha — us ka koi challan poora ada ho jaye to khud Active (tareekh ke saath) */
function trialActivate(d) {
  if (!d || !Array.isArray(d.students)) return;
  const { paidOn } = require("./fee-proc");
  d.students.forEach((st) => { if (!st || st.status !== "Trial") return;
    const f = (d.fees || []).find((x) => x && x.studentId === st.id && (+x.amount || 0) > 0 && paidOn(x)); if (!f) return;
    st.status = "Active"; st.statusSince = pktToday(); st.trialPaidOn = paidOn(f) || pktToday(); });
}
/* v183: fee procedure record — har entry {v?, by, at}; jo naya (at) wo jeete, kuch mitaya nahi jata */
function mergeFeeProc(cur, nw) {
  const out = JSON.parse(JSON.stringify(cur && typeof cur === "object" ? cur : {}));
  if (!nw || typeof nw !== "object") return out;
  const pick = (a, b) => (!a ? b : !b ? a : String(b.at || "") >= String(a.at || "") ? b : a);
  Object.entries(nw).forEach(([m, P]) => { if (!/^\d{4}-\d{2}$/.test(m) || !P || typeof P !== "object") return;
    const o = out[m] = out[m] || {}; o.chk = o.chk || {}; o.fu = o.fu || {};
    Object.entries(P.chk || {}).forEach(([sh, c]) => { if (!c || typeof c !== "object") return; const x = o.chk[sh] = o.chk[sh] || {};
      ["gen", "sent"].forEach((k) => { if (c[k] && typeof c[k] === "object") x[k] = pick(x[k], c[k]); }); });
    o.rep = o.rep || {};                                                     // v185: fee collection report (shift-wise)
    Object.entries(P.rep || {}).forEach(([sh, r]) => { if (r && typeof r === "object") o.rep[sh] = pick(o.rep[sh], r); });
    Object.entries(P.fu || {}).forEach(([sid, f]) => { if (!f || typeof f !== "object") return; const x = o.fu[sid] = o.fu[sid] || {};
      ["wa7", "call", "wa10", "promise"].forEach((k) => { if (f[k] && typeof f[k] === "object") x[k] = pick(x[k], f[k]); }); }); });
  return out;
}
function keepProtected(data, role, sid) {
  const cur = JSON.parse(state.dataText) || {};
  /* v102: staff KPIs sirf Executive badalta hai; to-do list mein staff sirf apne kaam ka status / note badal sakta hai
     aur apne liye naya kaam (own) jor / hata sakta hai — kisi aur ka nahi, aur Executive ke diye kaam mita nahi sakta */
  data.staffKpis = cur.staffKpis || [];
  delete data.feeStats;                                     // v120: sirf dikhane ke liye (server har dafa banata hai)
  data.feeProc = mergeFeeProc(cur.feeProc, data.feeProc);  // v183: Morning / Evening admin ek doosre ka record na mitayein
  /* v128: late time maaf karna (excused) / late minutes kam karna sirf Executive — baaqi staff ka time na badle to purana hisaab hi rahe */
  const oldEA = cur.empAttendance || {}, newEA = data.empAttendance;
  if (newEA && typeof newEA === "object") Object.keys(newEA).forEach((d) => { const day = newEA[d]; if (!day || typeof day !== "object") return;
    Object.keys(day).forEach((eid) => { const rec = day[eid]; if (!rec || typeof rec !== "object" || "s" in rec) return;
      const old = (oldEA[d] || {})[eid] || {};
      Object.keys(rec).forEach((sh) => { const r = rec[sh], o = old[sh]; if (!r || typeof r !== "object") return;
        const same = o && o.t === r.t;
        if (r.excused && !(same && o.excused)) delete r.excused;
        if (same && !r.excused && (r.s === "P" || r.s === "L") && (+o.lm || 0) > (+r.lm || 0)) { r.lm = o.lm; r.s = o.s === "L" ? "L" : r.s; }
      }); }); });
  data.stuNotes = cur.stuNotes || [];                       // v106: teachers ke remarks ka faisla sirf Executive
  data.concerns = concernMerge(cur, data, sid, sid ? ((staffById(sid) || {}).name || "") : "");   // v134
  const curT = Array.isArray(cur.staffTasks) ? cur.staffTasks : [], newT = new Map((Array.isArray(data.staffTasks) ? data.staffTasks : []).filter((t) => t && t.id).map((t) => [t.id, t]));
  const tasks = [], meName = sid ? ((staffById(sid) || {}).name || "") : "", cl = (v, n) => String(v || "").slice(0, n);
  curT.forEach((t) => {
    const n = newT.get(t.id), asg = sid && t.sid === sid, frm = sid && t.from === sid;
    if (!sid || (!asg && !frm)) return tasks.push(t);
    if (!n) { if ((asg && t.own) || frm) return; return tasks.push(t); }      // apna (own) ya apna diya hua kaam hi hata sakta hai
    let x = { ...t };
    if (asg) x = { ...x, status: n.status === "done" ? "done" : "open", doneOn: n.status === "done" ? cl(n.doneOn, 10) : "", staffNote: cl(n.staffNote, 500) };
    if (asg && t.own) x = { ...x, title: cl(n.title || t.title, 200), due: cl(n.due, 10) };
    if (frm) x = { ...x, title: cl(n.title || t.title, 200), due: cl(n.due, 10), note: cl(n.note, 500), priority: n.priority === "High" ? "High" : "", daily: !!n.daily };   // v120: dene wala badal sakta hai
    tasks.push(x);
  });
  if (sid) newT.forEach((n, id) => {
    if (curT.some((t) => t.id === id)) return;
    if (n.sid === sid) return tasks.push({ id, sid, own: true, title: cl(n.title, 200), due: cl(n.due, 10), status: n.status === "done" ? "done" : "open",
      doneOn: cl(n.doneOn, 10), staffNote: "", created: cl(n.created, 10), by: "self", daily: !!n.daily });
    /* v120: coordinator apna kaam kisi aur staff login ko de sakta hai (delegate) */
    if (n.from === sid && n.sid !== sid && staffById(n.sid)) tasks.push({ id, sid: n.sid, from: sid, fromName: meName, title: cl(n.title, 200), due: cl(n.due, 10),
      note: cl(n.note, 500), priority: n.priority === "High" ? "High" : "", daily: !!n.daily, status: "open", doneOn: "", staffNote: "", created: cl(n.created, 10), by: meName });
  });
  data.staffTasks = tasks;
  /* v105: shift wala staff — doosri shift ka attendance / class attendance / classes-taken server wala hi */
  const sc = scopeOf(sid);
  if (sc) {
    const sm = shiftMap(cur), att = {}, A = data.attendance && typeof data.attendance === "object" ? data.attendance : {};
    new Set([...Object.keys(cur.attendance || {}), ...Object.keys(A)]).forEach((dt) => {
      const o = {};
      Object.entries((cur.attendance || {})[dt] || {}).forEach(([id, r]) => { if (sm.get(id) !== sc) o[id] = r; });
      Object.entries(A[dt] || {}).forEach(([id, r]) => { if (sm.get(id) === sc) o[id] = r; });
      if (Object.keys(o).length) att[dt] = o;
    });
    data.attendance = att;
    data.classAtt = (cur.classAtt || []).filter((c) => c && c.shift !== sc).concat((Array.isArray(data.classAtt) ? data.classAtt : []).filter((c) => c && c.shift === sc));
    const L = {}, NL = data.classLog && typeof data.classLog === "object" ? data.classLog : {};
    new Set([...Object.keys(cur.classLog || {}), ...Object.keys(NL)]).forEach((dt) => {
      const o = {};
      Object.entries((cur.classLog || {})[dt] || {}).forEach(([k, v]) => { if (!k.startsWith(sc + "|")) o[k] = v; });
      Object.entries(NL[dt] || {}).forEach(([k, v]) => { if (k.startsWith(sc + "|")) o[k] = v; });
      if (Object.keys(o).length) L[dt] = o;
    });
    data.classLog = L;
  }
  /* Fee Admin (khula hua) apni income / expense entries badal sakta hai; salary entries server wali hi */
  data.txns = role === "feeadmin"
    ? (Array.isArray(data.txns) ? data.txns : []).filter((t) => t && t.category !== SALARY_CAT).concat((cur.txns || []).filter((t) => t.category === SALARY_CAT))
    : cur.txns || [];
  data.classCosts = cur.classCosts || {};
  data.settings = Object.assign({}, data.settings || {});
  const cs = cur.settings || {};
  ["adminAuth", "feeAdminAuth", "feeAdminCode", "salaryAuto"].forEach((k) => { if (cs[k] !== undefined) data.settings[k] = cs[k]; else delete data.settings[k]; });
  const sal = new Map((cur.employees || []).map((e) => [e.id, e.salary]));
  const login = new Map((cur.employees || []).map((e) => [e.id, e.login]));
  const access = new Map((cur.employees || []).map((e) => [e.id, e.access]));        // v102: kis ka kya access — sirf Executive
  const scopes = new Map((cur.employees || []).map((e) => [e.id, e.scope]));
  (data.employees || []).forEach((e) => {
    if (sal.has(e.id)) e.salary = sal.get(e.id);
    if (login.get(e.id)) e.login = login.get(e.id); else delete e.login;          // teacher passwords sirf Executive
    if (access.get(e.id)) e.access = access.get(e.id); else delete e.access;
    if (scopes.get(e.id)) e.scope = scopes.get(e.id); else delete e.scope;
  });
  if (role === "admin") {
    const newFees = data.fees;
    data.feeReceipts = cur.feeReceipts || [];                                 // v43: fee receipts sirf fee wale dekhte hain
    const ids = new Set((data.students || []).map((st) => st.id));
    data.fees = (cur.fees || []).filter((f) => ids.has(f.studentId));       // admin ne student hataya to us ke challan bhi
    /* v187: Coordinator (Admin) inquiry se Trial admission kare to us ka PEHLA challan — sirf naya, sirf Trial bache ka, us mahine ka koi aur challan na ho */
    { const trial = new Set((data.students || []).filter((st) => st && st.status === "Trial").map((st) => st.id)), have = new Set(data.fees.map((f) => f.id));
      (Array.isArray(newFees) ? newFees : []).forEach((f) => { if (!f || typeof f !== "object" || !f.id || have.has(f.id) || !trial.has(f.studentId) || !/^\d{4}-\d{2}$/.test(f.month || "")) return;
        if (data.fees.some((x) => x.studentId === f.studentId && x.month === f.month)) return;
        const amt = Math.round(+f.amount || 0); if (!(amt > 0) || amt > 1e6) return;
        data.fees.push({ ...f, amount: amt, status: "Unpaid", paidDate: "", payments: [], trial: true }); have.add(f.id); }); }
    const old = new Map((cur.students || []).map((st) => [st.id, st]));
    (data.students || []).forEach((st) => {
      const o = old.get(st.id); if (!o) return;
      st.monthlyFee = o.monthlyFee; st.charges = o.charges;
      const fee = new Map((o.subjects || []).map((x) => [keyOf(x.name), x.fee]));
      (st.subjects || []).forEach((x) => { const k = keyOf(x.name); if (fee.has(k)) x.fee = fee.get(k); else delete x.fee; });
    });
  }
  return data;
}
const isHttps = (req) => String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
function setSession(req, res, token, maxAge) {
  res.setHeader("Set-Cookie",
    `ems_s=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(req) ? "; Secure" : ""}`);
}

/* ---------- login ki ghalat koshishon par rok ---------- */
const fails = new Map();                       // ip → {n, until}
const clientIp = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
function blocked(ip, max = 10) {
  const f = fails.get(ip);
  return f && f.until > Date.now() && f.n >= max;
}
function failed(ip) {
  const f = fails.get(ip);
  if (!f || f.until < Date.now()) fails.set(ip, { n: 1, until: Date.now() + 15 * 60e3 });
  else f.n++;
}

/* ---------- data: memory mein + disk par ---------- */
let state = { version: 0, updatedAt: null, dataText: "null" };
if (fs.existsSync(DB_FILE)) {
  const raw = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  state = { version: raw.version || 0, updatedAt: raw.updatedAt || null, dataText: JSON.stringify(raw.data ?? null) };
}
const fileText = (s) => `{"version":${s.version},"updatedAt":${JSON.stringify(s.updatedAt)},"data":${s.dataText}}`;
function writeAtomic(file, text) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}
function persist(next, label) {
  /* Import (poora data badalna) se pehle ka haal alag rakh lo */
  if (label === "import" && state.version > 0)
    writeAtomic(path.join(BACKUP_DIR, `before-import-${stamp()}.json`), fileText(state));
  writeAtomic(DB_FILE, fileText(next));
  writeAtomic(path.join(BACKUP_DIR, `db-${next.updatedAt.slice(0, 10)}.json`), fileText(next));   // din ka aakhri haal
  state = next;
  const old = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith(".json")).sort();
  const daily = old.filter((f) => f.startsWith("db-"));
  daily.slice(0, Math.max(0, daily.length - KEEP_BACKUPS)).forEach((f) => fs.unlinkSync(path.join(BACKUP_DIR, f)));
  const imports = old.filter((f) => f.startsWith("before-import-"));
  imports.slice(0, Math.max(0, imports.length - 10)).forEach((f) => fs.unlinkSync(path.join(BACKUP_DIR, f)));
}
/* v151: backups ki fehrist — har file mein mahina-war challans ki ginti (file badle baghair dobara nahi parhte) */
const BACKUP_NAME = /^(db-\d{4}-\d{2}-\d{2}|before-import-[\w-]+)\.json$/;
const backupInfo = {};
function backupList() {
  let names = [];
  try { names = fs.readdirSync(BACKUP_DIR).filter((f) => BACKUP_NAME.test(f)); } catch (e) { return []; }
  return names.map((name) => {
    const f = path.join(BACKUP_DIR, name);
    let st; try { st = fs.statSync(f); } catch (e) { return null; }
    const c = backupInfo[name];
    if (c && c.mtime === st.mtimeMs) return c.row;
    let row = { name, at: st.mtime.toISOString(), size: st.size, fees: {}, total: 0, students: 0, txns: {}, txnTotal: 0, exams: {}, examTotal: 0 };
    try {
      const j = JSON.parse(fs.readFileSync(f, "utf8")), d = (j && j.data) || j || {};
      (d.fees || []).forEach((x) => { const m = String((x && x.month) || "?"); row.fees[m] = (row.fees[m] || 0) + 1; });
      (d.txns || []).forEach((x) => { const m = String((x && x.date) || "").slice(0, 7) || "?"; row.txns[m] = (row.txns[m] || 0) + 1; });   // v152
      row.txnTotal = (d.txns || []).length;
      const tDate = new Map((d.tests || []).map((t) => [t.id, t.date]));                       // v153: exam marks
      row.exams = {}; (d.exams || []).forEach((x) => { const m = String((x && (x.date || tDate.get(x.testId))) || "").slice(0, 7) || "?"; row.exams[m] = (row.exams[m] || 0) + 1; });
      row.examTotal = (d.exams || []).length;
      row.total = (d.fees || []).length; row.students = (d.students || []).length; row.updatedAt = j.updatedAt || "";
    } catch (e) { row.error = "unreadable"; }
    backupInfo[name] = { mtime: st.mtimeMs, row };
    return row;
  }).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at));
}
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

/* ================= v58: ACTIVITY LOG =================
   Kis ne kab login kiya, kaunsa hissa khola, kya daala / badla / mitaya — server khud likhta hai (DATA_DIR/activity.jsonl),
   is liye browser se badla ya mitaya nahi ja sakta. Sirf Executive parh sakta hai (/api/activity). */
const ACT_FILE = path.join(DATA_DIR, "activity.jsonl");
const ACT_KEEP_DAYS = 180, ACT_MAX_BYTES = 12 * 1024 * 1024;
const shortUA = (ua) => { ua = String(ua || "");
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "";
  return [br, os].filter(Boolean).join(" · ") || ua.slice(0, 40); };
function actWho(auth) {
  const d = dbNow() || {}, s = d.settings || {};
  if (!auth) return { role: "", name: "" };
  if (auth.role === "exec") return { role: "exec", name: "Executive" };
  if (auth.sid) { const e = (d.employees || []).find((x) => x.id === auth.sid); return { role: auth.role, name: `${STAFF_LABEL[auth.role] || auth.role}: ${e ? e.name : auth.sid}` }; }
  if (auth.role === "feeadmin") return { role: "feeadmin", name: "Fee Admin" + (s.feeAdminAuth && s.feeAdminAuth.who ? " (" + s.feeAdminAuth.who + ")" : "") };
  if (auth.role === "admin") return { role: "admin", name: "Admin" };
  if (auth.role === "teacher") { const e = (d.employees || []).find((x) => x.id === auth.tid); return { role: "teacher", name: "Teacher: " + (e ? e.name : auth.tid) }; }
  return { role: auth.role, name: auth.role };
}
function logAct(req, who, action, detail) {
  try {
    let raw = String((req && req.headers["x-ems-me"]) || ""); try { raw = decodeURIComponent(raw); } catch {}
    const me = raw.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 40);
    const line = { t: new Date().toISOString(), role: who.role || "", name: who.name || "", as: me && me !== who.name ? me : "",
      ip: req ? clientIp(req) : "", dev: req ? shortUA(req.headers["user-agent"]) : "", action, detail: String(detail || "").slice(0, 1500) };
    fs.appendFileSync(ACT_FILE, JSON.stringify(line) + "\n");
    if (fs.statSync(ACT_FILE).size > ACT_MAX_BYTES) actTrim();
  } catch (e) { console.error("activity log", e.message); }
}
function actTrim() {
  try {
    if (!fs.existsSync(ACT_FILE)) return;
    const cut = new Date(Date.now() - ACT_KEEP_DAYS * 864e5).toISOString();
    let lines = fs.readFileSync(ACT_FILE, "utf8").split("\n").filter((l) => l && l.slice(6, 30) >= cut);
    while (lines.join("\n").length > ACT_MAX_BYTES * 0.7) lines = lines.slice(Math.ceil(lines.length * 0.1));
    writeAtomic(ACT_FILE, lines.join("\n") + (lines.length ? "\n" : ""));
  } catch (e) { console.error("activity trim", e.message); }
}
function actRead(q) {
  if (!fs.existsSync(ACT_FILE)) return [];
  let rows = fs.readFileSync(ACT_FILE, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  if (q.role) rows = rows.filter((r) => r.role === q.role);
  if (q.date) rows = rows.filter((r) => String(r.t).slice(0, 10) === q.date || pktDate(r.t) === q.date);
  if (q.kind === "changes") rows = rows.filter((r) => r.action === "Saved changes" || /import|delete/i.test(r.action));
  if (q.kind === "logins") rows = rows.filter((r) => /login|logout|unlock/i.test(r.action));
  if (q.q) { const k = q.q.toLowerCase(); rows = rows.filter((r) => (r.name + " " + r.as + " " + r.action + " " + r.detail + " " + r.ip).toLowerCase().includes(k)); }
  return rows.reverse();
}
const pktDate = (iso) => new Date(new Date(iso).getTime() + 5 * 3600e3).toISOString().slice(0, 10);

/* key ki tarteeb se farq na pare (server admin ke liye chhupi fields wapas jorta hai to tarteeb badal jati hai) */
const canon = (v) => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, kk) => (o[kk] = x[kk], o), {}) : x);
/* Save se pehle aur baad ka data — kya badla, insaani zabaan mein */
const ACT_COLS = { students: "Students", fees: "Fee challans", employees: "Employees", txns: "Income / Expense", inquiries: "Inquiries",
  exams: "Exam marks", tests: "Tests", homework: "Homework", inventory: "Inventory", issues: "Issuance", audits: "Class audits", kpis: "KPI checklists",
  subjects: "Subjects", feeReceipts: "Fee receipts (app)", parentAccess: "Parent access", studentAccess: "Student logins (Evening)", parentMsgs: "Parent messages", classAtt: "Class attendance", ptms: "PTM", staffKpis: "Staff KPIs", staffTasks: "Staff to-do", stuNotes: "Teacher remarks (approval)", skillDev: "Skill development progress", skillGroups: "Skill development groups", concerns: "Parent concerns" };
const ACT_SKIP_FIELDS = new Set(["hash", "salt", "iter"]);
const recLabel = (r, col) => {
  if (!r || typeof r !== "object") return "?";
  if (col === "fees") return [r.chNo, r.month].filter(Boolean).join(" ") || r.id;
  if (col === "exams") return [r.exam, r.subject].filter(Boolean).join(" · ") || r.id;
  if (col === "txns") return `${r.type || ""} ${r.desc || ""} Rs ${r.amount || 0}`.trim();
  if (col === "studentAccess") return "login" + (r.active === false ? " (closed)" : "");
  return r.name || r.studentName || r.title || r.chNo || r.desc || r.subject || r.phone || r.id || "?";
};
const shortVal = (v) => { if (v === undefined || v === null || v === "") return "—";
  if (typeof v === "object") return Array.isArray(v) ? `[${v.length}]` : "{…}";
  const t = String(v); return t.startsWith("data:") ? "(image)" : t.length > 40 ? t.slice(0, 37) + "…" : t; };
function fieldDiff(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]), out = [];
  keys.forEach((k) => { if (ACT_SKIP_FIELDS.has(k)) return;
    const x = a ? a[k] : undefined, y = b ? b[k] : undefined;
    if (canon(x) === canon(y)) return;
    out.push(k === "photo" ? "photo changed" : (typeof x === "object" && x) || (typeof y === "object" && y) ? `${k} changed` : `${k}: ${shortVal(x)} → ${shortVal(y)}`); });
  return out;
}
function diffData(before, after) {
  before = before || {}; after = after || {};
  const parts = [], names = (stu) => (id) => { const st = (after.students || before.students || []).find((x) => x.id === id); return st ? st.name : ""; };
  Object.keys(ACT_COLS).forEach((col) => {
    const A = Array.isArray(before[col]) ? before[col] : [], B = Array.isArray(after[col]) ? after[col] : [];
    if (!A.length && !B.length) return;
    const ma = new Map(A.filter((r) => r && r.id).map((r) => [r.id, r])), mb = new Map(B.filter((r) => r && r.id).map((r) => [r.id, r]));
    const add = [...mb.keys()].filter((k) => !ma.has(k)), del = [...ma.keys()].filter((k) => !mb.has(k));
    const chg = [...mb.keys()].filter((k) => ma.has(k) && canon(ma.get(k)) !== canon(mb.get(k)));
    if (!add.length && !del.length && !chg.length) return;
    const who = (r) => { const n = col !== "students" && r && r.studentId ? names()(r.studentId) : ""; return recLabel(r, col) + (n ? ` (${n})` : ""); };
    const bits = [];
    if (add.length) bits.push(`+${add.length} added: ${add.slice(0, 5).map((k) => who(mb.get(k))).join(", ")}${add.length > 5 ? " …" : ""}`);
    if (chg.length) bits.push(`~${chg.length} changed: ${chg.slice(0, 4).map((k) => { const f = fieldDiff(ma.get(k), mb.get(k)); return `${who(mb.get(k))} [${f.slice(0, 5).join("; ")}${f.length > 5 ? "; …" : ""}]`; }).join(", ")}${chg.length > 4 ? " …" : ""}`);
    if (del.length) bits.push(`−${del.length} deleted: ${del.slice(0, 5).map((k) => who(ma.get(k))).join(", ")}${del.length > 5 ? " …" : ""}`);
    parts.push(`${ACT_COLS[col]}: ${bits.join(" · ")}`);
  });
  [["attendance", "Student attendance"], ["empAttendance", "Staff attendance"], ["classLog", "Classes taken"]].forEach(([col, label]) => {
    const A = before[col] || {}, B = after[col] || {};
    const days = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter((d) => canon(A[d]) !== canon(B[d])).sort();
    if (!days.length) return;
    parts.push(`${label}: ${days.slice(0, 4).map((d) => { const a = A[d] || {}, b = B[d] || {};
      const n = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => canon(a[k]) !== canon(b[k])).length;
      return `${d} (${n} ${col === "attendance" ? "students" : col === "classLog" ? "classes" : "staff"})`; }).join(", ")}${days.length > 4 ? " …" : ""}`);
  });
  const sa = before.settings || {}, sb = after.settings || {};
  const sk = [...new Set([...Object.keys(sa), ...Object.keys(sb)])].filter((k) => canon(sa[k]) !== canon(sb[k]));
  if (sk.length) parts.push("Settings: " + sk.map((k) => ({ adminAuth: "Admin password", feeAdminAuth: "Fee Admin password", feeAdminCode: "Fee Admin code", logo: "logo", appIcons: "app icons" }[k] ||
    (typeof sb[k] === "object" ? k + " changed" : `${k}: ${shortVal(sa[k])} → ${shortVal(sb[k])}`))).join(" · "));
  const ea = new Map((before.employees || []).map((e) => [e.id, e])), loginChg = (after.employees || []).filter((e) => canon((ea.get(e.id) || {}).login) !== canon(e.login));
  if (loginChg.length) parts.push("Teacher logins: " + loginChg.map((e) => e.name + (e.login ? " (password set)" : " (disabled)")).join(", "));
  return parts;
}

/* ================= v28: PARENTS CHATBOT =================
   Parents ka login staff se bilkul alag: phone + 6 digit PIN (admin EMS ke "Parents" page se banata hai,
   PBKDF2 hash DB mein). Parent sirf apne bachon ka data dekh sakta hai — jawab yahin server par
   banta hai aur poora database kabhi browser tak nahi jata. */
const bot = require("./parent-bot");
const PARENT_HTML = fs.readFileSync(path.join(__dirname, "parent.html"), "utf8");
const PARENT_KEY = crypto.createHash("sha256").update(fs.readFileSync(SECRET_FILE, "utf8") + "|parents").digest();
const psign = (x) => crypto.createHmac("sha256", PARENT_KEY).update(x).digest("base64url");
const LOGINS_FILE = path.join(DATA_DIR, "parent-logins.json");
let parentLogins = {};
/* v200: datesheet wale (khud bane) notices — parent ne dekh liya to "new" na rahe (DB mein nahi, alag file) */
const NSEEN_FILE = path.join(DATA_DIR, "parent-notice-seen.json");
let noticeSeen = {};
try { noticeSeen = JSON.parse(fs.readFileSync(NSEEN_FILE, "utf8")) || {}; } catch { noticeSeen = {}; }
try { parentLogins = JSON.parse(fs.readFileSync(LOGINS_FILE, "utf8")); } catch { parentLogins = {}; }
let parsed = { v: -1, db: null };
function dbNow() {
  if (parsed.v !== state.version) parsed = { v: state.version, db: JSON.parse(state.dataText) || {} };
  return parsed.db;
}
/* Server khud data badle (parent ka message) — version barhta hai, staff ke browsers 8 sec mein utha lete hain */
function mutateDb(fn) {
  const data = JSON.parse(state.dataText) || {};
  fn(data);
  persist({ version: state.version + 1, updatedAt: new Date().toISOString(), dataText: JSON.stringify(data) }, "");
}
const accessFor = (db, key) => (db.parentAccess || []).find((a) => a.phone === key && a.active !== false && a.hash);
function pinOk(acc, pin) {
  if (!acc || !/^\d{6}$/.test(String(pin))) return false;
  const h = crypto.pbkdf2Sync(String(pin), Buffer.from(acc.salt, "hex"), +acc.iter || 100000, 32, "sha256").toString("hex");
  return safeEq(h, acc.hash);
}
function parentToken(acc) {
  const exp = Date.now() + 60 * 864e5, tag = acc.hash.slice(0, 12);
  return `${acc.phone}.${exp}.${tag}.${psign(`p|${acc.phone}|${exp}|${tag}`)}`;
}
/* PIN badla ya access band hua to purana login khud khatam (tag match nahi karega) */
function parentOf(req) {
  const [key, exp, tag, sig] = String(cookies(req).ems_p || "").split(".");
  if (!key || !exp || !tag || !sig || +exp < Date.now() || !safeEq(sig, psign(`p|${key}|${exp}|${tag}`))) return null;
  const db = dbNow(), acc = accessFor(db, key);
  if (!acc || !acc.hash.startsWith(tag)) return null;
  return { key, db, acc };
}
function setParentCookie(req, res, token, maxAge) {
  res.setHeader("Set-Cookie", `ems_p=${token}; Path=/parent; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isHttps(req) ? "; Secure" : ""}`);
}
const hits = new Map();
function tooMany(key, limit, windowMs) {
  const now = Date.now(), h = (hits.get(key) || []).filter((t) => now - t < windowMs);
  h.push(now); hits.set(key, h);
  return h.length > limit;
}
const pktToday = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);   // Pakistan time (UTC+5)
const schoolName = (db) => (db && db.settings && db.settings.name) || "Cambridge Grads Academy";
/* v92: PTM — Morning class ki; feedback PTM ke din se 7 din baad tak */
const ptmFor = (x, st) => !!x && st.shift === "Morning" && st.status !== "Left" && (x.classes || []).some((c) => stuIn(st, "Morning", c));
const ptmOpen = (x) => !x.closed && String(x.date || "") >= new Date(Date.now() + 5 * 3600e3 - 7 * 864e5).toISOString().slice(0, 10);
function ptmsFor(db, kids) {
  const since = new Date(Date.now() + 5 * 3600e3 - 30 * 864e5).toISOString().slice(0, 10), out = [];
  (db.ptms || []).filter((x) => x && String(x.date || "") >= since).forEach((x) => kids.forEach((st) => {
    if (!ptmFor(x, st)) return;
    const fb = (x.feedback || {})[st.id];
    out.push({ id: x.id, title: x.title || "Parent-Teacher Meeting", date: x.date, from: x.from || "", to: x.to || "", note: x.note || "",
      studentId: st.id, studentName: st.name, course: st.course, open: ptmOpen(x),
      feedback: fb ? { text: fb.text || "", rating: fb.rating || 0, at: fb.at || "" } : null });       // dono parents (father / mother) aik hi feedback
  }));
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
const childView = (st) => ({ id: st.id, name: st.name, course: st.course, shift: st.shift, regNo: st.regNo });
/* v171: bache ki class ka timetable (Employees → Assign) — parents app. Ek waqt par kai subjects (Chemistry / Business) ho to sirf jo bacha leta hai */
const TT_DAY_SET = { "Mon–Fri": [1, 2, 3, 4, 5], "Mon–Sat": [1, 2, 3, 4, 5, 6], "Mon, Wed, Fri": [1, 3, 5], "Tue, Thu, Sat": [2, 4, 6], "Sat–Sun": [6, 0], "Daily": [0, 1, 2, 3, 4, 5, 6] };
function timetableFor(d, st) {
  const sh = isOnlineSt(st) ? "Online" : st.shift, cls = stuClasses(st), days = {};          // v188: online bacha — sirf online classes ka timetable
  const myT = new Set((st.subjects || []).map((x) => x.teacherId).filter(Boolean));
  const subjOk = (name) => { const L = (st.subjects || []).map((x) => keyOf(x.name)).filter(Boolean), k = keyOf(name); return !L.length || !k || L.some((x) => x === k || x.includes(k) || k.includes(x)); };
  (d.employees || []).forEach((e) => (e.assignments || []).forEach((a) => {
    if (!a || a.shift !== sh || !cls.includes(a.course)) return;
    if (sh === "Online" && myT.size && !myT.has(e.id)) return;                                // us ke apne subject teachers
    if (sh === "Online" && (a.stu ? a.stu !== st.id : st.onlineType === "one")) return;      // v189: one-to-one ka apna, batch ka class wala
    const dl = Array.isArray(a.dayList) && a.dayList.length ? a.dayList : TT_DAY_SET[a.days] || TT_DAY_SET["Mon–Fri"];
    dl.forEach((wd) => { const sl = a.slots && a.slots[wd] ? a.slots[wd] : a.from ? { from: a.from, to: a.to || "" } : null; if (!sl || !sl.from) return;
      (days[wd] = days[wd] || []).push({ from: sl.from, to: sl.to || "", subject: a.subject || "", teacher: String(e.name || "").split(" ")[0], course: a.course }); });
  }));
  Object.keys(days).forEach((wd) => {
    const L = days[wd], byT = new Map();
    L.forEach((x) => { if (!byT.has(x.from)) byT.set(x.from, []); byT.get(x.from).push(x); });
    days[wd] = [...byT.values()].flatMap((G) => { if (G.length < 2) return G; const mine = G.filter((x) => subjOk(x.subject)); return mine.length ? mine : G; })
      .sort((a, b) => a.from.localeCompare(b.from));
  });
  return { course: cls.join(" + "), shift: sh, days };
}
/* v181: exam datesheet + syllabus — office ne "publish" kiya ho (t.pub); har bache ki class + subjects ke papers; exam khatam hone ke 3 din baad tak */
function examsFor(d, kids) {
  const { examsOf } = require("./student-report"), t0 = pktToday();
  return kids.flatMap((st) => examsOf(d, st, t0).map((x) => ({ child: st.id, name: st.name, ...x })))
    .sort((a, b) => String(a.papers[0].date).localeCompare(String(b.papers[0].date)));
}
/* v169: is ghar ke bachon ke liye chalu notices (shift / class ke hisaab se), naye pehle */
function noticesFor(d, kids, key) {
  const t0 = pktToday();
  const fits = (n, st) => (!n.shift || n.shift === "All" || n.shift === st.shift || (n.shift === "Online" && isOnlineSt(st)))
    && (!(n.classes || []).length || stuClasses(st).some((c) => n.classes.includes(c)));
  const L = (d.notices || []).filter((n) => n && n.title && (!n.from || n.from <= t0) && (!n.to || n.to >= t0) && kids.some((k) => fits(n, k)))
    .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 30)
    .map((n) => ({ id: n.id, title: n.title, text: n.text, important: !!n.important, date: String(n.at || "").slice(0, 10), seen: !!(n.seen && n.seen[key]) }));
  /* v200: publish hua datesheet + syllabus notices mein bhi (har bache ka apna) */
  examsFor(d, kids).slice().reverse().forEach((x) => { const sy = x.papers.filter((p) => p.syllabus).length;
    L.unshift({ id: `exam-${x.examId}-${x.child}`, title: `📅 ${x.exam} — datesheet${sy ? " & syllabus" : ""} (${x.name})`, important: false, date: t0, seen: !!(noticeSeen[key] || {})[`exam-${x.examId}-${x.child}`],
      text: x.papers.map((p) => `${p.date} — ${p.subject}${p.total ? ` (${p.total} marks)` : ""}${p.syllabus ? `\nSyllabus: ${p.syllabus}` : ""}`).join("\n\n") }); });
  /* v183: fee — 7 tareekh se reminder, 10 se "kal se class mein nahi" (sirf jab tak is mahine ka challan baqi; month-end wale nahi) */
  const m = t0.slice(0, 7), dd = +t0.slice(8, 10), { paidOn } = require("./fee-proc");
  const FU = ((d.feeProc || {})[m] || {}).fu || {};
  if (dd >= 7) kids.forEach((st) => { if (st.feeMonthEnd) return;
    const pr = (FU[st.id] || {}).promise;                                    // v184: parent ne tareekh di — us din tak "class mein nahi" wala notice nahi
    const f = (d.fees || []).find((x) => x && x.studentId === st.id && x.month === m && (+x.amount || 0) - (+x.arrears || 0) > 0 && !paidOn(x)); if (!f) return;
    const due = "Rs " + Math.round(bot.feeOutstanding(f)).toLocaleString("en-US"), mon = new Date(m + "-01T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    if (pr && pr.date && pr.date >= t0) {
      const pd = new Date(pr.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      L.unshift({ id: `feep-${m}-${st.id}-${pr.date}`, title: `Fee — pay-by date ${pd}`, important: false, date: String(pr.at || "").slice(0, 10) || t0, seen: false,
        text: `As agreed with the school office, the fee of ${st.name} for ${mon} (${due}) will be paid by ${pd}. Thank you. If you have already paid, send the receipt here in the app.` });
      return;
    }
    L.unshift(dd >= 10
      ? { id: `fee10-${m}-${st.id}`, title: `Fee overdue — ${st.name}`, important: true, date: `${m}-10`, seen: false,
          text: `The fee of ${st.name} for ${mon} (${due}) is still unpaid. As per the school's fee policy, ${st.name} will not be allowed to sit in class from the 11th until the fee is cleared. Please pay today or contact the office. If you have already paid, send the receipt here in the app.` }
      : { id: `fee7-${m}-${st.id}`, title: `Fee reminder — ${st.name}`, important: false, date: `${m}-07`, seen: false,
          text: `The fee of ${st.name} for ${mon} (${due}) is still unpaid. Kindly pay it at the earliest. If you have already paid, send the receipt here in the app.` }); });
  return L;
}
const escHtml = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* v61: assignments — AI generator / checker aur student portal (/student). Data DATA_DIR/asg mein, db.json se alag. */
const asg = require("./assignments")({
  DATA_DIR, send: (...a) => send(...a), sendJson: (...a) => sendJson(...a), readBody: (r) => readBody(r), readRaw: (r, l) => readRaw(r, l),
  sameOrigin: (r) => sameOrigin(r), dbNow, logAct, actWho, accessFor, pinOk, childrenOf: bot.childrenOf, phoneKey: bot.phoneKey,
  clientIp, blocked, failed, fails, isHttps, escHtml, schoolName, teacherClasses, mutateDb: (fn) => mutateDb(fn),
  hwSeenBy: (d, h, tid) => hwSeen(h, tid, teacherClasses(d, tid), meOf(d, tid)),       // v90: homework submissions
});
async function asgRoute(fn, res) {
  try { return await fn(); }
  catch (e) {
    if (e && e.status && e.status < 500) return sendJson(res, e.status, { error: e.message });
    throw e;
  }
}

/* ---------- pages ---------- */
const APP_HTML = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
if (!APP_HTML.includes("<!--EMS_SERVER_BOOT-->")) throw new Error("<!--EMS_SERVER_BOOT--> not found in index.html");
const jsonForScript = (text) => text.replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
function appPage(role, tid, view, ul, sid) {
  const me = sid ? (((dbNow() || {}).employees || []).find((e) => e.id === sid) || {}).name || "" : "";      // v102: naam wala staff login
  const boot = `<script>window.__EMS__={version:${state.version},role:${JSON.stringify(role)},tid:${JSON.stringify(tid || "")},sid:${JSON.stringify(sid || "")},scope:${JSON.stringify(scopeOf(sid))},me:${jsonForScript(JSON.stringify(me))},unlock:${JSON.stringify(ul || {})},data:${jsonForScript(dataFor(view || role, tid, sid))}};</script>`;
  return APP_HTML.replace("<!--EMS_SERVER_BOOT-->", () => boot);
}
/* v38: Staff (/login) aur Teachers (/teacher) ke alag login pages — dono /login par post karte hain */
function loginPage(msg, teacher) {
  const school = escHtml(schoolName(dbNow()));
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>CGA EMS — ${teacher ? "Teacher Login" : "Login"}</title>
${APP_HEAD(teacher ? "teacher" : "staff")}
<link href="https://fonts.googleapis.com/css2?family=League+Spartan:wght@400;600;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
body{font-family:"League Spartan","Segoe UI",Arial,sans-serif;background:radial-gradient(120% 80% at 50% 0%,#1E6A84 0%,#174B60 45%,#0F3646 100%);color:#12313D;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:max(20px,env(safe-area-inset-top)) 16px max(20px,env(safe-area-inset-bottom))}
.card{background:#fff;border-radius:22px;padding:28px 24px 22px;width:100%;max-width:400px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
.logo{width:84px;height:84px;border-radius:22px;background:#fff;box-shadow:0 8px 24px rgba(23,75,96,.25);display:flex;align-items:center;justify-content:center;margin:-70px auto 12px;padding:8px}
.logo img{width:100%;height:100%;object-fit:contain}
h1{font-size:1.45rem;font-weight:800;text-align:center}
.sub{color:#6B7C85;font-size:.92rem;text-align:center;margin:4px 0 18px}
.seg{display:grid;grid-template-columns:1fr 1fr 1fr;background:#EEF3F5;border-radius:12px;padding:4px;margin-bottom:18px}
.seg a{text-align:center;padding:10px 6px;border-radius:9px;font-weight:700;font-size:.95rem;color:#6B7C85;text-decoration:none}
.seg a.on{background:#fff;color:#174B60;box-shadow:0 2px 8px rgba(0,0,0,.08)}
label{font-size:.85rem;font-weight:700;display:block;margin:0 0 6px}
.f{position:relative;margin-bottom:14px}
input{width:100%;font:inherit;font-size:17px;padding:14px 14px;border:1.5px solid #D5DEE2;border-radius:12px;background:#F8FAFB}
input:focus{outline:none;border-color:#159670;background:#fff;box-shadow:0 0 0 4px rgba(21,150,112,.15)}
.eye{position:absolute;right:6px;bottom:6px;width:44px;height:40px;border:none;background:transparent;font-size:1.15rem;cursor:pointer;border-radius:9px;margin:0;padding:0;color:#174B60}
.go{width:100%;margin-top:4px;padding:15px;border:none;border-radius:12px;background:#159670;color:#fff;font:inherit;font-size:1.08rem;font-weight:800;cursor:pointer;box-shadow:0 6px 18px rgba(21,150,112,.35)}
.go:active{transform:translateY(1px)}
.go[disabled]{opacity:.7}
.keep{display:flex;align-items:center;gap:8px;justify-content:center;color:#6B7C85;font-size:.82rem;margin-top:12px}
.err{background:#fdecea;color:#C0392B;border-radius:10px;padding:10px 12px;font-size:.9rem;margin-bottom:14px;font-weight:600}
.inst{display:none;width:100%;margin-top:12px;padding:12px;border:1.5px dashed #9CBCC9;border-radius:12px;background:#fff;color:#174B60;font:inherit;font-weight:700;cursor:pointer}
.foot{color:#CFE3EA;font-size:.8rem;margin-top:18px;text-align:center}
.foot a{color:#fff;font-weight:700}
</style></head><body>
<form class="card" method="post" action="/login" onsubmit="this.querySelector('.go').disabled=true;this.querySelector('.go').textContent='Signing in…'">
  <div class="logo"><img src="/icons/cga-192.png" alt="${school}"></div>
  <h1>${teacher ? "Teacher Portal" : "CGA EMS"}</h1>
  <p class="sub">${school}${teacher ? " · tests, marks and class attendance" : " · staff login"}</p>
  <div class="seg"><a href="/login" class="${teacher ? "" : "on"}">🏢 Staff</a><a href="/teacher" class="${teacher ? "on" : ""}">🧑‍🏫 Teacher</a><a href="/student">🎓 Student</a></div>
  ${msg ? `<div class="err">${msg}</div>` : ""}
  ${teacher ? `<div class="f"><label for="user">Login ID</label>
  <input id="user" name="user" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required autofocus placeholder="e.g. ahmed"></div>`
  : `<div class="f"><label for="user">Login ID <span style="font-weight:500;color:#6B7C85">(your own staff login — leave blank for the Executive / shared password)</span></label>
  <input id="user" name="user" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="e.g. maryam"></div>`}
  <div class="f"><label for="pw">Password</label>
  <input id="pw" type="password" name="password" autocomplete="current-password" required placeholder="••••••••">
  <button type="button" class="eye" aria-label="Show password" onclick="const i=document.getElementById('pw');i.type=i.type==='password'?'text':'password';this.textContent=i.type==='password'?'👁':'🙈'">👁</button></div>
  <button class="go" type="submit">Sign in</button>
  <div class="keep">🔒 You stay signed in on this device for ${SESSION_DAYS} days</div>
  <button type="button" class="inst" id="inst">📲 Install the app on this phone</button>
</form>
<div class="foot">Parent? <a href="/parent">Open the Parents App →</a></div>
<script>if("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(()=>{});
let ev=null;addEventListener("beforeinstallprompt",e=>{e.preventDefault();ev=e;document.getElementById("inst").style.display="block";});
document.getElementById("inst").onclick=()=>{if(ev){ev.prompt();ev=null;document.getElementById("inst").style.display="none";}};
if(/iPhone|iPad/.test(navigator.userAgent)&&!navigator.standalone){const b=document.getElementById("inst");b.style.display="block";b.textContent="📲 Install: tap Share ⬆ then “Add to Home Screen”";b.onclick=null;}</script></body></html>`;
}

/* ================= v41: APP (phone / desktop par install) =================
   Manifest + service worker + icons — login ke baghair milte hain (browser inhein cookie ke baghair mangta hai).
   Icons: Executive ke browser ne logo se jo PNG banaye (settings.appIcons), warna saada rangeen icon. */
/* v42: App icon = CGA logo (ems/icons — logo ka nishan + "CGA") */
const ICONS = Object.fromEntries([180, 192, 512].map((n) => [n, fs.readFileSync(path.join(__dirname, "icons", `icon-${n}.png`))]));
function manifest(kind) {
  const name = schoolName(dbNow());
  const k = { staff: { id: "/", start: "/", n: `${name} — EMS`, s: "CGA EMS" },
              teacher: { id: "/teacher", start: "/teacher", n: `${name} — Teachers`, s: "CGA Teacher" },
              parent: { id: "/parent", start: "/parent", n: `${name} — Parents`, s: "CGA Parents" } }[kind];
  return JSON.stringify({ id: k.id, name: k.n, short_name: k.s, start_url: k.start, scope: kind === "parent" ? "/parent" : "/",
    display: "standalone", background_color: "#174B60", theme_color: "#174B60", lang: "en",
    icons: [192, 512].map((n) => ({ src: `/icons/cga-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })) });
}
/* Sirf page ka request — data kabhi cache nahi hota; internet na ho to saada paigham */
const push = require("./push")({ DATA_DIR, dbNow: () => dbNow() });            // v198: teacher ko raat 10 baje agle din ka timetable
const SW_JS = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("push", (e) => {
  e.waitUntil(fetch("/api/push/next", { credentials: "include", cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null)
    .then((d) => self.registration.showNotification((d && d.title) || "CGA — tomorrow's timetable", { body: (d && d.body) || "Open the app to see your classes for tomorrow.", icon: "/icons/cga-192.png", badge: "/icons/cga-192.png", tag: "ems-tt", data: { url: "/teacher" } })));
});
self.addEventListener("notificationclick", (e) => { e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((L) => { for (const c of L) if ("focus" in c) return c.focus(); return self.clients.openWindow((e.notification.data && e.notification.data.url) || "/"); })); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;background:#174B60;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:20px"><div><h2>No internet connection</h2><p>Open the app again once you are back online.</p></div>', { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});`;
const APP_HEAD = (kind) => `<link rel="manifest" href="/${kind === "teacher" ? "teacher" : "app"}.webmanifest"><meta name="theme-color" content="#174B60"><link rel="apple-touch-icon" href="/icons/cga-180.png"><link rel="icon" type="image/png" href="/icons/cga-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${kind === "teacher" ? "CGA Teacher" : "CGA EMS"}">`;

/* ---------- http ---------- */
const SEC_HEADERS = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
};
function send(res, code, body, type, extra) {
  res.writeHead(code, { ...SEC_HEADERS, "Content-Type": type || "text/plain; charset=utf-8", "Cache-Control": "no-store", ...(extra || {}) });
  res.end(body);
}
const sendJson = (res, code, obj) => send(res, code, typeof obj === "string" ? obj : JSON.stringify(obj), "application/json; charset=utf-8");
const redirect = (res, to) => send(res, 303, "", "text/plain", { Location: to });

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error("too large"), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error("too large"), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
/* Doosri website se form/fetch bhej kar data na badla ja sake */
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;

    if (p === "/healthz") return send(res, 200, "ok");
    if (p === "/app.webmanifest" || p === "/manifest.webmanifest") return send(res, 200, manifest("staff"), "application/manifest+json");
    if (p === "/teacher.webmanifest") return send(res, 200, manifest("teacher"), "application/manifest+json");
    if (p === "/parent/app.webmanifest") return send(res, 200, manifest("parent"), "application/manifest+json");
    if (p === "/sw.js") return send(res, 200, SW_JS, "text/javascript; charset=utf-8", { "Cache-Control": "no-cache" });
    const im = p.match(/^\/(?:icons\/cga-|app-icon-)(180|192|512)\.png$/);
    if (im) return send(res, 200, ICONS[im[1]], "image/png", { "Cache-Control": "public, max-age=86400" });

    /* ---------- parents (staff login se alag) ---------- */
    if (p === "/parent" && req.method === "GET")
      return send(res, 200, PARENT_HTML.replace(/\{\{SCHOOL\}\}/g, escHtml(schoolName(dbNow()))), "text/html; charset=utf-8");
    if (p === "/parent/login" && req.method === "POST") {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
      const ip = clientIp(req);
      const body = JSON.parse((await readBody(req)) || "{}");
      const key = bot.phoneKey(body.phone);
      if (blocked("p:" + ip) || (key && blocked("pp:" + key)))
        return sendJson(res, 429, { error: "Too many wrong attempts — try again in 15 minutes." });
      const acc = key && accessFor(dbNow(), key);
      if (!acc || !pinOk(acc, String(body.pin || "").trim())) {
        failed("p:" + ip); if (key) failed("pp:" + key);
        logAct(req, { role: "parent", name: "Parent 0" + (key || "?") }, "Failed login", "Parents app — wrong phone or PIN");
        return sendJson(res, 401, { error: "Wrong phone number or PIN." });
      }
      fails.delete("p:" + ip); fails.delete("pp:" + key);
      parentLogins[key] = new Date().toISOString();
      logAct(req, { role: "parent", name: "Parent 0" + key }, "Login", "Parents app");
      try { writeAtomic(LOGINS_FILE, JSON.stringify(parentLogins)); } catch {}
      setParentCookie(req, res, parentToken(acc), 60 * 86400);
      return sendJson(res, 200, { ok: true });
    }
    if (p === "/parent/logout") {
      setParentCookie(req, res, "", 0);
      return redirect(res, "/parent");
    }
    if (p.startsWith("/parent/api/")) {
      const who = parentOf(req);
      if (!who) return sendJson(res, 401, { error: "login" });
      const kids = bot.childrenOf(who.db, who.key);
      /* v43: is bache ke baqi challans + bheji hui receipts (receipt form ke liye) */
      if (p === "/parent/api/challans" && req.method === "GET") {
        const child = kids.find((k) => k.id === url.searchParams.get("studentId"));
        if (!child) return sendJson(res, 400, { error: "Choose a child first." });
        const fees = (who.db.fees || []).filter((f) => f.studentId === child.id && bot.feeOutstanding(f) > 0)
          .sort((a, b) => String(b.month).localeCompare(String(a.month)))
          .map((f) => ({ id: f.id, chNo: f.chNo || "", month: f.month, amount: +f.amount || 0, due: bot.feeOutstanding(f), dueDate: f.dueDate || "" }));
        const receipts = (who.db.feeReceipts || []).filter((r) => r.studentId === child.id && r.phone === who.key)
          .sort((a, b) => String(b.d).localeCompare(String(a.d))).slice(0, 5)
          .map((r) => ({ d: r.d, chNo: r.chNo, amount: r.amount, status: r.status, note: r.note || "" }));
        return sendJson(res, 200, { fees, receipts });
      }
      if (p === "/parent/api/student-session" && req.method === "GET") {   // v72: My Report / Assignments pages
        asg.parentBridge(req, res, who.key, who.acc);
        return sendJson(res, 200, { ok: true });
      }
      if (p === "/parent/api/me" && req.method === "GET") {
        const replies = (who.db.parentMsgs || []).filter((m) => m.phone === who.key && m.reply).length;
        const ptm = ptmsFor(who.db, kids);
        return sendJson(res, 200, { school: schoolName(who.db), children: kids.map(childView), menu: bot.MENU, replies, notices: noticesFor(who.db, kids, who.key), exams: examsFor(who.db, kids),
          ptm: { count: ptm.length, next: ptm.filter((x) => x.date >= pktToday()).sort((a, b) => a.date.localeCompare(b.date))[0] || null } });
      }
      /* v92: PTM — Morning bachon ki class ki PTM; parent feedback likhe (PTM se 7 din baad tak) */
      if (p === "/parent/api/ptm" && req.method === "GET") return sendJson(res, 200, ptmsFor(who.db, kids));
      /* v171: bache ka class timetable */
      if (p === "/parent/api/timetable" && req.method === "GET") {
        const child = kids.find((k) => k.id === url.searchParams.get("studentId")) || (kids.length === 1 ? kids[0] : null);
        if (!child) return sendJson(res, 400, { error: "Choose a child first." });
        return sendJson(res, 200, timetableFor(who.db, child));
      }
      if (req.method !== "POST") return send(res, 404, "Not found");
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
      const body = JSON.parse((await readBody(req)) || "{}");
      const child = kids.find((k) => k.id === body.studentId) || (kids.length === 1 ? kids[0] : null);
      if (!child) return sendJson(res, 400, { error: "Choose a child first." });
      if (p === "/parent/api/chat") {
        if (tooMany("chat:" + who.key, 40, 60e3)) return sendJson(res, 429, { error: "Please wait a moment and ask again." });
        const r = bot.reply(who.db, child, String(body.text || "").slice(0, 300), who.key, pktToday());
        return sendJson(res, 200, { ...r, child: childView(child) });
      }
      /* v169: parent ne notice dekh liya */
      if (p === "/parent/api/notice-seen") {
        const ids = new Set(noticesFor(who.db, kids, who.key).filter((n) => !n.seen).map((n) => n.id));
        const want = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((id) => ids.has(id));
        const ex = want.filter((id) => id.startsWith("exam-"));
        if (ex.length) { const m = noticeSeen[who.key] = noticeSeen[who.key] || {}; ex.forEach((id) => { m[id] = pktToday(); }); try { writeAtomic(NSEEN_FILE, JSON.stringify(noticeSeen)); } catch {} }
        if (want.length) mutateDb((d) => { (d.notices || []).forEach((n) => { if (want.includes(n.id)) { n.seen = n.seen || {}; n.seen[who.key] = pktToday(); } }); });
        return sendJson(res, 200, { ok: true, n: want.length });
      }
      if (p === "/parent/api/receipt") {
        const m = String(body.file || "").match(/^data:(image\/jpeg|image\/png|image\/webp|application\/pdf);base64,([A-Za-z0-9+/=]+)$/);
        if (!m) return sendJson(res, 400, { error: "Attach a receipt photo (JPG / PNG) or PDF." });
        const buf = Buffer.from(m[2], "base64"), ext = FILE_TYPES[m[1]];
        const magic = { jpg: [0xff, 0xd8], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46], pdf: [0x25, 0x50, 0x44, 0x46] }[ext];
        if (!buf.length || buf.length > 6 * 1024 * 1024 || !magic.every((b, i) => buf[i] === b))
          return sendJson(res, 400, { error: "This file is not valid — send a photo or PDF up to 6 MB." });
        const amount = Math.round(+body.amount || 0);
        if (!(amount > 0 && amount < 10000000)) return sendJson(res, 400, { error: "Enter the amount paid." });
        const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(String(body.paidOn || "")) ? String(body.paidOn) : pktToday();
        const fee = body.feeId ? (who.db.fees || []).find((f) => f.id === body.feeId && f.studentId === child.id) : null;
        if (body.feeId && !fee) return sendJson(res, 400, { error: "This challan does not belong to this child." });
        if (tooMany("rcpt:" + who.key, 8, 864e5)) return sendJson(res, 429, { error: "Today's receipt limit reached — send it tomorrow or show it at the school." });
        const METHODS = ["Bank transfer", "JazzCash", "EasyPaisa", "Cash (school)", "Other"];
        const name = `${crypto.randomBytes(12).toString("hex")}.${ext}`;
        writeAtomic(path.join(FEE_RCPT_DIR, name), buf);
        mutateDb((d) => {
          d.feeReceipts = d.feeReceipts || [];
          d.feeReceipts.push({ id: crypto.randomBytes(8).toString("hex"), studentId: child.id, studentName: child.name, phone: who.key,
            feeId: fee ? fee.id : "", chNo: fee ? fee.chNo || "" : "", month: fee ? fee.month : "", amount, paidOn,
            method: METHODS.includes(body.method) ? body.method : "Other", ref: String(body.ref || "").trim().slice(0, 60),
            file: `/fee-receipts/${name}`, fileType: ext, d: new Date().toISOString(), status: "Pending", note: "" });
        });
        logAct(req, { role: "parent", name: "Parent 0" + who.key }, "Fee receipt sent", `${child.name} · Rs ${amount}${fee ? " · " + (fee.chNo || "") : ""}`);
        return sendJson(res, 200, { ok: true });
      }
      if (p === "/parent/api/ptm-feedback") {
        const x = (who.db.ptms || []).find((y) => y && y.id === body.ptmId);
        if (!x || !ptmFor(x, child)) return sendJson(res, 404, { error: "This PTM is not for this child." });
        if (!ptmOpen(x)) return sendJson(res, 409, { error: "Feedback for this PTM is closed." });
        const text = String(body.text || "").trim().slice(0, 1500), rating = Math.max(0, Math.min(5, parseInt(body.rating, 10) || 0));
        if (text.length < 3 && !rating) return sendJson(res, 400, { error: "Write your feedback or choose a rating." });
        if (tooMany("ptm:" + who.key, 20, 864e5)) return sendJson(res, 429, { error: "Too many changes today — try again tomorrow." });
        mutateDb((d) => {
          const y = (d.ptms || []).find((z) => z.id === x.id); if (!y) return;
          y.feedback = y.feedback || {};
          y.feedback[child.id] = { text, rating, at: new Date().toISOString(), phone: who.key, studentName: child.name };
        });
        logAct(req, { role: "parent", name: "Parent 0" + who.key }, "PTM feedback", `${child.name} · ${x.title || "PTM"}${rating ? ` · ${rating}★` : ""}`);
        return sendJson(res, 200, { ok: true });
      }
      if (p === "/parent/api/message") {
        const text = String(body.text || "").trim().slice(0, 1000);
        if (text.length < 3) return sendJson(res, 400, { error: "Write a message." });
        if (tooMany("msg:" + who.key, 10, 864e5)) return sendJson(res, 429, { error: "Today's message limit reached — send again tomorrow or call the school." });
        mutateDb((d) => {
          d.parentMsgs = d.parentMsgs || [];
          d.parentMsgs.push({ id: crypto.randomBytes(8).toString("hex"), studentId: child.id, studentName: child.name,
            phone: who.key, d: new Date().toISOString(), text, status: "Open", reply: "", repliedOn: "" });
        });
        logAct(req, { role: "parent", name: "Parent 0" + who.key }, "Message sent", `${child.name}: ${text.slice(0, 120)}`);
        return sendJson(res, 200, { ok: true });
      }
      return send(res, 404, "Not found");
    }

    if (p === "/student" || p.startsWith("/student/")) return await asgRoute(() => asg.student(req, res, url), res);

    if (p === "/teacher" && req.method === "GET") {
      if (authed(req)) return redirect(res, "/");
      return send(res, 200, loginPage("", true), "text/html; charset=utf-8");
    }
    if (p === "/login" && req.method === "GET") {
      if (authed(req)) return redirect(res, "/");
      return send(res, 200, loginPage(""), "text/html; charset=utf-8");
    }
    if (p === "/login" && req.method === "POST") {
      if (!sameOrigin(req)) return send(res, 403, "Forbidden");
      const ip = clientIp(req);
      const form = new URLSearchParams(await readBody(req));
      const pw = form.get("password") || "", user = String(form.get("user") || "").trim();
      /* v78: teacher ki ghalti sirf usi Login ID ko rokti hai (sab teachers aik hi Wi-Fi / IP par hote hain);
         staff password ki ghaltiyan teachers ko nahi rokti */
      if (user) {
        const k = "tl:" + teacherKey(user);
        if (blocked(k, 6) || blocked("tip:" + ip, 40))
          return send(res, 429, loginPage("Too many wrong attempts for this Login ID — try again in 15 minutes, or ask the office to reset the password.", true), "text/html; charset=utf-8");
        const r = teacherLogin(user, pw), t = r.ok ? r.e : null;
        if (!t) {
          failed(k); failed("tip:" + ip);
          const msg = { noid: `No login with the ID “${teacherKey(user).slice(0, 30)}” — check the Login ID the office gave you (small letters, no spaces).`,
                        off: "This login is switched off (no teacher category or staff access set) — please contact the office.",
                        pw: "Wrong password for this Login ID — check capital letters, or ask the office to set a new password." }[r.why];
          const sr = r.e && STAFF_ROLES.includes(r.e.access) ? r.e.access : "";
          logAct(req, { role: sr || "teacher", name: r.e ? `${sr ? STAFF_LABEL[sr] : "Teacher"}: ${r.e.name}` : "Login ID: " + user.slice(0, 30) }, "Failed login",
            { noid: "Unknown Login ID", off: "Login exists but no Teacher category / staff access", pw: sr ? "Wrong staff password" : "Wrong teacher password" }[r.why]);
          return send(res, 401, loginPage(msg, true), "text/html; charset=utf-8");
        }
        fails.delete(k);
        if (r.role !== "teacher") {
          logAct(req, { role: r.role, name: `${STAFF_LABEL[r.role]}: ${t.name}` }, "Login", "Staff portal (own login)");
          setSession(req, res, staffToken(t), SESSION_DAYS * 86400);
          return redirect(res, "/");
        }
        logAct(req, { role: "teacher", name: "Teacher: " + t.name }, "Login", "Teacher portal");
        setSession(req, res, teacherToken(t), SESSION_DAYS * 86400);
        return redirect(res, "/");
      }
      if (blocked(ip)) return send(res, 429, loginPage("Too many wrong attempts — try again in 15 minutes."), "text/html; charset=utf-8");
      const isExec = safeEq(crypto.createHash("sha256").update(pw).digest("hex"), crypto.createHash("sha256").update(PASSWORD).digest("hex"));
      const who = isExec ? "exec" : rolePwOk("feeadmin", pw) ? "feeadmin" : rolePwOk("admin", pw) ? "admin" : null;
      if (!who) {
        failed(ip);
        logAct(req, { role: "", name: "Unknown" }, "Failed login", "Wrong staff password");
        return send(res, 401, loginPage("Wrong password."), "text/html; charset=utf-8");
      }
      fails.delete(ip);
      logAct(req, actWho({ role: who }), "Login", "Staff portal");
      setSession(req, res, who === "exec" ? newToken("exec") : newToken(who, roleAuth(who).hash.slice(0, 12)), SESSION_DAYS * 86400);
      return redirect(res, "/");
    }
    if (p === "/logout") {
      const wasTeacher = (authed(req) || {}).role === "teacher";        // staff (naam wala login) → /login
      if (authed(req)) logAct(req, actWho(authed(req)), "Logout", "");
      res.setHeader("Set-Cookie", [`ems_s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? "; Secure" : ""}`,
                                   `ems_u=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? "; Secure" : ""}`]);
      return redirect(res, wasTeacher ? "/teacher" : "/login");
    }

    const auth = authed(req);
    const role = auth && auth.role, tid = auth && auth.tid;
    /* v44: band (code ke baghair) Fee Admin ko Admin jaisa data; khula ho to fees + income/expense */
    const ul = role === "feeadmin" ? feeUnlocked(req) : null;
    const view = ul && !ul.on ? "admin" : role;
    if (!role) {
      if (p.startsWith("/api/")) return sendJson(res, 401, { error: "login" });
      return redirect(res, "/login");
    }

    if ((p === "/" || p === "/index.html") && req.method === "GET")
      return send(res, 200, appPage(role, tid, view, ul, auth.sid), "text/html; charset=utf-8");

    if (p.startsWith("/api/asg/")) return await asgRoute(() => asg.staff(req, res, url, auth), res);

    if (p === "/api/parent-logins" && req.method === "GET")
      return role === "teacher" ? sendJson(res, 403, { error: "Teacher" }) : sendJson(res, 200, parentLogins);

    if (p === "/api/unlock" && req.method === "POST") {
      if (role !== "feeadmin") return sendJson(res, 403, { error: "Fee Admin only" });
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
      const c = feeCode(); if (!c) return sendJson(res, 200, { ok: true, exp: 0 });
      const ip = clientIp(req), k = "fc:" + ip;
      const f = fails.get(k);
      if (f && f.until > Date.now() && f.n >= 5) return sendJson(res, 429, { error: "Wrong code 5 times — try again in 15 minutes." });
      const body = JSON.parse((await readBody(req)) || "{}");
      if (!codeOk(body.code)) { failed(k); logAct(req, actWho(auth), "Failed unlock", "Wrong 4-digit code"); return sendJson(res, 401, { error: "Wrong code." }); }
      fails.delete(k);
      logAct(req, actWho(auth), "Unlocked fees", "Fee / Billing and Income / Expense unlocked for 30 minutes");
      const exp = Date.now() + UNLOCK_MIN * 60e3, tag = c.hash.slice(0, 12);
      res.setHeader("Set-Cookie", `ems_u=${exp}.${tag}.${sign(`unlock|${exp}|${tag}|${sessSig(req)}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${UNLOCK_MIN * 60}${isHttps(req) ? "; Secure" : ""}`);
      return sendJson(res, 200, { ok: true, exp });
    }
    if (p === "/api/lock" && req.method === "POST") {
      res.setHeader("Set-Cookie", `ems_u=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? "; Secure" : ""}`);
      return sendJson(res, 200, { ok: true });
    }
    /* v58: activity log — likhna (kaunsa page khola) sab kar sakte hain, parhna sirf Executive */
    if (p === "/api/act" && req.method === "POST") {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
      const body = JSON.parse((await readBody(req)) || "{}");
      const page = String(body.page || "").replace(/[^\p{L}\p{N} /&()·-]/gu, "").slice(0, 60);
      if (page && !tooMany("act:" + (tid || role) + ":" + page + ":" + clientIp(req), 1, 10 * 60e3)) logAct(req, actWho(auth), "Viewed", page);
      return sendJson(res, 200, { ok: true });
    }
    /* v183: fee collection procedure — 7 / 10 tareekh ki list, naye admissions (raqam sirf unpaid walon ki — reminder ke liye) */
    if (p === "/api/fee-proc" && req.method === "GET") {
      if (role === "teacher") return sendJson(res, 403, { error: "Staff only" });
      const m = /^\d{4}-\d{2}$/.test(url.searchParams.get("m") || "") ? url.searchParams.get("m") : pktToday().slice(0, 7);
      const d = dbNow() || {}, all = require("./fee-proc").feeProcStats(d, m, pktToday()), sc = role === "exec" ? "" : scopeOf(auth.sid);
      return sendJson(res, 200, { m, today: pktToday(), stats: sc ? { [sc]: all[sc] || { unpaid: [], r7: [], r10: [], adm: [] } } : all });
    }
    /* v198: web push — teacher apne phone ko subscribe kare; SW push par agla din yahan se leta hai */
    if (p.startsWith("/api/push/")) {
      if (role !== "teacher") return sendJson(res, 403, { error: "Teachers only" });
      if (p === "/api/push/key" && req.method === "GET") return sendJson(res, 200, { key: push.pub, on: push.has(tid) });
      if (p === "/api/push/next" && req.method === "GET") return sendJson(res, 200, push.nextDay(tid));
      if (req.method === "POST") {
        if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
        const body = JSON.parse((await readBody(req)) || "{}");
        if (p === "/api/push/sub") return push.addSub(tid, body.sub, `${isHttps(req) ? "https" : "http"}://${req.headers.host || ""}`) ? sendJson(res, 200, { ok: true }) : sendJson(res, 400, { error: "Bad subscription" });
        if (p === "/api/push/unsub") { push.delSub(tid, body.endpoint || ""); return sendJson(res, 200, { ok: true }); }
        if (p === "/api/push/test") { if (tooMany("pt:" + tid, 5, 3600e3)) return sendJson(res, 429, { error: "Too many tests — try later" }); return sendJson(res, 200, { sent: await push.pushTo(tid), next: push.nextDay(tid) }); }
      }
      return sendJson(res, 404, { error: "not found" });
    }
    /* v151: server ke rozana backups — Executive dekh sakta hai ke kis din kitne challans the, aur ghayab challans wapas la sakta hai */
    if (p === "/api/backups" && req.method === "GET") {
      if (role !== "exec") return sendJson(res, 403, { error: "Executive only" });
      return sendJson(res, 200, { rows: backupList() });
    }
    if (p === "/api/backups/file" && req.method === "GET") {
      if (role !== "exec") return sendJson(res, 403, { error: "Executive only" });
      const name = String(url.searchParams.get("name") || "");
      if (!BACKUP_NAME.test(name) || !fs.existsSync(path.join(BACKUP_DIR, name))) return sendJson(res, 404, { error: "Backup not found" });
      return sendJson(res, 200, fs.readFileSync(path.join(BACKUP_DIR, name), "utf8"));
    }
    if (p === "/api/activity" && req.method === "GET") {
      if (role !== "exec") return sendJson(res, 403, { error: "Executive only" });
      const q = Object.fromEntries(["role", "date", "q", "kind"].map((k) => [k, String(url.searchParams.get(k) || "").slice(0, 60)]));
      const rows = actRead(q), off = Math.max(0, +url.searchParams.get("offset") || 0), lim = Math.min(500, Math.max(1, +url.searchParams.get("limit") || 100));
      return sendJson(res, 200, { total: rows.length, rows: rows.slice(off, off + lim) });
    }
    if (p === "/api/version" && req.method === "GET")
      return sendJson(res, 200, { version: state.version, updatedAt: state.updatedAt, role, ...(role === "exec" ? { node: process.version } : {}) });   // v154: server ka Node.js (sirf Executive)

    if (p === "/api/db" && req.method === "GET")
      return sendJson(res, 200, `{"version":${state.version},"unlock":${JSON.stringify(ul || {})},"data":${dataFor(view, tid, auth.sid)}}`);

    if (p === "/api/db" && req.method === "PUT") {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
      const body = JSON.parse(await readBody(req));
      const data = body && body.data;
      if (!data || typeof data !== "object" || !Array.isArray(data.students))
        return sendJson(res, 400, { error: "This does not look like EMS data." });
      /* Kisi aur ne beech mein save kiya — client pehle merge kare, phir dobara bheje */
      if (role !== "exec" && body.force) return sendJson(res, 403, { error: "Only the Executive can import a backup." });
      if (!body.force && body.baseVersion !== state.version)
        return sendJson(res, 409, `{"version":${state.version},"unlock":${JSON.stringify(ul || {})},"data":${dataFor(view, tid, auth.sid)}}`);
      const out = role === "teacher" ? teacherMerge(data, tid) : role !== "exec" ? keepProtected(data, view, auth.sid) : data;
      trialActivate(out);                                        // v187: Trial bacha — challan poora ada → Active
      let changes = [];
      try { changes = body.force ? [] : diffData(dbNow(), out); } catch (e) { changes = ["(could not compare: " + e.message + ")"]; }
      persist({ version: state.version + 1, updatedAt: new Date().toISOString(), dataText: JSON.stringify(out) },
              body.force ? "import" : "");
      if (body.force) logAct(req, actWho(auth), "Imported backup", `Whole database replaced — ${(out.students || []).length} students, ${(out.fees || []).length} challans, ${(out.employees || []).length} employees`);
      else if (changes.length) logAct(req, actWho(auth), "Saved changes", changes.join("\n"));
      return sendJson(res, 200, { version: state.version, updatedAt: state.updatedAt });
    }

    /* v27: receipt upload — sirf tasveer / PDF, random naam, login ke peeche */
    if (p === "/api/files" && req.method === "POST") {
      if (role !== "exec" && !(role === "feeadmin" && ul.on)) return sendJson(res, 403, { error: "Executive / Fee Admin only" });
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
      const type = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      const ext = FILE_TYPES[type];
      if (!ext) return sendJson(res, 415, { error: "JPG / PNG / WEBP / PDF only" });
      const buf = await readRaw(req, MAX_FILE);
      if (!buf.length) return sendJson(res, 400, { error: "Empty file" });
      const name = `${crypto.randomBytes(12).toString("hex")}.${ext}`;
      writeAtomic(path.join(FILES_DIR, name), buf);
      logAct(req, actWho(auth), "Uploaded file", `Expense receipt (${ext}, ${Math.round(buf.length / 1024)} KB)`);
      return sendJson(res, 200, { url: `/files/${name}`, size: buf.length });
    }
    /* v85: admin ki dali hui fee receipt (pehle /api/files se upload) — Claude se parho: raqam, date, tareeqa, TID, naam */
    if (p === "/api/fee/read-receipt" && req.method === "POST") {
      if (role !== "exec" && !(role === "feeadmin" && ul.on)) return sendJson(res, 403, { error: "Executive / Fee Admin only" });
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
      const body = JSON.parse((await readBody(req)) || "{}");
      const m = String(body.file || "").match(/^\/files\/([a-f0-9]{24})\.(jpg|png|webp|pdf)$/);
      if (!m) return sendJson(res, 400, { error: "Upload the receipt first." });
      const ai = require("./ai");
      if (!ai.ready()) return sendJson(res, 503, { error: "Auto-read is not available: " + ai.whyNot(), manual: true });
      const fp = path.join(FILES_DIR, `${m[1]}.${m[2]}`);
      if (!fs.existsSync(fp)) return sendJson(res, 404, { error: "File not found" });
      try {
        const out = await ai.readReceipt({ type: EXT_TYPES[m[2]], data: fs.readFileSync(fp).toString("base64") });
        logAct(req, actWho(auth), "Read fee receipt", `${out.method || "?"} · Rs ${out.amount || 0} · ${out.date || "no date"}${out.reference ? " · " + out.reference : ""}`);
        return sendJson(res, 200, out);
      } catch (e) { return sendJson(res, 502, { error: ai.friendly(e), manual: true }); }
    }
    /* v168: Morning timetable (PDF / photos, pehle /api/files se upload) — Claude se har period: teacher, class, subject, din, waqt */
    if (p === "/api/tt/read" && req.method === "POST") {
      if (role !== "exec") return sendJson(res, 403, { error: "Executive only" });
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "origin" });
      const body = JSON.parse((await readBody(req)) || "{}");
      const list = (Array.isArray(body.files) ? body.files : []).slice(0, 10).map((u) => String(u || "").match(/^\/files\/([a-f0-9]{24})\.(jpg|png|webp|pdf)$/)).filter(Boolean);
      if (!list.length) return sendJson(res, 400, { error: "Upload the timetable first." });
      const ai = require("./ai");
      if (!ai.ready()) return sendJson(res, 503, { error: "Auto-read is not available: " + ai.whyNot() });
      const files = list.map((m) => path.join(FILES_DIR, `${m[1]}.${m[2]}`)).filter((f) => fs.existsSync(f)).map((f) => ({ type: EXT_TYPES[f.split(".").pop()], data: fs.readFileSync(f).toString("base64") }));
      if (!files.length) return sendJson(res, 404, { error: "File not found" });
      const d = dbNow() || {}, teachers = (d.employees || []).filter((e) => e && e.category === "Teacher").map((e) => String(e.name || "").slice(0, 80));
      const classes = (Array.isArray(body.classes) ? body.classes : []).map((c) => String(c || "").slice(0, 40)).slice(0, 40);
      try {
        const out = await ai.readTimetable(files, teachers, classes);
        logAct(req, actWho(auth), "Read timetable", `${(out.periods || []).length} periods from ${files.length} file(s)`);
        return sendJson(res, 200, out);
      } catch (e) { return sendJson(res, 502, { error: ai.friendly(e) }); }
    }
    /* v43: parents ki fee receipts — sirf Executive aur Fee Admin */
    const frm = p.match(/^\/fee-receipts\/([a-f0-9]{24})\.(jpg|png|webp|pdf)$/);
    if (frm && req.method === "GET") {
      if (role !== "exec" && !(role === "feeadmin" && ul.on)) return send(res, 403, "Executive / Fee Admin only");
      const file = path.join(FEE_RCPT_DIR, `${frm[1]}.${frm[2]}`);
      if (!fs.existsSync(file)) return send(res, 404, "Not found");
      return send(res, 200, fs.readFileSync(file), EXT_TYPES[frm[2]],
        { "Cache-Control": "private, max-age=31536000, immutable", "Content-Disposition": "inline", "X-Frame-Options": "SAMEORIGIN" });
    }
    const fm = p.match(/^\/files\/([a-f0-9]{24})\.(jpg|png|webp|pdf)$/);
    if (fm && req.method === "GET") {
      if (role !== "exec" && !(role === "feeadmin" && ul.on)) return send(res, 403, "Executive / Fee Admin only");
      const file = path.join(FILES_DIR, `${fm[1]}.${fm[2]}`);
      if (!fs.existsSync(file)) return send(res, 404, "Not found");
      return send(res, 200, fs.readFileSync(file), EXT_TYPES[fm[2]],
        { "Cache-Control": "private, max-age=31536000, immutable", "Content-Disposition": "inline" });
    }

    return send(res, 404, "Not found");
  } catch (e) {
    if (e && e.code === 413) return sendJson(res, 413, { error: "Data is too large." });
    if (e instanceof SyntaxError) return sendJson(res, 400, { error: "Invalid JSON" });
    console.error(e);
    return sendJson(res, 500, { error: "Server error" });
  }
});

server.listen(PORT, () => console.log(`CGA EMS online — port ${PORT}, data: ${DATA_DIR} (version ${state.version}) · Node.js ${process.version}`));
