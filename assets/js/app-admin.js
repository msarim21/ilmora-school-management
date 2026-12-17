"use strict";
/* EduAstra admin app — talks to the REST API in server.js */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => "Rs " + Number(n || 0).toLocaleString("en-PK");

let user = null, modules = null, current = "dashboard", currentRows = [], schools = [];
let selectedSchoolId = "";
try { selectedSchoolId = localStorage.getItem("ilmora-school-id") || ""; } catch (_) {}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json",
      ...(user && user.role === "super_admin" && selectedSchoolId
        ? { "X-School-Id": selectedSchoolId } : {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  setTimeout(() => { t.hidden = true; }, 2600);
}

/* ---------- theme ---------- */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("ilmora-theme", t); } catch (_) {}
}
try { setTheme(localStorage.getItem("ilmora-theme") || "light"); } catch (_) {}
$("#themeToggle").addEventListener("click", () =>
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

/* ---------- login ---------- */
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const { user: u } = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: fd.get("email"), password: fd.get("password") }),
    });
    user = u; await enterApp();
  } catch (err) {
    const el = $("#loginError"); el.textContent = err.message; el.hidden = false;
  }
});
document.querySelectorAll("[data-demo]").forEach(btn => {
  btn.addEventListener("click", () => {
    const [email, password] = btn.dataset.demo.split("|");
    const form = $("#loginForm");
    form.email.value = email; form.password.value = password;
    form.requestSubmit();
  });
});
$("#logoutBtn").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  location.reload();
});
function setSidebar(open) {
  $(".app-side").classList.toggle("open", open);
  document.body.classList.toggle("no-scroll", open && innerWidth <= 900);
  let bd = document.querySelector(".side-backdrop");
  if (open && innerWidth <= 900) {
    if (!bd) {
      bd = document.createElement("div");
      bd.className = "side-backdrop";
      bd.addEventListener("click", () => setSidebar(false));
      document.body.appendChild(bd);
    }
    bd.hidden = false;
  } else if (bd) bd.hidden = true;
}
$("#sideToggle").addEventListener("click", () =>
  setSidebar(!$(".app-side").classList.contains("open")));
addEventListener("resize", () => { if (innerWidth > 900) setSidebar(false); });

/* ---------- shell ---------- */
async function enterApp() {
  modules = await api("/api/modules");
  $("#loginView").hidden = true;
  $("#appView").hidden = false;
  $("#userChip").textContent = user.role === "super_admin"
    ? `${user.name} · Super Admin`
    : `${user.name} · ${user.role}${user.school_name ? " · " + user.school_name : ""}`;
  await setupSchoolPicker();
  buildNav();
  show("dashboard");
}
async function setupSchoolPicker() {
  // No school picker: Super Admin never enters a school's data.
  const picker = $("#schoolPicker");
  if (picker) picker.hidden = true;
  selectedSchoolId = "";
}
function buildNav() {
  let html = `<p class="side-group">Overview</p>
    <button class="side-link" data-page="dashboard">▦ Dashboard</button>`;
  for (const cat of modules.categories) {
    html += `<p class="side-group">${esc(cat.title)}</p>`;
    for (const r of modules.resources.filter(x => x.cat === cat.id)) {
      html += `<button class="side-link" data-page="${r.id}"><span class="side-ico">${r.icon}</span>${esc(r.name)}</button>`;
    }
  }
  html += `<p class="side-group">System</p>`;
  if (user.role === "super_admin")
    html += `<button class="side-link" data-page="schools">🏫 Schools (Super Admin)</button>`;
  if (["admin", "teacher"].includes(user.role))
    html += `<button class="side-link" data-page="reports">📊 Reports</button>`;
  if (user.role === "admin")
    html += `<button class="side-link" data-page="users">🔐 Users & Roles</button>`;
  if (user.role === "super_admin")
    html += `<button class="side-link" data-page="demo-requests">📩 Demo Requests</button>`;
  html += `<button class="side-link" data-page="settings">⚙️ My Settings</button>`;
  $("#sideNav").innerHTML = html;
  $("#sideNav").querySelectorAll(".side-link").forEach(b =>
    b.addEventListener("click", () => { setSidebar(false); show(b.dataset.page); }));
}
function show(page) {
  current = page;
  $("#sideNav").querySelectorAll(".side-link").forEach(b =>
    b.classList.toggle("active", b.dataset.page === page));
  const resource = modules.resources.find(r => r.id === page);
  $("#pageTitle").textContent = resource ? `${resource.icon} ${resource.name}`
    : { dashboard: "▦ Dashboard", reports: "📊 Reports", users: "🔐 Users & Roles",
        schools: "🏫 Schools — Super Admin",
        "demo-requests": "📩 Demo Requests", settings: "⚙️ My Settings" }[page] || page;
  if (page === "dashboard") return renderDashboard();
  if (page === "schools") return renderSchools();
  if (page === "reports") return renderReports();
  if (page === "users") return renderUsers();
  if (page === "demo-requests") return renderDemoRequests();
  if (page === "settings") return renderSettings();
  if (resource) return renderResource(resource);
}

