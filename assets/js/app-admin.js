"use strict";
/* Ilmora admin app — talks to the REST API in server.js */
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
  const picker = $("#schoolPicker");
  if (user.role !== "super_admin") { picker.hidden = true; return; }
  const { rows } = await api("/api/schools");
  schools = rows;
  picker.innerHTML = `<option value="">🌐 All schools (overview)</option>` +
    rows.map(sc => `<option value="${sc.id}" ${String(sc.id) === selectedSchoolId ? "selected" : ""}>
      🏫 ${esc(sc.name)}${sc.status === "Suspended" ? " (suspended)" : ""}</option>`).join("");
  picker.hidden = false;
  picker.onchange = () => {
    selectedSchoolId = picker.value;
    try { localStorage.setItem("ilmora-school-id", selectedSchoolId); } catch (_) {}
    toast(selectedSchoolId
      ? `Now managing: ${schools.find(x => String(x.id) === selectedSchoolId)?.name || "school"}`
      : "All schools overview");
    show(current);
  };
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
  if (["super_admin", "admin", "teacher"].includes(user.role))
    html += `<button class="side-link" data-page="reports">📊 Reports</button>`;
  if (user.role === "super_admin" || user.role === "admin")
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

/* ---------- dashboard ---------- */
async function renderDashboard() {
  const d = await api("/api/dashboard");
  const att = d.attendanceToday;
  $("#appContent").innerHTML = `
    <div class="stat-grid">
      <div class="stat-card"><span>Students</span><strong>${d.students}</strong><small>across ${d.campuses} campus(es)</small></div>
      <div class="stat-card"><span>Teachers</span><strong>${d.teachers}</strong><small>active records</small></div>
      <div class="stat-card"><span>Attendance today</span><strong>${att.percent === null ? "—" : att.percent + "%"}</strong><small>${att.present} present of ${att.marked} marked</small></div>
      <div class="stat-card"><span>Fees collected</span><strong>${money(d.fees.collected)}</strong><small>of ${money(d.fees.billed)} billed · ${d.fees.unpaid} unpaid challan(s)</small></div>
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
    ${d.schools ? `<div class="panel"><h3>🏫 All schools — Super Admin overview</h3>
      <div class="table-wrap"><table><tr><th>School</th><th>City</th><th>Students</th><th>Teachers</th><th>Users</th><th>Fees billed</th><th>Status</th><th></th></tr>
      ${d.schools.map(sc => `<tr><td><b>${esc(sc.name)}</b><br><small class="muted">${esc(sc.code || "")}</small></td>
        <td>${esc(sc.city || "—")}</td><td>${sc.students}</td><td>${sc.teachers}</td><td>${sc.users}</td>
        <td>${money(sc.fees_billed)}</td><td><span class="badge">${esc(sc.status)}</span></td>
        <td class="row-actions"><button data-enter-school="${sc.id}">Manage →</button></td></tr>`).join("")}
      </table></div>
      <p class="muted">Pick a school from the top bar (or Manage →) to work inside that school only. Each school's data stays separate.</p></div>` : ""}
    ${d.recentActivity.length ? `<div class="panel"><h3>Recent activity</h3>
      <div class="table-wrap"><table><tr><th>When</th><th>User</th><th>Action</th><th>Module</th></tr>
      ${d.recentActivity.map(a => `<tr><td>${esc(String(a.created_at).slice(0, 16).replace("T", " "))}</td>
        <td>${esc(a.user_email)}</td><td><span class="badge">${esc(a.action)}</span></td><td>${esc(a.resource)}</td></tr>`).join("")}
      </table></div></div>` : ""}`;
  document.querySelectorAll("[data-enter-school]").forEach(b => b.addEventListener("click", () => {
    selectedSchoolId = b.dataset.enterSchool;
    try { localStorage.setItem("ilmora-school-id", selectedSchoolId); } catch (_) {}
    setupSchoolPicker().then(() => show("dashboard"));
  }));
}

/* ---------- generic module screen ---------- */
const WRITE = { super_admin: "*", admin: "*", teacher: ["attendance","homework","results","exams","timetable","notices","suggestions"],
  parent: ["suggestions"], student: ["suggestions"] };
const canWrite = id => WRITE[user.role] === "*" || (WRITE[user.role] || []).includes(id);

async function renderResource(resource, search = "") {
  const writable = canWrite(resource.id);
  $("#appContent").innerHTML = `
    <div class="panel">
      <div class="toolbar">
        <label class="search-box">🔍 <input id="resSearch" type="search" placeholder="Search ${esc(resource.name.toLowerCase())}…" value="${esc(search)}"></label>
        ${writable ? `<button class="btn btn-primary" id="addBtn">＋ Add record</button>` : `<span class="badge">View only for your role</span>`}
        <button class="btn btn-outline" id="csvBtn">⬇ Export CSV</button>
      </div>
      <div id="resTable"><p class="empty">Loading…</p></div>
    </div>`;
  let timer;
  $("#resSearch").addEventListener("input", e => {
    clearTimeout(timer);
    timer = setTimeout(() => renderResource(resource, e.target.value), 350);
  });
  if (writable) $("#addBtn").addEventListener("click", () => openForm(resource, null));
  $("#csvBtn").addEventListener("click", () => exportCsv(resource));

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
        await api(`/api/${resource.id}/${b.dataset.del}`, { method: "DELETE" });
        toast("Record deleted"); renderResource(resource, search);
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

/* ---------- reports / users / demo requests / settings ---------- */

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
        <label>School admin name<input name="admin_name" placeholder="Principal / owner name"></label>
        <label>School admin email<input name="admin_email" type="email" placeholder="admin@school.edu.pk"></label>
        <label>School admin password<input name="admin_password" type="text" minlength="8" placeholder="8+ characters"></label>
        <div class="form-actions"><button class="btn btn-primary" type="submit">＋ Create school & access</button></div>
      </form>
      <p class="form-error" id="schoolError" hidden></p>
    </div>
    <div class="panel"><h3>All schools (${rows.length})</h3>
      <div class="table-wrap"><table>
        <tr><th>School</th><th>City</th><th>Plan</th><th>Students</th><th>Users</th><th>Status</th><th></th></tr>
        ${rows.map(sc => `<tr>
          <td><b>${esc(sc.name)}</b><br><small class="muted">${esc(sc.code || "")}</small></td>
          <td>${esc(sc.city || "—")}</td><td>${esc(sc.plan || "Standard")}</td>
          <td>${sc.students}</td><td>${sc.users}</td>
          <td><span class="badge">${esc(sc.status)}</span></td>
          <td class="row-actions">
            <button data-manage="${sc.id}">Manage →</button>
            ${sc.status === "Active"
              ? `<button data-suspend="${sc.id}">Suspend</button>`
              : `<button data-activate="${sc.id}">Activate</button>`}
            <button class="danger" data-delete-school="${sc.id}" data-name="${esc(sc.name)}">Delete</button>
          </td></tr>`).join("")}
      </table></div>
      <p class="muted">Suspending a school blocks all its users from logging in. Deleting removes the school and all its data permanently.</p>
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
  document.querySelectorAll("[data-manage]").forEach(b => b.addEventListener("click", () => {
    selectedSchoolId = b.dataset.manage;
    try { localStorage.setItem("ilmora-school-id", selectedSchoolId); } catch (_) {}
    setupSchoolPicker().then(() => show("dashboard"));
  }));
  const setStatus = async (id, status) => {
    await api(`/api/schools/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
    toast(status === "Suspended" ? "School suspended — its users cannot log in" : "School activated ✓");
    await setupSchoolPicker(); renderSchools();
  };
  document.querySelectorAll("[data-suspend]").forEach(b =>
    b.addEventListener("click", () => setStatus(b.dataset.suspend, "Suspended")));
  document.querySelectorAll("[data-activate]").forEach(b =>
    b.addEventListener("click", () => setStatus(b.dataset.activate, "Active")));
  document.querySelectorAll("[data-delete-school]").forEach(b => b.addEventListener("click", async () => {
    if (!confirm(`Delete "${b.dataset.name}" and ALL its data permanently?`)) return;
    await api(`/api/schools/${b.dataset.deleteSchool}`, { method: "DELETE" });
    if (selectedSchoolId === b.dataset.deleteSchool) selectedSchoolId = "";
    toast("School deleted"); await setupSchoolPicker(); renderSchools();
  }));
}

