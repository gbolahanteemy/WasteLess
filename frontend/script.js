/* ===== Colours (taken from the WasteLess logo) =====
   Change them here and the whole page updates. */
:root {
  --primary: #045572;       /* logo navy: titles, buttons, active menu */
  --primary-light: #0a7ea4; /* logo vial blue: hover, progress bars */
  --primary-soft: #e3f1f7;  /* very light blue: active menu background */
  --green: #2f9e1f;         /* logo green (a bit darker so text is readable) */
  --green-soft: #e8f6e4;    /* very light green: highlight card */
  --brand-navy: #045572;    /* "Waste" in the logo */
  --brand-green: #3eaf29;   /* "Less" in the logo */
  --amber: #f59e0b;         /* warning */
  --red: #dc2626;           /* danger / expired */
  --bg: #f3f7f9;            /* soft clinic background */
  --card: #ffffff;
  --text: #1f2937;
  --muted: #6b7280;
  --border: #e5e7eb;
  --radius: 14px;
  --shadow: 0 2px 10px rgba(4, 85, 114, 0.08);
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  background: var(--bg);
  color: var(--text);
}

h2 { font-size: 15px; color: var(--primary); margin-bottom: 14px; }
.muted { color: var(--muted); font-size: 13px; }
.hidden { display: none !important; }

/* ===== Page layout: sidebar + main ===== */
.layout {
  display: grid;
  grid-template-columns: 230px minmax(0, 1fr);
  min-height: 100vh;
}

/* ===== Sidebar ===== */
.sidebar {
  background: var(--card);
  border-right: 1px solid var(--border);
  position: sticky;
  top: 0;
  align-self: start;
  height: 100vh;
}

.logo {
  background: var(--card);
  border-bottom: 1px solid var(--border);
  padding: 16px 20px;
  display: flex;
  gap: 10px;
  align-items: center;
}
.logo-img { width: 44px; height: 44px; }
.logo-text { font-size: 22px; font-weight: 800; letter-spacing: -0.5px; }
.logo-waste { color: var(--brand-navy); }
.logo-less { color: var(--brand-green); }

.profile {
  text-align: center;
  padding: 24px 16px;
  border-bottom: 1px solid var(--border);
}
.avatar {
  width: 64px; height: 64px;
  margin: 0 auto 10px;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 700;
  display: grid;
  place-items: center;
}
.profile h3 { font-size: 15px; }
.profile p { font-size: 12px; color: var(--muted); }

.nav { display: flex; flex-direction: column; padding: 16px 12px; gap: 4px; }
.nav a {
  text-decoration: none;
  color: var(--text);
  font-size: 14px;
  padding: 10px 12px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  gap: 10px;
}
.nav a svg { width: 20px; height: 20px; color: var(--muted); }
.nav a:hover svg, .nav a.active svg { color: var(--primary); }
.nav a:hover, .nav a.active { background: var(--primary-soft); color: var(--primary); }

/* ===== Main area ===== */
.main { min-width: 0; padding: 24px 28px; display: flex; flex-direction: column; gap: 20px; }

.header { display: flex; justify-content: space-between; align-items: center; }
.header-actions { display: flex; gap: 10px; }
.sample-badge {
  font-size: 11px;
  font-weight: 600;
  vertical-align: middle;
  margin-left: 8px;
  padding: 3px 8px;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  cursor: help;
}
.header h1 { color: var(--primary); font-size: 26px; }
.tagline { color: var(--muted); font-size: 14px; }

.header-btn {
  position: relative;
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 50%;
  width: 44px; height: 44px;
  font-size: 18px;
  cursor: pointer;
}
/* SVG icon buttons: "currentColor" in the SVG uses this colour */
.icon-btn { display: grid; place-items: center; color: var(--primary); }
.icon-btn svg { width: 22px; height: 22px; }
.icon-btn:hover { color: var(--primary-light); border-color: var(--primary-light); }
#logout:hover { color: var(--red); border-color: var(--red); }  /* red hint: you're leaving */

.badge {
  position: absolute; top: -4px; right: -4px;
  background: var(--red); color: white;
  font-size: 11px; font-weight: 700;
  border-radius: 999px; padding: 2px 6px;
}

.alert {
  background: #fef2f2;
  border-left: 5px solid var(--red);
  color: #991b1b;
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 14px;
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.alert svg { width: 20px; height: 20px; flex-shrink: 0; margin-top: 1px; }

.card {
  background: var(--card);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 20px;
}

/* ===== Form ===== */
#sim-form, .inline-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 14px;
  align-items: end;
}
#sim-form label, .inline-form label { font-size: 12px; color: var(--muted); display: flex; flex-direction: column; gap: 6px; }
#sim-form input, #sim-form select, .inline-form input, .inline-form select {
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font-size: 14px;
}
#sim-form input:focus, #sim-form select:focus, .inline-form input:focus, .inline-form select:focus { outline: 2px solid var(--primary-light); }

