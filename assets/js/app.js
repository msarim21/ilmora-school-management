"use strict";

/* ---------- Module catalogue (33 modules) ---------- */
const CATEGORIES = [
  { id: "people", title: "Students, parents & staff", sub: "Every person in the school on one record — admission to leaving, joining to payroll." },
  { id: "teaching", title: "Teaching & the school day", sub: "Classes, timetables, attendance and homework, built once and used by everyone." },
  { id: "exams", title: "Exams & results", sub: "From the date sheet to the report card, from marks typed once." },
  { id: "finance", title: "Fees & money", sub: "Challans, collection, scholarships and the school's own accounts." },
  { id: "campus", title: "Campus services", sub: "Transport, hostel, library and assets — each with its own records and vouchers." },
  { id: "communication", title: "Communication & school life", sub: "Notices, messages, events, polls and suggestions that reach the right people." },
  { id: "admin", title: "Running the school", sub: "Campuses, policies, roles, reports and documents under the school's own control." },
];

const M = (cat, icon, name, desc, points) => ({ cat, icon, name, desc, points });
const MODULES = [
  M("people","🎓","Student management","One profile per student that follows them from admission to graduation.",
    ["Personal and guardian details in one record","Admission number, class and section on every profile","Attendance, fees and results on the same profile","Search by name, admission number or phone","Printable class lists and attendance sheets","Every change kept with who made it and when"]),
  M("people","🪪","Student profile","Open a student to see everything about them on a single page.",
    ["Attendance of the last 90 days at a glance","Fee challans, concessions and a fee statement","Results, board results and the annual report card","Admission form, B-Form copy and certificates attached"]),
  M("people","📥","Admissions","Enrol new students straight into their class, with guardians linked from day one.",
    ["New admission entered once, straight into a class and section","Inquiries with follow-up dates, then applications","Under review, accepted, waitlisted or rejected","An accepted application becomes a student in one step","Import many students and parents from a filled file"]),
  M("people","👨‍👩‍👧","Parent & guardian portal","Guardians linked to their children, with the information they need to follow along.",
    ["One guardian account for several children","Attendance, fee status and results at a glance","School notices delivered to the right families","Brothers and sisters grouped, with one family fee statement","Paid fee slips uploaded from the phone for verification"]),
  M("people","⬆️","Promotion & former students","Move a whole class up at the end of the year, and keep every student who left.",
    ["A class promoted to the next class with sections mapped","A promotion can be undone if it was a mistake","Left, withdrawn and graduated students kept and restorable","Status changed for one student or a whole section"]),
  M("people","👩‍🏫","Teacher management","Teacher profiles, subject assignments and class responsibilities in one place.",
    ["Subjects and sections each teacher takes","Class teacher assignments","Their own timetable, classes and marks entry","Teaching stages (Primary, Middle…) to filter by"]),
  M("people","🧑‍💼","Staff management","Records for teaching and non-teaching staff, with roles that match their work.",
    ["Staff profiles, departments and designations","Role-based accounts for office, accounts and admin staff","Staff attendance: all present in one press, then exceptions","Staff lists in Excel, CSV, PDF or print","Joining and experience letters and employee cards"]),
  M("people","💵","Payroll & salary slips","The month's salaries from attendance and salary structures: draft, check, finalise, pay.",
    ["Basic salary and the school's own allowances per person","Absence, leave and overtime worked into the month","Mark one, selected or all salaries paid from an account","Salary slips in each staff member's own portal"]),

  M("teaching","🏫","Classes & sections","Model your academic structure once: sessions, classes, sections and subjects.",
    ["Academic sessions and terms","Classes, sections and subject combinations","Capacity and class teacher per section","Science / Arts groups for classes 9 to 12","Board registration and roll numbers"]),
  M("teaching","🕘","Timetable","Build weekly timetables per section and see clashes before they happen.",
    ["Periods, breaks and working days per campus","Teacher and room clash warnings","Visible to teachers, students and parents","Every section's week made at once, then fixed by hand","Shifts, seasonal timings and substitutes for absent teachers"]),
  M("teaching","✅","Attendance","Daily attendance taken in seconds, with absences visible the same morning.",
    ["Mark a whole section present, then record exceptions","Late, leave and absent reasons","Daily and monthly attendance reports","Parents told when their child is absent or late","Lesson attendance by subject teachers"]),
  M("teaching","📚","Homework & learning","Homework set by teachers for a section and subject, shown to their students.",
    ["Homework by section and subject with a due date","Students see it in their own portal","The day's diary for every class from one screen","Weekly lesson plans sent to the head for approval"]),

  M("exams","📝","Examinations","Plan exams, enter marks once and let the system do the totals.",
    ["Exam terms, subjects and maximum marks","Marks entry by teacher, per subject and section","Grading schemes your institution defines","Date sheets for every class, and admit slips","A countdown on the portals before the first paper"]),
  M("exams","🏆","Results & report cards","Report cards produced from the marks already entered, ready to print or share.",
    ["Report cards per student and term","Positions, grades and remarks","Results published to parents when you choose","Colour or black-and-white cards with a QR code","The class result list on one page, highest first"]),

  M("finance","🧾","Fee management","Fee structures, monthly challans and payments — transport and hostel on their own vouchers.",
    ["Fee structures by class, challans for a whole month in one run","Transport, hostel and one-off challans with your own lines","Receipts, outstanding balances and collection reports","Instalments, late fines and sibling concessions"]),
  M("finance","🏦","Fee counter & collection","Scan or type a challan number, take the money and print the receipt.",
    ["Fee counter with instant receipts","Paid slips uploaded by parents, verified by the office","Bank statement matched to challans","Defaulters list and day-close reports"]),
  M("finance","🎁","Scholarships & concessions","Take a percent off a student's monthly fee, with every change recorded.",
    ["25, 50, 75, 100 percent or any relaxation","A scholarship finder by previous-class marks","Pause or cancel for chosen months","Challan shows actual fee, relaxation and payable amount"]),
  M("finance","📒","Finance & accounts","Income, expenses and payroll beside fee collection, for a full financial picture.",
    ["Expense recording by category","Income and expense statements","Cash in hand and bank accounts with a day-by-day cash book","Campuses compared side by side"]),

  M("campus","🚌","Transport","Routes, stops and vehicles, with riders on their own transport vouchers.",
    ["Routes, stops and vehicles","Students assigned to routes","Transport fee vouchers and their own collection","Drivers and conductors from the staff list","Fitness and insurance dates for every vehicle"]),
  M("campus","🛏️","Hostel","Rooms, beds and boarders, with hostel rent and mess on their own vouchers.",
    ["Buildings, rooms and beds","Boarder allocation","Hostel fee vouchers and their own collection","Moves and vacated beds kept in each boarder's history"]),
  M("campus","📖","Library","Catalogue books and track issues and returns for students and staff.",
    ["Book catalogue and copies","Issue, return and due dates, with overdue lists","A library desk: scan a book, pick the borrower, lend","Barcode labels to print","Late fines sent to a challan or waived"]),
  M("campus","🧰","Assets & inventory","Every asset with its ID, price, place, holder, warranty and service history.",
    ["Items and stock levels per campus","Issue and receipt records","Low-stock lists","Warranty-ending and service-due alerts"]),

  M("communication","🔔","Notifications","Notices and reminders that reach the right people, not everyone.",
    ["Notices for staff, guardians or students","Fee reminders and school announcements","A bell with unread notifications on every portal","A school calendar of events and holidays"]),
  M("communication","💬","SMS, WhatsApp & e-mail","Messages to the whole school, a class or chosen parents, through the channels you connect.",
    ["E-mail, SMS or WhatsApp from one screen","Automatic messages on absence or a fee challan, if you choose","A message log with each message's state; failed ones resent"]),
  M("communication","🎉","Events","Sports days, trips and fairs: registration, fees, attendance and certificates.",
    ["Date, venue, organiser, budget and classes taking part","Registration with a last day and a fee","Attendance, awards and certificates in bulk","Expenses tracked against the budget"]),
  M("communication","🗳️","Polls, lost & found","A school board for polls with pictures and for lost-and-found notices.",
    ["Polls to chosen staff, classes, students or parents — one vote each","Results as they come in","Lost and found notices with pictures"]),
  M("communication","💡","Suggestion box","Staff, parents and students each send one suggestion a month.",
    ["One suggestion per person per month","Name hidden unless the sender shows it","Read by month and by who sent it"]),

  M("admin","🪪","Documents, certificates & cards","Certificates, forms and records attached to the person they belong to.",
    ["Files linked to student and staff records, access by role","Certificates generated from records","Student ID cards — for a student, section, class or school","Leaving certificates, alumni cards, joining letters","A serial and QR code anyone can scan to check"]),
  M("admin","🏢","Multi-campus","Run several campuses under one institution, each with its own staff and boundaries.",
    ["Campuses under one educational group","Campus-level roles and permissions","Group-wide view for management","Campus benchmark: students, results, fees, profit"]),
  M("admin","⚖️","School policies","Your own rules, applied by the system: late fines, concessions, leave, working days.",
    ["Late fee fines in stages, never charged twice","Sibling and staff-child concessions","Staff leave, student attendance and library rules","Working days: your own weekly pattern"]),
  M("admin","📊","Reports & analytics","Clear reports for daily decisions, from a single section to the whole group.",
    ["Attendance, fee and result summaries","Filters by class, section and period","Dashboards for owners, teachers and guardians","Every list in Excel, CSV, PDF or print"]),
  M("admin","🔐","Users, roles & activity log","Make a role for each kind of job, and see every change made in the school.",
    ["Roles such as cashier or exam coordinator with exact access","Access by designation, with extra access when needed","An activity log of every change, newest first"]),
  M("admin","🧭","Setup guide & help","A step-by-step guide from your school profile to your first students.",
    ["Twelve steps, each opening the page where it is done","Steps tick themselves when the work is saved","A guide for teachers through their own portal","A “How to use” article on every page"]),
];