/* ---------- fee challan print ---------- */
window.printChallan = function (f) {
  const w = window.open("", "_blank");
  const copy = label => `
    <div style="border:2px solid #0b6e4f;border-radius:12px;padding:18px;margin:14px 0;font-family:Arial,sans-serif">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h2 style="margin:0;color:#0b6e4f">🎓 ${esc(user.school_name || "EduAstra School")}</h2>
        <span style="background:#e6f4ee;padding:4px 12px;border-radius:999px;font-weight:700">${label}</span>
      </div>
      <h3 style="text-align:center;letter-spacing:2px">FEE CHALLAN</h3>
      <table style="width:100%;border-collapse:collapse;font-size:15px">
        <tr><td style="padding:7px;border-bottom:1px solid #ddd">Challan No</td><td style="padding:7px;border-bottom:1px solid #ddd"><b>${esc(f.challan_no || f.id)}</b></td>
            <td style="padding:7px;border-bottom:1px solid #ddd">Month</td><td style="padding:7px;border-bottom:1px solid #ddd"><b>${esc(f.month || "—")}</b></td></tr>
        <tr><td style="padding:7px;border-bottom:1px solid #ddd">Student</td><td style="padding:7px;border-bottom:1px solid #ddd"><b>${esc(f.student_name || "")}</b></td>
            <td style="padding:7px;border-bottom:1px solid #ddd">Class</td><td style="padding:7px;border-bottom:1px solid #ddd"><b>${esc(f.class_name || "—")}</b></td></tr>
        <tr><td style="padding:7px;border-bottom:1px solid #ddd">Due Date</td><td style="padding:7px;border-bottom:1px solid #ddd"><b>${esc(String(f.due_date || "—").slice(0, 10))}</b></td>
            <td style="padding:7px;border-bottom:1px solid #ddd">Status</td><td style="padding:7px;border-bottom:1px solid #ddd"><b>${esc(f.status || "Unpaid")}</b></td></tr>
        <tr><td colspan="3" style="padding:12px;font-size:18px">Total Payable</td>
            <td style="padding:12px;font-size:22px;color:#0b6e4f"><b>Rs ${Number(f.amount || 0).toLocaleString()}</b></td></tr>
      </table>
      <p style="color:#666;font-size:12px">Please pay before the due date and keep this copy for your record. Generated by EduAstra.</p>
      <div style="display:flex;justify-content:space-between;margin-top:26px;font-size:13px">
        <span>___________________<br>Cashier signature</span><span>___________________<br>School stamp</span>
      </div>
    </div>`;
  w.document.write(`<html><head><title>Fee Challan ${esc(f.challan_no || f.id)}</title></head>
    <body>${copy("Student Copy")}${copy("School Copy")}
    <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
};

/* ---------- dashboard ---------- */
async function renderDashboard() {
  const d = await api("/api/dashboard");
  if (user.role === "super_admin") {
    const t = d.totals;
    $("#appContent").innerHTML = `
    <div class="stat-grid">
      <div class="stat-card"><span>Total Schools</span><strong>${t.schools}</strong><small>${t.active} active · ${t.suspended} stopped</small></div>
      <div class="stat-card"><span>Total Students Registered</span><strong>${t.students}</strong><small>all schools combined</small></div>
      <div class="stat-card"><span>Active Schools</span><strong>${t.active}</strong><small>services running</small></div>
      <div class="stat-card"><span>Stopped Schools</span><strong>${t.suspended}</strong><small>services stopped</small></div>
    </div>
    <div class="panel"><h3>🏫 Schools</h3>
      <p class="muted">The Super Admin only creates schools and sees each school's total registered students. Everything inside a school (student records, fees, etc.) belongs only to that school's Admin.</p>
      <div class="toolbar">
        <button class="btn btn-primary" onclick="show('schools')">＋ Create a school</button>
        <button class="btn btn-outline" onclick="show('demo-requests')">📩 Demo requests (${d.demoRequests})</button>
      </div>
      <div class="table-wrap"><table><tr><th>School</th><th>City</th><th>Students Registered</th><th>Status</th><th></th></tr>
      ${d.schools.map(sc => `<tr><td><b>${esc(sc.name)}</b><br><small class="muted">${esc(sc.code || "")}</small></td>
        <td>${esc(sc.city || "—")}</td><td><b>${sc.students}</b></td>
        <td><span class="badge">${esc(sc.status)}</span></td>
        <td class="row-actions">${sc.status === "Active"
          ? `<button data-stop-school="${sc.id}">⛔ Stop services</button>`
          : `<button data-start-school="${sc.id}">▶ Start services</button>`}</td></tr>`).join("")}
      </table></div>
    </div>`;
    const setStatus = async (id, status) => {
      await api(`/api/schools/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
      toast(status === "Suspended" ? "School services stopped ⛔" : "School services started ✓");
      renderDashboard();
    };
    document.querySelectorAll("[data-stop-school]").forEach(b =>
      b.addEventListener("click", () => { if (confirm("Stop all services for this school? None of its users will be able to log in.")) setStatus(b.dataset.stopSchool, "Suspended"); }));
    document.querySelectorAll("[data-start-school]").forEach(b =>
      b.addEventListener("click", () => setStatus(b.dataset.startSchool, "Active")));
    return;
  }
  if (user.role === "student" || user.role === "parent") {
    const [attR, resR, hwR, exR, ntR, clsR, feeR] = await Promise.all([
      api("/api/attendance"), api("/api/results"), api("/api/homework"),
      api("/api/exams"), api("/api/notices"), api("/api/students?limit=1000"),
      api("/api/fees")]);
    const present = attR.rows.filter(a => ["Present", "Late"].includes(a.status)).length;
    const pct = attR.rows.length ? Math.round(present / attR.rows.length * 100) : null;
    $("#appContent").innerHTML = `
    <div class="stat-grid">
      <div class="stat-card"><span>My Attendance</span><strong>${pct === null ? "—" : pct + "%"}</strong><small>${present} present of ${attR.rows.length} days</small></div>
      <div class="stat-card"><span>My Results</span><strong>${resR.rows.length}</strong><small>result record(s)</small></div>
      <div class="stat-card"><span>Homework</span><strong>${hwR.rows.length}</strong><small>assigned</small></div>
      <div class="stat-card"><span>Exams</span><strong>${exR.rows.length}</strong><small>scheduled</small></div>
    </div>
    <div class="panel"><h3>🏆 My latest results</h3>
      ${resR.rows.length ? `<div class="table-wrap"><table><tr><th>Exam</th><th>Subject</th><th>Marks</th><th>Grade</th></tr>
        ${resR.rows.slice(0, 8).map(r => `<tr><td>${esc(r.exam_name)}</td><td>${esc(r.subject)}</td>
          <td><b>${esc(r.obtained_marks)}/${esc(r.total_marks)}</b></td><td><span class="badge">${esc(r.grade || "—")}</span></td></tr>`).join("")}
        </table></div>` : `<p class="empty">No results yet.</p>`}
    </div>
    <div class="panel"><h3>🧾 My Fee Challans</h3>
      ${feeR.rows.length ? feeR.rows.map(f => `
        <p><b>${esc(f.month || "")}</b> · Challan ${esc(f.challan_no || f.id)} ·
        <b>Rs ${Number(f.amount || 0).toLocaleString()}</b> ·
        <span class="badge">${esc(f.status || "Unpaid")}</span>
        ${f.due_date ? `· Due ${esc(String(f.due_date).slice(0, 10))}` : ""}
        <button class="btn btn-primary" data-challan='${esc(JSON.stringify(f))}'>🖨 Print Challan</button></p>`).join("")
        : `<p class="empty">No fee challan yet. When the school generates your challan, it will appear here for printing.</p>`}
    </div>
    <div class="panel"><h3>👥 My classmates (${clsR.rows.length})</h3>
      ${clsR.rows.length ? `<p>${clsR.rows.map(s => `<span class="badge">${esc(s.full_name)}</span>`).join(" ")}</p>`
        : `<p class="empty">No classmates found — ask the School Admin to link your account to your class.</p>`}
    </div>
    <div class="panel"><h3>🔔 Notices</h3>
      ${ntR.rows.length ? ntR.rows.slice(0, 5).map(n => `<p><b>${esc(n.title)}</b><br><span class="muted">${esc(n.message || "")}</span></p>`).join("") : `<p class="empty">No notices.</p>`}
    </div>`;
    return;
  }
  if (user.role === "teacher") {
    const [attR, hwR, exR, stR] = await Promise.all([
      api("/api/attendance"), api("/api/homework"), api("/api/exams"), api("/api/students")]);
    const today = new Date().toISOString().slice(0, 10);
    const todayAtt = attR.rows.filter(a => String(a.date).slice(0, 10) === today);
    $("#appContent").innerHTML = `
    <div class="stat-grid">
      <div class="stat-card"><span>Students</span><strong>${stR.rows.length}</strong><small>in your assigned classes</small></div>
      <div class="stat-card"><span>Attendance Today</span><strong>${todayAtt.length}</strong><small>marked today</small></div>
      <div class="stat-card"><span>Homework</span><strong>${hwR.rows.length}</strong><small>assigned</small></div>
      <div class="stat-card"><span>Exams</span><strong>${exR.rows.length}</strong><small>scheduled</small></div>
    </div>
    ${!user.assigned_classes ? `<div class="panel" style="border:2px solid #d97706">
      <h3>⚠️ No class has been assigned to you yet</h3>
      <p>That is why students show 0. Ask the School Admin to assign a class to your account in <b>Users &amp; Roles</b> (e.g. <b>Class 8-B</b>). Once assigned, that class's students will appear here.</p>
    </div>` : `<div class="panel"><p class="muted">Your classes: <b>${esc(user.assigned_classes)}</b></p></div>`}
    <div class="panel"><h3>Teacher quick actions</h3>
      <div class="toolbar">
        <button class="btn btn-primary" onclick="show('attendance')">✅ Daily attendance sheet</button>
        <button class="btn btn-outline" onclick="show('homework')">📚 Homework</button>
        <button class="btn btn-outline" onclick="show('results')">🏆 Results</button>
        <button class="btn btn-outline" onclick="show('exams')">📝 Exams</button>
        <button class="btn btn-outline" onclick="show('notices')">🔔 Notices</button>
      </div>
      <p class="muted">Finance, fees and budget belong only to the School Admin — the teacher dashboard shows teaching work only.</p>
    </div>`;
    return;
  }
  const att = d.attendanceToday;
  $("#appContent").innerHTML = `
    <div class="stat-grid">
      <div class="stat-card"><span>Students</span><strong>${d.students}</strong><small>across ${d.campuses} campus(es)</small></div>
      <div class="stat-card"><span>Teachers</span><strong>${d.teachers}</strong><small>active records</small></div>
      <div class="stat-card"><span>Attendance today</span><strong>${att.percent === null ? "—" : att.percent + "%"}</strong><small>${att.present} present of ${att.marked} marked</small></div>
      <div class="stat-card"><span>Fees collected</span><strong>${money(d.fees.collected)}</strong><small>of ${money(d.fees.billed)} billed · ${d.fees.unpaid} unpaid challan(s)</small></div>
    </div>
    <div class="panel"><h3>🚀 School setup — follow these steps in order</h3>
      <p>${d.classes ? "✅" : "1️⃣"} <b>Classes</b>: create your classes (e.g. Class 8, Section B) — currently ${d.classes || 0}
        <button class="btn btn-outline" onclick="show('classes')">Open Classes</button></p>
      <p>${d.students ? "✅" : "2️⃣"} <b>Students</b>: register students with class + section — currently ${d.students}
        <button class="btn btn-outline" onclick="show('students')">Open Students</button></p>
      <p>${d.teachers ? "✅" : "3️⃣"} <b>Teachers</b>: create teacher records — currently ${d.teachers}
        <button class="btn btn-outline" onclick="show('teachers')">Open Teachers</button></p>
      <p>4️⃣ <b>Users &amp; Roles</b>: create teacher/student/parent logins — always assign the teacher a class, otherwise the teacher sees 0 students.
        <button class="btn btn-outline" onclick="show('users')">Open Users</button></p>
      <p class="muted">Note: creating a login alone does not register a student — first the record in Students, then the login.</p>
    </div>
    <div class="panel"><h3>Quick actions</h3>
      <div class="toolbar">
        <button class="btn btn-primary" onclick="show('students')">🎓 Students</button>
        <button class="btn btn-outline" onclick="show('attendance')">✅ Mark attendance</button>
        <button class="btn btn-outline" onclick="show('fees')">🧾 Fee challans</button>
        <button class="btn btn-outline" onclick="show('notices')">🔔 Send a notice</button>
        ${d.demoRequests !== null ? `<button class="btn btn-outline" onclick="show('demo-requests')">📩 Demo requests (${d.demoRequests})</button>` : ""}
      </div>
      <p class="muted">Every module in the left menu is live: add, edit, search and delete records — everything is saved in the database.</p>
    </div>
    ${d.recentActivity.length ? `<div class="panel"><h3>Recent activity</h3>
      <div class="table-wrap"><table><tr><th>When</th><th>User</th><th>Action</th><th>Module</th></tr>
      ${d.recentActivity.map(a => `<tr><td>${esc(String(a.created_at).slice(0, 16).replace("T", " "))}</td>
        <td>${esc(a.user_email)}</td><td><span class="badge">${esc(a.action)}</span></td><td>${esc(a.resource)}</td></tr>`).join("")}
      </table></div></div>` : ""}`;
}