async function renderReports() {
  const r = await api("/api/reports");
  const table = (title, heads, rows) => `<div class="panel"><h3>${title}</h3>
    ${rows.length ? `<div class="table-wrap"><table><tr>${heads.map(h => `<th>${h}</th>`).join("")}</tr>${rows.join("")}</table></div>`
      : `<p class="empty">No data yet.</p>`}</div>`;
  $("#appContent").innerHTML = `<div class="report-grid">
    ${table("Students by class", ["Class", "Students"],
      r.byClass.map(x => `<tr><td>${esc(x.class_name)}</td><td>${x.students}</td></tr>`))}
    ${table("Fees by status", ["Status", "Challans", "Amount"],
      r.feeByStatus.map(x => `<tr><td><span class="badge">${esc(x.status)}</span></td><td>${x.challans}</td><td>${money(x.amount)}</td></tr>`))}
    ${table("Attendance by status", ["Status", "Records"],
      r.attendanceByStatus.map(x => `<tr><td>${esc(x.status)}</td><td>${x.records}</td></tr>`))}
    ${table("Income vs expense", ["Type", "Amount"],
      r.incomeExpense.map(x => `<tr><td>${esc(x.type)}</td><td>${money(x.amount)}</td></tr>`))}
  </div>`;
}
async function renderUsers() {
  const { rows } = await api("/api/users");
  $("#appContent").innerHTML = `
    <div class="panel"><h3>Add a user</h3>
      <form id="userForm" class="toolbar">
        <label class="search-box"><input name="name" required placeholder="Full name"></label>
        <label class="search-box"><input name="email" type="email" required placeholder="Email"></label>
        <label class="search-box"><input name="password" type="password" required minlength="8" placeholder="Password (8+)"></label>
        <select name="role" class="btn btn-outline">
          <option value="teacher">Teacher</option><option value="parent">Parent</option>
          <option value="student">Student</option><option value="admin">School Admin</option>
          ${user.role === "super_admin" ? `<option value="super_admin">Super Admin</option>` : ""}
        </select>
        ${user.role === "super_admin" ? `<select name="school_id" class="btn btn-outline">
          <option value="">— Select school —</option>
          ${schools.map(sc => `<option value="${sc.id}" ${String(sc.id) === selectedSchoolId ? "selected" : ""}>${esc(sc.name)}</option>`).join("")}
        </select>` : ""}
        <button class="btn btn-primary" type="submit">＋ Create user</button>
      </form>
      <p class="form-error" id="userError" hidden></p>
    </div>
    <div class="panel"><h3>All users</h3><div class="table-wrap"><table>
      <tr><th>Name</th><th>Email</th><th>Role</th><th>School</th><th></th></tr>
      ${rows.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td>
        <td><span class="badge">${esc(u.role)}</span></td><td>${esc(u.school_name || "All schools")}</td>
        <td class="row-actions">${u.id !== user.id ? `<button class="danger" data-del-user="${u.id}">Delete</button>` : ""}</td></tr>`).join("")}
    </table></div></div>`;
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
    await api(`/api/users/${b.dataset.delUser}`, { method: "DELETE" });
    toast("User deleted"); renderUsers();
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
      toast("Password changed ✓"); e.target.reset();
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