/* ---------- Render modules with search + filters ---------- */
const groupsEl = document.getElementById("moduleGroups");
const countEl = document.getElementById("moduleCount");
const emptyEl = document.getElementById("moduleEmpty");
const searchEl = document.getElementById("moduleSearch");
const filtersEl = document.getElementById("categoryFilters");
let activeCategory = "all";

filtersEl.innerHTML =
  `<button class="filter-btn active" data-cat="all">All 33 modules</button>` +
  CATEGORIES.map(c => `<button class="filter-btn" data-cat="${c.id}">${c.title}</button>`).join("");

function moduleCard(m) {
  return `<article class="module-card">
    <div class="module-head"><span class="module-icon" aria-hidden="true">${m.icon}</span><span class="available">Included</span></div>
    <h4>${m.name}</h4><p>${m.desc}</p>
    <ul class="module-details" hidden>${m.points.map(p => `<li>${p}</li>`).join("")}</ul>
    <button class="module-toggle" aria-expanded="false">See what's inside ↓</button>
  </article>`;
}

function renderModules() {
  const q = searchEl.value.trim().toLowerCase();
  let shown = 0;
  groupsEl.innerHTML = CATEGORIES.map(cat => {
    if (activeCategory !== "all" && activeCategory !== cat.id) return "";
    const items = MODULES.filter(m => m.cat === cat.id &&
      (!q || (m.name + " " + m.desc + " " + m.points.join(" ")).toLowerCase().includes(q)));
    if (!items.length) return "";
    shown += items.length;
    return `<div class="module-group">
      <h3>${cat.title}</h3><p class="group-sub">${items.length} module${items.length > 1 ? "s" : ""} · ${cat.sub}</p>
      <div class="module-grid">${items.map(moduleCard).join("")}</div></div>`;
  }).join("");
  countEl.textContent = `Showing ${shown} of ${MODULES.length} modules`;
  emptyEl.hidden = shown !== 0;
  groupsEl.querySelectorAll(".module-toggle").forEach(btn => {
    btn.addEventListener("click", () => {
      const list = btn.previousElementSibling;
      const open = list.hidden;
      list.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = open ? "Hide details ↑" : "See what's inside ↓";
    });
  });
}
searchEl.addEventListener("input", renderModules);
filtersEl.addEventListener("click", e => {
  const btn = e.target.closest(".filter-btn");
  if (!btn) return;
  activeCategory = btn.dataset.cat;
  filtersEl.querySelectorAll(".filter-btn").forEach(b => b.classList.toggle("active", b === btn));
  renderModules();
});
renderModules();

