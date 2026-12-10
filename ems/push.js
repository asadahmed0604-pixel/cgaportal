/* v198: WEB PUSH — teacher ke phone par roz raat 10 baje (Pakistan) agle din ka timetable.
   Payload ke baghair push (encryption ki zaroorat nahi): service worker push aane par /api/push/next se khud teacher ka
   agla din le kar notification dikhata hai. VAPID keys aik dafa ban kar DATA_DIR/push-vapid.json mein; subscriptions DATA_DIR/push-subs.json. */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
module.exports = function setup({ DATA_DIR, dbNow }) {
  const KEY_FILE = path.join(DATA_DIR, "push-vapid.json"), SUB_FILE = path.join(DATA_DIR, "push-subs.json"), STATE_FILE = path.join(DATA_DIR, "push-state.json");
  const b64u = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return d; } };
  const writeJ = (f, v) => { const t = f + ".tmp"; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, f); };
  let K = readJ(KEY_FILE, null);
  if (!K || !K.jwk || !K.pub) {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const jwk = privateKey.export({ format: "jwk" }), raw = publicKey.export({ format: "der", type: "spki" }).slice(-65);
    K = { jwk, pub: b64u(raw) }; writeJ(KEY_FILE, K);
  }
  const priv = crypto.createPrivateKey({ key: K.jwk, format: "jwk" });
  const subs = () => readJ(SUB_FILE, {});
  function addSub(tid, sub, origin) {
    if (!sub || typeof sub.endpoint !== "string" || !/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 1000) return false;
    const S = subs(), L = (S[tid] || []).filter((x) => x.endpoint !== sub.endpoint);
    L.push({ endpoint: sub.endpoint, at: new Date().toISOString(), origin: String(origin || "").slice(0, 200) }); S[tid] = L.slice(-5); writeJ(SUB_FILE, S); return true;
  }
  function delSub(tid, endpoint) { const S = subs(); S[tid] = (S[tid] || []).filter((x) => !endpoint || x.endpoint !== endpoint); if (!S[tid].length) delete S[tid]; writeJ(SUB_FILE, S); }
  function jwt(aud, sub) {
    const h = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" })), c = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub }));
    const sig = crypto.sign("sha256", Buffer.from(h + "." + c), { key: priv, dsaEncoding: "ieee-p1363" });
    return h + "." + c + "." + b64u(sig);
  }
  async function pushTo(tid) {
    const S = subs(), L = S[tid] || []; let ok = 0;
    for (const s of L) {
      try {
        const u = new URL(s.endpoint);
        const r = await fetch(s.endpoint, { method: "POST", headers: { TTL: "43200", Urgency: "normal", "Content-Length": "0",
          Authorization: `vapid t=${jwt(u.origin, /^https:\/\//.test(s.origin) ? s.origin : "mailto:ems@invalid.example")}, k=${K.pub}` } });
        if (r.status === 404 || r.status === 410) delSub(tid, s.endpoint); else if (r.ok) ok++;
      } catch (e) { /* network — agli dafa */ }
    }
    return ok;
  }
  /* agle din ki classes — Employees → Assign (Morning / Evening / Online), public holiday nahi */
  const SET = { "Mon–Fri": [1, 2, 3, 4, 5], "Mon–Sat": [1, 2, 3, 4, 5, 6], "Mon, Wed, Fri": [1, 3, 5], "Tue, Thu, Sat": [2, 4, 6], "Sat–Sun": [6, 0], "Daily": [0, 1, 2, 3, 4, 5, 6] };
  const pkt = (ms) => new Date((ms || Date.now()) + 5 * 3600e3);
  const fmtT = (t) => { const [h, m] = String(t).split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
  function nextDay(tid) {
    const d = dbNow() || {}, e = (d.employees || []).find((x) => x.id === tid);
    const t = pkt(Date.now() + 864e5), date = t.toISOString().slice(0, 10), wd = t.getUTCDay();
    const label = t.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
    if (!e) return { title: "CGA — tomorrow", body: "Open the app to see your timetable.", date, n: 0 };
    const hol = (sh) => (d.holidays || []).find((h) => h && h.from && date >= h.from && date <= (h.to || h.from) && (!h.shift || h.shift === "Both" || h.shift === sh));
    const L = [];
    (e.assignments || []).forEach((a) => {
      const dl = Array.isArray(a.dayList) && a.dayList.length ? a.dayList : SET[a.days] || (a.from ? SET["Mon–Fri"] : []);
      if (!dl.includes(wd) || hol(a.shift)) return;
      const sl = a.slots && a.slots[wd] ? a.slots[wd] : a.from ? { from: a.from, to: a.to } : null; if (!sl || !sl.from) return;
      L.push({ from: sl.from, to: sl.to || "", txt: `${fmtT(sl.from)} ${a.shift === "Online" ? "🌐 " : ""}${a.course}${a.subject ? " " + a.subject : ""}${a.stuName ? " (" + a.stuName + ")" : ""}` });
    });
    L.sort((a, b) => a.from.localeCompare(b.from));
    const seen = new Set(), U = L.filter((x) => !seen.has(x.txt) && seen.add(x.txt));
    const h = hol("Morning") || hol("Evening");
    if (!U.length) return { title: `Tomorrow — ${label}`, body: h ? `🎉 ${h.name || "Public holiday"} — no classes.` : "No classes in your timetable tomorrow.", date, n: 0 };
    return { title: `📅 Tomorrow — ${label} (${U.length} class${U.length > 1 ? "es" : ""})`, body: U.map((x) => x.txt).join("\n"), date, n: U.length };
  }
  /* roz 22:00 PKT — sirf jin teachers ki kal classes hain (ya holiday ki khabar) */
  async function tick() {
    const t = pkt(), hm = t.toISOString().slice(11, 16), day = t.toISOString().slice(0, 10);
    if (hm < "22:00" || hm > "22:30") return;
    const st = readJ(STATE_FILE, {}); if (st.last === day) return;
    st.last = day; writeJ(STATE_FILE, st);
    for (const tid of Object.keys(subs())) { const x = nextDay(tid); if (x.n || /holiday/i.test(x.body)) await pushTo(tid); }
  }
  setInterval(() => { tick().catch(() => {}); }, 60e3).unref();
  return { pub: K.pub, addSub, delSub, pushTo, nextDay, has: (tid) => (subs()[tid] || []).length };
};
