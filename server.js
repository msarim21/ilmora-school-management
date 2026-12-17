"use strict";
/**
 * EduAstra — School & College Management System (full stack)
 * Public website + admin app + REST API + database in one Node service.
 * Deploy: Railway (Deploy from GitHub) — see README.md.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const db = require("./src/db");
const { CATEGORIES, RESOURCES } = require("./src/schema");
const { seed, hashPassword, verifyPassword } = require("./src/seed");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const byId = Object.fromEntries(RESOURCES.map(r => [r.id, r]));

/* Role permissions: which resources each role may write. Admin = everything. */
const WRITE_ACCESS = {
  // Super Admin only creates schools and can stop their services.
  // No access to any school's internal records (students, fees, etc.).
  super_admin: [],
  admin: "*",
  teacher: ["attendance", "homework", "results", "exams", "timetable", "notices", "suggestions"],
  parent: [],   // read-only: only view own child's details
  student: [],  // read-only: only view own details
};
/**
 * Role-based access (least privilege):
 * - School Admin: everything in own school, incl. all finance/budget.
 * - Teacher: teaching work only (attendance sheet, homework, exams, results).
 *   No finance, payroll, fees or accounts.
 * - Student / Parent: only their own attendance + results, plus class-level
 *   homework, timetable, exams, notices, events. No finance at all.
 * - Super Admin: no school-internal modules at all.
 */
const FINANCE = ["fees", "fee_payments", "scholarships", "accounts", "payroll"];
const READ_ALLOWED = {
  super_admin: [],
  admin: "*",
  teacher: ["students", "classes", "timetable", "attendance", "homework",
            "exams", "results", "notices", "events", "polls", "suggestions",
            "library_books"],
  student: ["students", "attendance", "results", "homework", "timetable", "exams",
            "classes", "notices", "events", "polls", "library_books", "fees", "fee_payments"],
  parent: ["students", "attendance", "results", "homework", "timetable", "exams",
           "classes", "notices", "events", "polls", "library_books", "fees", "fee_payments"],
};
// Records a student/parent may only see for themselves (matched by name).
const OWN_RECORDS = ["attendance", "results", "fees", "fee_payments"];
function canRead(user, resourceId) {
  const allowed = READ_ALLOWED[user.role] || [];
  return allowed === "*" || allowed.includes(resourceId);
}
/**
 * Canonical class identity. Schools write classes many ways:
 * "Class 8" + section "B", "Class 8-B", "8-B", "Class 10".
 * All normalize to { base: "8", section: "B", key: "8-B" }.
 */
function classKey(className, section) {
  let raw = String(className || "").trim().toLowerCase()
    .replace(/^class\s*/, "").replace(/\s+/g, "");
  let sec = String(section || "").trim().toLowerCase();
  const m = raw.match(/^([a-z0-9]+)[-_]([a-z0-9]+)$/);
  if (m) { if (!sec) sec = m[2]; raw = m[1]; }
  if (!raw) return null;
  return { base: raw, section: sec, key: sec ? `${raw}-${sec}` : raw };
}
const rowClassKey = row => classKey(row.class_name, row.section);
function assignedClassKeys(user) {
  return String(user.assigned_classes || "").split(",")
    .map(x => classKey(x)).filter(Boolean);
}
/** Resolve a student/parent account to its student record + class. */
async function resolveStudent(user) {
  if (!["student", "parent"].includes(user.role)) return null;
  let row = null;
  if (user.linked_student_id) {
    row = await db.get("SELECT * FROM students WHERE id = ? AND school_id = ?",
      [user.linked_student_id, user.school_id]);
  }
  if (!row) {
    row = await db.get("SELECT * FROM students WHERE full_name = ? AND school_id = ?",
      [user.linked_student || user.name, user.school_id]);
  }
  return row;
}