/* ---------- Role tabs ---------- */
const ROLES = {
  admin: { title: "Administrators run the school from one place",
    text: "Principal, coordinators, office and accounts staff see admissions, fees and attendance on one screen, with reports by campus, class and period.",
    points: ["Admissions, fees and attendance on one screen","Reports by campus, class and period","Access rules set once, applied everywhere"],
    preview: ["🎓 1,248 students · 94% present today","🧾 Fees collected this month: 82%","⚠️ 17 fee defaulters need a reminder"] },
  teacher: { title: "Teachers focus on teaching, not paperwork",
    text: "Attendance, homework and marks for their own classes, on a laptop or a phone — totals worked out as they type.",
    points: ["Attendance for a section in a few taps","Marks entered once, totals done for you","Timetable and class lists always current"],
    preview: ["✅ Class 8-B attendance marked · 2 absent","📝 Maths marks entered for 38 students","🕘 Next period: Science, Room 12"] },
  parent: { title: "Parents always know how their child is doing",
    text: "Attendance, fees and results for each of their children, and notices from school — one account for brothers and sisters.",
    points: ["Attendance, fees and results for their children","Notices from school in one place","One account for brothers and sisters"],
    preview: ["🎓 Ali — present today, 96% this month","🧾 December challan paid ✓","🏆 Term result: 88% · Position 3"] },
  student: { title: "Students see their day at a glance",
    text: "Their timetable, homework, results and notices in their own portal, on any phone.",
    points: ["Timetable and results in one place","Homework with due dates","Notices from their school"],
    preview: ["🕘 Today: Maths, English, Science, Urdu","📚 Homework: English essay — due Friday","🔔 Sports day registration is open"] },
};
const rolePanel = document.getElementById("rolePanel");
function renderRole(key) {
  const r = ROLES[key];
  rolePanel.innerHTML = `<div><h3>${r.title}</h3><p>${r.text}</p>
    <ul class="check-list">${r.points.map(p => `<li>${p}</li>`).join("")}</ul></div>
    <div class="role-preview">${r.preview.map(p => `<p>${p}</p>`).join("")}</div>`;
}
document.querySelectorAll(".role-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".role-tab").forEach(t => t.classList.toggle("active", t === tab));
    renderRole(tab.dataset.role);
  });
});
renderRole("admin");

