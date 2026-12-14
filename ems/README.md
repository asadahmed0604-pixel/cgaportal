# CGA EMS

Education Management System for Cambridge Grads Academy.

- `index.html` — the whole app (a single file).
- `parent.html`, `parent-bot.js` — the parents' chat (see below).
- `server.js` — online server: login with the office password, and all data in one place so
  **every computer and phone sees the same data**. One npm package: `@anthropic-ai/sdk` (for AI assignments, installed by Render on deploy).

## How it works

- Data is saved on the server in `DATA_DIR/db.json`. Any change reaches the server in ~1 second
  and shows up on other computers automatically in ~8 seconds (no page reload needed).
- If two people work at the same time, their changes are merged record by record —
  one person's work never wipes out another's.
- The server keeps a daily backup: `DATA_DIR/backups/db-YYYY-MM-DD.json` (last 45 days),
  plus the state before every "Import Backup" in `before-import-*.json`.
- The sidebar footer shows the sync state: **☁ Online**, **⏳ Saving…**, or **⚠ No connection to server**.
- Opening `index.html` directly on a computer runs it the old way (data only in that browser).

## Logins — Executive & Admin

- **Executive**: everything. Password = `EMS_PASSWORD` on Render.
- **Admin**: students, attendance, homework, exams, inquiries, parents, class audit, staff, inventory,
  issuance, settings — but **not the Dashboard, Income / Expense, Monthly Report, Business Reports (P&L) or salaries**,
  and no backup import / download / student delete.
- **Fee Admin** (one person only): everything an Admin has **plus Fee / Billing**. Regular Admins never receive any
  fee data from the server (challans, monthly fee, charges, subject fees) — only the Fee Admin and Executive see it.
  The Fee Admin password is also set in Settings → 🔐 Logins (with a name).
  v44: the Fee Admin also gets **Income / Expense** (without salary entries). In Settings → 🔐 Logins the Executive can
  set a **4-digit code** for the Fee Admin — opening Fee / Billing or Income / Expense then asks for the code.
  The code is checked on the server (5 wrong attempts = 15-minute lockout); a correct code unlocks for 30 minutes, and
  until then the server does not send fees, receipts or income/expense to the Fee Admin at all.
- The Executive sets / changes / disables the Admin password in EMS under **⚙ Settings → 🔐 Logins**
  (PBKDF2 hash in the DB). Changing the password signs out existing admin logins.
- This is not just hidden on screen: the server never sends income/expense entries, salaries or teacher pay to an
  admin, and keeps its own copy of those parts when an admin saves. Receipts (`/files`) are Executive only too.
- **Teacher** (v36): each teacher has their own **Login ID + password** (Settings → 🔐 Logins → Teacher logins).
  Separate link for teachers: `<your Render link>/teacher` (Login ID + password). Teachers get only **Tests & Marks** and
  **Class Attendance** — only students of their own classes (Employees → Edit → Assign): name, reg no, class, subjects.
  No fees, phone numbers, main attendance or accounts. From a teacher's save the server only accepts their
  tests / marks / class attendance.
  - Morning tests are created by the admin only; the teacher enters marks + a **required remark** (or fills them from a CSV sheet).
  - An Evening teacher can create a basic test for their own class and mark class attendance.
  - **My students (v60):** Morning — every student of the teacher's Morning class appears automatically (by class).
    Evening — only students of that class who take the teacher's subject (if a student's subject is set to another
    teacher, that student is theirs). A student who is in both Morning and Evening (same Reg No, or same name in the
    other shift) is shown on one row and counted once.
  - Present / Late in main attendance but Absent in class = **class bunk** → shown automatically in the parents'
    chat under "Attendance" and "Teacher Remarks".

## Assignments — AI generator & checker (v61)

- Teacher login → **✍ Assignments** (Executive / Admin also see it, for every class):
  - **✨ Generate with AI** — choose class, subject, level and the **Cambridge syllabus code** (filled in automatically for
    O Level / AS / A Level / IGCSE subjects, editable), topic, number of questions, total marks, difficulty and question types.
    Claude writes the questions **and a Cambridge-style mark scheme** (command words, M/A/B marks, ECF, level descriptors for essays).
  - **⬆ Upload paper** — upload a PDF or photos of a question paper (and its mark scheme if you have one). Claude reads it into
    questions + mark scheme; students also see the original paper.
  - **✍ Write my own** — type the questions and mark scheme yourself.
  - Every draft can be edited. Then **Give to students**: tick the students (Morning: whole class; Evening: only that class's
    students who take the subject), **⏱ Timed** (minutes) or not, opening date and optional due date → **Publish**.
