# EduAstra — School & College Management System

A complete, full-stack school & college management system for single campuses
and educational groups in Pakistan: public website + admin app + REST API +
database, all in one service. Deploy it on Railway with a few clicks.

## 🚀 Deploy on Railway (GitHub → Railway → live)

1. Push this repo to GitHub (already done if you're reading this there).
2. Go to [railway.app](https://railway.app) → **New Project → Deploy from GitHub repo**
   → select **ilmora-school-management**. Railway detects Node.js and deploys it.
3. **Add the database** — pick one:
   - **Postgres (recommended):** in the project, click **＋ New → Database → PostgreSQL**.
     Railway sets `DATABASE_URL` automatically and EduAstra uses it. Then redeploy the app service.
   - **Built-in SQLite:** no plugin needed. Add a **Volume** to the app service mounted at
     `/data` and set variable `DATABASE_PATH=/data/ilmora.db` so data survives redeploys.
4. In the app service → **Variables**, set:
   - `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` — the Super Admin who controls all schools
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD` — the first (demo) school's admin
   - `NODE_ENV=production`
5. **Settings → Networking → Generate Domain.** Done — your site is live.
   - Website: `https://your-domain/` · App login: `https://your-domain/app`
   - Health check: `https://your-domain/api/health`

> First run creates the tables, demo users and sample school data automatically.
> Log in as admin and change passwords / delete demo users before real use.

### Demo logins (change immediately after deploy)

| Role         | Email                       | Password   |
|--------------|-----------------------------|------------|
| Super Admin  | superadmin@ilmora.school    | super123   |
| School Admin | admin@ilmora.school         | admin123   |
| School Admin (City Grammar) | admin@citygrammar.school | city12345 |
| Teacher | teacher@ilmora.school  | teacher123 |
| Parent  | parent@ilmora.school   | parent123  |
| Student | student@ilmora.school  | student123 |

## ✨ What's inside

**Public website** (`/`) — hero with dashboard preview, all 33 modules with
search & filters, role tabs, pricing calculator, FAQ, and a free-demo form
that saves requests into the database (visible in the admin app).

**Admin app** (`/app`) — login with role-based access, then every module is
live with add / edit / delete / search / CSV export:

- **People:** Students, Admissions, Parents & Guardians, Teachers, Staff, Payroll
- **Teaching:** Classes & Sections, Timetable, Attendance, Homework
- **Exams:** Examinations, Results & Report Cards
- **Finance:** Fee Challans, Fee Counter / Payments, Scholarships, Accounts
- **Campus:** Transport, Hostel, Library Books, Library Issues, Assets
- **Communication:** Notices, SMS/WhatsApp/Email log, Events, Polls & Lost/Found, Suggestions
- **Admin:** Documents & ID Cards, Campuses, Policies, Setup Checklist
- **System:** Dashboard with live stats, Reports, Users & Roles, Demo Requests,
  activity log, change password

**Multi-school (tenants):** one **Super Admin** only creates schools and
their School Admin login, sees each school's **total registered students**
count, and can stop/start a school's services at any time (stopping blocks
all its users immediately). The Super Admin has **no access to any school's
internal detail** — no student records, fees, users or reports (enforced in
the API, not just hidden in the UI). Everything inside a school belongs to
its **School Admin**. Each school's data is fully isolated by `school_id`.

**Roles:** Super Admin (schools + student counts only) · School Admin (own school, everything) ·
Teacher (attendance, homework, marks, exams…) · Parent & Student (view +
suggestions). Sensitive modules (payroll, accounts) are hidden from parents/students.

## 🛠 Tech

- **Backend:** Node.js (≥22.5), zero-framework HTTP server — `server.js`
- **Database:** PostgreSQL via `DATABASE_URL` (Railway plugin) **or** built-in
  SQLite file — same code, automatic choice (`src/db.js`)
- **Modules:** defined once in `src/schema.js`; tables, API and admin screens
  are generated from it. Add a module = add one entry there.
- **Auth:** scrypt password hashing, httpOnly session cookies, role permissions
- **Frontend:** plain HTML/CSS/JS, light/dark theme, fully responsive

```
server.js              API + static server
src/schema.js          module catalogue (30 resources, 7 groups)
src/db.js              Postgres / SQLite layer
src/seed.js            first-run users + sample data
index.html             public website
app.html               admin app
assets/css, assets/js  styles + frontend logic
test/smoke.js          end-to-end API tests
railway.toml           Railway deploy config (healthcheck included)
```

## 💻 Run locally

```bash
npm install     # only needed for PostgreSQL (pg driver)
npm start       # http://localhost:3000  (SQLite database created automatically)
npm test        # boots a temp server and runs 38 API checks (incl. tenant isolation)
```

## 🔌 API (summary)

```
GET    /api/health                 public health + database type
POST   /api/demo-requests          public demo form
POST   /api/auth/login | logout    session cookie auth
GET    /api/auth/me
POST   /api/auth/change-password
GET    /api/modules                module catalogue for the frontend
GET    /api/dashboard              live stats
GET    /api/reports                class / fee / attendance / accounts summaries
GET|POST|DELETE /api/users         admin only
GET    /api/demo-requests          Super Admin only
GET|POST|PUT|DELETE /api/schools   Super Admin: create school + admin, suspend, delete
GET|POST        /api/<module>      list ( ?search= ) / create
GET|PUT|DELETE  /api/<module>/<id> read / update / delete
```

## ⚙️ Environment variables

See `.env.example`. Key ones: `PORT` (Railway sets it), `DATABASE_URL`
(Postgres), `DATABASE_PATH` (SQLite), `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
`NODE_ENV=production`.