/* ---------- Pricing calculator ---------- */
const range = document.getElementById("studentRange");
function updatePrice() {
  const n = Number(range.value);
  document.getElementById("studentCount").textContent = n.toLocaleString("en-PK");
  const total = Math.max(4000, n * 20);
  document.getElementById("priceTotal").textContent = "Rs " + total.toLocaleString("en-PK");
}
range.addEventListener("input", updatePrice);
updatePrice();

/* ---------- FAQ ---------- */
const FAQS = [
  ["Do we need to buy modules separately?", "No. Every plan includes all 33 modules — students, fees, exams, transport, library, payroll and everything else. New modules are added at no extra cost."],
  ["We have more than one campus. Can Ilmora handle that?", "Yes. Each campus keeps its own staff, classes, timetable and fee plans, while management gets a group-wide view and side-by-side campus comparison."],
  ["Can parents really use it on a simple phone?", "Yes. The parent portal is made for phones first: attendance, fees, results and notices in a few taps, with one account for all their children."],
  ["How long does setup take?", "Most schools are ready within days. A 12-step setup guide walks you through it, students can be imported from a file, and our team helps you in the free demo and onboarding."],
  ["Is our student data safe?", "Each institution's data is separated from every other, access is role-based, connections are encrypted, and every change is kept in an activity log. Your data stays yours — ask for a copy anytime."],
  ["What does it cost?", "Rs 20 per student per month on the launch offer, with a minimum of Rs 4,000/month. Teachers, staff and parents are unlimited on every plan."],
];
document.getElementById("faqList").innerHTML = FAQS.map(([q, a]) =>
  `<div class="faq-item"><button class="faq-q" aria-expanded="false">${q}<span>＋</span></button><div class="faq-a"><p>${a}</p></div></div>`).join("");
document.querySelectorAll(".faq-q").forEach(btn => {
  btn.addEventListener("click", () => {
    const item = btn.parentElement;
    const open = item.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(open));
    btn.querySelector("span").textContent = open ? "－" : "＋";
  });
});