document.addEventListener("click", e => {
  const b = e.target.closest("[data-challan]");
  if (b) { try { printChallan(JSON.parse(b.dataset.challan)); } catch (_) {} }
});

/* ---------- generic module screen ---------- */
const WRITE = { super_admin: [], admin: "*", teacher: ["attendance","homework","results","exams","timetable","notices","suggestions"],
  parent: [], student: [] };
async function renderResource(resource, search = "") {
  const writable = WRITE[user.role] === "*" || (WRITE[user.role] || []).includes(resource.id);
  $("#appContent").innerHTML = `
    <div class="toolbar">
      <div class="search-box"><input id="resSearch" type="search" placeholder="🔎 Search ${esc(resource.name)}…" value="${esc(search)}"></div>
      ${writable ? `<button class="btn btn-primary" id="addBtn">＋ Add record</button>` : ""}
      ${["admin","teacher"].includes(user.role) ? `<button class="btn btn-outline" id="csvBtn">⬇ Export CSV</button>` : ""}
    </div>
    <div class="panel" id="resTable"><p class="empty">Loading…</p></div>`;
  if (resource.id === "attendance" && ["admin", "teacher"].includes(user.role)) {
    const sheet = document.createElement("div");
    sheet.className = "panel";
    sheet.innerHTML = `<h3>✅ Daily attendance sheet</h3>
      <p class="muted">Select the class, mark each student Present/Absent/Late/Leave, and save the whole sheet at once.</p>
      <div class="toolbar">
        <input type="date" id="sheetDate" value="${new Date().toISOString().slice(0, 10)}">
        <select id="sheetClass"><option value="">— Select class —</option></select>
        <button class="btn btn-outline" id="sheetLoad" type="button">Load students</button>
        <button class="btn btn-outline" id="sheetAllPresent" type="button" hidden>✓ Mark all Present</button>
        <button class="btn btn-primary" id="sheetSave" type="button" hidden>Save attendance</button>
      </div>
      <div id="sheetBody"></div>`;
    $("#appContent").prepend(sheet);
    let sheetStudents = [];
    (async () => {
      try {
        const { rows: classRows } = await api("/api/classes?limit=1000");
        const sel = sheet.querySelector("#sheetClass");
        const opts = [...new Set(classRows.map(c =>
          `${c.class_name}${c.section ? "-" + c.section : ""}`))];
        sel.innerHTML = `<option value="">— Select class —</option>` +
          opts.map(o => `<option>${esc(o)}</option>`).join("");
        if (opts.length === 1) sel.value = opts[0];
      } catch (_) {}
    })();
    sheet.querySelector("#sheetAllPresent").addEventListener("click", () => {
      sheet.querySelectorAll("[data-sheet-status]").forEach(s => s.value = "Present");
    });
    sheet.querySelector("#sheetLoad").addEventListener("click", async () => {
      try {
        const cls = sheet.querySelector("#sheetClass").value.trim();
        if (!cls) return toast("Select a class first");
        const [{ rows }, att] = await Promise.all([
          api("/api/students?limit=1000"), api("/api/attendance?limit=1000")]);
        const date = sheet.querySelector("#sheetDate").value;
        const marked = {};
        att.rows.filter(a => String(a.date).slice(0, 10) === date)
          .forEach(a => marked[a.student_name] = a.status);
        const norm = v => String(v || "").toLowerCase().replace(/^class\s*/, "").replace(/\s+/g, "");
        sheetStudents = rows.filter(s =>
          norm(`${s.class_name}-${s.section || ""}`) === norm(cls) ||
          norm(s.class_name) === norm(cls));
        sheet.querySelector("#sheetBody").innerHTML = sheetStudents.length
          ? `<div class="table-wrap"><table><tr><th>Student</th><th>Class</th><th>Status</th></tr>
             ${sheetStudents.map((s, i) => `<tr><td><b>${esc(s.full_name)}</b></td>
               <td>${esc(s.class_name)}${s.section ? "-" + esc(s.section) : ""}</td>
               <td><select data-sheet-status="${i}">
                 ${["Present","Absent","Late","Leave"].map(o =>
                   `<option ${marked[s.full_name] === o ? "selected" : ""}>${o}</option>`).join("")}
               </select></td></tr>`).join("")}</table></div>
             ${Object.keys(marked).length ? `<p class="muted">Already marked — you can edit and save again.</p>` : ""}`
          : `<p class="empty">No students found in this class. Check the class name.</p>`;
        sheet.querySelector("#sheetSave").hidden = !sheetStudents.length;
        sheet.querySelector("#sheetAllPresent").hidden = !sheetStudents.length;
      } catch (err) { toast("Error: " + err.message); }
    });
    sheet.querySelector("#sheetSave").addEventListener("click", async () => {
      const date = sheet.querySelector("#sheetDate").value;
      const className = sheet.querySelector("#sheetClass").value.trim();
      if (!date || !className) return toast("Date aur class dono likho");
      const records = sheetStudents.map((s, i) => ({
        student_name: s.full_name,
        status: sheet.querySelector(`[data-sheet-status="${i}"]`).value }));
      try {
        const r = await api("/api/attendance/bulk", { method: "POST",
          body: JSON.stringify({ date, class_name: className, records }) });
        toast(`Attendance saved ✓ (${r.saved} students)`);
        renderResource(resource, search);
      } catch (err) { toast("Error: " + err.message); }
    });
  }
  let timer;
  $("#resSearch").addEventListener("input", e => {
    clearTimeout(timer);
    timer = setTimeout(() => renderResource(resource, e.target.value.trim()), 300);
  });
  if (writable) $("#addBtn").addEventListener("click", () => openForm(resource, null));
  const csvBtn = $("#csvBtn");
  if (csvBtn) csvBtn.addEventListener("click", () => exportCsv(resource));

  try {
    const { rows } = await api(`/api/${resource.id}?search=${encodeURIComponent(search)}`);
    currentRows = rows;
    const cols = resource.fields.slice(0, 6);
    $("#resTable").innerHTML = rows.length ? `
      <p class="muted">${rows.length} record(s)</p>
      <div class="table-wrap"><table>
        <tr>${cols.map(c => `<th>${esc(c.label)}</th>`).join("")}<th></th></tr>
        ${rows.map(r => `<tr>${cols.map(c => `<td>${esc(r[c.name] ?? "—")}</td>`).join("")}
          <td class="row-actions">${writable
            ? `<button data-edit="${r.id}">Edit</button><button class="danger" data-del="${r.id}">Delete</button>`
            : ""}</td></tr>`).join("")}
      </table></div>`
      : `<p class="empty">No records yet.${writable ? " Click “Add record” to create the first one." : ""}</p>`;
    $("#resTable").querySelectorAll("[data-edit]").forEach(b =>
      b.addEventListener("click", () =>
        openForm(resource, currentRows.find(r => String(r.id) === b.dataset.edit))));
    $("#resTable").querySelectorAll("[data-del]").forEach(b =>
      b.addEventListener("click", async () => {
        if (!confirm("Delete this record? This cannot be undone.")) return;
        try {
          await api(`/api/${resource.id}/${b.dataset.del}`, { method: "DELETE" });
          toast("Record deleted"); renderResource(resource, search);
        } catch (err) { toast("Delete fail: " + err.message); }
      }));
  } catch (err) {
    $("#resTable").innerHTML = `<p class="empty">${esc(err.message)}</p>`;
  }
}
function exportCsv(resource) {
  if (!currentRows.length) return toast("Nothing to export");
  const cols = ["id", ...resource.fields.map(f => f.name), "created_at"];
  const csv = [cols.join(",")].concat(currentRows.map(r =>
    cols.map(c => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(","))).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `ilmora-${resource.id}.csv`; a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- add / edit form ---------- */
function openForm(resource, record) {
  $("#modalTitle").textContent = `${record ? "Edit" : "Add"} — ${resource.name}`;
  const form = $("#recordForm");
  form.innerHTML = resource.fields.map(fl => {
    const v = record ? (record[fl.name] ?? "") : "";
    const wide = fl.type === "textarea" ? "wide" : "";
    let input;
    if (fl.type === "select") {
      input = `<select name="${fl.name}"><option value="">— Select —</option>${
        fl.options.map(o => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    } else if (fl.type === "textarea") {
      input = `<textarea name="${fl.name}" rows="3">${esc(v)}</textarea>`;
    } else {
      const type = fl.type === "number" ? "number" : fl.type === "date" ? "date"
        : fl.type === "email" ? "email" : fl.type === "tel" ? "tel" : "text";
      input = `<input name="${fl.name}" type="${type}" value="${esc(v)}" ${fl.type === "number" ? 'step="any"' : ""}>`;
    }
    return `<label class="${wide}">${esc(fl.label)}${fl.required ? " *" : ""}${input}</label>`;
  }).join("") + `
    <p class="form-error wide" id="formError" hidden></p>
    <div class="form-actions">
      <button type="button" class="btn btn-outline" id="cancelBtn">Cancel</button>
      <button type="submit" class="btn btn-primary">${record ? "Save changes" : "Add record"}</button>
    </div>`;
  $("#modal").hidden = false;
  document.body.classList.add("no-scroll");
  $("#cancelBtn").addEventListener("click", closeModal);
  form.onsubmit = async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form).entries());
    try {
      if (record) await api(`/api/${resource.id}/${record.id}`, { method: "PUT", body: JSON.stringify(body) });
      else await api(`/api/${resource.id}`, { method: "POST", body: JSON.stringify(body) });
      closeModal(); toast("Saved ✓"); renderResource(resource);
    } catch (err) {
      const el = $("#formError"); el.textContent = err.message; el.hidden = false;
    }
  };
}
function closeModal() {
  $("#modal").hidden = true;
  document.body.classList.remove("no-scroll");
}
addEventListener("keydown", e => {
  if (e.key === "Escape") { closeModal(); setSidebar(false); }
});
$("#modalClose").addEventListener("click", closeModal);
$("#modal").addEventListener("click", e => { if (e.target === e.currentTarget) closeModal(); });

/* ---------- reports / users (school admin) ---------- */
async function renderReports() {
  const r = await api("/api/reports");
  const table = (title, rows, cols) => `<div class="panel"><h3>${title}</h3>
    ${rows.length ? `<div class="table-wrap"><table><tr>${cols.map(c => `<th>${c[0]}</th>`).join("")}</tr>
      ${rows.map(row => `<tr>${cols.map(c => `<td>${esc(c[1](row))}</td>`).join("")}</tr>`).join("")}
      </table></div>` : `<p class="empty">No data yet.</p>`}</div>`;
  $("#appContent").innerHTML =
    table("🎓 Students by class", r.byClass, [["Class", x => x.class_name || "—"], ["Students", x => x.students]]) +
    table("🧾 Fees by status", r.feeByStatus, [["Status", x => x.status || "—"], ["Challans", x => x.challans], ["Amount", x => money(x.amount)]]) +
    table("✅ Attendance by status", r.attendanceByStatus, [["Status", x => x.status || "—"], ["Records", x => x.records]]) +
    table("💰 Income / expense", r.incomeExpense, [["Type", x => x.type || "—"], ["Amount", x => money(x.amount)]]);
}
async function renderUsers() {
  const { rows } = await api("/api/users");
  $("#appContent").innerHTML = `
    <div class="panel"><h3>🔐 Login Accounts — Add a user for your school</h3>
      <p class="muted"><b>Note:</b> this is only a <b>login account</b>. To register a student, first create the record with class + section in <b>Students</b> — creating an account here does not increase the student count. When creating a teacher, always enter their class (e.g. Class 8-B).</p>
      <form id="userForm" class="school-form">
        <label>Name *<input name="name" required placeholder="Full name"></label>
        <label>Email *<input name="email" type="email" required placeholder="user@school.edu.pk"></label>
        <label>Password *<input name="password" type="password" required minlength="8" placeholder="8+ characters" autocomplete="new-password"></label>
        <label data-role-field="student parent">Select student (for student/parent)<select name="linked_student_id" id="linkedStudentSelect"><option value="">— Select student —</option></select></label>
        <label data-role-field="teacher">Teacher's classes *<input name="assigned_classes" placeholder="e.g. Class 8-B, Class 10-A"></label>
        <label data-role-field="student parent">Student class (if student not in list)<input name="class_name" placeholder="e.g. Class 8"></label>
        <label data-role-field="student parent">Student section<input name="section" placeholder="e.g. B"></label>
        <label>Role<select name="role">
          <option value="teacher">Teacher</option><option value="admin">School Admin</option>
          <option value="parent">Parent</option><option value="student">Student</option>
        </select></label>
        <div class="form-actions"><button class="btn btn-primary" type="submit">＋ Create user</button></div>
      </form>
      <p class="form-error" id="userError" hidden></p>
    </div>
    <div class="panel"><h3>Users of your school (${rows.length})</h3>
      <div class="table-wrap"><table>
        <tr><th>Name</th><th>Email</th><th>Role</th><th>Class / Linked Student</th><th></th></tr>
        ${rows.map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.email)}</td>
          <td><span class="badge">${esc(u.role)}</span></td><td>${esc(u.role === "teacher" ? (u.assigned_classes || "No class assigned") : (u.linked_student || "—"))}</td>
          <td class="row-actions">${u.id !== user.id
            ? `${u.role === "teacher" ? `<button data-assign-user="${u.id}" data-name="${esc(u.name)}" data-classes="${esc(u.assigned_classes || "")}">Assign class</button>` : ""}
               <button data-reset-user="${u.id}" data-name="${esc(u.name)}">Reset password</button>
               <button class="danger" data-del-user="${u.id}">Delete</button>` : ""}</td></tr>`).join("")}
      </table></div>
    </div>`;
  try {
    const { rows: studs } = await api("/api/students?limit=1000");
    const sel = $("#linkedStudentSelect");
    if (sel) sel.innerHTML = `<option value="">— Select student —</option>` +
      studs.map(s => `<option value="${s.id}">${esc(s.full_name)} — ${esc(s.class_name)}${s.section ? "-" + esc(s.section) : ""}</option>`).join("");
  } catch (_) {}
  document.querySelectorAll("[data-assign-user]").forEach(b => b.addEventListener("click", async () => {
    const cls = prompt(`Class for ${b.dataset.name} (e.g. Class 8-B). Separate multiple classes with commas:`, b.dataset.classes || "Class 8-B");
    if (!cls) return;
    try {
      await api(`/api/users/${b.dataset.assignUser}`, { method: "PUT", body: JSON.stringify({ assigned_classes: cls }) });
      toast("Class assigned ✓ The teacher will now see that class's students.");
      renderUsers();
    } catch (err) { toast("Error: " + err.message); }
  }));
  document.querySelectorAll("[data-reset-user]").forEach(b => b.addEventListener("click", async () => {
    const pw = prompt(`${b.dataset.name} — enter the new password (8+ characters):`);
    if (!pw) return;
    try {
      await api(`/api/users/${b.dataset.resetUser}/reset-password`, { method: "POST",
        body: JSON.stringify({ password: pw }) });
      toast("Password reset ✓ Tell the user the new password; the old login no longer works.");
    } catch (err) { toast("Error: " + err.message); }
  }));
  const roleSel = document.querySelector('#userForm [name="role"]');
  const syncRoleFields = () => document.querySelectorAll("[data-role-field]").forEach(el => {
    el.style.display = el.dataset.roleField.split(" ").includes(roleSel.value) ? "" : "none";
  });
  roleSel.addEventListener("change", syncRoleFields); syncRoleFields();
  $("#userForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/users", { method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
      toast("User created ✓"); renderUsers();
    } catch (err) { const el = $("#userError"); el.textContent = err.message; el.hidden = false; }
  });
  document.querySelectorAll("[data-del-user]").forEach(b => b.addEventListener("click", async () => {
    if (!confirm("Delete this user?")) return;
    try {
      await api(`/api/users/${b.dataset.delUser}`, { method: "DELETE" });
      toast("User deleted"); renderUsers();
    } catch (err) { toast("Error: " + err.message); }
  }));
}

/* ---------- schools (Super Admin) ---------- */
async function renderSchools() {
  const { rows } = await api("/api/schools");
  schools = rows;
  $("#appContent").innerHTML = `
    <div class="panel"><h3>🏫 Add a new school + give access</h3>
      <p class="muted">Create the school and its School Admin login in one step. That admin will see only their own school's data.</p>
      <form id="schoolForm" class="school-form">
        <label>School name *<input name="name" required placeholder="e.g. Green Valley School"></label>
        <label>City<input name="city" placeholder="e.g. Lahore"></label>
        <label>Plan<select name="plan"><option>Standard</option><option>Professional</option><option>Enterprise</option></select></label>
        <label>School admin name *<input name="admin_name" required placeholder="Principal / owner name"></label>
        <label>School admin email *<input name="admin_email" type="email" required placeholder="admin@school.edu.pk"></label>
        <label>School admin password *<input name="admin_password" type="password" required minlength="8" placeholder="8+ characters"></label>
        <div class="form-actions"><button class="btn btn-primary" type="submit">＋ Create school & access</button></div>
      </form>
      <p class="form-error" id="schoolError" hidden></p>
    </div>
    <div class="panel"><h3>All schools (${rows.length})</h3>
      <div class="table-wrap"><table>
        <tr><th>School</th><th>City</th><th>Plan</th><th>Students Registered</th><th>Status</th><th></th></tr>
        ${rows.map(sc => `<tr>
          <td><b>${esc(sc.name)}</b><br><small class="muted">${esc(sc.code || "")}</small></td>
          <td>${esc(sc.city || "—")}</td><td>${esc(sc.plan || "Standard")}</td>
          <td><b>${sc.students}</b></td>
          <td><span class="badge">${esc(sc.status)}</span></td>
          <td class="row-actions">
            ${sc.status === "Active"
              ? `<button data-suspend="${sc.id}">⛔ Stop services</button>`
              : `<button data-activate="${sc.id}">▶ Start services</button>`}
            <button class="danger" data-delete-school="${sc.id}" data-name="${esc(sc.name)}">Delete</button>
          </td></tr>`).join("")}
      </table></div>
      <p class="muted">Stop services = all of the school's users are blocked from logging in immediately. Delete removes the school and all its data permanently.</p>
    </div>`;
  $("#schoolForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const r = await api("/api/schools", { method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
      toast(`School created ✓ (${r.code})`);
      await setupSchoolPicker(); renderSchools();
    } catch (err) { const el = $("#schoolError"); el.textContent = err.message; el.hidden = false; }
  });
  const setStatus = async (id, status) => {
    try {
      await api(`/api/schools/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
      toast(status === "Suspended" ? "School services stopped ⛔" : "School services started ✓");
      renderSchools();
    } catch (err) { toast("Error: " + err.message); }
  };
  document.querySelectorAll("[data-suspend]").forEach(b =>
    b.addEventListener("click", () => {
      if (confirm("Stop all services for this school? None of its users will be able to log in."))
        setStatus(b.dataset.suspend, "Suspended");
    }));
  document.querySelectorAll("[data-activate]").forEach(b =>
    b.addEventListener("click", () => setStatus(b.dataset.activate, "Active")));
  document.querySelectorAll("[data-delete-school]").forEach(b =>
    b.addEventListener("click", async () => {
      if (!confirm(`"${b.dataset.name}" and ALL its data permanently? This cannot be undone.`)) return;
      b.disabled = true; b.textContent = "Deleting…";
      try {
        await api(`/api/schools/${b.dataset.deleteSchool}`, { method: "DELETE" });
        toast("School deleted ✓");
        renderSchools();
      } catch (err) {
        b.disabled = false; b.textContent = "Delete";
        toast("Delete fail: " + err.message);
      }
    }));
}
async function renderDemoRequests() {
  const { rows } = await api("/api/demo-requests");
  $("#appContent").innerHTML = `<div class="panel"><h3>Demo requests from the website</h3>
    ${rows.length ? `<div class="table-wrap"><table>
      <tr><th>When</th><th>Name</th><th>School</th><th>WhatsApp</th><th>Students</th><th>Message</th></tr>
      ${rows.map(r => `<tr><td>${esc(String(r.created_at).slice(0, 10))}</td><td>${esc(r.name)}</td>
        <td>${esc(r.school)}</td><td>${esc(r.phone)}</td><td>${esc(r.size || "—")}</td><td>${esc(r.message || "—")}</td></tr>`).join("")}
      </table></div>` : `<p class="empty">No demo requests yet. They appear here when someone fills the website form.</p>`}
  </div>`;
}
function renderSettings() {
  $("#appContent").innerHTML = `
    <div class="panel"><h3>My account</h3>
      <p><b>${esc(user.name)}</b> · ${esc(user.email)} · <span class="badge">${esc(user.role)}</span></p></div>
    <div class="panel"><h3>Change password</h3>
      <form id="pwForm" style="display:grid;gap:.9rem;max-width:420px">
        <label>Current password <input name="current_password" type="password" required
          style="display:block;width:100%;padding:.7rem 1rem;border:1px solid var(--border);border-radius:11px;background:var(--bg);color:var(--text)"></label>
        <label>New password (8+ characters) <input name="new_password" type="password" required minlength="8"
          style="display:block;width:100%;padding:.7rem 1rem;border:1px solid var(--border);border-radius:11px;background:var(--bg);color:var(--text)"></label>
        <p class="form-error" id="pwError" hidden></p>
        <button class="btn btn-primary" type="submit">Change password</button>
      </form></div>`;
  $("#pwForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/auth/change-password", { method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
      toast("Password changed ✓ Please log in again.");
      setTimeout(() => location.reload(), 800); e.target.reset();
    } catch (err) { const el = $("#pwError"); el.textContent = err.message; el.hidden = false; }
  });
}

/* ---------- boot ---------- */
(async () => {
  try {
    const { user: u } = await api("/api/auth/me");
    user = u; await enterApp();
  } catch (_) {
    $("#loginView").hidden = false;
  }
})();
