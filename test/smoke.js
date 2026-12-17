"use strict";
/** Smoke test: boots the server on a temp database and exercises the API. */
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const dbFile = path.join(os.tmpdir(), `ilmora-test-${Date.now()}.db`);
let cookie = "";
let failures = 0;

function check(name, ok, extra = "") {
  console.log(`${ok ? "✓" : "✗ FAIL"} ${name}${extra ? " — " + extra : ""}`);
  if (!ok) failures++;
}
async function call(method, p, body, extraHeaders = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function main() {
  const server = spawn("node", ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, PORT: String(PORT), DATABASE_PATH: dbFile, DATABASE_URL: "" },
    stdio: "pipe",
  });
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(BASE + "/api/health"); if (r.ok) break; } catch (_) {}
      await new Promise(r => setTimeout(r, 200));
    }
    let r = await call("GET", "/api/health");
    check("health", r.status === 200 && r.data.ok, r.data.database);

    r = await call("GET", "/api/students");
    check("unauthenticated blocked", r.status === 401);

    r = await call("POST", "/api/auth/login", { email: "admin@ilmora.school", password: "wrong" });
    check("wrong password rejected", r.status === 401);

    r = await call("POST", "/api/auth/login", { email: "admin@ilmora.school", password: "admin123" });
    check("admin login", r.status === 200 && r.data.user.role === "admin");

    r = await call("GET", "/api/modules");
    check("modules list", r.data.resources.length >= 30, `${r.data.resources.length} resources`);

    r = await call("GET", "/api/dashboard");
    check("dashboard seeded", r.data.students >= 4 && r.data.fees.billed > 0,
      `students=${r.data.students}`);

    r = await call("POST", "/api/students",
      { full_name: "Test Student", admission_no: "ADM-9999", class_name: "Class 8", section: "B", status: "Active" });
    check("create student", r.status === 201);
    const id = r.data.id;

    r = await call("POST", "/api/students", { full_name: "No Admission No" });
    check("validation rejects missing required", r.status === 400);

    r = await call("GET", "/api/students?search=Test%20Student");
    check("search finds student", r.data.rows.length === 1);

    r = await call("PUT", `/api/students/${id}`,
      { full_name: "Test Student Updated", admission_no: "ADM-9999", class_name: "Class 9", section: "A", status: "Active" });
    check("update student", r.status === 200);

    r = await call("DELETE", `/api/students/${id}`);
    check("delete student", r.status === 200);

    r = await call("POST", "/api/demo-requests",
      { name: "Ahmed", school: "City School", phone: "03001234567", size: "200 – 500" });
    check("public demo request", r.status === 201);

    r = await call("GET", "/api/reports");
    check("reports", Array.isArray(r.data.byClass) && r.data.byClass.length > 0);

    // Teacher cannot write fees, parent cannot read payroll
    cookie = "";
    r = await call("POST", "/api/auth/login", { email: "teacher@ilmora.school", password: "teacher123" });
    check("teacher login", r.status === 200);
    r = await call("POST", "/api/fees", { student_name: "X", challan_no: "C1", month: "2026-12", amount: 100 });
    check("teacher blocked from fees write", r.status === 403);
    r = await call("POST", "/api/attendance",
      { student_name: "Ali Raza", class_name: "Class 8-B", date: "2026-12-13", status: "Present" });
    check("teacher can mark attendance", r.status === 201);

    cookie = "";
    await call("POST", "/api/auth/login", { email: "parent@ilmora.school", password: "parent123" });
    r = await call("GET", "/api/payroll");
    check("parent blocked from payroll", r.status === 403);


    /* ---- Multi-school: Super Admin + tenant isolation ---- */
    cookie = "";
    r = await call("POST", "/api/auth/login", { email: "superadmin@ilmora.school", password: "super123" });
    check("super admin login", r.status === 200 && r.data.user.role === "super_admin");
    r = await call("GET", "/api/schools");
    check("super admin sees all schools", r.data.rows.length >= 2, `${r.data.rows.length} schools`);
    const demoId = r.data.rows.find(x => x.code === "DEMO").id;
    const cityId = r.data.rows.find(x => x.code === "CITY").id;

    r = await call("GET", "/api/dashboard");
    check("super admin dashboard = schools + student counts only",
      r.data.scope === "super-admin" && Array.isArray(r.data.schools) &&
      typeof r.data.totals.students === "number" && !("fees" in r.data) &&
      r.data.schools.every(sc => "students" in sc && !("fees_billed" in sc) && !("teachers" in sc)));
    r = await call("GET", "/api/students", null, { "X-School-Id": String(cityId) });
    check("super admin CANNOT see any school students", r.status === 403);
    r = await call("GET", "/api/fees");
    check("super admin CANNOT see fees", r.status === 403);
    r = await call("GET", "/api/users");
    check("super admin CANNOT see school users", r.status === 403);
    r = await call("GET", "/api/reports");
    check("super admin CANNOT see reports", r.status === 403);
    r = await call("GET", "/api/modules");
    check("super admin gets no modules", r.data.resources.length === 0);
    r = await call("POST", "/api/students",
      { full_name: "Nope", admission_no: "X-1", class_name: "Class 1" });
    check("super admin cannot add records in a school", r.status === 403);

    r = await call("POST", "/api/schools", { name: "Green Valley School", city: "Islamabad",
      admin_name: "GV Admin", admin_email: "admin@greenvalley.school", admin_password: "green12345" });
    check("super admin creates school + admin access", r.status === 201 && !!r.data.admin_user_id);
    const gvId = r.data.id;

    cookie = "";
    r = await call("POST", "/api/auth/login", { email: "admin@greenvalley.school", password: "green12345" });
    check("new school admin login", r.status === 200 && r.data.user.school_id === gvId);
    r = await call("GET", "/api/students");
    check("new school starts empty (isolation)", r.data.rows.length === 0);
    r = await call("POST", "/api/students",
      { full_name: "GV Student", admission_no: "GV-1", class_name: "Class 6", section: "A", status: "Active" });
    check("new school admin adds own student", r.status === 201);
    const gvStudentId = r.data.id;
    r = await call("GET", "/api/schools");
    check("school admin sees only own school", r.data.rows.length === 1 && r.data.rows[0].id === gvId);
    r = await call("POST", "/api/schools", { name: "Hacker School" });
    check("school admin cannot create schools", r.status === 403);

    cookie = "";
    await call("POST", "/api/auth/login", { email: "admin@ilmora.school", password: "admin123" });
    r = await call("GET", "/api/students?search=GV%20Student");
    check("demo school cannot see GV student", r.data.rows.length === 0);
    r = await call("GET", `/api/students/${gvStudentId}`);
    check("demo school cannot open GV record by id", r.status === 404);
    r = await call("DELETE", `/api/students/${gvStudentId}`);
    check("demo school cannot delete GV record", r.status === 404);

    cookie = "";
    await call("POST", "/api/auth/login", { email: "superadmin@ilmora.school", password: "super123" });
    r = await call("PUT", `/api/schools/${gvId}`, { status: "Suspended" });
    check("super admin suspends school", r.status === 200);
    cookie = "";
    r = await call("POST", "/api/auth/login", { email: "admin@greenvalley.school", password: "green12345" });
    check("suspended school user blocked", r.status === 403);
    cookie = "";
    await call("POST", "/api/auth/login", { email: "superadmin@ilmora.school", password: "super123" });
    await call("PUT", `/api/schools/${gvId}`, { status: "Active" });
    r = await call("DELETE", `/api/schools/${gvId}`);
    check("super admin deletes school + data", r.status === 200);
    cookie = "";
    r = await call("POST", "/api/auth/login", { email: "admin@greenvalley.school", password: "green12345" });
    check("deleted school admin cannot login", r.status === 401);

    const home = await fetch(BASE + "/");
    check("website serves", home.status === 200 && (await home.text()).includes("EduAstra"));
    const app = await fetch(BASE + "/app");
    check("app serves", app.status === 200);
    const blocked = await fetch(BASE + "/server.js");
    check("source files blocked", blocked.status === 404);
  } finally {
    server.kill();
    fs.rmSync(dbFile, { force: true });
    fs.rmSync(dbFile + "-wal", { force: true });
    fs.rmSync(dbFile + "-shm", { force: true });
  }
  console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL TESTS PASSED");
  process.exit(failures ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