/* ---------- Demo form ---------- */
const form = document.getElementById("demoForm");
form.addEventListener("submit", e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  const error = document.getElementById("formError");
  const phoneDigits = String(data.phone || "").replace(/\D/g, "");
  if (!data.name.trim() || !data.school.trim()) {
    error.textContent = "Please add your name and your school / college name.";
    error.hidden = false; return;
  }
  if (phoneDigits.length < 10) {
    error.textContent = "Please add a valid WhatsApp number so we can reach you.";
    error.hidden = false; return;
  }
  error.hidden = true;
  fetch("/api/demo-requests", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data) }).catch(() => {});
  try {
    const saved = JSON.parse(localStorage.getItem("ilmora-demo-requests") || "[]");
    saved.push({ ...data, at: new Date().toISOString() });
    localStorage.setItem("ilmora-demo-requests", JSON.stringify(saved));
  } catch (_) { /* storage unavailable — request still shown as received */ }
  document.getElementById("successText").textContent =
    `Thank you, ${data.name.trim()}. We will WhatsApp you at ${data.phone.trim()} within one working day to schedule the demo for ${data.school.trim()}.`;
  form.hidden = true;
  document.getElementById("demoSuccess").hidden = false;
});
document.getElementById("sendAnother").addEventListener("click", () => {
  form.reset(); form.hidden = false;
  document.getElementById("demoSuccess").hidden = true;
});

/* ---------- Theme, nav, counters, reveal, back-to-top ---------- */
const themeBtn = document.getElementById("themeToggle");
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("ilmora-theme", t); } catch (_) {}
}
try { setTheme(localStorage.getItem("ilmora-theme") || "light"); } catch (_) { setTheme("light"); }
themeBtn.addEventListener("click", () =>
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

const navToggle = document.getElementById("navToggle");
const mainNav = document.getElementById("mainNav");
navToggle.addEventListener("click", () => {
  const open = mainNav.classList.toggle("open");
  navToggle.setAttribute("aria-expanded", String(open));
});
mainNav.querySelectorAll("a").forEach(a => a.addEventListener("click", () => mainNav.classList.remove("open")));
addEventListener("keydown", e => { if (e.key === "Escape") mainNav.classList.remove("open"); });
document.addEventListener("click", e => {
  if (mainNav.classList.contains("open") && !e.target.closest(".site-header")) {
    mainNav.classList.remove("open");
    navToggle.setAttribute("aria-expanded", "false");
  }
});

const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add("inview");
    entry.target.querySelectorAll("[data-count]").forEach(el => {
      const target = Number(el.dataset.count);
      let n = 0;
      const tick = () => { n += 1; el.textContent = n; if (n < target) requestAnimationFrame(tick); };
      tick();
    });
    observer.unobserve(entry.target);
  });
}, { threshold: 0.15 });
document.querySelectorAll(".reveal").forEach(el => observer.observe(el));

const toTop = document.getElementById("toTop");
addEventListener("scroll", () => toTop.classList.toggle("show", scrollY > 600), { passive: true });
toTop.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
document.getElementById("year").textContent = new Date().getFullYear();

/* ---- Same-page dashboard login ---- */
(function () {
  const modal = document.getElementById("loginModal");
  const openBtns = document.querySelectorAll(".open-login, #openLogin");
  if (!modal || !openBtns.length) return;
  const closeBtn = document.getElementById("closeLogin");
  const form = document.getElementById("homeLoginForm");
  const err = document.getElementById("homeLoginError");
  const btn = document.getElementById("homeLoginBtn");
  function open() {
    modal.hidden = false;
    document.body.classList.add("no-scroll");
    setTimeout(() => document.getElementById("homeEmail").focus(), 50);
  }
  function close() {
    modal.hidden = true;
    document.body.classList.remove("no-scroll");
    err.hidden = true;
  }
  openBtns.forEach(b => b.addEventListener("click", open));
  closeBtn.addEventListener("click", close);
  modal.addEventListener("click", e => { if (e.target === modal) close(); });
  addEventListener("keydown", e => { if (e.key === "Escape" && !modal.hidden) close(); });
  document.getElementById("loginToDemo").addEventListener("click", close);
  if (location.hash === "#login") open();
  form.addEventListener("submit", async e => {
    e.preventDefault();
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = "Logging in…";
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: document.getElementById("homeEmail").value.trim(),
          password: document.getElementById("homePassword").value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Login failed. Check email and password.");
      location.href = "/app";
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
      btn.textContent = "Log in to dashboard";
    }
  });
})();
