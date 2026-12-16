"use strict";
/** First-run seed: demo users + sample school data (only when tables are empty). */
const crypto = require("crypto");
const db = require("./db");

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hash, "hex");
  if (storedBuf.length !== candidate.length) return false;
  return crypto.timingSafeEqual(candidate, storedBuf);
}

const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => new Date().toISOString().slice(0, 7);

async function insert(table, row) {
  const keys = Object.keys(row);
  await db.run(
    `INSERT INTO ${table} (${keys.join(",")}, created_at, updated_at) VALUES (${keys.map(() => "?").join(",")}, ?, ?)`,
    [...keys.map(k => row[k]), now(), now()]);
}

async function ensureSchool(name, code, city) {
  let school = await db.get("SELECT * FROM schools WHERE code = ?", [code]);
  if (!school) {
    const keys = ["name", "code", "city", "plan", "status"];
    const r = await db.run(
      `INSERT INTO schools (${keys.join(",")}, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
      [name, code, city, "Standard", "Active", now(), now()]);
    school = await db.get("SELECT * FROM schools WHERE id = ?", [r.lastID]);
  }
  return school;
}

async function seed() {
  const demoSchool = await ensureSchool("Demo School", "DEMO", "Lahore");
  const secondSchool = await ensureSchool("City Grammar School", "CITY", "Karachi");

  // Super Admin controls every school; school users belong to exactly one school.
  const superEmail = (process.env.SUPER_ADMIN_EMAIL || "superadmin@ilmora.school").toLowerCase();
  if (!(await db.get("SELECT id FROM users WHERE email = ?", [superEmail]))) {
    await insert("users", {
      name: "Super Admin", email: superEmail,
      password_hash: hashPassword(process.env.SUPER_ADMIN_PASSWORD || "super123"),
      role: "super_admin", school_id: null,
    });
    console.log("Seeded Super Admin:", superEmail, "(change SUPER_ADMIN_PASSWORD in production!)");
  }
  // Migration: older users without a school join the demo school.
  await db.run("UPDATE users SET school_id = ? WHERE school_id IS NULL AND role != 'super_admin'", [demoSchool.id]);
  for (const t of ["students","admissions","guardians","teachers","staff","payroll","classes","timetable",
    "attendance","homework","exams","results","fees","fee_payments","scholarships","accounts","transport",
    "hostel","library_books","library_issues","assets","notices","messages","events","polls","suggestions",
    "documents","campuses","policies","setup_tasks"]) {
    await db.run(`UPDATE ${t} SET school_id = ? WHERE school_id IS NULL`, [demoSchool.id]);
  }

  // Ensure each demo account individually (self-healing): if the live DB
  // already had an admin, teacher/parent/student must still be created.
  // Existing accounts are never overwritten (passwords stay as changed).
  const demoUsers = [
    ["School Admin", process.env.ADMIN_EMAIL || "admin@ilmora.school",
     process.env.ADMIN_PASSWORD || "admin123", "admin", demoSchool.id, null, null],
    ["Demo Teacher", "teacher@ilmora.school", "teacher123", "teacher", demoSchool.id, null, "Class 8-B,Class 10-A"],
    ["Demo Parent", "parent@ilmora.school", "parent123", "parent", demoSchool.id, "Ali Raza", null],
    ["Demo Student", "student@ilmora.school", "student123", "student", demoSchool.id, "Ali Raza", null],
    ["City Grammar Admin", "admin@citygrammar.school", "city12345", "admin", secondSchool.id, null, null],
  ];
  for (const [name, email, pw, role, school_id, linked_student, assigned_classes] of demoUsers) {
    const existing = await db.get("SELECT id, assigned_classes FROM users WHERE email = ?", [email.toLowerCase()]);
    if (!existing) {
      await insert("users", { name, email: email.toLowerCase(), password_hash: hashPassword(pw),
        role, school_id, linked_student, assigned_classes });
      console.log("Seeded demo user:", email);
    } else if (role === "teacher" && !existing.assigned_classes) {
      await db.run("UPDATE users SET assigned_classes = ? WHERE id = ?", [assigned_classes, existing.id]);
    }
  }
  // Link demo student/parent accounts to their student record (own-data view).
  try {
    await db.run("UPDATE users SET linked_student = 'Ali Raza' WHERE email IN ('student@ilmora.school','parent@ilmora.school') AND (linked_student IS NULL OR linked_student = '')");
  } catch (_) {}
  const studentCount = await db.get("SELECT COUNT(*) AS c FROM students");
  if (Number(studentCount.c) > 0) return;

  const m = thisMonth(), d = today();
  const sample = {
    campuses: [
      { campus_name: "Main School", city: "Lahore", admin_name: "Principal Office", status: "Active" },
      { campus_name: "Girls Campus", city: "Lahore", status: "Active" },
      { campus_name: "College Campus", city: "Lahore", status: "Active" }],
    classes: [
      { class_name: "Class 8", section: "B", class_teacher: "Miss Fatima", capacity: 40, room: "12", session: "2026-27" },
      { class_name: "Class 10", section: "A", class_teacher: "Sir Ahmed", capacity: 38, room: "20", session: "2026-27" },
      { class_name: "Class 5", section: "A", class_teacher: "Miss Ayesha", capacity: 35, room: "5", session: "2026-27" }],
    students: [
      { full_name: "Ali Raza", admission_no: "ADM-1001", class_name: "Class 8", section: "B", gender: "Male", guardian_name: "Muhammad Raza", guardian_phone: "0300-1111111", status: "Active" },
      { full_name: "Fatima Noor", admission_no: "ADM-1002", class_name: "Class 8", section: "B", gender: "Female", guardian_name: "Noor Ahmad", guardian_phone: "0300-2222222", status: "Active" },
      { full_name: "Hassan Tariq", admission_no: "ADM-1003", class_name: "Class 10", section: "A", gender: "Male", guardian_name: "Tariq Mehmood", guardian_phone: "0300-3333333", status: "Active" },
      { full_name: "Ayesha Khan", admission_no: "ADM-1004", class_name: "Class 5", section: "A", gender: "Female", guardian_name: "Imran Khan", guardian_phone: "0300-4444444", status: "Active" }],
    teachers: [
      { full_name: "Miss Fatima", subject: "Mathematics", classes: "8-B, 9-A", class_teacher_of: "8-B", status: "Active" },
      { full_name: "Sir Ahmed", subject: "Physics", classes: "10-A, 10-B", class_teacher_of: "10-A", status: "Active" }],
    staff: [
      { full_name: "Bilal Hussain", designation: "Accountant", department: "Accounts", salary: 85000, status: "Active" },
      { full_name: "Shazia Bibi", designation: "Receptionist", department: "Office", salary: 55000, status: "Active" }],
    attendance: [
      { student_name: "Ali Raza", class_name: "Class 8-B", date: d, status: "Present" },
      { student_name: "Fatima Noor", class_name: "Class 8-B", date: d, status: "Present" },
      { student_name: "Hassan Tariq", class_name: "Class 10-A", date: d, status: "Late", reason: "Traffic" }],
    fees: [
      { student_name: "Ali Raza", class_name: "Class 8-B", challan_no: "CH-5001", month: m, amount: 6500, status: "Paid" },
      { student_name: "Fatima Noor", class_name: "Class 8-B", challan_no: "CH-5002", month: m, amount: 6500, status: "Unpaid" },
      { student_name: "Hassan Tariq", class_name: "Class 10-A", challan_no: "CH-5003", month: m, amount: 8000, status: "Paid" }],
    fee_payments: [
      { challan_no: "CH-5001", student_name: "Ali Raza", amount_paid: 6500, payment_date: d, method: "Cash", received_by: "Bilal Hussain" }],
    exams: [
      { exam_name: "Mid Term", class_name: "Class 10", subject: "Physics", exam_date: d, total_marks: 100, room: "20" }],
    results: [
      { student_name: "Hassan Tariq", class_name: "Class 10-A", exam_name: "Mid Term", subject: "Physics", obtained_marks: 88, total_marks: 100, grade: "A", remarks: "Excellent" }],
    timetable: [
      { class_name: "Class 8-B", day: "Monday", period: 1, subject: "Mathematics", teacher: "Miss Fatima", room: "12", start_time: "08:00", end_time: "08:40" },
      { class_name: "Class 8-B", day: "Monday", period: 2, subject: "English", teacher: "Miss Ayesha", room: "12", start_time: "08:40", end_time: "09:20" }],
    homework: [
      { class_name: "Class 8-B", subject: "English", title: "Write an essay on My School (150 words)", assigned_date: d, teacher: "Miss Ayesha" }],
    notices: [
      { title: "Sports Day Registration Open", message: "Students can register for Sports Day events at the office.", audience: "Everyone", publish_date: d }],
    transport: [
      { route_name: "Route 1 — Model Town", vehicle_no: "LEA-1234", driver: "Rana Aslam", monthly_fare: 3500, riders: 28 }],
    library_books: [
      { title: "Peer-e-Kamil", author: "Umera Ahmed", category: "Novel", copies_total: 5, copies_available: 3 },
      { title: "Mathematics Class 8", author: "Punjab Textbook Board", category: "Textbook", copies_total: 40, copies_available: 32 }],
    setup_tasks: [
      { step: "Add school profile & campuses", status: "Done" },
      { step: "Create classes and sections", status: "Done" },
      { step: "Add students and guardians", status: "Pending" },
      { step: "Set fee structures and generate challans", status: "Pending" },
      { step: "Invite teachers, parents and students", status: "Pending" }],
  };
  for (const [table, rows] of Object.entries(sample)) {
    for (const row of rows) await insert(table, { ...row, school_id: demoSchool.id });
  }
  // Second school: separate data, invisible to Demo School users.
  await insert("students", { school_id: secondSchool.id, full_name: "Zainab Tariq", admission_no: "CG-2001",
    class_name: "Class 9", section: "A", gender: "Female", guardian_name: "Tariq Aziz",
    guardian_phone: "0321-5555555", status: "Active" });
  await insert("teachers", { school_id: secondSchool.id, full_name: "Sir Imran", subject: "Chemistry",
    classes: "9-A, 10-A", status: "Active" });
  await insert("fees", { school_id: secondSchool.id, student_name: "Zainab Tariq", class_name: "Class 9-A",
    challan_no: "CG-CH-1", month: m, amount: 9500, status: "Unpaid" });
  console.log("Seeded sample data for Demo School + City Grammar School (isolated).");
}

module.exports = { seed, hashPassword, verifyPassword };
