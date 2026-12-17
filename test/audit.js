"use strict";
/** Full system audit: every module, role, workflow, school lifecycle. */
const { spawn } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");
const { RESOURCES } = require("../src/schema");
const PORT = 8801, BASE = `http://127.0.0.1:${PORT}`;
const dbFile = path.join(os.tmpdir(), `ilmora-audit-${Date.now()}.db`);
let failures = 0, total = 0;
function check(name, ok, extra = "") {
  total++;
  if (!ok) { failures++; console.log(`✗ FAIL ${name}${extra ? " — " + extra : ""}`); }
  return ok;
}
function client() {
  let cookie = "";
  return async (method, p, body, headers = {}) => {
    const res = await fetch(BASE + p, { method,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}
const payload = r => Object.fromEntries(r.fields.map(fl => [fl.name,
  fl.type === "number" ? 100 : fl.type === "date" ? "2026-12-16" :
  fl.type === "select" ? fl.options[0] : fl.type === "email" ? "x@test.pk" :
  fl.type === "tel" ? "03001234567" : `Audit ${fl.name}`]));

async function main() {
  const server = spawn("node", ["server.js"], { cwd: path.join(__dirname, ".."),
    env: { ...process.env, PORT: String(PORT), DATABASE_PATH: dbFile, DATABASE_URL: process.env.AUDIT_DATABASE_URL || "" }, stdio: "pipe" });
  let serverLog = ""; server.stderr.on("data", d => serverLog += d);
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(BASE + "/api/health")).ok) break; } catch (_) {}
      await new Promise(r => setTimeout(r, 200));
    }
    const anon = client(), sup = client(), adm = client(), tea = client(),
          par = client(), stu = client(), city = client();
    let r;
    // Auth & roles
    check("anon blocked", (await anon("GET", "/api/students")).status === 401);
    check("wrong password", (await anon("POST", "/api/auth/login", { email: "admin@ilmora.school", password: "nope" })).status === 401);
    for (const [c, email, pw, role] of [
      [sup, "superadmin@ilmora.school", "super123", "super_admin"],
      [adm, "admin@ilmora.school", "admin123", "admin"],
      [tea, "teacher@ilmora.school", "teacher123", "teacher"],
      [par, "parent@ilmora.school", "parent123", "parent"],
      [stu, "student@ilmora.school", "student123", "student"],
      [city, "admin@citygrammar.school", "city12345", "admin"]]) {
      r = await c("POST", "/api/auth/login", { email, password: pw });
      check(`login ${role} ${email}`, r.status === 200 && r.data.user.role === role, JSON.stringify(r.data));
      r = await c("GET", "/api/auth/me");
      check(`me ${email}`, r.status === 200);
    }
    // Super Admin restrictions: every module denied
    for (const res of RESOURCES) {
      check(`super denied GET ${res.id}`, (await sup("GET", `/api/${res.id}`)).status === 403);
      check(`super denied POST ${res.id}`, (await sup("POST", `/api/${res.id}`, payload(res))).status === 403);
    }
    check("super denied reports", (await sup("GET", "/api/reports")).status === 403);
    check("super denied users", (await sup("GET", "/api/users")).status === 403);
    r = await sup("GET", "/api/dashboard");
    check("super dashboard counts only", r.data.scope === "super-admin" && !("fees" in r.data)
      && r.data.schools.every(s => "students" in s && !("users" in s)));
    // School admin: full CRUD on EVERY module
    const created = {};
    for (const res of RESOURCES) {
      r = await adm("POST", `/api/${res.id}`, payload(res));
      check(`admin create ${res.id}`, r.status === 201, JSON.stringify(r.data));
      created[res.id] = r.data.id;
      r = await adm("GET", `/api/${res.id}/${created[res.id]}`);
      check(`admin read ${res.id}`, r.status === 200 && r.data.row.id === created[res.id]);
      r = await adm("GET", `/api/${res.id}?search=Audit`);
      check(`admin search ${res.id}`, r.status === 200 && r.data.rows.length >= 1);
      const upd = payload(res);
      const firstText = res.fields.find(f => f.type === "text" || f.type === "textarea");
      if (firstText) upd[firstText.name] = "Audit Updated";
      r = await adm("PUT", `/api/${res.id}/${created[res.id]}`, upd);
      check(`admin update ${res.id}`, r.status === 200, JSON.stringify(r.data));
      // cross-school isolation on this record
      check(`city cannot read demo ${res.id}`, (await city("GET", `/api/${res.id}/${created[res.id]}`)).status === 404);
      check(`city cannot delete demo ${res.id}`, (await city("DELETE", `/api/${res.id}/${created[res.id]}`)).status === 404);
      // validation: missing required
      const reqField = res.fields.find(f => f.required);
      if (reqField) {
        const bad = payload(res); delete bad[reqField.name];
        check(`validation ${res.id}`, (await adm("POST", `/api/${res.id}`, bad)).status === 400);
      }
    }
    // Teacher / parent / student permissions
    check("teacher writes attendance own class", (await tea("POST", "/api/attendance",
      { student_name: "Ali Raza", class_name: "Class 8-B", date: "2026-12-15", status: "Present" })).status === 201);
    check("teacher cannot write other class", (await tea("POST", "/api/attendance",
      { student_name: "Hassan Tariq", class_name: "Class 5-A", date: "2026-12-15", status: "Present" })).status === 403);
    check("teacher cannot write fees", (await tea("POST", "/api/fees", payload(RESOURCES.find(x => x.id === "fees")))).status === 403);
    check("teacher cannot write students", (await tea("POST", "/api/students", payload(RESOURCES.find(x => x.id === "students")))).status === 403);
    check("parent cannot read payroll", (await par("GET", "/api/payroll")).status === 403);
    check("student own fee payments only", (await stu("GET", "/api/fee_payments")).status === 200);
    check("parent read-only no add anywhere", (await par("POST", "/api/suggestions", payload(RESOURCES.find(x => x.id === "suggestions")))).status === 403);
    check("student read-only no add anywhere", (await stu("POST", "/api/suggestions", payload(RESOURCES.find(x => x.id === "suggestions")))).status === 403);
    check("teacher no documents", (await tea("GET", "/api/documents")).status === 403);
    check("student no suggestions screen", (await stu("GET", "/api/suggestions")).status === 403);
    check("parent cannot write fees", (await par("POST", "/api/fees", payload(RESOURCES.find(x => x.id === "fees")))).status === 403);
    // Dashboard/reports/users/demo for school admin
    r = await adm("GET", "/api/dashboard");
    check("admin dashboard", r.status === 200 && typeof r.data.students === "number" && r.data.fees);
    check("admin reports", (await adm("GET", "/api/reports")).status === 200);
    r = await tea("GET", "/api/reports");
    check("teacher reports no finance", r.status === 200 && !r.data.feeByStatus.length && !r.data.incomeExpense.length);
    check("parent no reports", (await par("GET", "/api/reports")).status === 403);
    r = await adm("GET", "/api/users");
    check("admin users own school only", r.status === 200 && r.data.rows.every(u => u.school_id === r.data.rows[0].school_id));
    r = await adm("POST", "/api/users", { name: "Audit Teacher", email: "audit-teacher@test.pk", password: "audit12345", role: "teacher", assigned_classes: "Class 8-B" });
    check("admin creates user", r.status === 201, JSON.stringify(r.data));
    const auditUserId = r.data.id;
    check("admin cannot create super_admin", (await adm("POST", "/api/users",
      { name: "X", email: "x2@test.pk", password: "audit12345", role: "super_admin" })).status === 400);
    check("admin deletes user", (await adm("DELETE", `/api/users/${auditUserId}`)).status === 200);
    check("teacher cannot manage users", (await tea("GET", "/api/users")).status === 403);
    check("admin cannot see demo requests", (await adm("GET", "/api/demo-requests")).status === 403);
    r = await anon("POST", "/api/demo-requests", { name: "Audit", school: "Audit School", phone: "03001234567" });
    check("public demo request", r.status === 201);
    check("super sees demo requests", (await sup("GET", "/api/demo-requests")).status === 200);
    check("bad demo request rejected", (await anon("POST", "/api/demo-requests", { name: "A" })).status === 400);
    // Change password flow
    const pwClient = client();
    await pwClient("POST", "/api/auth/login", { email: "teacher@ilmora.school", password: "teacher123" });
    check("change pw wrong current", (await pwClient("POST", "/api/auth/change-password",
      { current_password: "nope", new_password: "newpass123" })).status === 400);
    check("change pw ok", (await pwClient("POST", "/api/auth/change-password",
      { current_password: "teacher123", new_password: "newpass123" })).status === 200);
    check("login new pw", (await client()("POST", "/api/auth/login",
      { email: "teacher@ilmora.school", password: "newpass123" })).status === 200);
    check("old session revoked after pw change", (await tea("GET", "/api/auth/me")).status === 401);
    await tea("POST", "/api/auth/login", { email: "teacher@ilmora.school", password: "newpass123" });
    // ---- Role matrix: finance only admin; student own records only ----
    const FINANCE = ["fees", "fee_payments", "scholarships", "accounts", "payroll"];
    for (const f of FINANCE) {
      check(`teacher no finance ${f}`, (await tea("GET", `/api/${f}`)).status === 403);
      check(`admin finance ${f}`, (await adm("GET", `/api/${f}`)).status === 200);
    }
    for (const f of ["scholarships", "accounts", "payroll"]) {
      check(`student no finance ${f}`, (await stu("GET", `/api/${f}`)).status === 403);
      check(`parent no finance ${f}`, (await par("GET", `/api/${f}`)).status === 403);
    }
    r = await stu("GET", "/api/fees");
    check("student own fee challans only", r.status === 200 &&
      r.data.rows.every(x => x.student_name === "Ali Raza"), JSON.stringify(r.data.rows.map(x=>x.student_name)));
    r = await par("GET", "/api/fees");
    check("parent own child fee challans only", r.status === 200 &&
      r.data.rows.every(x => x.student_name === "Ali Raza"));
    check("student cannot create challan", (await stu("POST", "/api/fees",
      { student_name: "Ali Raza", challan_no: "X1", month: "2026-12", amount: 1 })).status === 403);
    for (const m of ["admissions", "guardians", "teachers", "staff", "transport", "hostel", "assets", "messages", "campuses", "policies", "setup_tasks"]) {
      check(`student denied ${m}`, (await stu("GET", `/api/${m}`)).status === 403);
    }
    r = await stu("GET", "/api/modules");
    check("student menu only allowed", r.data.resources.every(x => !["scholarships","accounts","payroll"].includes(x.id)));
    r = await tea("GET", "/api/modules");
    check("teacher menu no finance", r.data.resources.every(x => !FINANCE.includes(x.id)));
    // own-record isolation: Ali Raza attendance/results only
    r = await stu("GET", "/api/attendance");
    check("student sees only own attendance", r.status === 200 && r.data.rows.every(a => a.student_name === "Ali Raza"), JSON.stringify(r.data.rows.map(a=>a.student_name)));
    r = await stu("GET", "/api/results");
    check("student sees only own results", r.status === 200 && r.data.rows.every(a => a.student_name === "Ali Raza"));
    r = await par("GET", "/api/attendance");
    check("parent sees only child attendance", r.status === 200 && r.data.rows.every(a => a.student_name === "Ali Raza"));
    // admin creates teacher + student accounts; student linked
    r = await adm("POST", "/api/users", { name: "Fatima Noor", email: "fatima@test.pk", password: "fatima123", role: "student", linked_student: "Fatima Noor" });
    check("admin creates student account", r.status === 201, JSON.stringify(r.data));
    const fatima = client();
    check("new student login", (await fatima("POST", "/api/auth/login", { email: "fatima@test.pk", password: "fatima123" })).status === 200);
    r = await fatima("GET", "/api/attendance");
    check("fatima own attendance only", r.data.rows.length >= 1 && r.data.rows.every(a => a.student_name === "Fatima Noor"));
    r = await fatima("GET", "/api/fees");
    check("fatima own fees only", r.status === 200 && r.data.rows.every(x => x.student_name === "Fatima Noor"));
    // bulk attendance sheet by teacher
    r = await tea("POST", "/api/attendance/bulk", { date: "2026-12-16", class_name: "Class 8-B",
      records: [{ student_name: "Ali Raza", status: "Present" }, { student_name: "Fatima Noor", status: "Absent" }] });
    check("teacher bulk attendance sheet", r.status === 200 && r.data.saved === 2, JSON.stringify(r.data));
    r = await tea("POST", "/api/attendance/bulk", { date: "2026-12-16", class_name: "Class 8-B",
      records: [{ student_name: "Ali Raza", status: "Late" }] });
    check("bulk sheet re-mark replaces", r.status === 200 && r.data.saved === 1);
    r = await stu("GET", "/api/attendance");
    const aliToday = r.data.rows.filter(a => String(a.date).slice(0,10) === "2026-12-16");
    check("student sees updated own status once", aliToday.length === 1 && aliToday[0].status === "Late", JSON.stringify(aliToday));
    check("student cannot bulk attendance", (await stu("POST", "/api/attendance/bulk",
      { date: "2026-12-16", class_name: "Class 8-B", records: [{ student_name: "Ali Raza", status: "Present" }] })).status === 403);
    r = await tea("GET", "/api/dashboard");
    check("teacher dashboard no fees", !("fees" in r.data));
    r = await stu("GET", "/api/dashboard");
    check("student dashboard no fees", !("fees" in r.data));
    // ---- Class isolation: student/teacher see only their class ----
    await adm("POST", "/api/homework", { class_name: "Class 10-A", subject: "Math", title: "MARK10A homework", due_date: "2026-12-20" });
    await adm("POST", "/api/homework", { class_name: "Class 8-B", subject: "Math", title: "MARK8B homework", due_date: "2026-12-20" });
    await adm("POST", "/api/notices", { title: "Teachers only notice", message: "secret", audience: "Teachers" });
    await adm("POST", "/api/events", { event_name: "MARKFEE event", budget: 99999, registration_fee: 500 });
    r = await stu("GET", "/api/students");
    check("student classmates own class only", r.status === 200 &&
      r.data.rows.some(x => x.full_name === "Fatima Noor") &&
      !r.data.rows.some(x => x.full_name === "Hassan Tariq"), JSON.stringify(r.data.rows.map(x=>x.full_name)));
    check("classmates no private columns", r.data.rows.every(x => !("guardian_phone" in x) && !("address" in x) && !("date_of_birth" in x)));
    r = await stu("GET", "/api/homework");
    check("student homework own class only", r.data.rows.some(x => x.title.includes("MARK8B")) &&
      !r.data.rows.some(x => x.title.includes("MARK10A")));
    r = await stu("GET", "/api/notices");
    check("student cannot see teachers notice", !r.data.rows.some(x => x.title === "Teachers only notice"));
    r = await stu("GET", "/api/events");
    check("student events no budget", r.data.rows.every(x => !("budget" in x)));
    // teacher assigned only 8-B
    r = await adm("POST", "/api/users", { name: "Teacher 8B", email: "t8@test.pk", password: "t8pass123", role: "teacher", assigned_classes: "Class 8-B" });
    const t8 = client();
    await t8("POST", "/api/auth/login", { email: "t8@test.pk", password: "t8pass123" });
    r = await t8("GET", "/api/students");
    check("t8 students own class only", r.data.rows.length >= 2 &&
      !r.data.rows.some(x => x.full_name === "Hassan Tariq"), JSON.stringify(r.data.rows.map(x=>x.full_name)));
    r = await t8("GET", "/api/homework");
    check("t8 homework own class only", !r.data.rows.some(x => x.title.includes("MARK10A")));
    check("t8 cannot create other-class homework", (await t8("POST", "/api/homework",
      { class_name: "Class 10-A", subject: "X", title: "forge", due_date: "2026-12-20" })).status === 403);
    check("t8 bulk other class rejected", (await t8("POST", "/api/attendance/bulk",
      { date: "2026-12-16", class_name: "Class 10-A", records: [{ student_name: "Hassan Tariq", status: "Present" }] })).status === 403);
    r = await t8("POST", "/api/attendance/bulk", { date: "2026-12-17", class_name: "Class 8-B",
      records: [{ student_name: "Ali Raza", status: "Present" }, { student_name: "Hassan Tariq", status: "Present" }] });
    check("t8 bulk foreign student skipped", r.status === 200 && r.data.saved === 1, JSON.stringify(r.data));
    check("teacher without class rejected", (await adm("POST", "/api/users",
      { name: "No Class Teacher", email: "noclass@test.pk", password: "noclass123", role: "teacher" })).status === 400);
    r = await adm("GET", "/api/teachers?limit=1000");
    check("teacher account auto-creates teacher record", r.data.rows.some(t => t.email === "t8@test.pk" && /8-B/.test(t.classes || "")), JSON.stringify(r.data.rows.map(t=>t.email)));
    r = await adm("GET", "/api/classes?limit=1000");
    check("teacher class auto-creates class record", r.data.rows.some(c => /8/.test(c.class_name) && c.section === "B"));
    r = await adm("GET", "/api/users");
    const t8u = r.data.rows.find(u => u.email === "t8@test.pk");
    await adm("PUT", `/api/users/${t8u.id}`, { assigned_classes: "Class 9-A" });
    r = await adm("GET", "/api/users");
    check("admin can assign class to existing teacher", r.data.rows.find(u => u.email === "t8@test.pk").assigned_classes === "Class 9-A");
    await adm("PUT", `/api/users/${t8u.id}`, { assigned_classes: "Class 8-B" });
    check("school without admin rejected", (await sup("POST", "/api/schools",
      { name: "No Admin School", city: "Sialkot" })).status === 400);
    // admin resets teacher password
    r = await adm("GET", "/api/users");
    const t8row = r.data.rows.find(u => u.email === "t8@test.pk");
    check("admin resets teacher password", (await adm("POST", `/api/users/${t8row.id}/reset-password`,
      { password: "newt8pass1" })).status === 200);
    check("old teacher pw dead", (await client()("POST", "/api/auth/login",
      { email: "t8@test.pk", password: "t8pass123" })).status === 401);
    check("new teacher pw works", (await client()("POST", "/api/auth/login",
      { email: "t8@test.pk", password: "newt8pass1" })).status === 200);
    check("reset revokes sessions", (await t8("GET", "/api/auth/me")).status === 401);
    check("student account without class rejected", (await adm("POST", "/api/users",
      { name: "Ghost", email: "ghost@test.pk", password: "ghost12345", role: "student", linked_student: "Nobody Here" })).status === 400);
    r = await adm("POST", "/api/users", { name: "New Kid", email: "newkid@test.pk", password: "newkid123",
      role: "student", class_name: "Class 8", section: "B" });
    check("student account auto-creates record", r.status === 201, JSON.stringify(r.data));
    r = await adm("GET", "/api/students?search=New%20Kid");
    check("auto-created student in Students list", r.data.rows.some(x => x.full_name === "New Kid" && x.section === "B"));
    check("student save needs section", (await adm("POST", "/api/students",
      { full_name: "No Section", class_name: "Class 8" })).status === 400);
    // ---- School lifecycle: create -> fill every module -> stop -> start -> DELETE ----
    r = await sup("POST", "/api/schools", { name: "Audit Delete School", city: "Lahore",
      admin_name: "AD Admin", admin_email: "admin@auditdelete.school", admin_password: "audit12345" });
    check("super creates school+admin", r.status === 201, JSON.stringify(r.data));
    const sid = r.data.id;
    const ad = client();
    check("new school admin login", (await ad("POST", "/api/auth/login",
      { email: "admin@auditdelete.school", password: "audit12345" })).status === 200);
    for (const res of RESOURCES) {
      const rr = await ad("POST", `/api/${res.id}`, payload(res));
      check(`fill ${res.id} in new school`, rr.status === 201, JSON.stringify(rr.data));
    }
    r = await sup("GET", "/api/schools");
    const row = r.data.rows.find(s => s.id === sid);
    check("super sees student count=1", row && Number(row.students) === 1, JSON.stringify(row));
    // duplicate create must not leave orphan
    r = await sup("POST", "/api/schools", { name: "Audit Delete School", city: "Lahore",
      admin_email: "admin@auditdelete.school", admin_password: "audit12345" });
    check("duplicate school rejected", r.status === 400, JSON.stringify(r.data));
    r = await sup("GET", "/api/schools");
    check("no orphan duplicate school", r.data.rows.filter(s => s.name === "Audit Delete School").length === 1);
    // short admin password must not leave orphan school
    r = await sup("POST", "/api/schools", { name: "Orphan Test School",
      admin_email: "admin@orphan.school", admin_password: "short" });
    check("short admin pw rejected", r.status === 400);
    r = await sup("GET", "/api/schools");
    check("no orphan school from bad pw", !r.data.rows.some(s => s.name === "Orphan Test School"));
    // update school
    check("super updates school", (await sup("PUT", `/api/schools/${sid}`, { city: "Karachi" })).status === 200);
    // stop services: existing session + new login both blocked
    check("super stops services", (await sup("PUT", `/api/schools/${sid}`, { status: "Suspended" })).status === 200);
    check("stopped school session blocked", (await ad("GET", "/api/auth/me")).status === 401);
    check("stopped school login blocked", (await client()("POST", "/api/auth/login",
      { email: "admin@auditdelete.school", password: "audit12345" })).status === 403);
    check("super starts services", (await sup("PUT", `/api/schools/${sid}`, { status: "Active" })).status === 200);
    check("restarted school login ok", (await ad("POST", "/api/auth/login",
      { email: "admin@auditdelete.school", password: "audit12345" })).status === 200);
    // DELETE the filled school (the reported bug)
    r = await sup("DELETE", `/api/schools/${sid}`);
    check("super DELETES filled school", r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
    r = await sup("GET", "/api/schools");
    check("deleted school gone from list", !r.data.rows.some(s => s.id === sid));
    check("deleted school admin cannot login", (await client()("POST", "/api/auth/login",
      { email: "admin@auditdelete.school", password: "audit12345" })).status === 401);
    check("delete nonexistent school 404", (await sup("DELETE", "/api/schools/999999")).status === 404);
    check("school admin cannot delete schools", (await adm("DELETE", "/api/schools/1")).status === 403);
    // cleanup demo module records (delete path per module)
    for (const res of RESOURCES) {
      check(`admin delete ${res.id}`, (await adm("DELETE", `/api/${res.id}/${created[res.id]}`)).status === 200);
    }
    // static / frontend contract
    for (const p of ["/", "/app", "/assets/css/styles.css", "/assets/css/app.css",
                     "/assets/js/app.js", "/assets/js/app-admin.js"]) {
      const res2 = await fetch(BASE + p);
      check(`static ${p}`, res2.status === 200);
    }
    for (const p of ["/server.js", "/src/db.js", "/package.json", "/data/ilmora.db"]) {
      const res2 = await fetch(BASE + p);
      check(`blocked ${p}`, res2.status === 404 || res2.status === 403);
    }
    check("unknown api 404", (await adm("GET", "/api/nope")).status === 404);
    // Frontend contract: every page renderer + critical handlers must exist
    const adminJs = fs.readFileSync(path.join(__dirname, "..", "assets/js/app-admin.js"), "utf8");
    for (const fn of ["renderDashboard", "renderResource", "renderReports", "renderUsers",
                      "renderSchools", "renderDemoRequests", "renderSettings", "buildNav", "show"]) {
      check(`frontend has ${fn}`, adminJs.includes(`function ${fn}`));
    }
    for (const sel of ["[data-delete-school]", "[data-suspend]", "[data-activate]",
                       "[data-del-user]", "[data-del]", "[data-edit]",
                       "[data-stop-school]", "[data-start-school]"]) {
      check(`frontend handler ${sel}`, adminJs.includes(`querySelectorAll("${sel}")`));
    }
    const homeJs = fs.readFileSync(path.join(__dirname, "..", "assets/js/app.js"), "utf8");
    check("frontend same-page login", homeJs.includes("homeLoginForm") || homeJs.includes("loginModal"));
    console.log(`\nAUDIT: ${total - failures}/${total} passed, ${failures} failed`);
    if (serverLog) console.log("server stderr:", serverLog.slice(0, 2000));
    process.exitCode = failures ? 1 : 0;
  } finally {
    server.kill();
    try { fs.unlinkSync(dbFile); } catch (_) {}
  }
}
main().catch(e => { console.error(e); process.exit(1); });