/* ---------- helpers ---------- */
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", c => { data += c; if (data.length > 1_000_000) req.destroy(); });
    req.on("end", () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error("Invalid JSON")); }
    });
    req.on("error", reject);
  });
}
const now = () => new Date().toISOString();
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").map(s => {
    const i = s.indexOf("="); return i < 0 ? [s.trim(), ""] : [s.slice(0, i).trim(), decodeURIComponent(s.slice(i + 1))];
  }).filter(([k]) => k));
}
async function currentUser(req) {
  const token = cookies(req).ilmora_session;
  if (!token) return null;
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const row = await db.get(
    `SELECT u.id, u.name, u.email, u.role, u.school_id, u.linked_student, u.linked_student_id, u.assigned_classes,
            sc.name AS school_name, sc.status AS school_status
     FROM sessions s JOIN users u ON u.id = s.user_id
     LEFT JOIN schools sc ON sc.id = u.school_id
     WHERE s.token_hash = ? AND s.expires_at > ?`, [hash, now()]);
  if (!row) return null;
  if (row.role !== "super_admin" && !row.school_id) return null; // never unscoped
  if (row.role !== "super_admin" && row.school_status === "Suspended") return null;
  return row;
}
async function ensureClassRecord(schoolId, classLabel, teacherName) {
  const m = String(classLabel || "").trim().match(/^(?:class\s*)?(.+?)(?:[-\s]([A-Za-z]))?$/i);
  if (!m) return;
  const grade = "Class " + m[1].trim().replace(/^class\s*/i, "");
  const sec = (m[2] || "").toUpperCase();
  const existing = await db.all("SELECT * FROM classes WHERE school_id = ?", [schoolId]);
  if (existing.some(c => classKey(c.class_name, c.section) === classKey(grade, sec))) return;
  await db.run("INSERT INTO classes (school_id, class_name, section, class_teacher, created_at, updated_at) VALUES (?,?,?,?,?,?)",
    [schoolId, grade, sec || null, teacherName || null, now(), now()]).catch(() => {});
}
async function ensureTeacherRecord(schoolId, name, email, assigned) {
  let t = await db.get("SELECT * FROM teachers WHERE school_id = ? AND (email = ? OR full_name = ?)", [schoolId, email, name]);
  if (!t) {
    const r = await db.run("INSERT INTO teachers (school_id, full_name, subject, classes, email, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
      [schoolId, name, "General", assigned || null, email, "Active", now(), now()]);
    t = await db.get("SELECT * FROM teachers WHERE id = ?", [r.lastID]);
  } else if (assigned) {
    await db.run("UPDATE teachers SET classes = ?, updated_at = ? WHERE id = ?", [assigned, now(), t.id]);
  }
  for (const c of String(assigned || "").split(",").map(x => x.trim()).filter(Boolean))
    await ensureClassRecord(schoolId, c, name);
  return t;
}
async function logActivity(user, action, resource, recordId, schoolId) {
  try {
    await db.run("INSERT INTO activity_log (user_email, action, resource, record_id, school_id, created_at) VALUES (?,?,?,?,?,?)",
      [user ? user.email : "public", action, resource, recordId || null,
       schoolId ?? (user ? user.school_id : null), now()]);
  } catch (_) { /* logging must never break a request */ }
}
function canWrite(user, resourceId) {
  const access = WRITE_ACCESS[user.role] || [];
  return access === "*" || access.includes(resourceId);
}
/**
 * Tenant scope: school users are locked to their own school.
 * The Super Admin picks a school with the X-School-Id header (or ?school_id=);
 * with no school picked, Super Admin sees global/overview data.
 */
function scopeSchoolId(req, user, url) {
  // Super Admin never enters a school: no school scope, no internal data.
  if (user.role === "super_admin") return null;
  return user.school_id;
}
function cleanRecord(resource, body) {
  const out = {}, errors = [];
  for (const fl of resource.fields) {
    let v = body[fl.name];
    if (v === "" || v === undefined) v = null;
    if (fl.required && (v === null || String(v).trim() === "")) errors.push(`${fl.label} is required`);
    if (v !== null && fl.type === "number") {
      v = Number(v);
      if (Number.isNaN(v)) errors.push(`${fl.label} must be a number`);
    }
    if (v !== null && fl.type === "select" && fl.options && !fl.options.includes(v)) {
      errors.push(`${fl.label} must be one of: ${fl.options.join(", ")}`);
    }
    out[fl.name] = v;
  }
  return { out, errors };
}

