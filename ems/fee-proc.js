/* v183: FEE COLLECTION PROCEDURE — Admin / Fee Admin ka kaam (KPI isi par: procedure follow hua ya nahi, raqam par nahi).
   Har mahina, har shift:
   1) challans generate + sab ko bhejna (checklist — staff tick / cross karta hai, DB.feeProc[m].chk[shift])
   2) 7 tareekh: jin ke challan 7 tak poore nahi aaye — WhatsApp reminder + call (natija likhna)  (DB.feeProc[m].fu[sid].wa7 / call)
   3) 10 tareekh: jin ke 10 tak nahi aaye — parents ko notice "kal se class mein baithne ki ijazat nahi" (fu[sid].wa10)
   4) naya admission (15 tareekh ya baad) — us mahine ka challan 3 din mein wasool
   Month-end wale (st.feeMonthEnd) 7 / 10 ki list mein nahi. Ye file sirf ginti / list banati hai — server /api/fee-proc se bhejta hai. */
const { feeOutstanding } = require("./parent-bot");
const has = (v) => v !== undefined && v !== null && v !== "";
const day = (m, n) => m + "-" + String(n).padStart(2, "0");
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/* challan poora kab wasool hua ("" = abhi tak nahi) */
function paidOn(f) {
  const got = has(f.paidAmount) ? +f.paidAmount || 0 : f.status === "Paid" ? +f.amount || 0 : 0;
  const left = f.carriedTo ? 1 : has(f.balance) ? Math.max(0, +f.balance || 0) : f.status === "Unpaid" ? +f.amount || 0 : 0;
  if (left > 0 || !(got > 0 || f.status === "Paid")) return "";
  const pays = f.payments && f.payments.length ? f.payments : [{ date: f.paidDate || "" }];
  return pays.map((p) => String(p.date || "")).sort().pop() || "0000-00-00";
}
function feeProcStats(d, m, today) {
  const out = {}, stu = new Map((d.students || []).map((s) => [s.id, s]));
  const get = (s) => out[s] || (out[s] = { unpaid: [], r7: [], r10: [], adm: [] });
  ["Morning", "Evening"].forEach(get);
  const fees = (d.fees || []).filter((f) => f && f.month === m && (+f.amount || 0) - (+f.arrears || 0) > 0);
  fees.forEach((f) => {
    const st = stu.get(f.studentId); if (!st || st.status === "Left") return;
    const o = get(st.shift === "Online" ? "Online" : f.shift || st.shift || "Morning"), p = paidOn(f), me = !!st.feeMonthEnd || st.status === "Trial";   // v187: trial bacha 7 / 10 ki list mein nahi
    if (!p) o.unpaid.push({ sid: st.id, chNo: f.chNo || "", due: feeOutstanding(f), amount: +f.amount || 0, monthEnd: me, dueDate: f.dueDate || "" });
    if (!me && today >= day(m, 7) && (!p || p > day(m, 7))) o.r7.push(st.id);
    if (!me && today >= day(m, 10) && (!p || p > day(m, 10))) o.r10.push(st.id);
  });
  (d.students || []).forEach((st) => {
    if (!st || st.status === "Left") return;
    const doj = String(st.doj || "").slice(0, 10);
    if (!doj.startsWith(m) || doj < day(m, 15)) return;
    const by = addDays(doj, 3); if (today <= by) return;                    // 3 din ki mohlat
    const L = fees.filter((f) => f.studentId === st.id), p = L.length ? L.map(paidOn) : [""];
    get(st.shift || "Morning").adm.push({ sid: st.id, doj, by, paid: p.every((x) => x && x <= by) });
  });
  return out;
}
module.exports = { feeProcStats, paidOn };
