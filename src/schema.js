"use strict";
/**
 * Ilmora module catalogue.
 * Every module becomes a database table + REST API + admin screen automatically.
 * Field format: [name, label, type, required?, options?]
 * Types: text | number | date | select | textarea | email | tel
 */
const f = (name, label, type = "text", required = false, options) =>
  ({ name, label, type, required, ...(options ? { options } : {}) });

const CATEGORIES = [
  { id: "people", title: "Students, Parents & Staff" },
  { id: "teaching", title: "Teaching & School Day" },
  { id: "exams", title: "Exams & Results" },
  { id: "finance", title: "Fees & Money" },
  { id: "campus", title: "Campus Services" },
  { id: "communication", title: "Communication" },
  { id: "admin", title: "Running the School" },
];

const RESOURCES = [
  // ---- People ----
  { id: "students", cat: "people", icon: "🎓", name: "Students", fields: [
    f("full_name","Full name","text",true), f("admission_no","Admission number","text",true),
    f("class_name","Class","text",true), f("section","Section","text",true), f("gender","Gender","select",false,["Male","Female"]),
    f("date_of_birth","Date of birth","date"), f("guardian_name","Guardian name"), f("guardian_phone","Guardian phone","tel"),
    f("address","Address","textarea"), f("status","Status","select",false,["Active","Left","Graduated","Withdrawn"])] },
  { id: "admissions", cat: "people", icon: "📥", name: "Admissions", fields: [
    f("applicant_name","Applicant name","text",true), f("class_applied","Class applied for","text",true),
    f("guardian_name","Guardian name"), f("phone","Phone","tel"), f("inquiry_date","Inquiry date","date"),
    f("status","Status","select",false,["Inquiry","Under review","Accepted","Waitlisted","Rejected"])] },
  { id: "guardians", cat: "people", icon: "👨‍👩‍👧", name: "Parents & Guardians", fields: [
    f("full_name","Full name","text",true), f("relation","Relation","select",false,["Father","Mother","Guardian"]),
    f("phone","Phone","tel",true), f("email","Email","email"), f("children","Children (names/classes)"), f("address","Address","textarea")] },
  { id: "teachers", cat: "people", icon: "👩‍🏫", name: "Teachers", fields: [
    f("full_name","Full name","text",true), f("subject","Main subject","text",true), f("classes","Classes taught"),
    f("class_teacher_of","Class teacher of"), f("phone","Phone","tel"), f("email","Email","email"),
    f("joining_date","Joining date","date"), f("status","Status","select",false,["Active","On leave","Left"])] },
  { id: "staff", cat: "people", icon: "🧑‍💼", name: "Staff", fields: [
    f("full_name","Full name","text",true), f("designation","Designation","text",true), f("department","Department"),
    f("phone","Phone","tel"), f("email","Email","email"), f("joining_date","Joining date","date"),
    f("salary","Monthly salary (Rs)","number"), f("status","Status","select",false,["Active","On leave","Left"])] },
  { id: "payroll", cat: "people", icon: "💵", name: "Payroll", fields: [
    f("employee_name","Employee name","text",true), f("month","Month (YYYY-MM)","text",true),
    f("basic_salary","Basic salary (Rs)","number",true), f("allowances","Allowances (Rs)","number"),
    f("deductions","Deductions (Rs)","number"), f("net_salary","Net salary (Rs)","number"),
    f("status","Status","select",false,["Draft","Finalised","Paid"])] },

  // ---- Teaching ----
  { id: "classes", cat: "teaching", icon: "🏫", name: "Classes & Sections", fields: [
    f("class_name","Class","text",true), f("section","Section","text",true), f("class_teacher","Class teacher"),
    f("capacity","Capacity","number"), f("room","Room"), f("session","Academic session")] },
  { id: "timetable", cat: "teaching", icon: "🕘", name: "Timetable", fields: [
    f("class_name","Class & section","text",true), f("day","Day","select",true,["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]),
    f("period","Period","number",true), f("subject","Subject","text",true), f("teacher","Teacher"), f("room","Room"),
    f("start_time","Start time"), f("end_time","End time")] },
  { id: "attendance", cat: "teaching", icon: "✅", name: "Attendance", fields: [
    f("student_name","Student name","text",true), f("class_name","Class & section","text",true),
    f("date","Date","date",true), f("status","Status","select",true,["Present","Absent","Late","Leave"]),
    f("reason","Reason (if absent/late)")] },
  { id: "homework", cat: "teaching", icon: "📚", name: "Homework", fields: [
    f("class_name","Class & section","text",true), f("subject","Subject","text",true),
    f("title","Homework","textarea",true), f("assigned_date","Assigned date","date"), f("due_date","Due date","date"),
    f("teacher","Teacher")] },

  // ---- Exams ----
  { id: "exams", cat: "exams", icon: "📝", name: "Examinations", fields: [
    f("exam_name","Exam name","text",true), f("class_name","Class","text",true), f("subject","Subject","text",true),
    f("exam_date","Date","date"), f("total_marks","Total marks","number"), f("room","Room")] },
  { id: "results", cat: "exams", icon: "🏆", name: "Results & Report Cards", fields: [
    f("student_name","Student name","text",true), f("class_name","Class & section","text",true),
    f("exam_name","Exam","text",true), f("subject","Subject","text",true),
    f("obtained_marks","Obtained marks","number",true), f("total_marks","Total marks","number",true),
    f("grade","Grade"), f("remarks","Remarks")] },

  // ---- Finance ----
  { id: "fees", cat: "finance", icon: "🧾", name: "Fee Challans", fields: [
    f("student_name","Student name","text",true), f("class_name","Class & section"),
    f("challan_no","Challan number","text",true), f("month","Month (YYYY-MM)","text",true),
    f("amount","Amount (Rs)","number",true), f("due_date","Due date","date"),
    f("status","Status","select",false,["Unpaid","Paid","Part-paid","Overdue"])] },
  { id: "fee_payments", cat: "finance", icon: "🏦", name: "Fee Counter / Payments", fields: [
    f("challan_no","Challan number","text",true), f("student_name","Student name"),
    f("amount_paid","Amount paid (Rs)","number",true), f("payment_date","Payment date","date"),
    f("method","Method","select",false,["Cash","Bank transfer","Card","Online"]), f("received_by","Received by")] },
  { id: "scholarships", cat: "finance", icon: "🎁", name: "Scholarships & Concessions", fields: [
    f("student_name","Student name","text",true), f("class_name","Class & section"),
    f("percent","Relaxation %","number",true), f("reason","Reason"),
    f("status","Status","select",false,["Active","Paused","Cancelled"])] },
  { id: "accounts", cat: "finance", icon: "📒", name: "Finance & Accounts", fields: [
    f("entry_date","Date","date",true), f("type","Type","select",true,["Income","Expense"]),
    f("category","Category","text",true), f("description","Description","textarea"),
    f("amount","Amount (Rs)","number",true), f("campus","Campus")] },

  // ---- Campus services ----
  { id: "transport", cat: "campus", icon: "🚌", name: "Transport", fields: [
    f("route_name","Route name","text",true), f("vehicle_no","Vehicle number"), f("driver","Driver"),
    f("stops","Stops"), f("monthly_fare","Monthly fare (Rs)","number"), f("riders","Riders count","number")] },
  { id: "hostel", cat: "campus", icon: "🛏️", name: "Hostel", fields: [
    f("building","Building / block","text",true), f("room_no","Room number","text",true),
    f("bed_no","Bed number"), f("student_name","Boarder name"), f("monthly_rent","Monthly rent (Rs)","number"),
    f("status","Status","select",false,["Occupied","Vacant","Maintenance"])] },
  { id: "library_books", cat: "campus", icon: "📖", name: "Library Books", fields: [
    f("title","Book title","text",true), f("author","Author"), f("isbn","ISBN / barcode"),
    f("category","Category"), f("copies_total","Total copies","number"), f("copies_available","Available copies","number")] },
  { id: "library_issues", cat: "campus", icon: "🔖", name: "Library Issues & Returns", fields: [
    f("book_title","Book title","text",true), f("borrower_name","Borrower name","text",true),
    f("issue_date","Issue date","date"), f("due_date","Due date","date"), f("return_date","Return date","date"),
    f("status","Status","select",false,["Issued","Returned","Overdue"])] },
  { id: "assets", cat: "campus", icon: "🧰", name: "Assets & Inventory", fields: [
    f("item_name","Item name","text",true), f("asset_id","Asset ID"), f("category","Category"),
    f("quantity","Quantity","number"), f("location","Location / campus"), f("holder","Held by"),
    f("purchase_price","Purchase price (Rs)","number"), f("warranty_end","Warranty ends","date")] },

  // ---- Communication ----
  { id: "notices", cat: "communication", icon: "🔔", name: "Notices & Notifications", fields: [
    f("title","Title","text",true), f("message","Message","textarea",true),
    f("audience","Audience","select",false,["Everyone","Staff","Teachers","Parents","Students"]),
    f("publish_date","Publish date","date"), f("remove_date","Remove on","date")] },
  { id: "messages", cat: "communication", icon: "💬", name: "SMS / WhatsApp / Email Log", fields: [
    f("channel","Channel","select",true,["WhatsApp","SMS","Email"]), f("recipient","Recipient / group","text",true),
    f("message","Message","textarea",true), f("sent_at","Sent at"),
    f("status","Status","select",false,["Queued","Sent","Delivered","Failed"])] },
  { id: "events", cat: "communication", icon: "🎉", name: "Events", fields: [
    f("event_name","Event name","text",true), f("event_date","Date","date"), f("venue","Venue"),
    f("organiser","Organiser"), f("classes","Classes taking part"), f("budget","Budget (Rs)","number"),
    f("registration_fee","Registration fee (Rs)","number")] },
  { id: "polls", cat: "communication", icon: "🗳️", name: "Polls, Lost & Found", fields: [
    f("kind","Kind","select",true,["Poll","Lost","Found"]), f("title","Title / question","text",true),
    f("details","Details / options","textarea"), f("audience","Audience"),
    f("status","Status","select",false,["Open","Closed","Resolved"])] },
  { id: "suggestions", cat: "communication", icon: "💡", name: "Suggestion Box", fields: [
    f("sender_type","From","select",false,["Parent","Student","Teacher","Staff"]),
    f("sender_name","Name (optional)"), f("suggestion","Suggestion","textarea",true),
    f("month","Month (YYYY-MM)"), f("status","Status","select",false,["New","Read","Actioned"])] },

  // ---- Admin ----
  { id: "documents", cat: "admin", icon: "🪪", name: "Documents, Certificates & ID Cards", fields: [
    f("person_name","Student / staff name","text",true),
    f("doc_type","Document type","select",true,["ID card","Leaving certificate","Character certificate","B-Form copy","Admission form","Experience letter","Other"]),
    f("serial_no","Serial number"), f("issue_date","Issue date","date"), f("notes","Notes")] },
  { id: "campuses", cat: "admin", icon: "🏢", name: "Campuses", fields: [
    f("campus_name","Campus name","text",true), f("city","City"), f("address","Address","textarea"),
    f("admin_name","Campus admin"), f("phone","Phone","tel"),
    f("status","Status","select",false,["Active","Inactive"])] },
  { id: "policies", cat: "admin", icon: "⚖️", name: "School Policies", fields: [
    f("policy_name","Policy name","text",true), f("category","Category"),
    f("details","Details","textarea",true), f("effective_from","Effective from","date")] },
  { id: "setup_tasks", cat: "admin", icon: "🧭", name: "Setup Guide Checklist", fields: [
    f("step","Setup step","text",true), f("details","Details"),
    f("status","Status","select",false,["Pending","Done"]), f("done_date","Done date","date")] },
];

module.exports = { CATEGORIES, RESOURCES };