.btn {
  background: var(--primary);
  color: white;
  border: none;
  padding: 10px 16px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.btn:hover { background: var(--primary-light); }
.btn-small { padding: 5px 10px; font-size: 12px; }
.btn-danger { background: var(--red); }
.btn-danger:hover { background: #b91c1c; }
.btn-ghost { background: white; color: var(--text, #1f2937); border: 1px solid var(--border); }
.btn-ghost:hover { background: #f3f4f6; }
.btn-discard { background: white; color: var(--red); border: 1px solid #fca5a5; }
.btn-discard:hover { background: #fef2f2; }
.vial-actions { display: flex; gap: 6px; }
.vial-actions .btn { white-space: nowrap; }
.vial-bottom { flex-wrap: wrap; gap: 8px; }

/* ===== Discard pop-up ===== */
.dialog { margin: auto; border: none; border-radius: 14px; padding: 24px; width: min(440px, 92vw); box-shadow: 0 20px 50px rgba(0,0,0,.25); }
.dialog::backdrop { background: rgba(15, 23, 42, .45); }
.dialog h2 { font-size: 20px; margin-bottom: 4px; }
.dialog-sub { color: var(--muted); font-size: 14px; margin-bottom: 16px; }
.dialog label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--muted); margin-bottom: 14px; }
.dialog select, .dialog textarea { padding: 9px 10px; border: 1px solid var(--border); border-radius: 8px; font: inherit; font-size: 14px; color: inherit; }
.dialog-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 6px; }
.optional { color: var(--muted); font-weight: 400; }
.btn:disabled { background: var(--border); color: var(--muted); cursor: not-allowed; }

/* ===== Stat cards ===== */
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
.stat-card {
  background: var(--card);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 18px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}
.stat-card.highlight { background: var(--green-soft); }
.stat-label { font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); }
.stat-value { font-size: 24px; font-weight: 700; margin: 6px 0; }
.stat-sub { font-size: 12px; color: var(--muted); }
.stat-sub .up { color: var(--green); font-weight: 700; }
.stat-icon {
  width: 46px; height: 46px;
  border-radius: 50%;
  display: grid; place-items: center;
}
.stat-icon svg { width: 24px; height: 24px; }
.stat-icon.green { background: #d3efcc; color: var(--green); }
.stat-icon.blue-dark { background: #d6ecf5; color: var(--primary); }
.stat-icon.blue  { background: #e0f2fe; color: var(--primary-light); }
.stat-icon.mint  { background: var(--green-soft); color: var(--green); }

/* ===== Charts ===== */
.card-head { display: flex; justify-content: space-between; }
.chart-box { position: relative; height: 280px; }
.chart-box.small { height: 190px; }
.wastage-stats { display: flex; justify-content: space-around; text-align: center; margin-top: 14px; }
.wastage-stats p { font-size: 20px; font-weight: 700; }
.wastage-stats span { font-size: 12px; color: var(--muted); }
.red { color: var(--red); }
.green { color: var(--green); }
.primary-text { color: var(--primary); }

/* ===== Bottom row ===== */

/* Vial countdown cards */
/* Cards sit side by side when there's room, and stack on phones */
.vial-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
.vial {
  border: 1px solid var(--border);
  border-left: 6px solid var(--green);
  border-radius: 10px;
  padding: 12px 14px;
}
.vial.warning { border-left-color: var(--amber); background: #fffbeb; }
.vial.danger  { border-left-color: var(--red); background: #fef2f2; }
.vial.done    { border-left-color: var(--muted); background: #f9fafb; opacity: 0.7; }

.vial-top { display: flex; justify-content: space-between; align-items: center; }
.vial-id { font-weight: 700; }
.timer { font-family: Consolas, monospace; font-size: 18px; font-weight: 700; }
.vial.warning .timer { color: var(--amber); }
.vial.danger .timer  { color: var(--red); }

.progress { background: var(--border); height: 8px; border-radius: 999px; margin: 8px 0; overflow: hidden; }
.progress-fill { height: 100%; background: var(--primary-light); border-radius: 999px; }

.vial-bottom { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--muted); }
.vial-meta { font-size: 12px; color: var(--muted); margin: 2px 0 8px; }
.form-msg { font-size: 13px; margin-top: 10px; min-height: 18px; }
.form-msg.error { color: var(--red); }
.form-msg.ok { color: var(--green); }
.empty-note { color: var(--muted); font-size: 14px; }
.vial-msg { font-size: 12px; margin-top: 8px; font-weight: 600; display: flex; align-items: center; gap: 6px; }
.vial-msg svg { width: 16px; height: 16px; flex-shrink: 0; }
.vial.warning .vial-msg { color: #b45309; }   /* dark amber */
.vial.danger .vial-msg  { color: var(--red); }
.vial.used .vial-msg    { color: var(--green); }
.vial.done:not(.used) .vial-msg { color: var(--muted); }

/* Cohort table */
.table-wrap { overflow-x: auto; }
.table { width: 100%; border-collapse: collapse; font-size: 14px; }
.table th { text-align: left; color: var(--muted); font-weight: 500; padding: 10px 8px; border-bottom: 1px solid var(--border); }
.table td { padding: 12px 8px; border-bottom: 1px solid var(--border); }
.util { display: flex; align-items: center; gap: 8px; }
.util .progress { flex: 1; margin: 0; min-width: 60px; }
.pill { font-size: 12px; font-weight: 700; padding: 3px 8px; border-radius: 999px; }
.pill.good { background: var(--green-soft); color: var(--green); }
.pill.ok   { background: #fef3c7; color: #b45309; }
.pill.low  { background: #fee2e2; color: var(--red); }

/* ===== Smaller screens ===== */
@media (max-width: 1100px) {
  .stats { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 760px) {
  .layout { grid-template-columns: minmax(0, 1fr); }
  .sidebar { display: none; }
  .stats { grid-template-columns: 1fr; }
  .main { padding: 16px 16px 90px; } /* extra bottom space so the tab bar doesn't cover content */
  .table { font-size: 12px; }
  /* Hide the "Booked" and "Vials" columns on phones so the table fits */
  .table th:nth-child(3), .table td:nth-child(3),
  .table th:nth-child(5), .table td:nth-child(5) { display: none; }
  .table td { white-space: nowrap; padding: 12px 4px; }
  .util .progress { min-width: 30px; }
  .pill { flex-shrink: 0; }


  .header h1 { font-size: 22px; }
}

/* ===== Pages =====
   Only the current page's sections are shown, on every screen size. */
.off-page { display: none !important; }

/* ===== Mobile bottom tab bar (hidden on big screens) ===== */
.tabbar {
  display: none;
  position: fixed;
  left: 0; right: 0; bottom: 0;
  background: var(--card);
  border-top: 1px solid var(--border);
  box-shadow: 0 -2px 10px rgba(0, 0, 0, 0.05);
  z-index: 10;
}
.tab {
  flex: 1;
  position: relative;
  background: none;
  border: none;
  padding: 8px 0 10px;
  font-size: 11px;
  color: var(--muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  cursor: pointer;
}
.tab svg { width: 24px; height: 24px; }
.tab.active { color: var(--primary); font-weight: 700; }
.tab.active::before {           /* little navy line above the active tab */
  content: "";
  position: absolute; top: 0;
  width: 40%; height: 3px;
  background: var(--primary);
  border-radius: 0 0 3px 3px;
}
.tab-badge {
  position: absolute; top: 4px; left: 55%;
  background: var(--red); color: white;
  font-size: 10px;
  border-radius: 999px; padding: 1px 5px;
}

/* Show the tab bar on phones. This must come AFTER the .tabbar rule above,
   because in CSS the later rule wins. */
@media (max-width: 760px) {
  .tabbar { display: flex; }
}

/* ===== Wastage page ===== */
.wl-head { align-items: center; }
.wl-head h2 { margin: 0; }
.wl-periods { display: inline-flex; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
.wl-period { background: white; border: none; padding: 7px 14px; font: inherit; font-size: 13px; color: var(--muted); cursor: pointer; }
.wl-period + .wl-period { border-left: 1px solid var(--border); }
.wl-period.active { background: var(--primary); color: white; font-weight: 600; }

.wl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
.wl-grid .card { margin: 0; }
.wl-reason { margin-bottom: 14px; font-size: 14px; }
.wl-reason-top { display: flex; justify-content: space-between; margin-bottom: 6px; }
.wl-reason .progress { margin-bottom: 4px; }

@media (max-width: 1100px) {
  .wl-grid { grid-template-columns: 1fr; }
}
/* The base style hides some table columns on phones; keep all of ours */
@media (max-width: 760px) {
  .wl-table th, .wl-table td { display: table-cell !important; }
}
#wl-error:empty { display: none; }

/* ===== Home page ===== */
.home-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 18px; }
.home-grid .card { margin: 0; }
.hd-link { text-decoration: none; }
.hd-link:hover { color: var(--primary); }
.hd-vial { display: flex; justify-content: space-between; align-items: center; padding: 12px 0 12px 12px;
           border-left: 4px solid var(--green); border-bottom: 1px solid var(--border); margin-bottom: 4px; }
.hd-vial p { font-size: 12px; margin-top: 2px; }
.hd-vial.warning { border-left-color: var(--amber); }
.hd-vial.danger  { border-left-color: var(--red); }
.hd-time { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.hd-vial.warning .hd-time { color: #b45309; }
.hd-vial.danger .hd-time  { color: var(--red); }
@media (max-width: 1100px) {
  .home-grid { grid-template-columns: 1fr; }
}


/* ===== Open a new vial: new-vaccine boxes ===== */
.ov-new { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 14px; align-items: end;
          background: var(--primary-soft); border-radius: 10px; padding: 12px 14px; }
.ov-new-title { width: 100%; font-size: 13px; color: var(--primary); font-weight: 600; }
.ov-new label { flex: 1 1 180px; }

/* ===== Story cards (Spotify-style, instead of charts) ===== */
.stories { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-top: 16px; }
.story { border-radius: 14px; padding: 22px 20px; min-height: 130px; display: flex; flex-direction: column; justify-content: center; }
.story-wide { grid-column: span 2; }
.story-big { font-size: 30px; font-weight: 800; line-height: 1.1; letter-spacing: -0.5px; }
.story-line { font-size: 14px; margin-top: 8px; line-height: 1.45; }
.story-navy  { background: linear-gradient(135deg, #045572, #0a7ea4); color: #fff; }
.story-teal  { background: linear-gradient(135deg, #0a7ea4, #14a3a3); color: #fff; }
.story-green { background: linear-gradient(135deg, #2f9e1f, #3eaf29); color: #fff; }
.story-light { background: var(--primary-soft); color: var(--primary); }
.story-light .story-line { color: var(--text); }

/* Home: "This week at your clinic" sentences */
.hd-stories { margin-top: 6px; }
.hd-story { font-size: 16px; line-height: 1.5; padding: 12px 0; border-bottom: 1px solid var(--border); }
.hd-story:last-child { border-bottom: none; }
.hd-story strong { color: var(--primary); }
.hd-story strong.good { color: var(--green); }
.hd-story strong.bad { color: var(--red); }

@media (max-width: 1100px) {
  .stories { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 760px) {
  .stories { grid-template-columns: 1fr; }
  .story-wide { grid-column: auto; }
  .story-big { font-size: 26px; }
}

/* ===== Stock page ===== */
.st-vaccine { padding: 16px 0; border-bottom: 1px solid var(--border); }
.st-vaccine:last-child { border-bottom: none; }
.st-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.st-head h3 { font-size: 17px; color: var(--primary); }
.st-head p { font-size: 13px; margin-top: 2px; }
.st-when { font-size: 12px; color: var(--muted); }
.st-expiring_soon .st-when { color: #b45309; font-weight: 600; }
.st-expired td { color: var(--muted); }
.st-expired .st-when { color: var(--red); font-weight: 600; }
@media (max-width: 760px) {
  .st-table th, .st-table td { display: table-cell !important; }
}

/* Batch picker in "Open a new vial": wide enough to read lot, expiry and vials left */
#ov-batch-wrap { grid-column: span 2; }
@media (max-width: 760px) { #ov-batch-wrap { grid-column: auto; } }

/* ===== Today's session plan ===== */
.plan-intro { font-size: 13px; margin: -4px 0 12px; }
#plan-list { margin-top: 6px; }
.plan-item { border: 1px solid var(--border); border-left: 4px solid var(--primary); border-radius: 10px; padding: 14px 16px; margin-top: 12px; }
.plan-item.done { border-left-color: var(--green); }
.plan-item.danger { border-left-color: var(--red); }
.plan-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.plan-top h3 { font-size: 17px; color: var(--primary); }
.plan-top p { font-size: 13px; margin-top: 2px; }
.plan-headline { font-size: 18px; font-weight: 800; color: var(--primary); white-space: nowrap; }
.plan-item.done .plan-headline { color: var(--green); }
.plan-item.danger .plan-headline { color: var(--red); }
.plan-advice { margin: 10px 0 8px 18px; font-size: 14px; line-height: 1.55; }
.plan-edit { display: flex; align-items: end; gap: 10px; font-size: 13px; color: var(--muted); }
.plan-edit label { display: flex; flex-direction: column; gap: 4px; }
.plan-edit input { width: 110px; padding: 6px 8px; border: 1px solid var(--border); border-radius: 8px; font: inherit; }
@media (max-width: 760px) {
  .plan-top { flex-direction: column; }
}

/* Stock: vials that won't be used before they expire */
.st-risk { font-size: 12px; color: #b45309; font-weight: 600; }

/* ===== "Can be used for": number + hours/days ===== */
.limit-row { display: flex; gap: 6px; }
.limit-row input { flex: 1; min-width: 0; }
.limit-row select { width: auto; }
.limit-hint { grid-column: 1 / -1; font-size: 12px; color: var(--muted); margin-top: -4px; }
.vial-keep { color: var(--primary); }


/* Countdown stays on one line, also for "27 d 23 h" */
.timer { white-space: nowrap; }

/* ===== Impact page: plain sentences instead of charts ===== */
.im-intro { font-size: 13px; margin: -4px 0 8px; }
.im-slot { display: flex; gap: 16px; align-items: baseline; padding: 12px 0; border-bottom: 1px solid var(--border); font-size: 15px; line-height: 1.5; }
.im-slot:last-child { border-bottom: none; }
.im-slot strong { color: var(--primary); }
.im-time { font-weight: 700; color: var(--primary); white-space: nowrap; min-width: 120px; }
@media (max-width: 760px) {
  .im-slot { flex-direction: column; gap: 2px; }
}

/* Impact page: booking advice from the clinic's own records */
.rb-vaccine { padding: 12px 0; border-bottom: 1px solid var(--border); }
.rb-vaccine:last-child { border-bottom: none; }
.rb-vaccine h3 { font-size: 16px; color: var(--primary); margin-bottom: 4px; }
.rb-vaccine ul { margin-left: 18px; font-size: 14px; line-height: 1.6; }

/* ===== Clinics: manager switcher, overview, transfers ===== */
.clinic-switch { margin-top: 4px; max-width: 100%; padding: 4px 6px; border: 1px solid var(--border); border-radius: 6px;
                 font: inherit; font-size: 12px; color: var(--muted); background: white; }
.role-badge { display: inline-block; margin-top: 6px; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;
              background: var(--primary-soft); color: var(--primary); }
.cl-suggest { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 14px 16px; margin-top: 10px;
              border: 1px solid var(--border); border-left: 4px solid var(--amber); border-radius: 10px; }
.cl-suggest-head { font-size: 15px; margin-bottom: 4px; }
.cl-suggest-head strong { color: var(--primary); }
.cl-suggest .muted { font-size: 13px; }
.cl-clinic { padding: 14px 0; border-bottom: 1px solid var(--border); }
.cl-clinic:last-child { border-bottom: none; }
.cl-clinic-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.cl-clinic h3 { font-size: 16px; color: var(--primary); }
.cl-clinic .muted { font-size: 13px; }
.cl-clinic ul { margin: 8px 0 0 18px; font-size: 14px; line-height: 1.6; }
.cl-clinic .bad { color: var(--red); font-weight: 600; }
.cl-transfer { font-size: 14px; padding: 8px 0; border-bottom: 1px solid var(--border); }
.cl-transfer:last-child { border-bottom: none; }
@media (max-width: 760px) {
  .cl-suggest, .cl-clinic-top { flex-direction: column; align-items: flex-start; }
}


/* ===== Staff access (managers) ===== */
.ro-code { margin: 12px 0 4px; padding: 16px; border-radius: 12px; background: var(--primary-soft); color: var(--primary); font-size: 14px; }
.ro-code-values { display: flex; gap: 28px; flex-wrap: wrap; margin: 10px 0; }
.ro-code-values span { display: block; font-size: 12px; color: var(--muted); }
.ro-code-values strong { font-family: Consolas, monospace; font-size: 22px; letter-spacing: 1px; }
.ro-code .muted { font-size: 12px; }
.ro-actions { display: flex; gap: 6px; flex-wrap: wrap; }
@media (max-width: 760px) {
  .ro-table th, .ro-table td { display: table-cell !important; }
}

/* ===== Vaccine picker (our own list, so it works on phones) ===== */
.vpick { position: relative; display: block; }
.vpick input { width: 100%; padding-right: 34px !important; }
.vpick-arrow { position: absolute; right: 2px; top: 50%; transform: translateY(-50%); width: 30px; height: 30px;
               border: none; background: transparent; color: var(--muted); font-size: 14px; cursor: pointer; }
.vpick-list { position: absolute; z-index: 50; left: 0; right: 0; top: calc(100% + 4px); margin: 0; padding: 4px;
              list-style: none; background: var(--card, #fff); border: 1px solid var(--border); border-radius: 10px;
              box-shadow: 0 10px 25px rgba(4, 85, 114, 0.15); max-height: 260px; overflow-y: auto;
              -webkit-overflow-scrolling: touch; }
.vpick-item { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 11px 10px;
              border-radius: 8px; cursor: pointer; font-size: 14px; color: var(--text); min-height: 44px; }
.vpick-item span { font-size: 12px; color: var(--muted); white-space: nowrap; }
.vpick-item:hover, .vpick-item.active { background: var(--primary-soft); }
.vpick-item.chosen strong { color: var(--primary); }
.vpick-new { padding: 10px; font-size: 13px; color: var(--muted); line-height: 1.4; }

/* ===== Weekly recap (Home) ===== */
.recap-card { margin-bottom: 20px; }
.recap-head { align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.recap-head h2 { margin-bottom: 4px; }
.recap-head .muted { font-size: 13px; }
.recap-nav { display: flex; gap: 6px; }
.recap-nav .btn:disabled { background: #f3f4f6; color: #b6bcc4; border-color: var(--border); }
.recap-new { display: inline-block; margin-left: 6px; padding: 2px 8px; border-radius: 999px; font-size: 11px;
             font-weight: 700; background: #3eaf29; color: #fff; vertical-align: middle; }
/* Picker: name on top, details under it, and never narrower than 240px */
.vpick-list { min-width: max(100%, 240px); }
.vpick-item { flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; }
.vpick-item span { white-space: normal; }

/* Recap layout: 1) two headline numbers  2) equal highlight tiles  3) what to work on */
.recap-body { display: flex; flex-direction: column; gap: 14px; }
.rc-hero { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.rc-big { border-radius: 14px; padding: 22px 24px; color: #fff; }
.rc-navy  { background: linear-gradient(135deg, #045572, #0a7ea4); }
.rc-teal  { background: linear-gradient(135deg, #0a7ea4, #14a3a3); }
.rc-green { background: linear-gradient(135deg, #2f9e1f, #3eaf29); }
.rc-label { display: block; font-size: 11.5px; font-weight: 700; letter-spacing: 0.6px; text-transform: uppercase; opacity: 0.8; margin: 0 0 6px; }
.rc-num { font-size: 34px; font-weight: 800; line-height: 1.1; letter-spacing: -0.5px; margin: 0 0 8px; }
.rc-note { font-size: 13.5px; line-height: 1.45; margin: 0; }
.rc-trend { font-weight: 700; white-space: nowrap; }
.rc-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px; }
.rc-tile { background: var(--primary-soft); border-radius: 12px; padding: 16px 18px; color: var(--primary); }
.rc-tile .rc-label { color: var(--primary); }
.rc-value { font-size: 22px; font-weight: 800; line-height: 1.2; margin: 0 0 4px; overflow-wrap: anywhere; }
.rc-tile .rc-note { color: var(--muted); font-size: 12.5px; }
.rc-tile.good { background: #e8f6e4; color: #23801a; }
.rc-tile.good .rc-label { color: #23801a; }
.rc-focus { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px;
            border: 1px solid var(--border); border-radius: 12px; padding: 14px 18px; }
.rc-focus p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--text); }
.rc-focus .rc-label { color: var(--muted); opacity: 1; margin-bottom: 3px; }
.rc-focus strong { color: var(--primary); }
@media (max-width: 760px) {
  .rc-hero { grid-template-columns: 1fr; }
  .rc-num { font-size: 28px; }
  .rc-tiles { grid-template-columns: 1fr 1fr; gap: 10px; }
  .rc-tile { padding: 14px; }
  .rc-value { font-size: 18px; }
}

/* ===== Vaccination days ===== */
.days-row { display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap;
            padding: 12px 0; border-bottom: 1px solid var(--border); }
.days-row:last-child { border-bottom: none; }
.days-name { display: flex; flex-direction: column; gap: 2px; min-width: 160px; }
.days-name .muted { font-size: 12px; }
.days-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.day-chip { min-width: 44px; height: 36px; padding: 0 8px; border-radius: 999px; border: 1px solid var(--border);
            background: #fff; color: var(--muted); font-size: 13px; font-weight: 600; cursor: pointer; }
.day-chip:hover { border-color: var(--primary-light); color: var(--primary); }
.day-chip.on { background: var(--primary); border-color: var(--primary); color: #fff; }
.day-chip:disabled { opacity: 0.6; cursor: wait; }
.days-add { margin-top: 14px; grid-template-columns: minmax(180px, 320px) auto; justify-content: start; }

/* ===== Home: coming-up sessions ===== */
#sessions-card { margin-bottom: 20px; }
#sessions-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
#sessions-list .empty-note { grid-column: 1 / -1; }
.ss-day { border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
.ss-day.today { border-color: var(--primary-light); background: var(--primary-soft); }
.ss-day h3 { font-size: 14px; color: var(--primary); margin-bottom: 8px; }
.ss-day ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.ss-day li { font-size: 14px; line-height: 1.4; }
.ss-day li .muted { display: block; font-size: 12px; }
.ss-warn { display: inline-block; margin-top: 3px; font-size: 11px; font-weight: 700; color: var(--red);
           background: #fdecec; border-radius: 999px; padding: 2px 8px; }
@media (max-width: 760px) {
  .days-row { flex-direction: column; align-items: flex-start; }
  .day-chip { min-width: 40px; }
  .days-add { grid-template-columns: 1fr auto; }
}
#demo-clear { white-space: nowrap; }

/* ===== Notification center ===== */
.header-actions { position: relative; }
.np { position: absolute; top: 54px; right: 0; z-index: 60; width: 420px; max-height: min(70vh, 640px);
      display: flex; flex-direction: column; background: var(--card); border: 1px solid var(--border);
      border-radius: 14px; box-shadow: 0 18px 45px rgba(4, 85, 114, 0.18); overflow: hidden; }
.np-backdrop { display: none; }
.np-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; padding: 16px 18px 8px; }
.np-head h2 { font-size: 17px; color: var(--primary); margin: 0 0 2px; }
.np-head .muted { font-size: 12.5px; }
.np-close { border: none; background: transparent; font-size: 16px; color: var(--muted); cursor: pointer;
            width: 34px; height: 34px; border-radius: 50%; }
.np-close:hover { background: var(--primary-soft); color: var(--primary); }
.np-filters { display: flex; gap: 6px; padding: 4px 18px 12px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
.np-filter { border: 1px solid var(--border); background: #fff; color: var(--muted); font-size: 12.5px; font-weight: 600;
             border-radius: 999px; padding: 6px 12px; cursor: pointer; }
.np-filter.on { background: var(--primary); border-color: var(--primary); color: #fff; }
.np-list { overflow-y: auto; padding: 6px 0; -webkit-overflow-scrolling: touch; }
.np-item { display: flex; gap: 12px; padding: 12px 18px; border-bottom: 1px solid #eef2f5; }
.np-item:last-child { border-bottom: none; }
.np-dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 5px; flex-shrink: 0; }
.np-red .np-dot { background: var(--red); }
.np-orange .np-dot { background: #ea580c; }
.np-amber .np-dot { background: #d97706; }
.np-blue .np-dot { background: var(--primary-light); }
.np-body { min-width: 0; }
.np-title { font-size: 13px; font-weight: 700; margin: 0 0 3px; }
.np-red .np-title { color: #b91c1c; }
.np-orange .np-title { color: #c2410c; }
.np-amber .np-title { color: #b45309; }
.np-blue .np-title { color: var(--primary); }
.np-new { display: inline-block; margin-left: 4px; padding: 1px 7px; border-radius: 999px; font-size: 10.5px;
          background: #3eaf29; color: #fff; vertical-align: 1px; }
.np-text { font-size: 13.5px; line-height: 1.45; color: var(--text); margin: 0 0 6px; }
.np-timer { font-variant-numeric: tabular-nums; font-weight: 700; white-space: nowrap; }
.np-action { border: none; background: transparent; padding: 0; color: var(--primary); font-size: 13px;
             font-weight: 700; cursor: pointer; }
.np-action:hover { text-decoration: underline; }
.np-empty { padding: 30px 24px; text-align: center; color: var(--muted); font-size: 14px; }
.np-empty svg { width: 34px; height: 34px; color: #3eaf29; margin-bottom: 8px; }

/* The summary strip that replaced the long red banner */
.alert-strip { align-items: center; }
.alert-strip > span { flex: 1; }
.alert-strip.calm { background: #fffbeb; border-left-color: #d97706; color: #92400e; }
.strip-view { border: 1px solid currentColor; background: transparent; color: inherit; font-weight: 700;
              font-size: 13px; border-radius: 999px; padding: 6px 14px; cursor: pointer; white-space: nowrap; }
.strip-view:hover { background: rgba(255, 255, 255, 0.6); }

/* Briefly highlight what a notification pointed to */
.flash { animation: flash 1.6s ease; }
@keyframes flash { 0%, 100% { box-shadow: none; } 25%, 60% { box-shadow: 0 0 0 4px rgba(62, 175, 41, 0.45); } }

/* Phones: the notification center slides up as a full sheet */
@media (max-width: 760px) {
  .np { position: fixed; left: 0; right: 0; bottom: 0; top: auto; width: auto; max-height: 85vh;
        border-radius: 18px 18px 0 0; }
  .np-backdrop:not(.hidden) { display: block; position: fixed; inset: 0; z-index: 55; background: rgba(15, 23, 42, 0.35); }
  .alert-strip { flex-wrap: wrap; }
}

/* Wastage trend: green arrow = less waste than last week, red arrow = more */
.rc-pill { display: inline-block; margin-top: 12px; padding: 5px 12px; border-radius: 999px; font-size: 12.5px;
           font-weight: 700; color: #fff; }
.rc-pill.good { background: #2f9e1f; }
.rc-pill.bad  { background: #dc2626; }
.rc-pill.same { background: rgba(255, 255, 255, 0.22); }
.home-grid { margin-bottom: 20px; }
#sessions-card { margin-bottom: 0; }
.recap-head { margin-bottom: 14px; }
.home-grid { margin-bottom: 0; }

/* ===== Home: three tiles + quick actions ===== */
.stats-3 { grid-template-columns: repeat(3, 1fr); }
.stat-icon.amber { background: #fef3c7; color: #b45309; }
.stat-card.alarm { background: #fef2f2; }
.stat-card.alarm .stat-value { color: var(--red); }
.stat-card.alarm .stat-icon { background: #fee2e2; color: var(--red); }
.quick-actions { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
.qa { text-align: left; background: var(--card); border: 1px solid var(--border); border-left: 4px solid var(--primary);
      border-radius: 12px; padding: 14px 18px; cursor: pointer; box-shadow: var(--shadow); font: inherit; }
.qa strong { display: block; color: var(--primary); font-size: 15px; }
.qa span { font-size: 12.5px; color: var(--muted); }
.qa:hover { border-left-color: var(--brand-green); background: var(--primary-soft); }
.hd-right { display: flex; align-items: center; gap: 10px; }

/* ===== Dashboard ===== */
.trend-pill { display: inline-block; margin-top: 8px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
.trend-pill.good { background: var(--green-soft); color: #23801a; }
.trend-pill.bad  { background: #fee2e2; color: #b91c1c; }
.trend-pill.same { background: #f3f4f6; color: var(--muted); }
.sh-shelf { margin: -6px 0 12px; }
.sh-tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.sh-tile { border-radius: 12px; padding: 14px 16px; border: 1px solid var(--border); }
.sh-num { font-size: 26px; font-weight: 800; line-height: 1.1; }
.sh-label { font-size: 12.5px; color: var(--muted); margin-top: 2px; }
.sh-tile.sh-red:not(.zero)    { background: #fef2f2; border-color: #fecaca; } .sh-tile.sh-red:not(.zero) .sh-num { color: var(--red); }
.sh-tile.sh-orange:not(.zero) { background: #fff7ed; border-color: #fed7aa; } .sh-tile.sh-orange:not(.zero) .sh-num { color: #c2410c; }
.sh-tile.sh-amber:not(.zero)  { background: #fffbeb; border-color: #fde68a; } .sh-tile.sh-amber:not(.zero) .sh-num { color: #b45309; }
.sh-tile.sh-blue:not(.zero)   { background: var(--primary-soft); border-color: #bfdbe8; } .sh-tile.sh-blue:not(.zero) .sh-num { color: var(--primary); }
.sh-tile.zero .sh-num { color: #9ca3af; }
.sh-list { margin: 14px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
.sh-list li { font-size: 13.5px; line-height: 1.45; padding-left: 14px; position: relative; }
.sh-list li::before { content: ""; position: absolute; left: 0; top: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--primary-light); }
.sh-list li.sh-red::before { background: var(--red); }
.sh-list li.sh-orange::before { background: #ea580c; }
.sh-list li.sh-amber::before { background: #d97706; }
.sh-ok { display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 14px; color: #23801a; }
.sh-ok svg { width: 20px; height: 20px; }
@media (max-width: 1100px) {
  .sh-tiles { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 760px) {
  .stats-3 { grid-template-columns: 1fr; }
  .quick-actions { grid-template-columns: 1fr; gap: 10px; }
  .qa { padding: 12px 14px; }
}
#wl-stories { display: block; margin-top: 14px; }
.hd-right .btn { white-space: nowrap; }
.recap-card { margin-bottom: 0; }
#wl-stories .rc-tiles { grid-template-columns: repeat(4, 1fr); }
.rc-long { font-size: 16px; line-height: 1.3; display: block; }
@media (max-width: 1100px) { #wl-stories .rc-tiles { grid-template-columns: repeat(2, 1fr); } }