- **Students** open **`<your link>/student`** (also the 📝 button in the parents' app):
  - **Evening students** have their own login (v62): **Reg No + 6-digit PIN**. Create them on **👪 Parents → 🎓 Student logins — Evening**
    (one by one with a WhatsApp message, or "Create PINs for all" for a class → printable slips). Like parent PINs, only a hash is
    stored and a PIN is shown once. A Reg No must be unique among Evening students.
  - **Morning students** (and any parent) log in with the **parent's phone number + PIN** from the 👪 Parents page. Timed: the timer starts when they press Start, runs on the server (closing the page does not stop it), and when it
  runs out whatever they wrote is submitted automatically. They can type answers and/or upload photos of written work.
- The moment work is submitted, Claude marks it against the mark scheme (Cambridge marking principles) and the student sees the
  **marked script**: marks in the margin per question, ticks for credited points, examiner comments, total and indicative grade.
  MCQs are marked exactly by the server. The server never lets marks exceed a question's maximum.
- Teacher → assignment → **Results**: status of every student, average, "⚠ check" where the AI was unsure. **View script** to change any
  mark or comment (the student sees it straight away), **Re-check with AI**, or **Let student redo**.
- **Approve → Tests & Marks (v62):** "✅ Approve & send to Tests & Marks" (all marked scripts, or one script at a time) creates the test
  **"Assignment: <title>"** for that class / subject in Tests & Marks and saves each student's total with the examiner's comment as the
  remark — so class results, report cards and the parents' chat pick it up. Optionally mark students who never started as absent.
  Changing marks after approval updates Tests & Marks automatically; "Let student redo" removes that student's mark. Deleting the
  assignment keeps the marks already sent.
- **Teacher access & monthly limit (v66):** Assignments is locked for teachers until the admin approves them. Executive / Admin →
  ✍ Assignments → **🔐 Teacher access** → "Approve & give code" shows a 6-digit code once (copy / WhatsApp); the teacher enters it once
  on their Assignments page. "New code" or "Remove" locks them again (5 wrong codes = 15-minute wait). Each approved teacher can make
  **2 tests + 3 assignments per month** (chosen as "Type" when creating; tests are timed by default) — a tracker on their page shows
  what is left. The count goes up when one is created and does not go down on delete; the admin can "Reset month". Executive / Admin
  have no limit. Approved tests go to Tests & Marks as "Test: …", assignments as "Assignment: …".
- **Students — paper option (v66):** after Start, "⬇ Download PDF" saves the paper as a PDF (or downloads the teacher's own PDF paper);
  "📤 Upload solved PDF & submit" uploads the solved PDF / photos and submits it for checking straight away (PDF up to 15 MB).
- Needs **`ANTHROPIC_API_KEY`** on Render (Environment). Without it, "Write my own" still works and work is marked by hand.
- Data: `DATA_DIR/asg/` (assignments, every student's answers, uploaded papers and photos) — separate from `db.json`; back up that
  folder too.

## Activity log (v58)

- Executive Dashboard → **🕵 Activity log**: who logged in (and failed logins), which sections they opened, and what
  they added / changed / deleted (e.g. `Students: ~1 changed: Ali [phone: 0300… → 0301…]`), with device and IP.
- Written by the server to `DATA_DIR/activity.jsonl` (kept 180 days) — cannot be edited from a browser; only the
  Executive can read it (`/api/activity`). Admins show as "Admin as <name>" using the "👤 Who are you?" name.

## Parents chat (`/parent`)

- Parents' link: `https://<your-render-link>/parent` — completely separate from the staff login.
- A parent logs in with their **phone number** (as saved in the student profile as Father / Mother / Student phone) and a
  **6-digit PIN**. PINs are created on the EMS **👪 Parents** page and sent from there on WhatsApp.
- Chat menu / keywords: attendance, test results, homework, fee, teacher remarks — and messages to the school.
  Replies are built on the server only from that parent's children's data (`parent-bot.js`); the full database never reaches the parent's browser.
- Only a PBKDF2 hash of the PIN is stored. Creating a new PIN or pressing "Block" ends the old login immediately.
- Parents' messages arrive on the EMS Parents page; the admin's reply appears for the parent under "Teacher Remarks".
- Student profile → **Remarks** tab: teacher / admin remarks (if "Show to parent" is off, only staff see it).

## Going live on Render (one time)

1. https://dashboard.render.com → **New → Blueprint** → select `asadahmed0604-pixel/cgaportal`.
2. Render reads `render.yaml` and shows the **cga-ems-online** web service (Starter plan + 1 GB disk).
3. It asks for **EMS_PASSWORD** — enter the office password (at least 8 characters) → **Apply**.
4. After deploying you get a link such as `https://cga-ems-online.onrender.com`.
5. Log in → **⚙ Settings → ⬆ Import Backup** and load your latest backup. That's it — open this link on
   every computer and log in with the same password.

To change the password: Render → service → **Environment** → change `EMS_PASSWORD` → Save.
All existing logins are signed out automatically.

Custom domain (e.g. `ems.cga.com.pk`): Render → service → **Settings → Custom Domains**.

## Running locally

```bash
cd ems
npm install                                      # Claude SDK (only needed for AI assignments)
EMS_PASSWORD=some-password-123 ANTHROPIC_API_KEY=sk-ant-... node server.js   # http://localhost:3000
node check.js                                    # safety check: every button calls a real function, all scripts parse
```

The same check runs on GitHub for every pull request that touches `ems/` (`.github/workflows/ems-check.yml`).

## Phone layout (v59)

On phones the EMS works like an app: top bar with the CGA logo and page name, ☰ slide-in menu with every section,
a bottom tab bar (role-wise shortcuts + More), and the 👤 account button (Install app, Who are you?, Log out with
confirmation). The login page has the logo, a Staff | Teacher switch and a show-password button; sessions last 30 days.

## Class times → work days (v61)

Employees → Edit → Assign: a class can have **a different time on each day** (tick "⏱ Different time on each day",
e.g. FT1 Maths Mon 9–10, Tue 11–12, Thu 8:30–9:30). With "⟳ Fill check-in / check-out automatically" on, the
teacher's Work days & times grid is filled from the class times (earliest class start → latest class end, per day and
shift), so attendance, late minutes and the teacher's timetable all follow the class schedule.

## Student report & best students (v68)

- Student portal (`/student`) opens on **📊 My Report**: today's attendance and classes, month / 30-day attendance
  with the last school days, class attendance by teacher and class bunks, all classes with **teacher names and
  day-wise times** (weekly timetable), every mark a teacher has entered (with comments and grade), and teacher remarks.
  It is built on the server from the live database on every request and refreshes itself every 30 seconds
  (and whenever the app is reopened). Only that student's own data is sent.
- Executive Dashboard → **🏆 Best students & ⚠ needs attention**: score = 60% test average (dashboard month + 2 months
  before) + 40% attendance (dashboard month) − 3 per class bunk. Filter by shift / class, click a name for the profile,
  ⬇ CSV for the full ranking.

## Homework from teachers (v69)

- Teachers now have **📚 Homework** in their portal: give homework to their own classes (class + subject + due date). It goes
  straight into the EMS Homework section, the student profile, the parents' app ("homework") and the student app (My Report).
- **✓ Receival**: tick who handed it in (the date is saved; after the due date = late). Not ticked after the due date =
  not submitted. Teachers can mark receival on admin homework of their classes too, but can only edit / delete their own;
  the server enforces this.
- **📊 Monthly submission report** (Homework page): per student — given, submitted, late, not submitted, % and the missing
  homework titles, by month (due date) and class, with CSV.

## Demo classes, late alerts, teacher scope (v70)

- Inquiries → stage **Demo Scheduled**: choose the teacher, subject, date and time (in the inquiry form or the Log).
  The teacher sees it under **🎓 Demo classes** on their portal dashboard (name, class, subject, time — no phone number).
- Late: the teacher's dashboard shows a red banner when they were late today or went over the 45-minute monthly limit
  (with the salary deduction); the Executive Dashboard has **⏰ Late teachers & staff** (late today / over the limit highlighted).
- Teacher login receives only **this month's active students** of their own classes, only their own subjects (subjects
  taught by another teacher are never sent), and only their own employee record.

## Classes taken (v71)

- **✅ Classes Taken** page (Admin / Executive): pick a date and **Morning** or **Evening**, then mark each scheduled class
  ✓ Taken / ✗ Not taken / Cancelled (cancelled is not counted), with a note (reason, substitute). **Subject-wise** view lists
  every class + subject + teacher by time; **Class-wise** groups by class with "Whole class taken / not taken" buttons.
  The list comes from Employees → Assign (days & times). Hints show if the teacher marked student attendance or was absent.
- v74: **current month only** — only each teacher's classes from Employees → Assign, and only classes that have active students this month.
- **📊 Monthly summary**: per teacher — scheduled, taken, not taken, cancelled, not marked, taken %, missed classes; CSV.
- Teacher portal dashboard → **✅ Classes taken**: their own taken / not taken record for the month (the server sends only
  their own entries; teachers cannot change it).

## Parents app pages (v72)

The parents' app (`/parent`) now has three pages at the top: **💬 Chat**, **📊 My Report** and **📝 Assignments** — the
student portal opens inside the parents' app with the same phone + PIN (no second login). With more than one child, the
child chips switch the report / assignments too. Evening students still have their own Reg No login at `/student`.

## Assignments access (v73)

Every teacher can now upload a paper, write their own assignments / tests, publish them and mark submissions without a code.
Only **✨ Generate with AI** is locked: the admin approves the teacher (Assignments → 🔐 Teacher AI access) and gives the
6-digit code; the server refuses AI generation until the teacher enters it. The monthly limit (2 tests + 3 assignments) still applies.

## Timetable & clashes (v75)

- **🗓 Timetable** page (Admin / Executive), Evening (Academy) by default, Morning too: the weekly timetable from Employees →
  Assign (classes with active students this month). Clashes are highlighted in red: a teacher booked twice, the same class
  with two lessons at the same time that some students share (or with unknown subjects), or an Evening student whose two
  classes overlap. Same class + same time + different subjects with no shared students is shown as a harmless parallel
  lesson (amber). Assignments without a time are listed below.
- v76 rules: **Morning** — a clash is the same subject at the same time (or a teacher booked twice); a class can have
  lessons together. **Evening** — a clash is two lessons at the same time that one student takes (AS Computer Science +
  AS Maths for a student who takes both = clash; AS Maths with A2 Maths for an AS student = no clash), or a teacher booked
  twice. Evening runs the same Mon–Fri, so clashes show the time only and the grid shows one "Every day" column.
- Parents app / student report: only classes and subjects assigned in Employees → Assign are shown (no guessed subjects),
  duplicates are merged and invalid times are ignored, so the timetable is always clean.

## Evening O1/O2 (v77)

In the Evening (Academy) O1 and O2 are one class, **O1/O2** (Morning keeps O1 and O2). On the first load after the update
(Executive / Admin / Fee Admin) every Evening O1 or O2 student, teacher assignment, test, homework, class-attendance,
classes-taken entry and Evening challan is moved to O1/O2 once (old class kept in `prevClass`). Imports that say O1 or O2
for an Evening student go to O1/O2.

## Teacher login fixes (v78)

- Wrong attempts now lock only **that Login ID** (6 tries → 15 minutes), not the whole academy Wi-Fi. Staff password
  mistakes no longer block teachers (40 teacher failures from one IP is the safety limit).
- Clear messages: unknown Login ID / wrong password / login switched off (employee not in the Teacher category).
  Login ID is case- and space-insensitive; a trailing space after the password is accepted.
- Settings → 🔐 Logins → Teacher logins shows each teacher's **last login** and failed attempts since (Executive), and
  warns about logins that cannot work because the employee is not set as a Teacher.

## Teacher shift & online teaching (v79)

- A teacher gets only classes of **their own shift**: an Evening teacher never sees Morning classes (even if a Morning
  student's subject or an old assignment names them), and a Morning teacher never sees Evening ones. **Both** and
  **Online** see both. Enforced on the server (teacherClasses / teacherSubjects) and in the app.
- Employees → Shift has **Online**, and a new **Teaching** field: Onsite / Online / **Onsite + Online**
  (replaces the old "Takes online classes" tick; the Employees filter "Online" lists everyone who teaches online).

## Submitting assignments as PDF / photos (v80)

Student portal and parents app → Assignments: **📤 Solved on paper? Upload a PDF or photos** on every assignment. The upload
card has 📷 Take a photo (camera), 🖼 Choose photos (several at once), 📄 Choose PDF and ⬇ Paper as PDF; pages can be
added one by one (up to 20 files), numbered and removed, then **✔ Submit uploaded work**. Drag & drop works on a computer.
Photos are shrunk on the phone before upload; PDFs up to 15 MB. The AI checker and the teacher see every page.

## Editing the fee ledger (v81)

Student fee ledger (📒 Ledger on any challan; Executive / Fee Admin): every payment row has **✎ Edit** (amount, date, mode,
note) and **✕ Remove**, challan rows have **✎ Challan**, and **+ Add payment** records a payment on any challan with a balance.
v82: ✎ on a payment can also **move it to another challan** ("This payment is for challan") — e.g. arrears entered on October's challan that belong to September's; the ledger warns when one challan is over-paid while another still shows a balance. After every change the challan's received / balance / Paid status is recalculated, so the dashboard, income, reports and the
parents app all show the corrected figures. Edited payments keep the old values (marked ✎).

## Parents' fees & teacher exams (v83)

- Parents app: **💳 Fees** at the top of My Report (parents only — not on a student's own login) and the chat "fee" reply
  now come from one shared, live calculation (`feeSummary` in parent-bot.js): total due, last payment, and every challan with
  its total, status (Paid / Partly paid / Unpaid / moved to next challan), amount due and every payment (date, amount, mode).
  Any change in the EMS (Mark Paid, ledger edit / move / remove, challan edit) shows on the parents' side at the next refresh.
- Teachers' Tests & Marks shows **all exams** (exam papers, any month) and only **this month's** ordinary tests.

## Subject-wise marks entry (v84)

Entering marks for a paper (Morning and Evening, teacher and admin) lists only the students who take that paper's subject
(from the student's subjects). "Mathematics" no longer pulls in "Additional Mathematics"; English ↔ English Language,
Mathematics ↔ Mathematics (D) and Pakistan Studies ↔ P1/P2 still match. A student with no subjects recorded is still listed
(set subjects in the student profile to hide them). Students who already have marks always stay on the list.

## Add a fee receipt (v85)

Fee / Billing → **🧾 Add receipt** (Executive / Fee Admin):
- **Bank / JazzCash / EasyPaisa**: upload the screenshot / deposit slip / PDF. The server reads it with Claude (amount, date,
  mode, transaction ID, payer / student name, challan no) and the form fills itself: the student is matched by Reg No,
  challan no or name (also the father's name as payer) and the challan by challan no or exact amount. Check, then **Save
  payment** — the proof is attached to the payment (📎 in the ledger). Without an API key the form is filled by hand.
- **Cash**: pick the student (name or Reg No), challan and amount → **Save & make cash receipt** creates a receipt image (PNG)
  with logo, receipt no (R-YYYY-####), student, challan, amount in figures and words, mode and balance — download or share.
  Any payment's receipt image can be made again from the ledger (🧾).

## Receipts register (v86)

Fee / Billing → **📂 Receipts** (Executive / Fee Admin) — every receipt that was entered, in one place:
- Tabs: **Entered** (office receipts with a receipt no / proof + parents' app receipts), **Office**, **Parents' app**, **All payments**.
- Filters: month, mode (Cash / Bank / JazzCash / EasyPaisa …) and search (name, Reg No, challan no, receipt no, transaction ID).
- Totals by mode (rejected parent receipts not counted), proof thumbnail / PDF, 🧾 receipt image, Ledger, and Review for
  parents' app receipts. **CSV** downloads the filtered list.

## Teacher papers follow Employees → Assign (v87)

A teacher always sees (and can enter marks for) the papers and homework of every class + subject given to them in
Employees → Assign, even when the paper or the students' subject still names another (old) teacher — e.g. Arabic for FT1 and
FT2. Create Exam now pre-fills each paper's teacher from Employees → Assign first.

## Parent logins — two numbers in one field (v88)

A phone field may hold two numbers ("0300-1234567 / 0321-7654321", "… , …", "… or …"): each number is now its own family on
the Parents page and either one can log in to the parents' app. Searching a student by name on the Parents page tells why they
are missing (status Left, no phone, or a number that is too short / mistyped). The "no valid phone" list now covers every
student who has not left (Freeze too) and shows the saved number on hover.

## Homework in the student / parents' app — send photos, teacher confirms (v90)

Every homework given to a child (Morning or Evening, by a teacher or the admin) now shows in **Assignments** in the student
portal and the parents' app, above the AI assignments: To do / Sent — awaiting teacher / ✓ Checked / Not submitted.
- Open a homework → **Take a photo**, **Choose photos** or **Choose PDF** (up to 20 files). Each page goes to the teacher
  straight away; pages can be added or removed until the teacher checks it.
- Teacher / admin: Homework shows **📥 n sent — confirm**. **✓ Receival** has a **Sent work** column (thumbnails, PDF, by
  student or parent) and **✓ Confirm all who sent work**; ticking uses the day the work was sent (late is counted right).
  After **Save receival** the app shows **✓ Checked by teacher** and the work is locked.
- Files are stored on the server in `DATA_DIR/asg/files`, the list in `DATA_DIR/asg/hwsubs.json` (outside db.json). Teachers
  only see the work of homework in their own classes.

## Parent-Teacher Meetings — PTM (v92, Morning)

- **Admin / Executive → 🤝 PTM → + Schedule PTM**: title, date, time, Morning classes and a note for parents. The table shows
  parents met, remarks written and parents' feedback for each PTM; **Open** shows every student with each teacher's entry
  and the parent's feedback; **⬇ CSV** exports it all. The office can mark attendance / remarks too.
- **Teacher → 🤝 PTM** (only PTMs of their own Morning classes): **✍ Attendance & remarks** — for every student of the class:
  parent came / did not come, who came (father, mother, both, guardian) and a remark. Teachers only see and change their
  own entries (the server ignores anything else) and never see parents' feedback.
- **Parents' app**: a welcome line and a **🤝 PTM** button (Morning children whose class has a PTM in the last 30 days or
  coming up) — date, time, note, and **feedback** (1–5 stars + text) that only the administration reads. Feedback can be
  sent or changed until 7 days after the PTM.

## Marks entry deadline + KPI (v93)

- **Admin → Tests & Marks → 📋 Exams → ⏰ Deadline** (or the date in Create Exam / Edit test): marks and remarks for every
  student must be in by **11:59 PM** (Pakistan time) on that date.
- Teachers see it on every paper (⏰ date / crossed / on time ✓ / late) and a warning on My Dashboard and Tests & Marks when
  a deadline is within 2 days or has been crossed with marks pending.
- The time a mark was **first** entered is kept (`firstAt`, set by the server for teachers — re-saving or editing later does
  not make it late, and a teacher cannot change it). Teacher live KPI has a new row **⏰ Marks by deadline**.
- When a deadline passes, the teacher's monthly **KPI checklist** item “Gradebook updated / marks on time” (as_grade) is filled
  automatically on the standard 0–5 scale from the share of students whose marks were in on time: ≥95% → 5, ≥85% → 4,
  ≥70% → 3, ≥50% → 2, >0 → 1, none → 0 (note: “Auto — marks deadline …”). A number the coordinator enters by hand is kept.

## Morning O Levels — teachers see only their subject's students (v94)

In Morning **O1 and O2** a teacher now sees only the students who take their subject (as in the Evening): My Dashboard
student list and counts, homework receival, PTM attendance / remarks, assignment students and marks entry. A student whose
subjects are not entered yet still shows (so nobody is hidden by mistake). FT1, FT2, AS and A2 stay whole-class. The
teacher's subject comes from Employees → Assign (or the subject's teacher on the student profile).

## Absent is not Fail (v95)

A student marked **Absent** in a test gets no %, grade or Pass/Fail — just **Absent** — on report cards (screen, print, PDF,
WhatsApp), class result, Exams list, result CSV, student profile, parents' app chat and the student portal. Absent papers are
left out of the totals, percentage, average and class position ("absent in 1"); a student absent in every test shows
**Absent** instead of a grade.

## Grading scale (v96)

All grades (report cards, class result, exam CSV, student profile, student portal, AI assignment check) use the Cambridge
scale: **A\*** 90%+ · **A** 80–89 · **B** 66–79 · **C** 56–65 · **D** 50–55 · **E** 40–49 · **U** below 40 (percent rounded; v108: A 80–89, B 66–79).
A\*–E is **Pass**, U is **Fail** (pass mark 40%). The scale is printed at the bottom of every report card.

## Morning — subjects a student doesn't take are hidden (v97)

For Morning students whose subjects are entered on their profile, a paper / mark in a subject they don't take is left out
everywhere: the marks entry list (even if a mark was entered by mistake earlier), marks counts and averages, the report card
(screen, print, PDF, WhatsApp, bulk), class result, student profile, and the parents' app / student portal. The mark itself is
not deleted (it still shows in the Exams list, where the admin can delete it). Students with no subjects entered still appear.

## Classes Taken — only class + subject rows (v98)

Classes Taken (admin) and the teacher's own "classes taken" list show only assignments that have a class **and** a subject.
Assignments without a subject (the old "(whole class)" rows) are no longer listed, and teachers who only have such
assignments are not in the teacher filter. Give the subject in Employees → Edit → Assign to bring a class back.

## Class position for parents (v99)

Parents' app → **My Report** has a **Class position** card (e.g. 2 / 18 · Oct, with the child's % and the class average),
and the chat's test results end with "🏅 Class position". Same method as the report card: the child's latest month with
marks, total % of the tests they sat (absent papers and Morning subjects they don't take are left out), compared with
every student of the same class and shift; equal % share a position.

## Class position criteria (v100)

Class position (parents' app, chat, report cards — screen, PDF, WhatsApp, bulk) is now a combined score for the month:

| Part | Weight | How |
|---|---|---|
| Test & exam marks | 60% | total % of the tests sat (absent / not-taken subjects left out) |
| Timely homework | 15% | on time 100 · late 50 · not submitted (due date passed) 0 |
| Behaviour & discipline | 10% | starts at 100 · "Behaviour" remark −15 · "Issue" −10 · class bunk −10 · "Appreciation" +5 |
| Attendance & punctuality | 15% | Present 100 · Late 50 · Absent 0 (leave not counted) |

A part with no data that month is skipped and its weight shared among the rest. Only students with marks that month are
ranked; equal scores share a position. Weights: `POS_W` in `ems/index.html` and `ems/student-report.js` (keep both the same).

## Homework receival — pick the real submission day (v101)

Homework → ✓ Receival has a **Submitted on** date for every student. If a student handed the homework in on paper on time
but the teacher ticks it later, pick the real day — the student counts as on time (not late) in reports, the parents' app
and the class position. Picking a date also ticks the student; clearing it unticks. On phones each student is a card.

## Staff logins with names, staff dashboards, KPIs and to-do (v102)

- **Settings → Logins → 🪪 Staff logins** (Executive): pick an employee or type a new name, choose **Admin** or **Fee Admin**
  access, set a Login ID + password. They sign in at `/login` → Staff tab with their Login ID. The shared Admin / Fee Admin
  passwords still work. Every save / login is logged with the person's name. Only the Executive can change access or logins.
- **🏠 My Dashboard** (staff with their own login): today's work for their role — attendance marked, inquiry follow-ups due,
  parent messages; Fee Admin also sees this month's collection, outstanding, today's collection and parents' app receipts
  to verify (after the 4-digit fee code). Plus **My KPIs** (score, targets, Executive's review) and **My to-do list**
  (tick done, add a note for the Executive, add their own to-dos).
- **🎯 Staff KPIs & To-do** (Executive only): per person per month — KPIs (title, target, weight, score 0–5; starts from a
  role template or last month's KPIs) and tasks (due date, priority). Score = weighted average of scored KPIs.
- The server sends each staff member only their own KPIs and tasks; KPIs can only be changed by the Executive, and a staff
  member can only tick / note their own tasks and add or remove their own to-dos.

## Hide Morning results until the PTM (v103)

PTM form → **🔒 Hide these classes' exam results from parents until this PTM is over** (ticked by default). Until the PTM's
end time, parents of those Morning classes see a banner — "Results will be announced at the PTM — Saturday 17 Oct,
9:00 AM–12:00 PM" — instead of marks, averages and class position (My Report and chat). Results come back automatically
when the PTM time is over. The PTM list shows "🔒 results hidden till PTM". Staff screens and report cards are not affected.

## Import a staff member's KPIs (v104)

🎯 Staff KPIs & To-do → each person has **⬆ Import KPIs** and **⬇ Template** (also inside the KPI form). Fill the template
in Excel and save it as **CSV**: columns **KPI, Target, Weight, Score (0–5), Note**; an optional "Month, October 2026" row on top
picks the month. Scores can be 0–5, a % (80 → 4), done / yes (5), not done (0) or n/a (blank). The KPI form opens filled in —
check it and press **Save KPIs**. A different name in the file shows a warning.

## Shift coordinators — Morning / Evening only (v105)

Settings → Logins → Staff logins → **Shift (coordinator)**: Both / Morning only / Evening only. A Morning-only staff login
(e.g. the Morning coordinator) never receives the Evening students' attendance, Evening class attendance or Evening
"classes taken" — and the other way round. Their Attendance page, attendance summary, attendance report export, Classes
Taken and dashboard show only their shift; Morning-only staff don't get the (Evening) Class Attendance page. When they
save, the other shift's records are kept exactly as they are on the server.

## Behaviour & Discipline — teacher remarks with approval, warning letters (v106)

- **Teachers → 🧭 Behaviour & Discipline → + Remark / issue about a student** (only students of their own classes): type
  (Behaviour, Issue, Remark, Appreciation, Academic concern) and the remark. It goes to the Executive; the teacher sees
  "Waiting for approval / Approved / Not approved" and can edit or remove it while it is waiting.
- **Executive → 🧭 Behaviour & Discipline** (menu shows how many are waiting): **Approve…** (edit the text, choose whether
  parents see it) adds it to the student's remarks; **Reject** with a reason. Only the Executive can decide (server-checked).
- **Warning letters** (Admin / Executive): **+ Issue warning letter** — student, 1st / 2nd / Final, reason, details, date →
  letter number WL-YYYY-####, printed letter on the school letterhead (with previous warnings and signature lines), and it
  shows in the parents' app. Warning letters lower the behaviour part of the class position (1st −20, 2nd −30, Final −40).
- **Parents' app → My Report → 🧭 Behaviour & discipline** shows warning letters and approved remarks; the chat's
  "Teacher Remarks" includes warning letters too.

## Report card — CGA logo watermark & new layout (v107)

- Every report card (single print, bulk print, PDF and the WhatsApp PDF) now carries the **CGA logo as a faint watermark**
  in the middle of the page, behind the marks (taken from Settings → logo).
- Cleaner layout: a teal band under the header, a highlighted Percentage · Grade box (with PASS / FAIL), an
  "Academic performance" section heading, rounded marks table, **coloured grade chips** (A*/A green, B/C teal, D/E amber,
  U red, Absent grey), the grading key shown as chips, the class-position note in its own box, signature lines for
  Class Teacher, Principal / Admin and Parent / Guardian, and a footer with the issue date.

## Report card logo — always shown (v109)

- If no logo is uploaded in Settings, report cards, challans and the watermark now use the built-in CGA logo (the app
  icon) instead of showing nothing. Upload your own logo in Settings to replace it.
- Print waits until the logo and photos have loaded, so the printed / "Save as PDF" copy never misses the logo.

## Detailed test remarks for parents (v110)

- The short remarks teachers pick when entering marks ("Very good", "Good effort", "Needs revision", "Careless mistakes",
  "Absent in test" …, and common typed ones like "excellent", "average", "weak") are shown to parents as a fuller,
  personal sentence with the student's first name and the subject — e.g. "Very good" in Physics becomes
  "Musab has performed very well in Physics and shows a good grasp of the topics. With a little more attention to
  detail and regular revision, Musab can move up to the top grade."
- Applies to report cards (screen, print, PDF / WhatsApp PDF), the parents' app (My Report), the parents' chat and the
  downloaded student profile. Older marks are covered too, since the text is expanded when shown; the teacher's own
  remark stays unchanged in the system, and remarks a teacher writes in their own words are shown as written.
- The texts live in `ems/remarks.js` (with an identical copy in `index.html`; `check.js` makes sure they match).
- Report card PDF: remarks wrap across the full width, and a long list continues on a second page.

## Two-page report cards with Coordinator's remarks (v111)

- Every report card is now **two pages, made for front / back (double-sided) printing**:
  - **Page 1 (front):** header, student details, summary, the marks table with grades and subject comments, grading key.
  - **Page 2 (back):** class position & attendance, teacher remarks, parent / guardian comments (blank lines), and at the
    end the **Coordinator's remarks**, followed by signature lines for Class Teacher, Coordinator, Principal / Admin and
    Parent / Guardian.
- **Writing coordinator remarks:** Exams → 🗂 Bulk report cards → choose month / shift / class → **✍ Coordinator remarks**.
  Type a remark per student, or use **✨ Draft** / **✨ Draft all empty ones** to get a starting remark written from the
  student's overall result, strongest and weakest subject, class position and attendance, then edit and **Save**.
  Remarks are kept per student per month and also appear on the single report card for that month, the WhatsApp
  message and the class result CSV. Left blank, the box prints with empty lines for a handwritten remark.
- Printing is set up so each card stays exactly two pages (up to about 14 tests a month): with many tests the front page
  is printed more compactly, and above 10 tests the front shows the teacher's short subject comments.

## Handwritten coordinator remarks (v112)

- Bulk report cards and the single Report Card screen have **"Coordinator's remarks on print"**:
  - **Print typed remarks** (default) — typed remarks are printed (with two extra lines for a handwritten addition);
    students without a typed remark get empty lines.
  - **Leave blank — handwrite after printing** — every card prints the Coordinator's box with empty lines, coordinator
    name / signature / date left blank, so the coordinator writes by hand after printing. Typed remarks stay saved and
    can be printed later by switching back.
- The choice is remembered in that browser. WhatsApp PDFs always use the typed remark.

## Report card front always on one page (v113)

- However many subjects / tests a student has, the **front page (marks) always fits on one A4 page** and the back page
  (remarks, Coordinator's remarks) is always the second page — so double-sided printing lines up for every card.
- Print / bulk print: just before printing, each card's front is measured at A4 width; if it is too long, the page is
  scaled down (smaller font) to fit. Many tests also switch to a compact table (smaller rows, exam name hidden), and
  above 12 tests the teacher's short subject comments are shown instead of the detailed sentences.
- PDF / WhatsApp PDF: the marks table rows and font shrink as needed so page 1 is one page; page 2 follows.
- Tested with 3 to 30 tests per card: always exactly 2 pages per card.

## New admission — first month fee by joining date (v114)

- The challan for the month a student joined (their **Date of Joining**) is charged by the joining date:
  - joined **1st–9th** → full monthly fee
  - joined **10th–15th** → fee for the days left in the month (monthly fee × days left ÷ days in month, joining day
    included) — e.g. joined 15 Nov (30 days): 16 days → Rs 10,000 × 16/30 = Rs 5,333
  - joined **16th–25th** → half fee
  - joined **after the 25th** → set in **Settings → New admission — first month fee** (half fee by default, or no fee
    that month, or full fee). The rule can also be switched off there.
- Applies to ⚡ Generate All Challans, a single new challan (the amount fills in automatically and a green line explains
  it; changing the fee month recalculates), and "reset to monthly fee only". Evening per-subject fees are reduced in
  the same proportion. Later months are always the full fee.
- The challan (print and PDF) shows a line such as "Joining month — joined 15 Nov 2026: 16 of 30 days (monthly fee
  Rs 10,000)".

## Skill Development Progress on the report card (v115)

- The back page of the report card now has **Skill Development Progress** instead of teacher remarks and parent
  comments: a table of skills with a tick under Excellent / Very Good / Good / Developing / Needs Support, the skill
  teacher's comment and the skill development teacher's name and signature. The Coordinator's remarks stay at the end.
  If nothing is entered, the boxes print empty so they can be ticked by hand.
- **Who fills it:** the skill development teacher, from their own teacher login → **🌱 Skill Development**. A teacher is
  the skill development teacher of a class when assigned a subject named **"Skill Development"** for that class
  (Employees → Assign). They see all active students of those classes, pick the month, choose a level for each skill,
  add an optional comment, and **Save**. The server only accepts entries for students of their skill classes.
  The menu item is hidden for other teachers. The Executive / admins can also open the page and fill or correct it.
- **Skills list:** Settings → 🌱 Skill development — one skill per line (default: communication, confidence & public
  speaking, critical thinking, creativity, teamwork, leadership, time management, responsibility & discipline).
- Saved per student per month (`DB.skillDev`); the report card for that month (print and PDF) uses it.

## Skill Development groups (v116 — replaces the class-based setup of v115)

- Skill development runs in **groups, Morning only**, with students mixed from any class (O1, O2, O3, FT1, FT2 …).
  Four groups are created automatically the first time the page is opened: **A Communication Skills, B Arts and Crafts,
  C AI Automation, D Practical and STEM Projects**, each with its own list of skills (editable).
- **Executive / Admin → 🌱 Skill Development → 👥 Groups & students:** for each group choose the teacher who leads it
  ("Led by"), add students from the dropdown (all active Morning students, grouped by class; it shows if a student is
  already in another group) or add a whole class at once, remove with ✕, rename, edit the skills, add or delete groups.
- **Teacher login → 🌱 Skill Development:** the teacher sees only the group(s) they lead, with the group's students
  (even students of classes they do not teach), picks the month and rates each skill (Excellent … Needs Support) with an
  optional comment, then Save. The server accepts entries only for students of that teacher's own groups. The menu item
  is hidden for teachers who lead no group. Admins can also fill progress (📈 Progress tab).
- **Report card back page:** "Skill development · Group C: AI Automation" with the group's skills ticked, the teacher's
  comment and "Led by" with the teacher's name. Morning students in no group show "Not enrolled in a skill development
  group"; Evening report cards have no skill section.
- Data: `DB.skillGroups` = [{id, code, name, tid, skills, studentIds}], `DB.skillDev` entries keyed
  "<studentId>|<YYYY-MM>|<groupId>".

## Skill development on report cards — blank box for now, system progress after the PTM (v117)

- **🌱 Skill Development page (Executive / Admin) → "On report cards & parents' app":**
  - **Blank box — fill by hand (for now)** (default): the back of every Morning report card shows an empty
    **Skill Development Progress** box (lines, Teacher / Signature / Date, and the student's group and teacher if known),
    just above the Coordinator's remarks. The parents' app shows no skill ratings.
  - **Progress from the system:** report cards print each group's ratings grid (as in v116) and the parents' app
    (My Report → 🌱 Skill development) shows the last three months of ratings with the teacher's comment.
- Groups, teachers and the teachers' monthly ratings keep working the same way in both modes — switch to "from the
  system" after the PTM when the classes have progress to show.

## Skill development in the parents' app now (v118)

- The parents' app (My Report → 🌱 Skill development) now always shows the skill teachers' ratings for Morning
  students (last three months, with the teacher's comment) — it no longer waits for the report card switch.
- The "blank box / from the system" choice on the Skill Development page now only decides what the **report card**
  prints (blank handwritten box for now).

## Skill development projects (v119)

- **🌱 Skill Development → 🚀 Projects** (Executive / Admin for every group; the group's teacher for their own group):
  **+ New project** — title, details, start date, due / presentation date, status (Upcoming / In progress / Completed).
  **✓ Mark completed** records the completion date and a result / outcome; projects can be edited or deleted.
- **Parents' app → My Report → 🌱 Skill development** shows the student's group projects: upcoming and ongoing first
  (with start / due dates), then completed ones with the completion date and result.
- The server lets a teacher change only the projects of the groups they lead — never the group's name, students or
  teacher, and never another group.

## Staff dashboards — fee collection KPI, coordinator checklist, Evening tests, delegation (v120)

- **💰 Fee collection (counts only, no amounts)** on every staff dashboard, for the staff member's shift (Morning
  coordinator → Morning, Evening coordinator → Evening, Fee Admin with no shift → both): challans issued for the working
  month, how many are fully paid and the percentage. Two targets:
  **65% of challans received by the 15th** and **98% by the 27th** — before the date it shows "on track" or "behind — N
  more challans needed", after the date "KPI achieved / not achieved". Admins get only these counts from the server.
- **Staff KPIs:** two automatic items, "Fee collection by the 15th" and "Fee collection by the 27th" (added to the
  templates and to KPIs of the current month). The Executive's app scores them by itself after each date: 5/5 when
  achieved, 0/5 when not, with a note such as "Auto — 50% of challans received by 15 Oct (target 65%)".
- **📋 Coordinator checklist (Admin logins, per shift)** — today's students' attendance, staff attendance, classes taken
  marked, homework given in every class in the last 7 days, past-due homework not checked by teachers (with names),
  class audits this month (classes not yet audited) and inquiry follow-ups; each with an Open button.
- **🧪 Evening tests** (Evening coordinator): every Evening teacher × class with the number of tests this month against
  the target of 2, and how many more are needed.
- **🔔 Reminders** at the top: unfinished checklist items, fee targets missed or close, overdue / due-today tasks, and
  overdue tasks given to others.
- **📤 Assign a task (delegation):** any staff login can give a task to another staff login (e.g. the Morning
  coordinator to a helper, the Evening coordinator to the Fee Admin) — quick-pick duties, due date, priority, note and
  **🔁 daily duty** (must be ticked every day). The other person sees it in their to-do list ("from …") and ticks it;
  the giver sees "📤 Tasks I assigned" with done / not done today / overdue, and can edit or remove it. The server only
  lets the giver change or remove a task they gave, and the assignee only its status and note.

## Remove placeholder employees from an attendance-machine import (v121)

- If an attendance-machine sheet was imported as Employees, people named like **User 1, User 2 …** were created.
  **Employees → 🧹 Remove N placeholder employees** lists them and deletes them with their staff-attendance entries in
  one click. Anyone with a login or class assignments is never removed.
- The Employees import now skips such names ("looks like an attendance-machine user number") instead of creating them.

## Staff attendance import — attendance machine or Excel (v122)

- **Employees → 👥 Staff Attendance → ⬆ Import (machine / CSV)** — a CSV from the attendance machine or from Excel
  (File → Save as → CSV). Both layouts work:
  - one row per punch: user ID / name + date & time (e.g. `AC-No., Name, Date Time`) — the first punch of the day is
    the arrival time;
  - one row per day: name, date, time in, status (Present / Absent / Late / Leave / Uninformed).
- **⬇ Templates (v123)** in the import window: **daily sheet** — every employee with their machine ID and today's date;
  fill Time In (e.g. 08:55) or Status (Absent / Leave / Uninformed) and import it back (rows left blank are skipped,
  not marked absent); **machine punches** — a sample of the one-row-per-punch layout.
- People are matched by **Attendance machine ID** (new field on the employee form — "5" and "User 5" both work) or by
  name. Unmatched IDs are listed with an employee drop-down; once chosen, the ID is saved as that employee's machine ID
  so the next import matches by itself.
- Shift: the employee's shift (for "Both", before 1 PM = Morning), or force Morning / Evening. Late is worked out from
  each person's work time, like manual marking. Days already marked are skipped unless "Overwrite" is ticked.
  Salaries are recalculated after the import.

## Promote a student / undo a wrong class change (v124)

- **Student profile → ⬆ Promote to new class:** choose the new shift / class (and second class for Evening) and the
  date the student starts in it. The old class is saved in the student's class history (until the day before), so
  **tests, marks entry, report cards and class position before that date stay in the old class**; from that date the
  student is in the new class. **↩ Undo last promotion** puts the student back. The profile shows the class history.
- **↩ Undo class change:** if someone changes a student's class directly in Edit (no promotion), the profile shows
  "Undo class change (back to FT1 · Morning)" with who changed it and when — one click puts everything back, because
  marks and report cards follow the student's class.
- Use Promote for real promotions (keeps history); use Edit only to correct a mistake.
- **Hidden marks (v125):** in the Morning, marks only show for subjects in the student's subject list. Changing the
  class in Edit removes subjects the new class doesn't offer, so after changing it back some marks were hidden. The
  profile now warns "N marks hidden — subjects not in this student's list: …" with **➕ Add these subjects back**.
  "Undo class change" and "Undo last promotion" also restore the subjects, and a promotion keeps the old subject list
  in the class history so marks from before the promotion always show.

## Exam papers count in the exam's month (v126)

- A paper that belongs to an exam (created under Exams, e.g. "October Exams") now counts in **the exam's month** on
  report cards — the month in which most of that exam's papers were taken — even if that paper's own date is in
  another month. Example: October Exams with one paper on 30 Sep and the rest in October → all papers are on the
  October report card (single, bulk, PDF / WhatsApp) and in the October class position, also in the parents' app.
- Stand-alone tests still count in the month of their own date. The Exams page month filter uses the same rule.

## Review late times & fines (v127)

- **Employees → 👥 Staff Attendance → ⏰ Review late times & fines:** pick the month (and shift) to see every late
  entry — date, employee, start time, arrival time and late minutes — with a per-employee total and fine.
  - **Wrong arrival time:** change the time; the late minutes and fine update on screen; **💾 Save changes**.
  - **Excuse:** tick to make that day not late (stays excused even if the day is saved again).
  - **🔄 Recalculate month:** if an employee's start time was set wrong, correct it in Employees → Edit → Work days &
    times, then recalculate — every arrival in the month is re-measured against the current start times (late minutes
    are otherwise fixed when the attendance is saved).
- Salaries / fines are recalculated after every change.

## Install as an app (v41)

Staff (`/`), Teachers (`/teacher`) and Parents (`/parent`) — all three links can be installed as an app on a phone / computer
(manifest + service worker; data is never cached). Android Chrome: ⋮ → "Install app" · iPhone Safari:
Share → "Add to Home Screen" · Computer Chrome/Edge: the install icon in the address bar. The EMS sidebar also has an
"📲 Install app" button. The app icon is the CGA logo (`ems/icons`).

## Late times review — Executive only (v128)

- **⏰ Review late times & fines** (Employees page) is shown only on the Executive login.
  Admin, Fee Admin and teacher logins don't see the button and can't open, save or recalculate.
- The server also enforces it: if a non-Executive login saves staff attendance without changing the time,
  the server keeps the old late minutes and won't accept a new "excused" mark.
  Changing the real arrival time on the attendance screen still works as before (late minutes are recalculated).

## New students skip older tests & homework (v129)

- A student counts only for tests, exam papers and homework dated **on or after their Date of Join**.
  Anything given before they joined isn't added to their record, so teachers don't see "marks missing" for them,
  and it doesn't show as missed homework in the student profile or the parents' app.
- If marks were already entered for that student, or the homework was marked as submitted, it still shows as usual.
- Make sure the **Date of Join** is correct when enrolling, because this is what decides it.

## Bank account on fee challans (v130)

- Every fee challan (print, single PDF, bulk ZIP / one-PDF) has a **🏦 Pay by bank** strip on both the Student and Academy copy:
  Bank Al Habib · Account Title: Cambridge Grads Academy · IBAN PK48 BAHL 5637 0081 0006 6901.
- To change it: **Settings → Bank account (printed on fee challans)** → Save. Clear the IBAN field to hide the strip.

## Skill Development as a subject + class updates (v131)

- Each skill group is now a **Morning period** with its own day and time. All groups start on **Wednesday 1:15–2:30 pm**.
  Change a group's time in **Skill Development → Groups & students** (Class day / From / To).
- The period shows as **"Skill Group A/B/C/D — Skill Development — <group name>"** in three places:
  - the **Timetable** (Morning, with clash checks);
  - the group teacher's **dashboard** (today's classes and the class-times table);
  - **Classes Taken**, so the office can mark it Taken / Not taken.
- New **📝 Class updates** tab (the first tab for teachers): there is one card for every class of the month.
  - The teacher writes what was covered (required), the activity / project work, and the plan for the next class.
  - A class can also be marked "Not held / cancelled".
- Missing updates show as a reminder on the teacher's dashboard.
  - The office sees an "updates written x / y" summary for every group.
  - Classes Taken shows whether the update has been written.
- Parents see the latest 4 class updates in the app under **🌱 Skill development**.
- Server rule: a teacher can only change the updates and projects of their own group. Name, students and timing are set by the admin.

## Homework receival — Absent option (v132)

- The **✓ Receival** screen has a new **Absent** column next to Submitted. Tick it for a student who was absent.
  - Absent and Submitted can't both be ticked: ticking one unticks the other.
- An absent student doesn't count as "not submitted" anywhere:
  - the homework list and the submission report (the % leaves absent ones out);
  - the parents' app and student portal, where it shows "Absent";
  - the parent bot.
- The student profile's homework tab also has **Absent** in the status dropdown.

## Classes Taken — double classes & substitute teacher (v133)

- **Double class:** if a teacher has the same class and subject in two slots on one day, it shows as one row with **2 periods (double)**.
  - The time runs from the first slot's start to the last slot's end.
  - The office can also pick 1 / 2 / 3 periods under the time. The app remembers it for that weekday.
- A double class has these buttons: **✓ Both taken · ½ 1 of 2 taken · ✗ None taken · Cancelled**.
- **Substitute:** when a class (or 1 of 2) was not taken, a **🔁 Substitute** dropdown appears. Pick the teacher who covered it.
  - The monthly summary has a "Substitute classes taken" column, and the missed classes say who covered them.
  - The CSV has Periods, Periods not taken and Substitute columns.
  - The substitute teacher sees "🔁 Substitute classes you took" on their dashboard.
- Counts (cards, monthly summary, taken %) now count periods: a double class counts as 2.

## Parent concerns — assign to a teacher / coordinator (v134)

- **Parents page → 📌 Parent concerns.** The Executive can:
  - **+ Log a concern** from a meeting, phone call, PTM or WhatsApp;
  - press **📌 Assign** on a parent app message.
- Each concern has: the student, how it was raised, the concern, **assign to** (coordinators / staff logins, or teachers, with ★ = teaches this student), due date, priority and instructions.
- The person it is assigned to sees **📌 Parent concerns assigned to you** on their dashboard (teacher portal or staff dashboard).
  - They can **💬 Add update** (Open / In progress) and **✓ Mark resolved** with what was done.
  - Overdue concerns are highlighted.
- The Executive sees updates on each concern, then **✓ Closes** it, or reopens, edits / reassigns or deletes it.
  - The Dashboard's parent-messages card shows how many concerns are assigned and how many are overdue.
- Server rule: only the Executive can create, assign or close a concern. The assigned person can only add updates or mark their own concern resolved.

## Generate with AI — sample / reference assignment (v135)

- **Assignments → ✨ Generate with AI** has a new optional field: **📎 Sample / reference assignment** (photos or PDF, up to 10 files).
- Once a sample is uploaded, choose how the AI should use it:
  - **Same style & format** — new questions on your topic, copying the sample's layout, command words, length and difficulty.
  - **Very similar questions** — same pattern and skills, with changed values, data and context.
  - **Use it as the content** — new questions on what the sample covers (the Topic can be left empty).
- The AI still follows the number of questions, total marks and question types, and writes a full Cambridge mark scheme. The draft opens in the editor to check before publishing.

## Diagrams in AI assignments (v136)

- **Generate with AI** now draws a diagram with every question that needs one, the way a Cambridge paper prints it.
  Examples: transformations, coordinates, graphs, geometry, circuits, ray / force diagrams, charts.
- **Coordinate grids** (always used for transformations) are drawn by the server from exact numbers. The AI only gives the grid size, the shapes' corners, points and lines (e.g. a dashed mirror line y = x).
  - The grid has numbered axes, every gridline, and coloured, labelled shapes, so vertices sit exactly on the grid points the question mentions.
- **Other figures** come from the AI as SVG. The server removes anything unsafe (scripts, links, images), and diagrams are always shown as pictures.
- Each question can also have an **answer diagram** (e.g. the reflected shape drawn in). It shows only for the teacher and on the printed mark scheme, and helps AI marking.
- **Editor:** "📐 + Grid diagram / ✏ Edit grid" lets the teacher write or fix a grid in plain text, with a live preview:
  `x: -6 to 6`, `y: -6 to 6`, `A: (1, 1) (4, 1) (1, 3)`, `P: (2, 4)`, `y = x: (-6, -6) (6, 6) line dashed`. "✕ Remove" deletes a diagram.
- Diagrams show in the student / parent app, the printed paper and mark scheme, the student's PDF download and the marking screen.
- New server file: `diagram.js` (grid drawing + SVG cleaning).

## Fix: AI assignment generation error 400 (v137)

- The v136 diagram format sent the Claude API a deeply nested schema, and generation failed with **Claude API error (400)**. The diagram fields are now four plain text fields:
  - `diagram_grid` — the same plain grid text the editor uses (`x: -6 to 6`, `A: (1, 1) (4, 1) (1, 3)`, `y = x: (-6, -6) (6, 6) line dashed`);
  - `diagram_svg`;
  - `answer_grid`;
  - `answer_svg`.
  The server still draws the exact grids.
- **Safety net:** if the API ever rejects the diagram format again, generation retries automatically without diagrams, so a draft is always made. The server log shows the reason.
- A 400 error now shows the API's own reason in the message instead of only "error 400".
- Upload a question paper (read with AI) uses the plain format again, without diagram fields.

## Staff attendance — Half leave · substitutes from all staff (v138)

- **Half leave (H)** is a new status in Employees → Staff attendance, next to Present / Late / Absent / Informed / Uninformed leave.
  - It counts as **½ leave day** toward the 2-leave-days-a-month limit. For example, Informed leave + Half leave = 1½, and one more Half leave reaches 2. After the limit only Absent can be marked.
  - It counts as **½ present** in the attendance %.
  - No late minutes are added for a half-leave day.
- Half leave shows in the profile stats, the monthly register PDF (column H), the CSV ("Half leave" column) and the teacher's Classes Taken hint.
  - Staff attendance import understands "Half leave" / "HL".
- **Classes Taken → 🔁 Substitute** now lists all staff: teachers first, then coordinators / admin staff (e.g. coordinators who can cover a class).

## Assignments — send a PDF, AI marks the answer scripts (v139)

- New **📄 Send PDF** button on the Assignments page:
  - attach the question paper (PDF or photos);
  - optionally attach a **mark scheme** file, which only the AI sees;
  - type the questions & marks as numbered on the paper: `5, 5, 10` or `1(a):3, 1(b):2, 2:6`.
  No AI reading of the paper is needed first.
- Students see the paper as it is, solve it on paper, and **upload photos / a PDF of their answer script** (or type answers). The AI then marks each question:
  - with the teacher's mark scheme file when attached (it overrides typed points);
  - otherwise with the points typed in the editor;
  - otherwise by writing a Cambridge mark scheme itself from the paper.
- In **any** assignment's editor (AI-generated, uploaded or hand-written) the teacher can attach / remove the question paper and the mark-scheme file.
- Students can never open the mark-scheme file (the student file link only serves the paper and their own uploads).

## Assignments — PDF made easy (v140)

- **📄 Send PDF:** "Questions & marks" is now **optional**. Leave it empty and the AI reads your paper itself, filling in the question numbers, marks and mark scheme (from your mark-scheme file if attached).
  - Check the draft, choose students and publish. Typing marks (`5, 5, 10`) still skips the AI step.
- **Students see the paper straight away, inside the app:**
  - a PDF opens in the page itself (with "Open full screen" as well);
  - photos show full width;
  - the paper is at the top of the answer screen.
- For assignments that are **not timed**, the paper shows before pressing Start. Timed tests still show it only after Start, so the timer is fair.

## Students — download / print the paper (v141)

- Once a student starts an assignment or test, a **🖨 Want it on paper?** bar sits at the top of the screen with **⬇ Download PDF** and **🖨 Print paper**. It is also on the result screen.
- **Download:**
  - the teacher's own PDF paper downloads as it is;
  - a paper made of photos becomes one PDF (one page per photo);
  - typed questions become a clean PDF with diagrams, answer lines and a Name / Date line.
- **Print:**
  - opens the teacher's PDF in the browser to print;
  - otherwise opens a clean print page with the photos, questions and diagrams.
- The result screen's own print button is now "🖨 Print my result".

## Morning timetable clashes fixed (v142)

- The same subject at the same time in **different Morning classes** (e.g. FT1 English and FT2 English) with **different teachers** is no longer a clash.
- A Morning clash is now only:
  - **the same teacher** booked in two places at once;
  - **the same class** having two lessons at once that some students take both of. Lessons in the same class that no student takes together show as "parallel".
- Evening rules are unchanged.

## Syllabus Tracker — yearly planner, monthly targets, coverage (v143)

- New page **📚 Syllabus Tracker** for Morning teachers (also visible to the office).
  - The teacher presses **+ New tracker** and picks one of their Morning class · subject assignments and the academic year.
- **📅 Yearly planner:**
  - attach the planner file (PDF / photos);
  - add topics, one per line. A line can start with a month (`Oct: Forces and motion` or `2026-10 Forces`) to plan it; other lines go to the selected month;
  - every topic's month can be changed later.
- **🎯 Monthly target:** a target text for each month, plus an optional file.
- **✅ Coverage:** for each topic of the month (or the whole year), mark **✓ Covered / ◐ Partly / ✗ Not covered** (the date is saved) and write a comment.
  - The tracker shows **% syllabus covered** and **% of topics planned till this month** ("on track").
- **Office overview:** all trackers with class, subject, teacher, covered %, on-track % and whether this month's target is set.
- **Parents / students app (My Report → 📚 Syllabus coverage):** each subject's covered %, this month's target, the planner / target files, this month's topics with status and comments, and recent topics.
- Server rule: a teacher can only create or change trackers for their own classes. Parents can open only the files of their child's class and subject.

## Missing a student in a test / exam list? (v144)

- The marks window of every test or exam paper now has **👀 Missing a student?** It lists the students of that class who are not in the list, with the reason. Possible reasons:
  - the class history says another class on that date;
  - their Date of Join is after the paper;
  - they are not on that month's class list;
  - the subject is not in their subjects.
- **+ Add to this paper** or **+ Add to all papers of this exam** puts the student in the list.
  - Their marks then count everywhere: averages and report cards.
  - "added ✕" next to the name removes them again.

## Syllabus Tracker — books, topicals & notes (v145)

- Each tracker has a new **📖 Books, topicals & notes** section. Every item has:
  - a type: 📘 Book, 📝 Topical, 🗒 Notes or 🔗 Link;
  - a title and details (author, edition, chapters, which questions to do…);
  - an optional link (website / video / Google Drive);
  - optional files (PDF / photos);
  - optionally, the topic it belongs to.
- Items can be edited or deleted. Topics show "📎 n" when they have linked items. The office overview shows how many items each tracker has.
- **Parents / students app (My Report → 📚 Syllabus coverage):** each subject lists its books, topicals, notes and links, with Open link / file buttons. This month's topics show 📎 when they have notes.
- Server rule: links must be http(s), and parents can open only files of their child's class and subject.

## Absent policy — salary cut after 2 leaves (v146)

- Each month the first **2 leave days are paid**: Informed / Uninformed leave = 1, Half leave = ½. Every Absent day or extra leave day after that cuts **one full day's salary**.
  - One day = monthly salary ÷ the employee's working days that month (from their schedule). Settings can change it to ÷ 30.
  - On a day with both shifts, each shift counts as half a day.
- Applies to **teachers** by default. Set it under Employees → Staff attendance → 🚫 Absent policy: On / off, teachers or all staff, ÷ working days or ÷ 30.
- The cut is taken from the auto salary expense together with any late fine. For example: "Monthly salary − 1.5 unpaid days Rs 2,045 (absent after 2 leaves)".
- Shown on:
  - the attendance screen ("✂ 1½ unpaid days · Rs 2,045");
  - the monthly register PDF / CSV ("Unpaid days", "Absent cut (Rs)");
  - the teacher's own dashboard (days off, paid leave left, unpaid days).

## A Level Urdu subject (v147)

- **Urdu · A Level** (elective, Cambridge 9676) is in the subjects list. Older data gets it added automatically once.
- It can be chosen for A Level students, teacher assignments, tests and AI assignments (syllabus code filled in automatically).

## Students in both shifts — Morning & Evening (v148)

- In **New Student Enrollment** and **Edit**, tick **🌗 Also studies in the other shift**, then choose that shift's class and monthly fee.
  - Saving makes a second record for the other shift with the same Reg No, linked to the first.
  - Each shift keeps its own class, subjects, attendance and fee. Add the other shift's subjects from its own Edit.
- Name, father, phones, CNICs, address, DOB, education and photo stay the same in both records: editing one updates the other.
- The students list shows "🌗 + Evening AS" (or "+ Morning FT1") next to the name.
- The Edit form of a linked student has **Open <shift> record** and **Unlink**.
- A student already enrolled separately in both shifts (same Reg No, or same name + father) gets a **🔗 Link with …** button in Edit.
- Deleting one record removes the link from the other.

## Elective limit 5 (v149)

- Morning O Level and A Level students can now take up to **5 elective subjects** (was 3 for O Level, 4 for A Level). Compulsory subjects are added as before.
- The enrollment / edit form shows "x elective / 5 allowed" and blocks a 6th elective. The student import warns above 5.

## v150 — A Level Urdu in new admissions
- A Level Urdu now shows in the admission form's subject list for every A Level class (AS, A2, A Levels, Composite), Morning and Evening.
- If an older "Urdu · A Level" entry was restricted to only some classes (e.g. SAT), it now opens up across all of A Level automatically.

## v151 — Recover missing fee challans
- Settings → **♻ Recover missing fee challans** (Executive only).
- **From server backups:** the server keeps the end-of-day data for the last 45 days. The list shows how many challans each day had, month by month, so you can see the day before the challans went missing. Pick that day.
- **From a backup file:** use a JSON backup you downloaded earlier.
- Only challans that are **missing now** are added. A challan counts as missing when its id is not in the system and the same student + month + class has no challan. Nothing else changes.
- Challans of deleted students are skipped. If a challan number is already taken, the restored challan gets a new number.
- New Executive-only routes: `GET /api/backups` (list with challan counts per month) and `GET /api/backups/file?name=` (strict file-name check).

## v152 — Recover lost income / expense entries
- The Settings panel is now **♻ Recover lost data**, with two rows: **Fee challans** and **Income / Expense**. Each row has "From server backups" and "From a backup file".
- For income / expense, the backup list shows the number of entries per month. The missing-entries screen shows each month's Expense and Income totals before you restore.
- An entry counts as already present when:
  - its id is in the system; or
  - the same type, date, amount, description and category is in the system; or
  - an automatic salary entry with the same key is in the system.
- The server's backup list now also counts `txns` per month.

## v153 — Teacher saves no longer delete marks of students moved out of the class + recover exam marks
- **Bug:** when a student was (even by mistake) moved to another class, every save by a teacher of the old class silently deleted that student's marks in the old class's papers. Homework "received" and "absent" ticks were deleted the same way. That is how a student's FT1 marks disappeared while the student was wrongly in FT2, and why FT1 then showed the student as unmarked on the teacher portal.
- **Fix (server, `teacherMerge`):** a teacher's save now only replaces marks of students the teacher can actually edit. Those are students who are currently in the class, added to the paper by hand ("include"), or have the class in their class history. All other marks stay exactly as they are on the server. Homework done/absent ticks of students not in the class are kept too.
- **Recovery:** Settings → **♻ Recover lost data** → **Exam / test marks**. Pick a server backup (or a backup file). The missing marks are listed **student by student**, with the papers and scores. Tick the students and restore. Marks that already exist, and marks for papers that were deleted, are skipped.
- The server's backup list also counts exam marks per month.

## v154 — Server Node.js version shown in Settings
- Settings → "Which File Is This?" now shows a **Server Node.js** card (Executive only).
  - ✓ appears when the server runs a patched release from the October 2026 security advisory: 22.23.4, 24.22.1 or 26.12.1 or newer in the same line.
  - ⚠ appears otherwise, with the steps to redeploy.
- `/api/version` returns `node` for the Executive. The startup log line on Render also prints the Node.js version.

## v155 — Online students: their own class with subject-wise teachers
- A student whose **Mode of education** is **Online** now belongs to an **🌐 Online · <class>** class (key `Online|<class>`). Their onsite shift stays as it is for fees and gate attendance.
- **Subject-wise teachers:** set the teacher on each subject in the admission / edit form, as before. That teacher gets the **🌐 Online · <class>** class, whatever their own shift is, and sees only the online students whose subject they teach.
- In the teacher portal, online students show separately:
  - "My classes" lists **🌐 Online · AS**.
  - In "My students", online students carry a 🌐 Online badge.
  - Teachers can create **tests**, mark **class attendance** and give **homework** for their Online classes, like Evening classes.
- Online students no longer appear in onsite class lists (regular tests, class attendance, homework, AI assignments). They are still listed in **exam papers** (term exams), and anywhere they already have marks or homework ticks. Missing-student lists show "online student — in the 🌐 Online class".
- Admin: Tests / Homework / Class Attendance now offer **🌐 Online** as a shift.
- Parents' report and chatbot include Online homework for online students.
- Server: `stuIn` / `teacherClasses` / `teacherSubjects` / `teacherView` know `Online|class`. Teachers may create their own tests and class attendance in Evening **and** Online classes. AI assignments support `Online` classes.

## v156 — Defaulter list matches the fee ledger
- Fees → **⚠ Defaulter List**, the Fees page card, the CSV and the PDF print now show **one row per student**, with the amount **actually still due**. Part payments are taken off, and the amount never goes above the student's ledger balance.
- Before this, the list showed each overdue challan's full amount, even when part of it had been paid. A student who owed Rs 1,500 per the ledger could show the whole challan amount.
- The row lists every overdue month and the oldest due date. It has **+ Payment** and a **📒 ledger** button.

## v157 — School-style tests: any month + make-up tests
- **Any month:** teachers now get the **Month** filter on Tests & Marks, the same as the admin. Pick a past month, or clear it for all months, to see that month's tests and enter or fix marks. Exams always show. Before this, teachers only saw the current month's tests, so last month's tests and marks seemed to disappear when the month changed.
- **Make-up tests:** a student who missed a test is marked **Absent** and the marks are saved. Then a **📅 Make-up** date is picked in the marks window.
  - Pending make-ups show on the Tests page and the teacher dashboard (overdue in red), and under the Marks filter "📅 Make-up pending (any month)".
  - When the student takes it, untick Absent and enter the marks, even in a later month. The record gets **✓ make-up <date>** and the real marks count on the report card for the test's month.
  - Marks keep their first-entry time, so a make-up entered later does not count as late for the marks deadline KPI.

## v158 — Fee collection as of a date
- Fees → **📈 Collection as of date**: pick a fee month and a date, e.g. October and 9 October.
- It shows how much of that month's challans had been received by that date, in Rs and %. It also shows how many challans were fully paid, with Morning and Evening split.
- It opens on last month at today's day number, and compares with this month up to the same day.
- Each installment counts on its own date. "Billed" leaves out carried arrears, and a challan's received amount is capped at its billed amount.
- It also shows the total cash received from the 1st up to that date from any challans, including advance and old dues.

## v159 — Post missing salaries for any month
- Income / Expense → **💼 Salaries → Expense** now has a **Show month** picker. It opens on the working month.
- For past months, each employee shows **✓ Posted** or **Missing**, with the reason. The reason can be: before the Starting month, auto salary OFF, deleted by you, salary 0, or a manual entry already exists.
- **➕ Post N missing salaries for <month>** adds them, with the same amounts, late / absent deductions and date day, after a confirm.
- **Re-add** brings back a salary entry that was deleted by mistake.
- Why October could be missing: auto salary only posts from the **Starting month** onward. If that was set to a later month (or auto was OFF), earlier months never got salary entries.

## v160 — Double periods, public holidays, shift-wise staff absents
- **Same subject twice a day:** in Employees → Assign, add the same class + subject again with a second time (e.g. 9:00 and 12:00). Only an identical or overlapping time on the same day is refused. Both periods show in the timetable, and Classes taken counts them as 2 periods.
- **Public holidays:** Settings → **🎉 Public holidays** (date or date range, name, Both / Morning / Evening). On a holiday:
  - student and staff attendance are not marked (banner shown);
  - Classes taken lists no classes;
  - the coordinator checklist skips the day;
  - the day is not a working day for staff absents or per-day salary;
  - the attendance report leaves it out.
  - Teachers see today's and upcoming holidays on their dashboard.
- **Morning and Evening absents counted separately:** for staff working both shifts, each shift has its own **2 paid leaves**. Absences beyond them are counted per shift. One shift-day's deduction = salary ÷ the month's total shift-days (Morning days + Evening days). The leave counter on the staff attendance page shows the selected shift's leaves.

## v161 — Morning teachers can create tests
- Teachers can now create, and edit, their own tests for their **Morning** classes too, not only Evening and 🌐 Online. They then enter the marks as usual. Exam papers are still created by the admin.
- Server: `testOwn` accepts Morning, Evening and Online (`TEST_SH`). Class attendance stays Evening and Online.

## v162 — Fee collection KPI: 75% by the 15th, 100% by the 20th
- From **November 2026**, the staff fee-collection targets are:
  - **75%** of challans fully received by the **15th** (was 65%);
  - **new: 100% by the 20th**, counting every student **except highlighted month-end cases**;
  - **98% by the 27th** (unchanged).
- Earlier months keep the old targets, so past KPI scores don't change.
- **Highlighted month-end case:** student form → under Monthly Fee, tick **🟡 Pays at month end**. These students show a 🟡 month-end badge in the student list and the defaulter list. They are left out of the 20th target only; they still count in the 15th and 27th targets.
- Staff KPI sheets for the current and later months get the new "by the 20th" item automatically, and the 15th item's target text is updated. Scoring stays automatic (5 = achieved).
- `feeCountStats` (`fee-stats.js` plus its copy in `index.html`) now also counts `issued20` / `by20`. The server passes the month-end flags, so admins without fee access still see the counts.

## v163 — Syllabus tracker for Evening teachers
- The **Syllabus Tracker** now works for **Evening** classes too, not only Morning.
- A teacher can create a tracker for any class + subject assigned to them, from Employees → Assign or, in the Evening, from the student subjects they are set as teacher on. They then add the yearly planner, monthly targets, coverage ticks and books / topicals / notes, the same as for Morning.
- Trackers show 🌅 Morning or 🌆 Evening. Evening students' parents see the coverage in the app for their class and subjects.

## v164 — Staff can see each other's KPIs
- Named staff logins (Admin / Fee Admin) now see an **👥 Other staff KPIs** panel on their dashboard. It lists every other staff member's KPI score for the month (%, rating). Each person opens up to show their KPI items and scores.
- View only: KPIs are still set and scored only by the Executive. The server ignores any change a staff login makes to KPIs (`keepProtected`).

## v165 — Staff KPIs always show
- **New month → KPI sheet made automatically:** when the Executive opens the app, every staff login without a sheet for the current month gets one. It is copied from their last month: the same KPIs, targets and weights, with scores blank. The fee KPIs are added and scored automatically as before.
- **Staff dashboard:** if this month's sheet still doesn't exist, "My KPIs" shows the last month's sheet, labelled "(November 2026 not set yet)", instead of looking empty.

## v166 — Homework receival KPI + teacher performance in the employee profile
- **Teacher live KPI** (teacher dashboard) has a new row, **📥 Homework receival**. It is the share of the teacher's homework whose due date has passed and whose receival was done (ticked / checked). Pending ones are named, so the teacher knows to open Homework → ✓ Receival. It also counts in the live KPI average.
- **Employee profile → 📊 Performance** for teachers, with a month picker:
  - **Attendance:** present / late / absent / leave, late minutes and unpaid days.
  - **Classes taken:** taken vs not taken, substitutes, cancelled and unmarked, plus a list of the classes not taken with their notes.
  - **Homework receival:** every homework with ✓ received N/M, ✗ receival not done, or not due yet.
  - **Marks entry:** the teacher's tests with marks entered vs pending.
  - **Syllabus tracker:** each tracker's coverage, on-track %, and whether the month's target is set.
- Classes taken for past months come from the saved class records. For the current month, unmarked classes are counted too.

## v167 — Audit now (Executive)
- The Executive dashboard has a **🔍 Audit now — Morning classes** panel. It shows the Morning classes running right now, from the timetable in Employees → Assign. Each shows the teacher, when they were last audited, and a badge: **teacher not audited** this month, **class not audited**, or **audited this month**. The least-audited come first.
- **🔍 Audit this class** opens the audit form already filled in: date, period, class, subject and teacher.
- **My timetable** (saved on this device): if the Executive also teaches, pick your name. The panel then shows "You are teaching now … until X" during your own periods, and lists **your free windows today** that have un-audited classes running.
- **Alerts:** while the app is open, once a minute it checks whether you're free and an un-audited Morning class is running. If so, you get a toast and, after pressing 🔔 Enable alerts, a browser notification. It fires once per class period. Public holidays are skipped.

## v168 — Import the Morning timetable from a PDF
- Timetable → **📄 Import Morning timetable (PDF)** (Executive). Upload the teacher-wise or class-wise timetable as a PDF or photos, up to 10 files. Claude reads every lesson period: teacher, class, subject, day, start and end time. Breaks and free periods are skipped; a period number is converted to time using the bell row.
- **Preview before anything changes:**
  - each name in the timetable is matched to an EMS teacher (best name match; change it or skip it);
  - classes are matched to the Morning class list; unrecognised ones can be picked or skipped;
  - each teacher's new Morning times are shown, along with the AI's note on anything unreadable.
- **Apply** replaces each matched teacher's **Morning** assignments (Employees → Assign). Two periods of the same subject on one day become two assignments, and different times on different days are kept per day. The teacher's Morning check-in / check-out times are also updated from the first and last period of each day (auto schedule). Evening assignments and teachers who are not in the timetable are untouched.
- Server: `POST /api/tt/read` (Executive only) → `ai.readTimetable()` with structured output.

## v169 — Notices to the parents' app
- Parents page → **📢 Notices to parents → + New notice**:
  - title and message;
  - who it goes to: all parents, Morning or Evening, optionally only certain classes;
  - show from / until dates;
  - **⚠ Important**.
- In the **parents' app**, important notices pop up at the top of the chat as soon as the parent opens the app. Every notice for the family's children is under a **📢 Notices (n new)** button.
- The office list shows how many families have **read** each notice. Notices can be edited or removed; a removed or expired notice disappears from the app.
- Server: `/parent/api/me` returns the family's active notices, filtered by each child's shift and class. `/parent/api/notice-seen` records reads.

## v170 — Class audit report pops up for the teacher
- When one of a teacher's classes is audited, the report **pops up in the teacher's portal**. This happens as soon as they open it or, if already open, within a few seconds of the audit being saved. The pop-up shows:
  - the audit score;
  - every criterion with stars (weak ones in red);
  - topic, lesson plan, students present and homework;
  - the auditor's remarks;
  - **🎯 What to improve**.
- The teacher presses **✓ I have read this**, and the date is saved. The Class Audit list shows **👁 read <date>** or **⏳ not read yet** under the teacher's name.
- Only audits from the last 30 days pop up, so older audits don't flood teachers after this update. The teacher can't change anything in the audit: the server only accepts the "read" date.

## v171 — Class timetable in the parents' app + import from a prepared file
- **Parents' app → 🗓 Timetable:** shows the child's class timetable, built from Employees → Assign. Today's lessons come first, then the whole week, each with its time, subject and teacher's first name. Where two subjects run at the same time (e.g. Chemistry / Business), only the one the child takes is shown. If the child takes neither, both show.
- **Timetable import** now also accepts a prepared timetable **.json** file (`periods`: teacher, class, subject, day, from, to). The file goes straight to the same preview / Apply screen, without the AI.

## v172 — 4 paid leaves for staff in both shifts
- Staff who work **both Morning and Evening** now get **4 paid leaves a month in total**, shared across both shifts and counted in shift-days. Before, they got 2 in each shift separately.
- After the 4 are used, every further absent or leave shift-day cuts that shift-day's salary: salary ÷ the month's Morning + Evening working days.
- The staff attendance page shows the shared count, e.g. "1 / 4 🌅+🌆", and blocks further informed leave once 4 are used (it becomes Absent). The teacher's dashboard shows "4 paid leave days a month (Morning + Evening together)".
- Single-shift staff are unchanged: 2 a month.

## v173 — Homework quality
- Homework → **✓ Receival** has a new **Quality** column for each student: ✅ Good, ⚠ Incomplete, 👎 Poor work, ✏ Bad presentation, 📋 Copied.
  - Choosing a quality also ticks the student as submitted. Unticking a student clears their quality.
  - The summary line counts quality issues.
- Student profile → Homework tab: the quality can also be changed next to a submitted homework.
- **📊 Homework submission report** has a **Quality issues** column, also in the CSV.
- Parents and students see the quality in the app (homework list and My Report) and in the parents' chat homework answer.
- Data: `homework.quality = {studentId: code}`, kept only for submitted students. On a teacher save the server keeps only known codes, only for students in the class who submitted, and keeps other classes' entries.

## v174 — Frozen students are not listed or marked
- From the day a student is set to **Freeze**, they no longer appear in:
  - daily attendance and its summary;
  - Evening / Online class attendance;
  - test / exam marks lists, and "Missing a student?";
  - the teacher's dashboard student list and behaviour notes;
  - PTM lists;
  - the teachers' portal (the server no longer sends them);
  - Evening assignments.
- Frozen students cannot be marked. The attendance header shows "❄ n frozen not listed" (hover for names). The marks window shows "❄ Frozen — not listed, cannot be marked: …".
- Older records stay as they are. Dates before the freeze still show the student, e.g. attendance before the freeze day.
- Changing status from the student profile now records the date (`statusSince`). A freeze with no date counts as frozen from the start.
- Setting the student back to **Active** brings them back everywhere.

## v175 — Employee profile: this month's students highlighted
- Employees → Profile → **Subject-wise Students** and **Class Teacher Of** now:
  - highlight students on the current month's list in green with a month tag, including students carried over from earlier months;
  - show previous-month students faded, marked "· previous", with their status if Left or Freeze;
  - list this month's students first.
- A count line shows "n students this month · n previous".
- "This month" follows the same rule as attendance: `activeIn(student, thisMonth)` and not frozen.

## v176 — Absent = 0 and the academic-year report
- **Absent in a test counts as 0.** Settings → *Test absent = 0 marks* offers three choices:
  - Morning only (default);
  - Morning + Evening;
  - Off.
- With the rule on, an absent paper is added to the total with 0 marks in:
  - totals, %, grade and pass/fail on report cards (screen, PDF and WhatsApp text);
  - Class Result;
  - the dashboard's best/weakest students;
  - the parents' app (average, class position, marks list "Absent — counted as 0");
  - the parents' chat.
- On report cards an absent paper shows **0** marks and 0%, the **grade is left blank**, and the result column says "Absent".
- So a student who took 2 of 5 tests is ranked on all 5. Once a make-up test is taken, the real marks replace the 0.
- **Academic-year report.** Report Card → **📅 Academic year** (Aug–Jul) fills From/To with the whole year. The card then adds **Year at a glance**:
  - stages: tests before mid-term, mid-term exam, tests after mid-term, final exam. Exams are recognised by their name: "Mid…" and "Final"/"Annual";
  - subject-wise totals and %;
  - the **year's class position**, based on marks % (absent = 0) among the class and shift.
  - Every paper of the year is still listed below.
- The student / parents app shows an **Academic year 2026-27** tile with the year %.

## v177 — Monthly report card is one page
- A report card for **one month** (From = To, including bulk monthly report cards and the WhatsApp PDF) is now a **single page**:
  - no second page, so no coordinator's remarks and no skill development box;
  - the class position stays on the front;
  - a signature line (Class Teacher · Principal / Admin · Parent) is added at the bottom.
- Term and academic-year report cards (more than one month) still have the second page.

## v178 — Bulk report cards as separate PDFs (ZIP)
- Bulk report cards has a new **🗜 ZIP (PDF per student)** button, like fee challans. It makes a separate PDF report card for each student, all in one ZIP.
  - Each file is named after the student, e.g. `Student Name (O1).pdf`.
  - The folder is named after the month, shift and class.
- It uses the same month, shift and class filters as the print. Coordinator remarks follow the "typed / blank" choice.

## v179 — Syllabus tracker in the teacher's live KPI
- The teacher's **My live KPI** has two new rows, and both count in the live KPI score (average).
- **📚 Syllabus tracker updated**: share of the teacher's trackers that have this month's target written.
  - A class + subject assigned to the teacher with no tracker yet counts as not updated.
  - The note names the trackers still missing a target and any class + subject with no tracker yet.
- **📈 Syllabus coverage**: topics planned up to this month that are covered (✓ = 1, ◐ = ½), averaged over the trackers. It is blank when no topics are planned yet.

## v180 — Make-up recovers an off · Morning class attendance · class attendance KPI
- **Make-up class recovers an off.** Employees → Profile → Attendance Record has a new **↺ Recover** button on each Absent / Leave / Half-leave day.
  - Enter the make-up date (and the class or a note). That shift-day then stops counting as an off: it is left out of the paid-leave pool ("x / 4"), the salary deduction and the attendance KPI, where it counts as present.
  - **✕** undoes it. The teacher sees "↺ recovered · make-up <date>" on their dashboard.
  - Re-saving that day's staff attendance keeps the recovery as long as the status is unchanged.
- **Class attendance for Morning too.** The Class Attendance page now lists 🌅 Morning classes as well as Evening and Online ones.
  - Subjects come from the teacher's assignment.
  - Record id is `date|Morning|class|subject`. The server lets teachers save Morning class attendance for their own classes.
- **New live-KPI row 🧑‍🏫 Class attendance marked** (Morning + Evening). It counts every timetabled class before today this month and checks whether the teacher marked class attendance for it.
  - Not counted: classes marked Not taken or Cancelled in Classes Taken, the teacher's own absent / leave shifts, and public holidays.
  - The note lists the classes not marked.

## v181 — Mid-term exams: datesheet, syllabus, marks and year report
- **Create Exam** has a new field: **📚 Teachers enter the syllabus by** (date).
- Each exam row in Tests & Marks gets new buttons:
  - **📚 Syllabus** — one box per paper. A teacher sees only their own papers: the teacher named on the paper, or, if no teacher is named, the teacher assigned that class + subject in Employees → Assign. The office sees and can edit all papers.
  - **📅 Datesheet** — class-wise date, subject, marks and syllabus. Papers without a syllabus show in red. 🖨 Print gives one page per class. **📢 Publish to parents** puts it in the parents' app; **Hide from parents** takes it out.
  - **📄 Report cards** — opens Bulk report cards for that exam's classes in **Academic year to date** mode.
- The row also shows "📚 Syllabus x / n · by date" and "📢 Datesheet live".
- **Teacher reminder.** The teacher's dashboard shows a yellow note, then a red one once the deadline passes, listing their papers with no syllabus. It has a **📚 Enter syllabus** button. The server lets a teacher change only the `syllabus` field of admin-made exam papers.
- **Parents' app.**
  - A **📅 Datesheet & syllabus** button for the child's class and subjects. It stays until 3 days after the last paper.
  - A welcome-line mention when a datesheet is out.
- **Marks.** Exam papers can only be marked from the paper's date. Before that, the marks window says when marks can be entered.
- **Year report.** Bulk report cards has a **Period** choice: this month, or **Academic year to date**. The academic-year report has:
  - Aug → chosen month: monthly tests, mid-term and later tests in "Year at a glance", with absent = 0;
  - the year's class position;
  - **skill development from the system with progress**: the latest rating, and ↑ / ↓ compared with the first rating of the period.
  - It works for the single report card, print, ZIP and PDF. The PDF also gets a "Year at a glance" block.

## v182 — Exam name per class
- Each exam row gets **✏ Name**: every class in the exam can have its own name, e.g. FT1 / FT2 "2nd Term Exams" and O1 / O2 "Pre Mocks".
  - The new name replaces the old one on the papers, on marks already entered, on the datesheet in the parents' app and on report cards.
  - The exam list shows all names, e.g. "2nd Term Exams / Pre Mocks".
- **"In the year report this exam is the"** sets Mid-term / Final / Other (`t.term`). The choice is in Create Exam and in ✏ Name.
  - The year report places the exam by this choice, not by the name, so "2nd Term Exams" and "Pre Mocks" count as the mid-term.
  - With no choice set, the name decides: "Mid…" = mid-term, "Final/Annual" = final.

## v183 — Fee collection procedure (Admin / Fee Admin) and procedure KPI
- Each staff member's **🏠 My Dashboard** gets a **💰 Fee collection procedure** panel for their own shift (the login's scope; no scope = both shifts). The Executive sees both shifts on 🎯 Staff KPIs. Steps:
  1. **Checklist**: "Fee challans generated" and "Challans sent to all parents". Each has ✓ Done / ✗ Not done, recording who and when.
  2. **7th, reminder**: lists the students whose challan was not fully paid by the 7th. Each row has:
     - due amount and parent phone;
     - **📲 WhatsApp** with a ready-made reminder, or **📲 Send all reminders**;
     - **📞 Call result** (answered / promised a date / no answer / phone off / already paid / other) plus a written update.
  3. **10th, final notice**: lists students still unpaid on the 10th, with **📲 Final notice** ("from the 11th not allowed to sit in class until the fee is cleared").
  4. **New admissions** joined on the 15th or later: the fee must be paid within 3 days.
- Students marked 🟡 "pays at month end" are not in the 7th / 10th lists.
- From the 7th, the dashboard shows a red **🔔 Fee reminders due** note until every unpaid student is done.
- **Parents' app (automatic):**
  - from the 7th, a fee reminder notice;
  - from the 10th, an **important** "Fee overdue — not allowed in class from the 11th" notice;
  - each shows only while that child's challan for the month is unpaid.
- **KPI is the procedure, not the amount.** From Dec 2026 the staff KPI sheet replaces the fee-% items (15th / 20th / 27th) with four auto-scored items:
  - challans generated & sent;
  - 7th reminder + call for every unpaid student;
  - 10th notice for every unpaid student;
  - new admissions paid.
  - A student who paid before being contacted counts as done. If the procedure is followed, unpaid challans do not lower the KPI.
- Data and server:
  - `DB.feeProc[month] = {chk:{shift:{gen,sent}}, fu:{studentId:{wa7, call, wa10}}}`. The server merges staff saves, newest entry wins, so Morning and Evening admins never overwrite each other.
  - Lists come from `GET /api/fee-proc?m=` (new `fee-proc.js`). Staff with a scope get only their shift.

## v184 — Parent's pay-by date
- In the fee procedure lists (7th and 10th), every unpaid student has a **📅 Pay-by date** field. The admin enters the date the parent promised, and it is saved as `fu[sid].promise = {date, note}`. **✕** removes it.
- **Until that date:**
  - the 10th final notice is not needed: the row shows "not needed", "Send all notices" skips the student, and the KPI counts it as done;
  - the parents' app shows "Fee — pay-by date … as agreed with the office" instead of the "not allowed in class" notice.
- **On or after the date, if the fee is still unpaid:**
  - the admin's dashboard shows a purple **📅 Promised fee date reached** note with the student names;
  - the row turns red and asks for a call;
  - the KPI counts it as done again only once a call result is saved after the promised date;
  - the final notice is due again, and the parents' app shows the overdue notice again.

## v185 — Fee collection report to the Executive (before the 20th)
- The fee procedure panel has a new checklist row per shift: **Fee collection report submitted to the Executive — before the 20th**.
- **📄 Submit report** builds the report automatically. It includes:
  - challans issued, fully received and %;
  - unpaid count and total due;
  - 7th reminders and calls, 10th notices and pay-by dates;
  - new admissions;
  - each unpaid student with amount, pay-by date and the last call result.
- The admin adds remarks and presses **📤 Submit to the Executive**. It is stored in `feeProc[m].rep[shift]` (server merge, newest wins).
- The Executive sees "Submitted by … on …" in 🎯 Staff KPIs → Fee collection procedure and opens it with **📄 View**.
- From the 15th the admin dashboard shows a yellow **📄 Fee collection report due** note. From the 20th it turns red ("overdue").
- KPI:
  - step 5 and a new auto item "Fee collection report submitted to the Executive" count only if submitted **by the 19th**;
  - a late or missing report scores 0 once the 20th arrives.

## v186 — Syllabus tracker: one per class + subject, only the teacher's own subjects
- A teacher now sees only the trackers of **their own subjects**: the class + subject assigned to them (Employees → Assign, or their Evening students' subjects). Hidden:
  - trackers for subjects the teacher no longer has;
  - previous academic years;
  - non-teaching periods (Sports, Skill Development, Break, Assembly, Library…).
- **No doubles.** A double period (two assignments of the same class + subject) and different spellings of the same subject count as one. Examples: "Maths" = "Mathematics" = "Mathematics (D)", and "Physics AS" = "Physics". "Additional Mathematics" stays separate.
- If two trackers were made for the same class + subject, the teacher sees the one with more topics. The office still sees every tracker and can delete the extra.
- "+ New tracker" and the syllabus KPI rows use the same rule.

## v187 — New admissions from inquiries go on Trial
- **Inquiries → Enroll (trial)** is shown only to the **coordinator (Admin login)** and the Executive. Fee Admin and teachers don't see it.
- The enrolled student gets status **Trial**: the status box is locked, and a note explains it. In the same step the **first fee challan is generated**: the joining-month fee rule plus any registration fee, due 3 days after joining.
  - The Admin login has no fee data, so the server accepts a new challan from the coordinator only for a **Trial** student, only if that student has no other challan that month, and always saved as Unpaid.
- A Trial student is **not active**: not counted in active students, not listed in attendance, class attendance, tests or teachers' lists, and not on the 7th / 10th fee lists.
- When the trial challan is **fully paid**, the student becomes **Active** automatically (app and server), with `statusSince` / `trialPaidOn`.
- "Trial" is also in the status filters and the profile status menu (purple badge).

## v188 — Online students: the teacher sets their own timetable
- A teacher who is the subject teacher of an online student (student Mode = Online, subject → teacher) sees **🌐 Set my online timetable** on their dashboard.
  - For each online class + subject, they tick days and set times (a different time per day is allowed).
  - It is saved in the teacher's own record as `shift: "Online"` assignments. The server accepts only the teacher's own Online assignments for online classes they teach.
  - It shows in "My classes and timings" too.
- The office can also set it: Employees → Edit → Assign now has **Online** as a shift.
- **Parents' / student app timetable**: an online student now sees only their online timetable, from their own subject teachers, not the onsite class's.
- With these, an online student's own teacher can also:
  - create tests for the 🌐 Online class;
  - mark class attendance;
  - give homework and assignments.
  - The student sees all of it in the app (this was already in place from v155).

## v189 — Online one-to-one / Online batch, and online teachers in the subject dropdown
- Student profile → **Mode of education** has three options:
  - **Onsite**
  - **🌐 Online — one to one**
  - **🌐 Online — batch**
  - Stored as `mode: "Online"` plus `onlineType: "one" | "batch"`. Older online students count as batch. The students list shows "🌐 Online 1:1" or "🌐 Online batch".
- **Subject teacher dropdown follows the mode.**
  - An online student lists only **online teachers**: Employees → Teaching = Online, or **Onsite + Online** for a CGA teacher who also teaches online.
  - An onsite student lists only onsite teachers (Onsite or Onsite + Online).
  - An already-chosen teacher who doesn't fit stays selected, with a note.
- **Online timetable**:
  - The teacher sets one timetable per **batch** (class + subject).
  - For a **one-to-one** student, the teacher sets that student's own timetable (`stu` on the assignment; the server checks the student is online and taught by that teacher).
  - In the app, a one-to-one student sees only their own slots, and a batch student sees only the batch slots.

## v190 — Online is its own shift
- Student profile → **Shift** has four options:
  - Morning — School System
  - Evening — Academy
  - **🌐 Online — one to one**
  - **🌐 Online — batch**
- The separate "Mode of education" box is gone. Online students are saved with `shift: "Online"`, `mode: "Online"` and `onlineType` (one / batch).
- They are kept **apart from Morning and Evening**: not in Morning / Evening attendance, class lists or onsite tests. They live in the 🌐 Online class (class attendance, tests, homework, assignments, online timetable).
- Fees are subject-wise like Evening (the subject fees add up to the monthly fee).
- The students list has a 🌐 Online shift filter.
- The fee procedure (Executive, and staff with no shift scope) shows a separate 🌐 Online part when online challans exist.
- **Existing online students** (Mode = Online in Morning / Evening) move to the Online shift automatically the first time the Executive opens the app:
  - the old shift is kept as `prevShift`;
  - the type defaults to batch;
  - the Evening second class is removed.
- The online student can also use the student portal (/student), not only Evening students.

## v191 — Online students: teacher and timetable in "My Report"
- Parents' / student app → **My Report → 🗓 My classes & teachers** and **Today's classes** now work for online students:
  - they use the **Online** timetable the teacher set: batch slots for batch students, the student's own slots for one-to-one;
  - they no longer use the Morning / Evening class's timetable.
- If an online subject has a teacher but the timetable is not set yet, the subject still shows **with the teacher's name** and "Time not set yet".

## v192 — Mark past classes in one go
- Class Attendance has a new **📅 Mark past classes** button, for the class + subject chosen on the page. It works for Morning, Evening and 🌐 Online.
- Steps:
  1. Choose one student (or all students in the list) and Present / Late / Absent / Leave.
  2. Choose the start and end date and tick the class days (e.g. Mon, Thu, Fri, Sat, Sun).
  3. Every matching date is listed. Untick the days the class was not held; the count updates.
  4. **Save** writes or updates a class-attendance record for each date.
- On a day already marked, other students keep their marks; only this student's mark is set.
- Teachers can use it for their own classes. The teacher is taken from the student's subject teacher.

## v193 — Online students' attendance comes from class attendance
- Online students have no gate (daily) attendance. Their attendance is the **class attendance** their teacher marks, including 📅 Mark past classes. If there are two classes on one day, the better mark counts.
- It is now used in:
  - the parents' / student app: My Report attendance, the today / month / 30-day counts and the last-14-days strip;
  - the parents' chat "Attendance" answer;
  - the class position;
  - office: student profile → Attendance tab, report cards (attendance %), and the profile summary.

## v194 — Morning class attendance removed from teachers
- Teachers no longer mark **Morning** class attendance: Class Attendance lists only their **Evening** (and 🌐 Online) classes.
  - A Morning-only teacher doesn't see the Class Attendance page at all.
  - The server no longer accepts Morning class attendance from a teacher.
- The teacher KPI row is now **🧑‍🏫 Class attendance marked (Evening)**. It counts only Evening timetabled classes, so Morning classes no longer affect the KPI.
- The office (Executive / Admin) can still see and mark all classes.

## v195 — Coordinator sees who has entered the exam syllabus
- Each coordinator's **🏠 My Dashboard** (their shift; e.g. the Morning coordinator gets Morning exams) gets a **📚 \<exam\> — syllabus by teacher** panel for every upcoming exam. It shows:
  - how many papers have a syllabus and the due date (red once it has passed);
  - for each teacher: entered / total, and the papers still missing (✅ / 🟠 / 🔴);
  - papers with no teacher are listed separately.
- A **📅 Datesheet & syllabus** button opens the full datesheet.
- The dashboard's 🔔 reminders list how many teachers are still to enter their syllabus.

## v196 — Student type (school-going / private) and cancelled classes
- **Student type at admission**: the student form has **Student type**, either 🏫 School-going or 📝 Private candidate.
  - It is required for a new admission.
  - It shows in the profile and as a "📝 Private" badge in the students list.
  - Saved as `st.candidate` ("School" / "Private").
- **Cancelled classes**: when the office marks a class **Cancelled** in Classes Taken (that day + class + subject + teacher), on that day:
  - the teacher's Class Attendance shows "❌ Class cancelled — no attendance needed" with no marking buttons, and saving is blocked;
  - the Skill Development "class update pending" reminder skips the cancelled day;
  - the class-attendance KPI already leaves out cancelled classes.
- Public holidays show the same "no attendance" note.

## v197 — Syllabus trackers follow the teacher's assigned subjects
- A teacher's syllabus trackers (and the KPI row "Syllabus tracker updated") come from Employees → Assign. When those assignments name subjects, an Evening student's subject counts for that teacher **only if it is one of those subjects**.
  - Example: a Physics teacher set by mistake as the teacher of a student's Economics no longer gets an Economics tracker.
- A teacher whose assignments name no subject still gets trackers from their students' subjects.
- In the office view, a missing tracker that comes from students' subjects shows which students it comes from, e.g. "A2 Economics (subject teacher of 3 students: …)". Fix the data by setting the right teacher on those students' subject.

## v198 — Tomorrow's timetable on the teacher's phone at 10 PM
- The teacher's dashboard has **🔔 Tomorrow's timetable at 10 PM → Turn on for this phone**. It asks permission and subscribes this phone with **Web Push**.
- **Every night at 10 PM (Pakistan time)** the server sends a push to each teacher who has classes tomorrow (or a public holiday to announce). The notification lists the classes in time order, e.g. "8:00 AM O1 Maths · 4:00 PM AS Physics · 6:00 PM 🌐 O3 Mathematics (student)".
  - Classes come from Employees → Assign: Morning, Evening and Online, including one-to-one slots. Public holidays are skipped.
  - Tapping the notification opens the app.
  - The buttons **Send me a test** and **Turn off** are also on the dashboard.
- **iPhone**: the teacher link must be opened in Safari → Share → **Add to Home Screen**, then opened from the home screen before turning it on (iOS 16.4+). Android Chrome works directly.
- How it works:
  - The server makes its own VAPID keys once (`DATA_DIR/push-vapid.json`; never in the repo) and keeps subscriptions in `DATA_DIR/push-subs.json`.
  - The push carries no data. The service worker fetches `/api/push/next` with the teacher's own login and shows it, so no third-party push library is used.
  - Dead subscriptions (404 / 410) are removed. The send runs once a day, between 22:00 and 22:30.

## v199 — Multiple papers per subject (P1 / P2 / P3)
- Create Exam / "+ Classes / papers": every subject row has a **Papers** select (1, 2 or 3 papers).
- Per class buttons: **P1 + P2 for all subjects** and **One paper each**.
- Each paper is its own test (e.g. "Islamiyat P1", "Islamiyat P2") with its own date, teacher, syllabus and marks — so papers can be on separate days in the datesheet.
- Subjects that are already separate papers (names ending in "P1"/"P2") stay as they are.

## v200 — Exam datesheet & syllabus easier to find for parents
- One shared function `examsOf(db, st, today)` in `student-report.js` (published papers of the child's class/shift and subjects; P1/P2 papers match the base subject).
- Parents app: each published exam also appears in **📢 Notices** (dates + syllabus, "new" until opened; seen state in `DATA_DIR/parent-notice-seen.json`, not in the DB).
- Typing "datesheet", "syllabus", "mocks" or "exam date" in the chat opens the datesheet.
- **My Report** (parents and students) shows a "📅 <exam> — datesheet & syllabus" card; papers without syllabus show "Will be shared soon".

## v201 — Exam syllabus in teacher KPI + login reminder card
- Teacher **My Dashboard** opens with a "📚 Enter your exam syllabus" card (red once the deadline has passed) for every upcoming exam with papers of theirs still without a syllabus — papers, deadline, days left and an "Enter syllabus" button.
- New live KPI row **📚 Exam syllabus on time** (Morning exams such as Pre Mocks / 2nd Term): entered by the deadline = 100, entered late = 50, deadline passed and still empty = 0; papers whose deadline has not come yet are not counted. Month = deadline month (or the exam's first paper date if no deadline).