/* ---------- API ---------- */
async function api(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean); // ["api", ...]
  const method = req.method;

  if (parts[1] === "health") {
    return sendJson(res, 200, { ok: true, app: "EduAstra", database: db.usePostgres() ? "postgresql" : "sqlite", time: now() });
  }

  if (parts[1] === "demo-requests" && method === "POST") {
    const b = await readBody(req);
    if (!b.name || !b.school || String(b.phone || "").replace(/\D/g, "").length < 10) {
      return sendJson(res, 400, { error: "Name, school and a valid WhatsApp number are required." });
    }
    const r = await db.run(
      "INSERT INTO demo_requests (name, school, phone, size, message, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
      [b.name, b.school, b.phone, b.size || null, b.message || null, "New", now(), now()]);
    await logActivity(null, "demo-request", "demo_requests", r.lastID);
    return sendJson(res, 201, { ok: true, id: r.lastID });
  }

  if (parts[1] === "auth" && parts[2] === "login" && method === "POST") {
    const b = await readBody(req);
    const user = await db.get("SELECT * FROM users WHERE email = ?", [String(b.email || "").trim().toLowerCase()]);
    if (!user || !verifyPassword(String(b.password || "").trim(), user.password_hash)) {
      return sendJson(res, 401, { error: "Wrong email or password." });
    }
    if (user.role !== "super_admin" && user.school_id) {
      const school = await db.get("SELECT status FROM schools WHERE id = ?", [user.school_id]);
      if (school && school.status === "Suspended") {
        return sendJson(res, 403, { error: "Your school's access is suspended. Please contact the Super Admin." });
      }
    }
    const token = crypto.randomBytes(32).toString("hex");
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    await db.run("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)",
      [hash, user.id, expires, now()]);
    res.setHeader("Set-Cookie",
      `ilmora_session=${token}; HttpOnly; Path=/; Max-Age=${7 * 24 * 3600}; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
    const school = user.school_id
      ? await db.get("SELECT name FROM schools WHERE id = ?", [user.school_id]) : null;
    return sendJson(res, 200, { user: { id: user.id, name: user.name, email: user.email,
      role: user.role, school_id: user.school_id, school_name: school ? school.name : null } });
  }

  const user = await currentUser(req);
  if (!user) return sendJson(res, 401, { error: "Please log in first." });

  if (parts[1] === "auth" && parts[2] === "me") return sendJson(res, 200, { user });
  if (parts[1] === "auth" && parts[2] === "logout" && method === "POST") {
    const token = cookies(req).ilmora_session;
    if (token) await db.run("DELETE FROM sessions WHERE token_hash = ?",
      [crypto.createHash("sha256").update(token).digest("hex")]);
    res.setHeader("Set-Cookie", "ilmora_session=; HttpOnly; Path=/; Max-Age=0");
    return sendJson(res, 200, { ok: true });
  }
  if (parts[1] === "auth" && parts[2] === "change-password" && method === "POST") {
    const b = await readBody(req);
    const row = await db.get("SELECT * FROM users WHERE id = ?", [user.id]);
    if (!verifyPassword(String(b.current_password || ""), row.password_hash)) {
      return sendJson(res, 400, { error: "Current password is wrong." });
    }
    if (String(b.new_password || "").length < 8) {
      return sendJson(res, 400, { error: "New password must be at least 8 characters." });
    }
    await db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
      [hashPassword(String(b.new_password).trim()), now(), user.id]);
    await db.run("DELETE FROM sessions WHERE user_id = ?", [user.id]);
    return sendJson(res, 200, { ok: true, relogin: true });
  }

  if (parts[1] === "modules") {
    // Each role only receives the modules it is allowed to use,
    // so menus show exactly what that person needs — nothing more.
    const resources = RESOURCES.filter(r => canRead(user, r.id));
    const cats = CATEGORIES.filter(c => resources.some(r => r.cat === c.id));
    return sendJson(res, 200, { categories: cats, resources, role: user.role });
  }

  const schoolId = scopeSchoolId(req, user, url);
  const scopeWhere = schoolId ? "school_id = ?" : "1=1";
  const scopeParams = schoolId ? [schoolId] : [];

  if (parts[1] === "dashboard") {
    if (user.role === "super_admin") {
      // Only: schools, their status, and total registered students per school.
      const schools = await db.all(`SELECT sc.id, sc.name, sc.code, sc.city, sc.plan, sc.status,
        (SELECT COUNT(*) FROM students st WHERE st.school_id = sc.id) AS students
        FROM schools sc ORDER BY sc.id`);
      const norm = schools.map(sc => ({ ...sc, students: Number(sc.students) }));
      return sendJson(res, 200, {
        scope: "super-admin",
        totals: {
          schools: norm.length,
          active: norm.filter(x => x.status === "Active").length,
          suspended: norm.filter(x => x.status === "Suspended").length,
          students: norm.reduce((a, x) => a + x.students, 0),
        },
        schools: norm,
        demoRequests: Number((await db.get("SELECT COUNT(*) AS c FROM demo_requests")).c),
      });
    }
    if (user.role !== "admin") {
      // Teacher/student/parent dashboards are built from their own allowed
      // modules only — no finance or school-wide money figures here.
      return sendJson(res, 200, { scope: user.role, demoRequests: null, recentActivity: [] });
    }
    const count = async t => Number((await db.get(
      `SELECT COUNT(*) AS c FROM ${t} WHERE ${scopeWhere}`, scopeParams)).c);
    const sum = async (t, col, extra = "") => Number((await db.get(
      `SELECT COALESCE(SUM(${col}),0) AS s FROM ${t} WHERE ${scopeWhere} ${extra}`, scopeParams)).s);
    const today = now().slice(0, 10);
    const present = Number((await db.get(
      `SELECT COUNT(*) AS c FROM attendance WHERE ${scopeWhere} AND date = ? AND status IN ('Present','Late')`,
      [...scopeParams, today])).c);
    const marked = Number((await db.get(
      `SELECT COUNT(*) AS c FROM attendance WHERE ${scopeWhere} AND date = ?`,
      [...scopeParams, today])).c);
    const schoolsOverview = null;
    return sendJson(res, 200, {
      scope: schoolId ? "school" : "all-schools",
      school_id: schoolId,
      students: await count("students"), teachers: await count("teachers"), classes: await count("classes"),
      campuses: await count("campuses"), notices: await count("notices"),
      attendanceToday: { present, marked, percent: marked ? Math.round(present / marked * 100) : null },
      fees: {
        challans: await count("fees"),
        billed: await sum("fees", "amount"),
        collected: await sum("fee_payments", "amount_paid"),
        unpaid: Number((await db.get(
          `SELECT COUNT(*) AS c FROM fees WHERE ${scopeWhere} AND status IN ('Unpaid','Overdue')`,
          scopeParams)).c),
      },
      schools: schoolsOverview,
      demoRequests: null,
      recentActivity: user.role === "admin"
        ? await db.all(`SELECT * FROM activity_log WHERE ${scopeWhere} ORDER BY id DESC LIMIT 10`, scopeParams)
        : [],
    });
  }

  if (parts[1] === "reports") {
    if (!["admin", "teacher"].includes(user.role)) {
      return sendJson(res, 403, { error: "Not allowed for your role." });
    }
    const byClass = await db.all(
      `SELECT class_name, COUNT(*) AS students FROM students WHERE ${scopeWhere} GROUP BY class_name ORDER BY class_name`, scopeParams);
    const feeByStatus = user.role === "admin" ? await db.all(
      `SELECT status, COUNT(*) AS challans, COALESCE(SUM(amount),0) AS amount FROM fees WHERE ${scopeWhere} GROUP BY status`, scopeParams) : [];
    const attendanceByStatus = await db.all(
      `SELECT status, COUNT(*) AS records FROM attendance WHERE ${scopeWhere} GROUP BY status`, scopeParams);
    const incomeExpense = user.role === "admin" ? await db.all(
      `SELECT type, COALESCE(SUM(amount),0) AS amount FROM accounts WHERE ${scopeWhere} GROUP BY type`, scopeParams) : [];
    return sendJson(res, 200, { byClass, feeByStatus, attendanceByStatus, incomeExpense });
  }

  /* ---- Schools (tenants) — Super Admin controls all, school admin sees own ---- */
  if (parts[1] === "schools") {
    if (method === "GET" && !parts[2]) {
      if (user.role === "super_admin") {
        const rows = await db.all(`SELECT sc.id, sc.name, sc.code, sc.city, sc.phone, sc.email,
          sc.plan, sc.status, sc.created_at,
          (SELECT COUNT(*) FROM students st WHERE st.school_id = sc.id) AS students
          FROM schools sc ORDER BY sc.id`);
        return sendJson(res, 200, { rows });
      }
      const row = await db.get("SELECT * FROM schools WHERE id = ?", [user.school_id]);
      return sendJson(res, 200, { rows: row ? [row] : [] });
    }
    if (user.role !== "super_admin") {
      return sendJson(res, 403, { error: "Only the Super Admin can manage schools." });
    }
    if (method === "POST") {
      const b = await readBody(req);
      if (!b.name || !String(b.name).trim()) return sendJson(res, 400, { error: "School name is required." });
      // Validate EVERYTHING before inserting, so a bad request never
      // leaves an orphan school without its admin.
      const adminEmail = b.admin_email ? String(b.admin_email).trim().toLowerCase() : null;
      const adminPw = String(b.admin_password || "").trim();
      if (!adminEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) {
        return sendJson(res, 400, { error: "School Admin email is required — a school cannot be created without its admin login." });
      }
      if (adminPw.length < 8) {
        return sendJson(res, 400, { error: "School Admin password must be at least 8 characters." });
      }
      const code = String(b.code || b.name).toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
      if (await db.get("SELECT id FROM schools WHERE code = ?", [code])) {
        return sendJson(res, 400, { error: "A school with this name/code already exists." });
      }
      if (adminEmail && await db.get("SELECT id FROM users WHERE email = ?", [adminEmail])) {
        return sendJson(res, 400, { error: "School admin email already exists. Use a different email." });
      }
      let schoolId = null;
      try {
        const r = await db.run(
          "INSERT INTO schools (name, code, city, phone, email, plan, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
          [b.name.trim(), code, b.city || null, b.phone || null, b.email || null,
           b.plan || "Standard", "Active", now(), now()]);
        schoolId = r.lastID;
        let adminUser = null;
        {
          const u = await db.run(
            "INSERT INTO users (name, email, password_hash, role, school_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
            [b.admin_name || `${b.name} Admin`, adminEmail,
             hashPassword(adminPw), "admin", schoolId, now(), now()]);
          adminUser = u.lastID;
        }
        await logActivity(user, "create-school", "schools", schoolId, schoolId);
        return sendJson(res, 201, { ok: true, id: schoolId, code, admin_user_id: adminUser });
      } catch (e) {
        // Roll back the school if admin creation failed: no orphans.
        if (schoolId) { try { await db.run("DELETE FROM schools WHERE id = ?", [schoolId]); } catch (_) {} }
        return sendJson(res, 400, { error: "Could not create school — code or admin email may already exist." });
      }
    }
    const sid = Number(parts[2]);
    if (method === "PUT" && sid) {
      const b = await readBody(req);
      const school = await db.get("SELECT * FROM schools WHERE id = ?", [sid]);
      if (!school) return sendJson(res, 404, { error: "School not found." });
      if (b.status && !["Active", "Suspended"].includes(b.status)) {
        return sendJson(res, 400, { error: "Status must be Active or Suspended." });
      }
      await db.run(
        "UPDATE schools SET name = ?, city = ?, phone = ?, email = ?, plan = ?, status = ?, updated_at = ? WHERE id = ?",
        [b.name || school.name, b.city ?? school.city, b.phone ?? school.phone,
         b.email ?? school.email, b.plan || school.plan, b.status || school.status, now(), sid]);
      await logActivity(user, b.status === "Suspended" ? "suspend-school" : "update-school", "schools", sid, sid);
      return sendJson(res, 200, { ok: true });
    }
    if (method === "DELETE" && sid) {
      const school = await db.get("SELECT * FROM schools WHERE id = ?", [sid]);
      if (!school) return sendJson(res, 404, { error: "School not found." });
      // Delete in dependency order: module data, activity, sessions, users, school.
      let deletedRecords = 0;
      for (const r of RESOURCES) {
        const rr = await db.run(`DELETE FROM ${r.id} WHERE school_id = ?`, [sid]);
        deletedRecords += Number(rr.changes || 0);
      }
      await db.run("DELETE FROM activity_log WHERE school_id = ?", [sid]);
      const schoolUsers = await db.all("SELECT id FROM users WHERE school_id = ?", [sid]);
      for (const u of schoolUsers) await db.run("DELETE FROM sessions WHERE user_id = ?", [u.id]);
      await db.run("DELETE FROM users WHERE school_id = ?", [sid]);
      const gone = await db.run("DELETE FROM schools WHERE id = ?", [sid]);
      if (!gone.changes) return sendJson(res, 404, { error: "School not found." });
      await logActivity(user, "delete-school", "schools", sid, null);
      return sendJson(res, 200, { ok: true, deleted_records: deletedRecords, deleted_users: schoolUsers.length });
    }
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  if (parts[1] === "users") {
    if (user.role !== "admin") {
      return sendJson(res, 403, { error: "Only admin can manage users." });
    }
    if (method === "GET") {
      for (const tu of await db.all("SELECT * FROM users WHERE role = 'teacher' AND school_id = ?", [user.school_id]))
        await ensureTeacherRecord(user.school_id, tu.name, tu.email, tu.assigned_classes);
      const rows = await db.all(`SELECT u.id, u.name, u.email, u.role, u.school_id, u.linked_student, u.linked_student_id, u.assigned_classes, sc.name AS school_name, u.created_at
                        FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
                        WHERE u.school_id = ? ORDER BY u.id`, [user.school_id]);
      return sendJson(res, 200, { rows });
    }
    if (method === "POST" && parts[2] && parts[3] === "reset-password") {
      const target = await db.get("SELECT * FROM users WHERE id = ? AND school_id = ?",
        [parts[2], user.school_id]);
      if (!target) return sendJson(res, 404, { error: "User not found in your school." });
      const b = await readBody(req);
      const pw = String(b.password || "").trim();
      if (pw.length < 8) return sendJson(res, 400, { error: "New password must be at least 8 characters." });
      await db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
        [hashPassword(pw), now(), target.id]);
      await db.run("DELETE FROM sessions WHERE user_id = ?", [target.id]);
      await logActivity(user, "reset-password", "users", target.id, user.school_id);
      return sendJson(res, 200, { ok: true });
    }
    if (method === "PUT" && parts[2]) {
      const target = await db.get("SELECT * FROM users WHERE id = ? AND school_id = ?",
        [parts[2], user.school_id]);
      if (!target) return sendJson(res, 404, { error: "User not found in your school." });
      const b = await readBody(req);
      await db.run(
        "UPDATE users SET name = ?, assigned_classes = ?, linked_student = ?, linked_student_id = ?, updated_at = ? WHERE id = ?",
        [String(b.name || target.name).trim(),
         b.assigned_classes !== undefined ? (b.assigned_classes || null) : target.assigned_classes,
         b.linked_student !== undefined ? (b.linked_student || null) : target.linked_student,
         b.linked_student_id !== undefined ? (b.linked_student_id || null) : target.linked_student_id,
         now(), target.id]);
      if (target.role === "teacher" && b.assigned_classes !== undefined)
        await ensureTeacherRecord(user.school_id, target.name, target.email, b.assigned_classes);
      return sendJson(res, 200, { ok: true });
    }
    if (method === "POST") {
      const b = await readBody(req);
      const email = String(b.email || "").trim().toLowerCase();
      const pw = String(b.password || "").trim();
      if (!b.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || pw.length < 8) {
        return sendJson(res, 400, { error: "Name, a valid email and a password of 8+ characters are required." });
      }
      const roles = ["admin", "teacher", "parent", "student"];
      if (!roles.includes(b.role)) return sendJson(res, 400, { error: `Role must be one of: ${roles.join(", ")}` });
      if (await db.get("SELECT id FROM users WHERE email = ?", [email])) {
        return sendJson(res, 409, { error: "An account with this email already exists. Use a different email or reset its password from the Users list." });
      }
      if (b.role === "teacher" && !String(b.assigned_classes || "").trim()) {
        return sendJson(res, 400, { error: "Assigning a class to the teacher is required (e.g. Class 8-B), otherwise the teacher will see 0 students." });
      }
      let linkedId = null, linkedName = null;
      if (b.role === "student" || b.role === "parent") {
        let st = b.linked_student_id
          ? await db.get("SELECT * FROM students WHERE id = ? AND school_id = ?", [b.linked_student_id, user.school_id])
          : await db.get("SELECT * FROM students WHERE full_name = ? AND school_id = ?",
              [b.linked_student || b.name, user.school_id]);
        if (!st) {
          // Auto-create the student record so the profile always exists in
          // Students and is linked to this login. Class + section required.
          const cls = String(b.class_name || "").trim();
          const sec = String(b.section || "").trim();
          if (!cls || !sec) {
            return sendJson(res, 400, { error: "Select the student from the list, or enter class and section so the student record can be created with the account." });
          }
          const admNo = "ADM-" + Date.now().toString().slice(-6);
          const ins = await db.run(
            "INSERT INTO students (school_id, full_name, admission_no, class_name, section, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
            [user.school_id, String(b.name).trim(), admNo, cls, sec, "Active", now(), now()]);
          st = await db.get("SELECT * FROM students WHERE id = ?", [ins.lastID]);
        }
        linkedId = st.id; linkedName = st.full_name;
      }
      try {
        const r = await db.run(
          "INSERT INTO users (name, email, password_hash, role, school_id, linked_student, linked_student_id, assigned_classes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
          [String(b.name).trim(), email, hashPassword(pw), b.role, user.school_id,
           linkedName, linkedId,
           b.role === "teacher" ? (b.assigned_classes || null) : null, now(), now()]);
        if (b.role === "teacher") await ensureTeacherRecord(user.school_id, String(b.name).trim(), email, b.assigned_classes);
        if (linkedId) { const st2 = await db.get("SELECT * FROM students WHERE id = ?", [linkedId]);
          if (st2) await ensureClassRecord(user.school_id, st2.class_name + (st2.section ? "-" + st2.section : "")); }
        await logActivity(user, "create", "users", r.lastID, user.school_id);
        return sendJson(res, 201, { ok: true, id: r.lastID });
      } catch (e) {
        return sendJson(res, 400, { error: "Could not create user — email may already exist." });
      }
    }
    if (method === "DELETE" && parts[2]) {
      if (Number(parts[2]) === Number(user.id)) return sendJson(res, 400, { error: "You cannot delete your own account." });
      const target = await db.get("SELECT * FROM users WHERE id = ?", [parts[2]]);
      if (!target) return sendJson(res, 404, { error: "User not found." });
      if (user.role !== "super_admin" && target.school_id !== user.school_id) {
        return sendJson(res, 403, { error: "That user belongs to another school." });
      }
      await db.run("DELETE FROM sessions WHERE user_id = ?", [parts[2]]);
      await db.run("DELETE FROM users WHERE id = ?", [parts[2]]);
      await logActivity(user, "delete", "users", Number(parts[2]), target.school_id);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (parts[1] === "demo-requests" && method === "GET") {
    if (user.role !== "super_admin") return sendJson(res, 403, { error: "Only the Super Admin can see demo requests." });
    return sendJson(res, 200, { rows: await db.all("SELECT * FROM demo_requests ORDER BY id DESC") });
  }

  /* Daily attendance sheet: mark a whole class in one save (teacher/admin) */
  if (parts[1] === "attendance" && parts[2] === "bulk" && method === "POST") {
    if (!["admin", "teacher"].includes(user.role)) {
      return sendJson(res, 403, { error: "Only admin or teacher can mark attendance." });
    }
    const b = await readBody(req);
    if (!b.date || !b.class_name || !Array.isArray(b.records) || !b.records.length) {
      return sendJson(res, 400, { error: "Date, class and at least one student record are required." });
    }
    const valid = ["Present", "Absent", "Late", "Leave"];
    const sheetKey = classKey(b.class_name);
    if (user.role === "teacher") {
      const mine = assignedClassKeys(user);
      if (!sheetKey || !mine.some(k => k.key === sheetKey.key)) {
        return sendJson(res, 403, { error: "This class is not assigned to you. Ask the School Admin to assign your class." });
      }
    }
    // Every student on the sheet must belong to this class in this school.
    const classStudents = await db.all(
      "SELECT full_name, class_name, section FROM students WHERE school_id = ?", [user.school_id]);
    const inClass = new Set(classStudents
      .filter(st => { const k = rowClassKey(st); return k && sheetKey && k.key === sheetKey.key; })
      .map(st => st.full_name));
    let saved = 0;
    for (const rec of b.records) {
      if (!rec.student_name || !valid.includes(rec.status)) continue;
      if (!inClass.has(rec.student_name)) continue; // not this class: skip, never forge
      await db.run(
        "DELETE FROM attendance WHERE school_id = ? AND date = ? AND class_name = ? AND student_name = ?",
        [user.school_id, b.date, b.class_name, rec.student_name]);
      await db.run(
        "INSERT INTO attendance (school_id, student_name, class_name, date, status, reason, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
        [user.school_id, rec.student_name, b.class_name, b.date, rec.status, rec.reason || null, now(), now()]);
      saved++;
    }
    await logActivity(user, "attendance-sheet", "attendance", null, user.school_id);
    return sendJson(res, 200, { ok: true, saved });
  }

  /* Generic CRUD for every module — always tenant-scoped */
  const resource = byId[parts[1]];
  if (!resource) return sendJson(res, 404, { error: "Unknown API route." });
  if (!canRead(user, resource.id)) {
    return sendJson(res, 403, { error: "Not allowed for your role." });
  }
  const id = parts[2] ? Number(parts[2]) : null;

  /**
   * Class-level isolation (server-enforced, fail closed):
   * - student/parent: own attendance/results; classmates names-only of own
   *   class; homework/timetable/exams/classes of own class; notices/polls
   *   by audience; suggestions own only.
   * - teacher: only assigned classes for students/attendance/results/
   *   homework/timetable/exams/classes; suggestions own only.
   * - admin: whole own school. super_admin: nothing (blocked above).
   */
  const me = await resolveStudent(user);
  const myKey = me ? rowClassKey(me) : null;
  const teacherKeys = user.role === "teacher" ? assignedClassKeys(user) : [];
  const CLASS_MODULES = ["students", "attendance", "results", "homework", "timetable", "exams", "classes", "fees", "fee_payments"];
  function rowVisible(row) {
    if (user.role === "admin") return true;
    const k = rowClassKey(row);
    if (user.role === "teacher") {
      if (resource.id === "suggestions") return row.sender_name === user.name;
      if (resource.id === "notices") {
        if (row.remove_date && String(row.remove_date).slice(0, 10) < now().slice(0, 10)) return false;
        return ["Everyone", "Teachers", "Staff", ""].includes(row.audience || "Everyone");
      }
      if (resource.id === "polls") return ["Everyone", "Teachers", "Staff", ""].includes(row.audience || "Everyone");
      if (!CLASS_MODULES.includes(resource.id)) return true;
      if (!k) return false;
      // exams may be whole-grade (no section): match on grade
      return teacherKeys.some(t => t.key === k.key || (!k.section && t.base === k.base));
    }
    // student / parent
    if (resource.id === "suggestions") return row.sender_name === user.name || row.sender_name === (me && me.full_name);
    if (resource.id === "notices") {
      const aud = user.role === "student" ? ["Everyone", "Students"] : ["Everyone", "Parents"];
      if (!aud.includes(row.audience || "Everyone")) return false;
      if (row.remove_date && String(row.remove_date).slice(0, 10) < now().slice(0, 10)) return false;
      return true;
    }
    if (resource.id === "polls") {
      const aud = user.role === "student" ? ["Everyone", "Students"] : ["Everyone", "Parents"];
      return aud.includes(row.audience || "Everyone");
    }
    if (resource.id === "attendance" || resource.id === "results" ||
        resource.id === "fees" || resource.id === "fee_payments") {
      // Own records only: own attendance, results and fee challans.
      return !!me && row.student_name === me.full_name;
    }
    if (!CLASS_MODULES.includes(resource.id)) return true;
    if (!myKey || !k) return false; // unlinked account: fail closed
    if (resource.id === "exams") return k.base === myKey.base && (!k.section || k.section === myKey.section);
    return k.key === myKey.key;
  }
  function redact(row) {
    if (!row || user.role === "admin") return row;
    const out = { ...row };
    if (resource.id === "events") { delete out.budget; delete out.registration_fee; }
    if (resource.id === "students") {
      // Classmates / teacher roster: names + class only, no private detail.
      return { id: out.id, full_name: out.full_name, class_name: out.class_name,
               section: out.section, status: out.status, admission_no: user.role === "teacher" ? out.admission_no : undefined };
    }
    return out;
  }
  if (method === "GET" && !id) {
    const q = (url.searchParams.get("search") || "").trim().toLowerCase();
    const limit = Math.min(Number(url.searchParams.get("limit") || 200), 1000);
    let rows = await db.all(
      `SELECT * FROM ${resource.id} WHERE ${scopeWhere} ORDER BY id DESC LIMIT 1000`, scopeParams);
    rows = rows.filter(rowVisible).map(redact);
    if (q) rows = rows.filter(r => Object.values(r).join(" ").toLowerCase().includes(q));
    rows = rows.slice(0, limit);
    return sendJson(res, 200, { rows, total: rows.length, school_id: schoolId });
  }
  if (method === "GET" && id) {
    const row = await db.get(
      `SELECT * FROM ${resource.id} WHERE id = ? AND ${scopeWhere}`, [id, ...scopeParams]);
    if (!row || !rowVisible(row)) return sendJson(res, 404, { error: "Record not found." });
    return sendJson(res, 200, { row: redact(row) });
  }
  if (!canWrite(user, resource.id)) return sendJson(res, 403, { error: "Your role cannot change this module." });
  if (!schoolId) {
    return sendJson(res, 400, { error: "Super Admin: select a school first (top bar), then add records to that school." });
  }

  if (method === "POST") {
    const body = await readBody(req);
    if (resource.id === "suggestions") body.sender_name = user.name;
    const { out, errors } = cleanRecord(resource, body);
    if (user.role === "teacher" && CLASS_MODULES.includes(resource.id)) {
      const k = classKey(out.class_name, out.section);
      if (!k || !teacherKeys.some(t => t.key === k.key || (!k.section && t.base === k.base))) {
        return sendJson(res, 403, { error: "This class is not assigned to you." });
      }
    }
    if (errors.length) return sendJson(res, 400, { error: errors.join(". ") });
    const keys = Object.keys(out);
    const r = await db.run(
      `INSERT INTO ${resource.id} (school_id, ${keys.join(",")}, created_at, updated_at) VALUES (?, ${keys.map(() => "?").join(",")}, ?, ?)`,
      [schoolId, ...keys.map(k => out[k]), now(), now()]);
    await logActivity(user, "create", resource.id, r.lastID, schoolId);
    return sendJson(res, 201, { ok: true, id: r.lastID, school_id: schoolId });
  }
  if (method === "PUT" && id) {
    if (user.role === "teacher") {
      const existing = await db.get(`SELECT * FROM ${resource.id} WHERE id = ? AND school_id = ?`, [id, schoolId]);
      if (!existing || !rowVisible(existing)) return sendJson(res, 404, { error: "Record not found." });
      if (resource.id === "suggestions" && existing.sender_name !== user.name) {
        return sendJson(res, 403, { error: "You can only edit your own suggestion." });
      }
    }
    const putBody = await readBody(req);
    if (resource.id === "suggestions" && user.role === "teacher") putBody.sender_name = user.name;
    const { out, errors } = cleanRecord(resource, putBody);
    if (user.role === "teacher" && CLASS_MODULES.includes(resource.id)) {
      const k = classKey(out.class_name, out.section);
      if (!k || !teacherKeys.some(t => t.key === k.key || (!k.section && t.base === k.base))) {
        return sendJson(res, 403, { error: "This class is not assigned to you." });
      }
    }
    if (errors.length) return sendJson(res, 400, { error: errors.join(". ") });
    const keys = Object.keys(out);
    const r = await db.run(
      `UPDATE ${resource.id} SET ${keys.map(k => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ? AND school_id = ?`,
      [...keys.map(k => out[k]), now(), id, schoolId]);
    if (!r.changes) return sendJson(res, 404, { error: "Record not found in this school." });
    await logActivity(user, "update", resource.id, id, schoolId);
    return sendJson(res, 200, { ok: true });
  }
  if (method === "DELETE" && id) {
    if (user.role === "teacher") {
      const existing = await db.get(`SELECT * FROM ${resource.id} WHERE id = ? AND school_id = ?`, [id, schoolId]);
      if (!existing || !rowVisible(existing)) return sendJson(res, 404, { error: "Record not found." });
      if (resource.id === "suggestions" && existing.sender_name !== user.name) {
        return sendJson(res, 403, { error: "You can only delete your own suggestion." });
      }
    }
    const r = await db.run(`DELETE FROM ${resource.id} WHERE id = ? AND school_id = ?`, [id, schoolId]);
    if (!r.changes) return sendJson(res, 404, { error: "Record not found in this school." });
    await logActivity(user, "delete", resource.id, id, schoolId);
    return sendJson(res, 200, { ok: true });
  }
  return sendJson(res, 405, { error: "Method not allowed." });
}

/* ---------- static files ---------- */
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".ico": "image/x-icon", ".md": "text/plain" };
// Allowlist only: homepage, app page and assets. Everything else 404,
// including encoded traversal like /assets/..%2fsrc/seed.js
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === "/" || p === "/index.html") p = "/index.html";
  else if (p === "/app" || p === "/app.html") p = "/app.html";
  else if (!p.startsWith("/assets/") || p.includes("..")) {
    res.writeHead(404); return res.end("Not found");
  }
  const file = path.join(ROOT, p);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end("Forbidden"); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/html" }); return res.end("<h1>404 — Page not found</h1><p><a href='/'>Go to EduAstra home</a></p>"); }
    res.writeHead(200, { "Content-Type": (MIME[path.extname(file)] || "application/octet-stream") + "; charset=utf-8" });
    res.end(data);
  });
}

async function main() {
  await db.init();
  await seed();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    try {
      if (url.pathname.startsWith("/api/")) await api(req, res, url);
      else serveStatic(req, res, url);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) sendJson(res, 500, { error: "Server error. Please try again." });
    }
  });
  server.listen(PORT, () => console.log(
    `EduAstra running on port ${PORT} · database: ${db.usePostgres() ? "PostgreSQL (DATABASE_URL)" : "SQLite file"}`));
}
main().catch(e => { console.error("Failed to start:", e); process.exit(1); });
