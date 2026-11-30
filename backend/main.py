"""
WasteLess backend.

Endpoints (try them all at http://localhost:8000/docs):
    POST /api/login                 email/staff ID + password -> token and user details
    POST /api/activate              first sign-in: staff ID + activation code from a manager -> account
    GET/POST /api/roster            managers: pre-register staff and get their activation codes
    GET  /api/vaccines              list of vaccine types (name, doses per vial, time limit)
    POST /api/vaccines              add a vaccine type
    POST /api/vials                 register a vial when it is opened
    GET  /api/vials?status=open     vials with their countdown (seconds_left, expires_at)
    POST /api/vials/{id}/doses      record dose(s) given from a vial
    POST /api/vials/{id}/discard    discard a vial and record the wasted doses + reason
    GET  /api/wastage?days=7        wastage report for the Wastage page
    GET  /api/dashboard             today's numbers for the Home page
    GET  /api/weekly?weeks_back=1   Spotify-style weekly recap (Monday to Sunday)
    GET/PUT /api/schedule           which weekdays each vaccine is given at this hospital
    POST /api/demo/clear            managers, practice server only: empty one hospital's records
    GET  /api/impact                the clinic's REAL impact + booking advice from its own records
    GET  /api/clinics               list of clinics (names only, for transfers)
    GET  /api/clinics/overview      managers: every clinic side by side + suggested transfers
    POST /api/transfers             move unopened vials from one clinic's stock to another

Every record belongs to a clinic. Staff only ever see their own clinic's data.
Managers (sign up with the district code) can see every clinic and switch between them.
    POST /api/batches               receive stock (a batch of unopened vials)
    GET  /api/stock                 stock per vaccine + low-stock / expiry alerts
    POST /api/batches/{id}/discard-expired   remove expired unopened vials (counted as wastage)
    GET  /api/plan                  today's session plan: vials to open per vaccine
    POST /api/plan                  add/update today's expected children for a vaccine
    DELETE /api/plan/{id}           remove a vaccine from today's plan
    POST /api/simulate              the impact simulation, run by optimizer.py (AI/ML teammate's file)

The simulation lives in optimizer.py (from the AI/ML teammate), next to this file.
Replace that file with a newer version any time: no changes needed here.

Everything is saved in wasteless.db (SQLite, a single file next to this one).
SQLite is built into Python, so nothing extra to install.
Delete wasteless.db to start again from the sample data.

Test accounts:
    demo@wasteless.org     / demo1234   (used by the "Try demo account" button)
    amina.bello@clinic.org / amina2026  (staff ID: STF-001)

Who can sign in (like a student portal: you must be on the list first):
    1. A manager pre-registers each staff member (name, staff ID, clinic) on the Clinics page
       and gets a one-time activation code (valid 7 days) to give them.
    2. The staff member activates on the login page with staff ID + activation code,
       and sets their own email and password. Nobody else can create an account.
    3. Managers can remove someone's access at any time. 5 wrong passwords lock a login for 15 minutes.
The first manager is made from the terminal:
    python main.py add-manager "Full Name" email@example.org their-password
Demo manager: manager@wasteless.org / demo1234

Run:
    python -m pip install fastapi uvicorn
    python -m uvicorn main:app --reload --port 8000

Settings for an online server (environment variables; all optional on your laptop):
    WASTELESS_SECRET        long random text that signs login tokens (REQUIRED online)
    WASTELESS_DB            where to keep the database, e.g. /data/wasteless.db on a Railway volume
    WASTELESS_FRONTEND_URL  the frontend's address, e.g. https://wasteless.vercel.app (comma-separate several)
    WASTELESS_DEMO          set to 1 for a demo server: fills demo data when the database is empty,
                            and lets managers press "Reset demo data" on the Clinics page

Demo data (run just before a demo, takes a second, works while the server runs):
    python main.py demo
It clears all vials, doses and wastage, then fills 30 days of realistic history
plus a few vials open right now (one under 1 hour, one under 2 hours, one expired).
"""

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

app = FastAPI(title="WasteLess API")

# The frontend is opened straight from disk or from Live Server, so allow any origin for now.
# Tighten this once the frontend is hosted somewhere.
# Which websites may call this API. Online, set WASTELESS_FRONTEND_URL to the frontend's address.
ALLOWED_ORIGINS = [o.strip().rstrip("/") for o in os.environ.get("WASTELESS_FRONTEND_URL", "*").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =====================================================================
#                              DATABASE
# =====================================================================

# On your laptop the database sits next to this file. Online, point WASTELESS_DB at a disk that is kept
# between restarts (on Railway: a volume mounted at /data -> WASTELESS_DB=/data/wasteless.db).
DB_PATH = os.environ.get("WASTELESS_DB") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "wasteless.db")
os.makedirs(os.path.dirname(os.path.abspath(DB_PATH)), exist_ok=True)


@contextmanager
def db():
    """Open the database, give it to the code inside `with db() as con:`, then save and close."""
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row          # rows behave like dicts: row["name"]
    con.execute("PRAGMA foreign_keys = ON")
    try:
        yield con
        con.commit()
    finally:
        con.close()


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def to_iso(dt: datetime) -> str:
    """Times are always saved in UTC, e.g. 2026-11-29T09:15:00+00:00."""
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds")


SCHEMA = """
-- Each clinic has a secret code. Staff need it to create an account.
CREATE TABLE IF NOT EXISTS clinics (
    id    INTEGER PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE,
    code  TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    staff_id      TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    clinic_id     INTEGER REFERENCES clinics(id),
    role          TEXT NOT NULL DEFAULT 'staff',    -- staff | manager
    active        INTEGER NOT NULL DEFAULT 1        -- 0 = access removed by a manager
);

-- STAFF ROSTER: people a manager has pre-registered. Only they can activate an account.
CREATE TABLE IF NOT EXISTS staff_roster (
    id               INTEGER PRIMARY KEY,
    clinic_id        INTEGER NOT NULL REFERENCES clinics(id),
    staff_id         TEXT    NOT NULL UNIQUE,
    name             TEXT    NOT NULL,
    role             TEXT    NOT NULL DEFAULT 'staff',   -- staff | manager
    code_hash        TEXT,                               -- activation code, hashed like a password
    code_expires_at  TEXT,
    created_by       INTEGER NOT NULL REFERENCES users(id),
    created_at       TEXT    NOT NULL,
    user_id          INTEGER REFERENCES users(id)        -- filled in once they activate
);

-- One row per kind of vaccine. The open-vial time limit lives here,
-- so changing a policy is one edit, not a code change.
CREATE TABLE IF NOT EXISTS vaccines (
    id                INTEGER PRIMARY KEY,
    name              TEXT NOT NULL UNIQUE,
    doses_per_vial    INTEGER NOT NULL CHECK (doses_per_vial > 0),
    open_limit_hours  REAL    NOT NULL CHECK (open_limit_hours > 0),
    cost_per_vial_usd REAL    NOT NULL DEFAULT 0
);

-- One row per vial that has been opened.
CREATE TABLE IF NOT EXISTS vials (
    id           INTEGER PRIMARY KEY,
    vaccine_id   INTEGER NOT NULL REFERENCES vaccines(id),
    lot_number   TEXT    NOT NULL,
    doses_total  INTEGER NOT NULL CHECK (doses_total > 0),
    opened_at    TEXT    NOT NULL,          -- UTC time the vial was opened
    expires_at   TEXT    NOT NULL,          -- opened_at + the vaccine's time limit
    opened_by    INTEGER NOT NULL REFERENCES users(id),
    clinic       TEXT,
    status       TEXT    NOT NULL DEFAULT 'open',  -- open | finished | discarded
    price_per_vial REAL,                           -- what the clinic paid, as recorded by staff (optional)
    batch_id     INTEGER REFERENCES batches(id),   -- the stock batch it came from (optional)
    clinic_id    INTEGER REFERENCES clinics(id)    -- the clinic this vial belongs to
);

-- STOCK: one row per batch (lot) of unopened vials received.
CREATE TABLE IF NOT EXISTS batches (
    id             INTEGER PRIMARY KEY,
    clinic_id      INTEGER NOT NULL REFERENCES clinics(id),   -- whose shelf it's on
    vaccine_id     INTEGER NOT NULL REFERENCES vaccines(id),
    lot_number     TEXT    NOT NULL,
    manufacturer   TEXT,
    expiry_date    TEXT    NOT NULL,                 -- YYYY-MM-DD printed on the box
    vials_received INTEGER NOT NULL CHECK (vials_received > 0),
    vials_left     INTEGER NOT NULL CHECK (vials_left >= 0),   -- unopened vials still on the shelf
    price_per_vial REAL,                             -- what the clinic paid (optional)
    received_at    TEXT    NOT NULL,
    received_by    INTEGER NOT NULL REFERENCES users(id),
    UNIQUE (clinic_id, vaccine_id, lot_number)       -- the same lot can be at several clinics
);

-- Every change to stock: received, opened, expired_removed, transferred out / in.
CREATE TABLE IF NOT EXISTS stock_movements (
    id        INTEGER PRIMARY KEY,
    batch_id  INTEGER NOT NULL REFERENCES batches(id),
    kind      TEXT    NOT NULL CHECK (kind IN ('received', 'opened', 'expired_removed',
                                               'transferred_out', 'transferred_in')),
    vials     INTEGER NOT NULL,
    at        TEXT    NOT NULL,
    by_user   INTEGER NOT NULL REFERENCES users(id),
    other_clinic_id INTEGER REFERENCES clinics(id)   -- for transfers: where it went / came from
);

-- One row per discarded vial: how many doses were thrown away and why.
CREATE TABLE IF NOT EXISTS wastage (
    id           INTEGER PRIMARY KEY,
    vial_id      INTEGER NOT NULL UNIQUE REFERENCES vials(id),
    doses_wasted INTEGER NOT NULL CHECK (doses_wasted >= 0),
    reason       TEXT    NOT NULL CHECK (reason IN ('time_limit_exceeded', 'unused_doses', 'contamination', 'handling_error',
                         'temperature_excursion', 'frozen', 'damaged_vial', 'expired_stock', 'other')),
    notes        TEXT,
    recorded_at  TEXT    NOT NULL,
    recorded_by  INTEGER NOT NULL REFERENCES users(id)
);

-- DAILY SESSION PLAN: how many children staff expect for each vaccine on a day.
CREATE TABLE IF NOT EXISTS session_plans (
    id                INTEGER PRIMARY KEY,
    clinic_id         INTEGER NOT NULL REFERENCES clinics(id),
    plan_date         TEXT    NOT NULL,          -- YYYY-MM-DD, the clinic's local date
    vaccine_id        INTEGER NOT NULL REFERENCES vaccines(id),
    expected_children INTEGER NOT NULL CHECK (expected_children >= 0),
    created_by        INTEGER NOT NULL REFERENCES users(id),
    updated_at        TEXT    NOT NULL,
    UNIQUE (clinic_id, plan_date, vaccine_id)
);

-- VACCINATION DAYS: which weekdays each hospital gives each vaccine (0 = Monday ... 6 = Sunday).
-- No row = not set yet (WasteLess then assumes it can be given any day).
CREATE TABLE IF NOT EXISTS vaccine_days (
    clinic_id  INTEGER NOT NULL REFERENCES clinics(id),
    vaccine_id INTEGER NOT NULL REFERENCES vaccines(id),
    days       TEXT    NOT NULL,                 -- e.g. "1,3" = Tuesday and Thursday
    updated_by INTEGER NOT NULL REFERENCES users(id),
    updated_at TEXT    NOT NULL,
    PRIMARY KEY (clinic_id, vaccine_id)
);

-- One row per dose given. Lets us see busy hours and demand later.
CREATE TABLE IF NOT EXISTS doses (
    id       INTEGER PRIMARY KEY,
    vial_id  INTEGER NOT NULL REFERENCES vials(id),
    given_at TEXT    NOT NULL,
    given_by INTEGER NOT NULL REFERENCES users(id)
);
"""


BATCHES_TABLE_SQL = """CREATE TABLE IF NOT EXISTS batches (
    id             INTEGER PRIMARY KEY,
    clinic_id      INTEGER NOT NULL REFERENCES clinics(id),   -- whose shelf it's on
    vaccine_id     INTEGER NOT NULL REFERENCES vaccines(id),
    lot_number     TEXT    NOT NULL,
    manufacturer   TEXT,
    expiry_date    TEXT    NOT NULL,                 -- YYYY-MM-DD printed on the box
    vials_received INTEGER NOT NULL CHECK (vials_received > 0),
    vials_left     INTEGER NOT NULL CHECK (vials_left >= 0),   -- unopened vials still on the shelf
    price_per_vial REAL,                             -- what the clinic paid (optional)
    received_at    TEXT    NOT NULL,
    received_by    INTEGER NOT NULL REFERENCES users(id),
    UNIQUE (clinic_id, vaccine_id, lot_number)       -- the same lot can be at several clinics
);"""
MOVES_TABLE_SQL = """CREATE TABLE IF NOT EXISTS stock_movements (
    id        INTEGER PRIMARY KEY,
    batch_id  INTEGER NOT NULL REFERENCES batches(id),
    kind      TEXT    NOT NULL CHECK (kind IN ('received', 'opened', 'expired_removed',
                                               'transferred_out', 'transferred_in')),
    vials     INTEGER NOT NULL,
    at        TEXT    NOT NULL,
    by_user   INTEGER NOT NULL REFERENCES users(id),
    other_clinic_id INTEGER REFERENCES clinics(id)   -- for transfers: where it went / came from
);"""
PLANS_TABLE_SQL = """CREATE TABLE IF NOT EXISTS session_plans (
    id                INTEGER PRIMARY KEY,
    clinic_id         INTEGER NOT NULL REFERENCES clinics(id),
    plan_date         TEXT    NOT NULL,          -- YYYY-MM-DD, the clinic's local date
    vaccine_id        INTEGER NOT NULL REFERENCES vaccines(id),
    expected_children INTEGER NOT NULL CHECK (expected_children >= 0),
    created_by        INTEGER NOT NULL REFERENCES users(id),
    updated_at        TEXT    NOT NULL,
    UNIQUE (clinic_id, plan_date, vaccine_id)
);"""


def rebuild_table(con, name: str, create_sql: str, copy_select: str) -> None:
    """Swap a table for a new version, copying every row (SQLite can't change constraints in place)."""
    con.commit()                                   # PRAGMA foreign_keys only works outside a transaction
    con.execute("PRAGMA foreign_keys = OFF")
    new = name + "_new"
    con.execute(create_sql.replace(f"CREATE TABLE IF NOT EXISTS {name} (", f"CREATE TABLE {new} ("))
    con.execute(f"INSERT INTO {new} {copy_select}")
    con.execute(f"DROP TABLE {name}")
    con.execute(f"ALTER TABLE {new} RENAME TO {name}")
    con.commit()
    con.execute("PRAGMA foreign_keys = ON")


def migrate_to_clinics(con) -> None:
    """Older databases had one shared pool of data. Give every record a clinic."""
    first = con.execute("SELECT id FROM clinics ORDER BY id LIMIT 1").fetchone()["id"]
    cols = lambda t: [r["name"] for r in con.execute(f"PRAGMA table_info({t})")]

    if "role" not in cols("users"):
        con.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'staff'")
    if "active" not in cols("users"):
        con.execute("ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1")

    if "clinic_id" not in cols("vials"):
        con.execute("ALTER TABLE vials ADD COLUMN clinic_id INTEGER REFERENCES clinics(id)")
    con.execute("""UPDATE vials SET clinic_id = COALESCE(
                       (SELECT c.id FROM clinics c WHERE c.name = vials.clinic),
                       (SELECT u.clinic_id FROM users u WHERE u.id = vials.opened_by), ?)
                   WHERE clinic_id IS NULL""", (first,))

    if "clinic_id" not in cols("batches"):
        rebuild_table(con, "batches", BATCHES_TABLE_SQL, f"""
            SELECT b.id, COALESCE((SELECT u.clinic_id FROM users u WHERE u.id = b.received_by), {first}),
                   b.vaccine_id, b.lot_number, b.manufacturer, b.expiry_date, b.vials_received, b.vials_left,
                   b.price_per_vial, b.received_at, b.received_by
            FROM batches b""")

    if "other_clinic_id" not in cols("stock_movements"):
        rebuild_table(con, "stock_movements", MOVES_TABLE_SQL,
                      "SELECT id, batch_id, kind, vials, at, by_user, NULL FROM stock_movements")

    if "clinic_id" not in cols("session_plans"):
        rebuild_table(con, "session_plans", PLANS_TABLE_SQL, f"""
            SELECT p.id, COALESCE((SELECT u.clinic_id FROM users u WHERE u.id = p.created_by), {first}),
                   p.plan_date, p.vaccine_id, p.expected_children, p.created_by, p.updated_at
            FROM session_plans p""")


ALL_REASONS_SQL = """'time_limit_exceeded', 'unused_doses', 'contamination', 'handling_error',
                         'temperature_excursion', 'frozen', 'damaged_vial', 'expired_stock', 'other'"""


def hash_password(password: str, salt: Optional[bytes] = None) -> str:
    """PBKDF2-SHA256, built into Python. Stored as 'salt$hash' in hex."""
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 200_000)
    return salt.hex() + "$" + digest.hex()


def check_password(password: str, stored: str) -> bool:
    salt_hex, _ = stored.split("$")
    return hmac.compare_digest(hash_password(password, bytes.fromhex(salt_hex)), stored)


# Sample data, added only when the database is new (empty).
# Change these codes before demo day if the repo is public.
# Two practice hospitals. Each one's records are kept apart: staff only ever see their own hospital.
# To rename them, change the names here and restart (the codes stay the same).
SAMPLE_CLINICS = [
    ("Practice Hospital A", "WL-HOSP-A"),
    ("Practice Hospital B", "WL-HOSP-B"),
]
# Older versions used area-based clinics. They are renamed to the hospitals on start (records kept).
OLD_CLINIC_CODES = {"WL-RURAL-01": "WL-HOSP-A", "WL-URBAN-01": "WL-HOSP-B"}
# One demo nurse per hospital (password demo1234), so each hospital can be tried from the login page.
DEMO_NURSES = [
    ("demo@wasteless.org", "STF-000", "Amina Bello", "WL-HOSP-A"),
    ("kemi.adeyemi@clinic.org", "STF-201", "Kemi Adeyemi", "WL-HOSP-B"),
]
SAMPLE_USERS = [
    ("demo@wasteless.org", "STF-000", "Amina Bello", "demo1234"),
    ("amina.bello@clinic.org", "STF-001", "Amina Bello", "amina2026"),
]
# Standard vaccine list (staff pick from it, or type any other name).
# Normal time limit after opening, from the WHO multi-dose vial policy (2014):
#   powder vaccines mixed before use (BCG, measles, MR, MMR, yellow fever, MenA): 6 hours
#   liquid vaccines (OPV, IPV, pentavalent, hepatitis B, Td): up to 28 days if kept at 2-8 °C,
#   VVM fine, handled cleanly. Doses per vial differ between manufacturers.
# These are only the defaults: staff can set what the vial / manufacturer says when opening one.
# No prices here on purpose: the price is what staff record.
DAYS = 24  # hours in a day
SAMPLE_VACCINES = [
    # name, doses per vial, normal limit after opening (hours), (unused price column)
    ("BCG", 20, 6, 0),
    ("Measles", 10, 6, 0),
    ("Measles-Rubella", 10, 6, 0),
    ("MMR", 10, 6, 0),
    ("Yellow Fever", 10, 6, 0),
    ("MenA conjugate", 10, 6, 0),
    ("bOPV (oral polio)", 20, 28 * DAYS, 0),
    ("IPV (injectable polio)", 10, 28 * DAYS, 0),
    ("Pentavalent (DTP-HepB-Hib)", 10, 28 * DAYS, 0),
    ("Hepatitis B", 10, 28 * DAYS, 0),
    ("Td (tetanus-diphtheria)", 10, 28 * DAYS, 0),
]


def upgrade_clinics(con):
    """Rename the old area-based clinics to the practice hospitals, and remove the unused third one."""
    names = dict((code, name) for name, code in SAMPLE_CLINICS)
    for old_code, new_code in OLD_CLINIC_CODES.items():
        row = con.execute("SELECT id FROM clinics WHERE code = ?", (old_code,)).fetchone()
        if row and not con.execute("SELECT 1 FROM clinics WHERE code = ?", (new_code,)).fetchone():
            con.execute("UPDATE clinics SET name = ?, code = ? WHERE id = ?", (names[new_code], new_code, row["id"]))
    # The old "South Asia" clinic: removed if nothing was ever recorded there
    old = con.execute("SELECT id FROM clinics WHERE code = 'WL-ASIA-01'").fetchone()
    if old:
        used = any(con.execute(f"SELECT 1 FROM {table} WHERE clinic_id = ? LIMIT 1", (old["id"],)).fetchone()
                   for table in ("users", "vials", "batches", "session_plans", "staff_roster"))
        used = used or con.execute("SELECT 1 FROM stock_movements WHERE other_clinic_id = ? LIMIT 1", (old["id"],)).fetchone()
        if not used:
            con.execute("DELETE FROM clinics WHERE id = ?", (old["id"],))
    # Make sure both hospitals exist, and keep their names in step with SAMPLE_CLINICS
    for name, code in SAMPLE_CLINICS:
        if con.execute("SELECT 1 FROM clinics WHERE code = ?", (code,)).fetchone():
            con.execute("UPDATE clinics SET name = ? WHERE code = ?", (name, code))
        else:
            con.execute("INSERT INTO clinics (name, code) VALUES (?, ?)", (name, code))
    # Vials keep a copy of their clinic's name: refresh it
    con.execute("UPDATE vials SET clinic = (SELECT name FROM clinics WHERE clinics.id = vials.clinic_id) WHERE clinic_id IS NOT NULL")


def init_db():
    with db() as con:
        con.executescript(SCHEMA)

        # Databases made by earlier versions are missing some columns: add them.
        columns = [row["name"] for row in con.execute("PRAGMA table_info(users)")]
        if "clinic_id" not in columns:
            con.execute("ALTER TABLE users ADD COLUMN clinic_id INTEGER REFERENCES clinics(id)")
        vial_columns = [row["name"] for row in con.execute("PRAGMA table_info(vials)")]
        if "price_per_vial" not in vial_columns:
            con.execute("ALTER TABLE vials ADD COLUMN price_per_vial REAL")
        if "batch_id" not in vial_columns:
            con.execute("ALTER TABLE vials ADD COLUMN batch_id INTEGER REFERENCES batches(id)")

        # Older databases only allow the first 6 discard reasons. Rebuild that one table
        # with the full list, copying every existing record across unchanged.
        wastage_sql = con.execute("SELECT sql FROM sqlite_master WHERE name = 'wastage'").fetchone()[0]
        if "contamination" not in wastage_sql:
            con.execute("PRAGMA foreign_keys = OFF")
            con.executescript(f"""
                ALTER TABLE wastage RENAME TO wastage_old;
                CREATE TABLE wastage (
                    id           INTEGER PRIMARY KEY,
                    vial_id      INTEGER NOT NULL UNIQUE REFERENCES vials(id),
                    doses_wasted INTEGER NOT NULL CHECK (doses_wasted >= 0),
                    reason       TEXT    NOT NULL CHECK (reason IN ({ALL_REASONS_SQL})),
                    notes        TEXT,
                    recorded_at  TEXT    NOT NULL,
                    recorded_by  INTEGER NOT NULL REFERENCES users(id)
                );
                INSERT INTO wastage SELECT * FROM wastage_old;
                DROP TABLE wastage_old;
            """)
            con.execute("PRAGMA foreign_keys = ON")

        if con.execute("SELECT COUNT(*) FROM clinics").fetchone()[0] == 0:
            con.executemany("INSERT INTO clinics (name, code) VALUES (?, ?)", SAMPLE_CLINICS)
        first_clinic = con.execute("SELECT id FROM clinics ORDER BY id LIMIT 1").fetchone()["id"]

        if con.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
            for email, staff_id, name, password in SAMPLE_USERS:
                con.execute(
                    "INSERT INTO users (email, staff_id, name, password_hash, clinic_id) VALUES (?, ?, ?, ?, ?)",
                    (email, staff_id, name, hash_password(password), first_clinic),
                )
        # Older sample users with no clinic go to the first one
        con.execute("UPDATE users SET clinic_id = ? WHERE clinic_id IS NULL", (first_clinic,))
        migrate_to_clinics(con)
        upgrade_clinics(con)
        # Accounts made before the staff list existed are added to it, so managers can see and manage them
        con.execute("""INSERT INTO staff_roster (clinic_id, staff_id, name, role, created_by, created_at, user_id)
                       SELECT u.clinic_id, u.staff_id, u.name, u.role, u.id, ?, u.id FROM users u
                       WHERE u.clinic_id IS NOT NULL
                         AND NOT EXISTS (SELECT 1 FROM staff_roster r WHERE r.user_id = u.id OR upper(r.staff_id) = upper(u.staff_id))""",
                    (to_iso(now_utc()),))

        # The demo district manager (can see every clinic)
        if not con.execute("SELECT 1 FROM users WHERE email = 'manager@wasteless.org'").fetchone():
            con.execute(
                "INSERT INTO users (email, staff_id, name, password_hash, clinic_id, role) VALUES (?, ?, ?, ?, ?, 'manager')",
                ("manager@wasteless.org", "MGR-001", "Ngozi Eze", hash_password("demo1234"), first_clinic),
            )
            con.execute("""INSERT INTO staff_roster (clinic_id, staff_id, name, role, created_by, created_at, user_id)
                           SELECT clinic_id, staff_id, name, role, id, ?, id FROM users WHERE email = 'manager@wasteless.org'""",
                        (to_iso(now_utc()),))

        # A demo nurse for each practice hospital
        for email, staff_id, name, code in DEMO_NURSES:
            clinic = con.execute("SELECT id FROM clinics WHERE code = ?", (code,)).fetchone()
            if not clinic or con.execute("SELECT 1 FROM users WHERE lower(email) = ? OR upper(staff_id) = ?",
                                         (email, staff_id)).fetchone():
                continue
            uid = con.execute(
                "INSERT INTO users (email, staff_id, name, password_hash, clinic_id) VALUES (?, ?, ?, ?, ?)",
                (email, staff_id, name, hash_password("demo1234"), clinic["id"])).lastrowid
            if not con.execute("SELECT 1 FROM staff_roster WHERE upper(staff_id) = ?", (staff_id,)).fetchone():
                con.execute("""INSERT INTO staff_roster (clinic_id, staff_id, name, role, created_by, created_at, user_id)
                               VALUES (?, ?, ?, 'staff', ?, ?, ?)""", (clinic["id"], staff_id, name, uid, to_iso(now_utc()), uid))

        # Add any standard vaccine the list doesn't have yet (vaccines staff typed are kept as they are)
        for vaccine in SAMPLE_VACCINES:
            if not con.execute("SELECT 1 FROM vaccines WHERE lower(name) = lower(?)", (vaccine[0],)).fetchone():
                con.execute(
                    "INSERT INTO vaccines (name, doses_per_vial, open_limit_hours, cost_per_vial_usd) VALUES (?, ?, ?, ?)",
                    vaccine,
                )


init_db()


# =====================================================================
#                               LOGIN
# =====================================================================

# Secret used to sign tokens. Set WASTELESS_SECRET in production; the default
# is only for local testing. Changing it logs everyone out.
SECRET = os.environ.get("WASTELESS_SECRET", "dev-only-change-me").encode()
TOKEN_HOURS = 12

# Set to True once every page logs in first, so only logged-in users can simulate.
REQUIRE_LOGIN_FOR_SIMULATE = False


def make_token(user_id: int) -> str:
    """Signed token: base64(payload).signature. Survives server restarts."""
    payload = json.dumps({"sub": user_id, "exp": int(time.time()) + TOKEN_HOURS * 3600}).encode()
    body = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    sig = hmac.new(SECRET, body.encode(), hashlib.sha256).hexdigest()
    return f"{body}.{sig}"


def read_token(token: str) -> Optional[int]:
    """Returns the user id inside a valid, unexpired token, else None."""
    try:
        body, sig = token.split(".")
        good = hmac.new(SECRET, body.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, good):
            return None
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if payload["exp"] < time.time() or not isinstance(payload["sub"], int):
            return None
        with db() as con:
            found = con.execute("SELECT id FROM users WHERE id = ? AND active = 1", (payload["sub"],)).fetchone()
        return found["id"] if found else None   # removed staff are logged out straight away
    except Exception:
        return None


def _bearer(authorization: Optional[str]) -> Optional[int]:
    if authorization and authorization.startswith("Bearer "):
        user_id = read_token(authorization[7:])
        if user_id:
            return user_id
        raise HTTPException(401, "Your session has expired. Please log in again.")
    return None


def require_user(authorization: Optional[str] = Header(None)) -> int:
    """For endpoints that save records: we need to know WHO did it."""
    user_id = _bearer(authorization)
    if user_id is None:
        raise HTTPException(401, "Please log in first.")
    return user_id


class Scope(BaseModel):
    """The logged-in person and the clinic whose data they're looking at."""
    user_id: int
    clinic_id: int
    clinic_name: str
    role: str


def require_clinic(user_id: int = Depends(require_user), x_clinic_id: Optional[int] = Header(None)) -> Scope:
    """
    Staff: always their own clinic.
    Managers: their own clinic, or any clinic they pick (sent as the X-Clinic-Id header).
    """
    with db() as con:
        user = con.execute("SELECT clinic_id, role FROM users WHERE id = ?", (user_id,)).fetchone()
        clinic_id = user["clinic_id"]
        if user["role"] == "manager" and x_clinic_id:
            clinic_id = x_clinic_id
        clinic = con.execute("SELECT id, name FROM clinics WHERE id = ?", (clinic_id,)).fetchone()
        if not clinic:
            clinic = con.execute("SELECT id, name FROM clinics ORDER BY id LIMIT 1").fetchone()
    return Scope(user_id=user_id, clinic_id=clinic["id"], clinic_name=clinic["name"], role=user["role"])


def require_manager(scope: Scope = Depends(require_clinic)) -> Scope:
    if scope.role != "manager":
        raise HTTPException(403, "Only managers can see this.")
    return scope


def optional_user(authorization: Optional[str] = Header(None)) -> Optional[int]:
    user_id = _bearer(authorization)
    if user_id is None and REQUIRE_LOGIN_FOR_SIMULATE:
        raise HTTPException(401, "Please log in first.")
    return user_id


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=200)   # email OR staff ID, like the form says
    password: str = Field(min_length=1, max_length=200)
    clinic: Optional[str] = Field(None, max_length=200)


class UserOut(BaseModel):
    name: str
    email: str
    staff_id: str
    clinic: str
    clinic_id: int
    role: str                # staff | manager


class LoginResponse(BaseModel):
    token: str
    user: UserOut


# Too many wrong passwords for one login -> locked for a while (kept in memory; a restart clears it)
MAX_FAILED_LOGINS = 5
LOCK_MINUTES = 15
failed_logins: dict[str, list[float]] = {}


def recent_failures(login_name: str) -> list[float]:
    cutoff = time.time() - LOCK_MINUTES * 60
    failed_logins[login_name] = [t for t in failed_logins.get(login_name, []) if t > cutoff]
    return failed_logins[login_name]


@app.post("/api/login", response_model=LoginResponse, tags=["login"])
def login(req: LoginRequest) -> LoginResponse:
    login_name = req.email.strip().lower()
    if len(recent_failures(login_name)) >= MAX_FAILED_LOGINS:
        raise HTTPException(429, f"Too many wrong passwords. Try again in {LOCK_MINUTES} minutes, or ask your manager.")
    with db() as con:
        user = con.execute(
            USER_SELECT + " WHERE lower(u.email) = ? OR lower(u.staff_id) = ?",
            (login_name, login_name),
        ).fetchone()
    # Same message for "no such user" and "wrong password", so nobody can probe for accounts.
    if not user or not check_password(req.password, user["password_hash"]):
        failed_logins.setdefault(login_name, []).append(time.time())
        left = MAX_FAILED_LOGINS - len(recent_failures(login_name))
        raise HTTPException(401, "Wrong email or password." + (f" {left} tries left." if 0 < left <= 2 else ""))
    if not user["active"]:
        raise HTTPException(403, "Your access has been removed. Ask your clinic manager.")
    failed_logins.pop(login_name, None)
    return login_response(user)


USER_SELECT = """
    SELECT u.*, c.name AS clinic_name
    FROM users u LEFT JOIN clinics c ON c.id = u.clinic_id
"""


def login_response(user: sqlite3.Row) -> LoginResponse:
    return LoginResponse(
        token=make_token(user["id"]),
        user=UserOut(name=user["name"], email=user["email"], staff_id=user["staff_id"],
                     clinic=user["clinic_name"] or "Clinic", clinic_id=user["clinic_id"] or 0,
                     role=user["role"] or "staff"),
    )


# =====================================================================
#                          CREATE AN ACCOUNT
# =====================================================================

# Signing up with this code makes a district manager (sees and compares every clinic).
# Change it before going live, and only give it to managers.
MANAGER_CODE = "WL-DISTRICT-01"

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
STAFF_ID_PATTERN = re.compile(r"^[A-Za-z0-9-]{2,20}$")


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=3, max_length=200)
    staff_id: Optional[str] = Field(None, max_length=20)   # leave empty to get one made for you
    password: str = Field(min_length=8, max_length=200)
    clinic_code: str = Field(min_length=1, max_length=50)


def next_staff_id(con) -> str:
    """STF-002, STF-003, ... one higher than the biggest STF- number so far."""
    numbers = [int(r["staff_id"][4:]) for r in con.execute("SELECT staff_id FROM users WHERE staff_id LIKE 'STF-%'")
               if r["staff_id"][4:].isdigit()]
    return f"STF-{max(numbers, default=0) + 1:03d}"


# Open sign-up is switched off: accounts are only created by activation (see STAFF ACCESS below).
# Set to True only for a quick test where anyone with a clinic code may join.
ALLOW_OPEN_SIGNUP = False


@app.post("/api/register", response_model=LoginResponse, status_code=201, tags=["login"])
def register(req: RegisterRequest) -> LoginResponse:
    if not ALLOW_OPEN_SIGNUP:
        raise HTTPException(403, "Accounts are by invitation only. Ask your clinic manager for your staff ID "
                                 "and activation code, then use 'Activate your account'.")
    name = " ".join(req.name.split())          # tidy extra spaces
    email = req.email.strip().lower()
    staff_id = (req.staff_id or "").strip().upper()

    if not EMAIL_PATTERN.match(email):
        raise HTTPException(422, "That email doesn't look right.")
    if staff_id and not STAFF_ID_PATTERN.match(staff_id):
        raise HTTPException(422, "Staff ID can only use letters, numbers and dashes (2-20 characters).")

    with db() as con:
        code = req.clinic_code.strip().upper()
        role = "manager" if code == MANAGER_CODE else "staff"
        if role == "manager":   # managers start on the first clinic and can switch to any
            clinic = con.execute("SELECT * FROM clinics ORDER BY id LIMIT 1").fetchone()
        else:
            clinic = con.execute("SELECT * FROM clinics WHERE upper(code) = ?", (code,)).fetchone()
        if not clinic:
            raise HTTPException(403, "That clinic code isn't valid. Ask your clinic manager for it.")
        if con.execute("SELECT 1 FROM users WHERE lower(email) = ?", (email,)).fetchone():
            raise HTTPException(409, "An account with this email already exists. Log in instead.")
        if staff_id and con.execute("SELECT 1 FROM users WHERE upper(staff_id) = ?", (staff_id,)).fetchone():
            raise HTTPException(409, "That staff ID is already taken.")

        cur = con.execute(
            "INSERT INTO users (email, staff_id, name, password_hash, clinic_id, role) VALUES (?, ?, ?, ?, ?, ?)",
            (email, staff_id or next_staff_id(con), name, hash_password(req.password), clinic["id"], role),
        )
        user = con.execute(USER_SELECT + " WHERE u.id = ?", (cur.lastrowid,)).fetchone()
    # Log the new person straight in
    return login_response(user)


# =====================================================================
#              STAFF ACCESS: pre-registered staff + activation codes
# =====================================================================
ACTIVATION_DAYS = 7
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"     # no 0/O or 1/I/L, so codes are easy to read out


def new_activation_code() -> str:
    """e.g. 'K7QM-3FXA' - random, 8 characters."""
    raw = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
    return raw[:4] + "-" + raw[4:]


def clean_code(code: str) -> str:
    return code.strip().upper().replace(" ", "").replace("-", "")


class RosterIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    staff_id: Optional[str] = Field(None, max_length=20)      # leave empty to get one made
    clinic_id: int
    role: Literal["staff", "manager"] = "staff"


class RosterEntry(BaseModel):
    id: int
    name: str
    staff_id: str
    clinic: str
    role: str
    status: Literal["waiting", "expired", "active", "removed"]
    code_expires_at: Optional[str]
    user_id: Optional[int]
    email: Optional[str]


class RosterCode(BaseModel):
    entry: RosterEntry
    activation_code: str        # shown ONCE: give it to the person, it isn't stored readable
    expires_at: str


def roster_entry(row: sqlite3.Row) -> RosterEntry:
    if row["user_id"]:
        status = "active" if row["active"] else "removed"
    elif row["code_expires_at"] and row["code_expires_at"] < to_iso(now_utc()):
        status = "expired"
    else:
        status = "waiting"
    return RosterEntry(id=row["id"], name=row["name"], staff_id=row["staff_id"], clinic=row["clinic_name"],
                       role=row["role"], status=status, code_expires_at=row["code_expires_at"],
                       user_id=row["user_id"], email=row["email"])


ROSTER_SELECT = """
    SELECT r.*, c.name AS clinic_name, u.active AS active, u.email AS email
    FROM staff_roster r JOIN clinics c ON c.id = r.clinic_id LEFT JOIN users u ON u.id = r.user_id
"""


def issue_code(con, roster_id: int) -> tuple[str, str]:
    code = new_activation_code()
    expires = to_iso(now_utc() + timedelta(days=ACTIVATION_DAYS))
    con.execute("UPDATE staff_roster SET code_hash = ?, code_expires_at = ? WHERE id = ?",
                (hash_password(clean_code(code)), expires, roster_id))
    return code, expires


@app.get("/api/roster", response_model=list[RosterEntry], tags=["staff access"])
def list_roster(scope: Scope = Depends(require_manager)):
    """Everyone who has been pre-registered, and whether they've activated."""
    with db() as con:
        return [roster_entry(r) for r in con.execute(ROSTER_SELECT + " ORDER BY r.created_at DESC")]


@app.post("/api/roster", response_model=RosterCode, status_code=201, tags=["staff access"])
def add_to_roster(req: RosterIn, scope: Scope = Depends(require_manager)):
    """Pre-register a staff member. Returns their one-time activation code."""
    name = " ".join(req.name.split())
    staff_id = (req.staff_id or "").strip().upper()
    if staff_id and not STAFF_ID_PATTERN.match(staff_id):
        raise HTTPException(422, "Staff ID can only use letters, numbers and dashes (2-20 characters).")
    with db() as con:
        if not con.execute("SELECT 1 FROM clinics WHERE id = ?", (req.clinic_id,)).fetchone():
            raise HTTPException(404, "That clinic doesn't exist.")
        if not staff_id:
            taken = [r[0] for r in con.execute("SELECT staff_id FROM users UNION SELECT staff_id FROM staff_roster")]
            numbers = [int(t[4:]) for t in taken if t.startswith("STF-") and t[4:].isdigit()]
            staff_id = f"STF-{max(numbers, default=0) + 1:03d}"
        elif con.execute("SELECT 1 FROM users WHERE upper(staff_id) = ? UNION SELECT 1 FROM staff_roster WHERE upper(staff_id) = ?",
                         (staff_id, staff_id)).fetchone():
            raise HTTPException(409, f"Staff ID {staff_id} is already used.")
        roster_id = con.execute(
            """INSERT INTO staff_roster (clinic_id, staff_id, name, role, created_by, created_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (req.clinic_id, staff_id, name, req.role, scope.user_id, to_iso(now_utc()))).lastrowid
        code, expires = issue_code(con, roster_id)
        entry = roster_entry(con.execute(ROSTER_SELECT + " WHERE r.id = ?", (roster_id,)).fetchone())
    return RosterCode(entry=entry, activation_code=code, expires_at=expires)


@app.post("/api/roster/{roster_id}/new-code", response_model=RosterCode, tags=["staff access"])
def new_code(roster_id: int, scope: Scope = Depends(require_manager)):
    """Lost or expired code: make a new one (the old one stops working)."""
    with db() as con:
        row = con.execute(ROSTER_SELECT + " WHERE r.id = ?", (roster_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Not on the staff list.")
        if row["user_id"]:
            raise HTTPException(409, f"{row['name']} has already activated their account.")
        code, expires = issue_code(con, roster_id)
        entry = roster_entry(con.execute(ROSTER_SELECT + " WHERE r.id = ?", (roster_id,)).fetchone())
    return RosterCode(entry=entry, activation_code=code, expires_at=expires)


@app.post("/api/roster/{roster_id}/remove", response_model=RosterEntry, tags=["staff access"])
def remove_access(roster_id: int, scope: Scope = Depends(require_manager)):
    """Someone left or shouldn't have access: block their account (records they made stay)."""
    with db() as con:
        row = con.execute(ROSTER_SELECT + " WHERE r.id = ?", (roster_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Not on the staff list.")
        if row["user_id"] == scope.user_id:
            raise HTTPException(409, "You can't remove your own access.")
        if row["user_id"]:
            con.execute("UPDATE users SET active = 0 WHERE id = ?", (row["user_id"],))
        else:   # not activated yet: just cancel the code
            con.execute("UPDATE staff_roster SET code_hash = NULL, code_expires_at = ? WHERE id = ?",
                        (to_iso(now_utc() - timedelta(seconds=1)), roster_id))
        return roster_entry(con.execute(ROSTER_SELECT + " WHERE r.id = ?", (roster_id,)).fetchone())


@app.post("/api/roster/{roster_id}/restore", response_model=RosterEntry, tags=["staff access"])
def restore_access(roster_id: int, scope: Scope = Depends(require_manager)):
    with db() as con:
        row = con.execute(ROSTER_SELECT + " WHERE r.id = ?", (roster_id,)).fetchone()
        if not row or not row["user_id"]:
            raise HTTPException(404, "No account to restore. Give them a new activation code instead.")
        con.execute("UPDATE users SET active = 1 WHERE id = ?", (row["user_id"],))
        return roster_entry(con.execute(ROSTER_SELECT + " WHERE r.id = ?", (roster_id,)).fetchone())


class ActivateIn(BaseModel):
    staff_id: str = Field(min_length=2, max_length=20)
    activation_code: str = Field(min_length=4, max_length=20)
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=200)


@app.post("/api/activate", response_model=LoginResponse, status_code=201, tags=["staff access"])
def activate(req: ActivateIn) -> LoginResponse:
    """First sign-in for pre-registered staff. Creates their account and logs them in."""
    staff_id = req.staff_id.strip().upper()
    email = req.email.strip().lower()
    key = "activate:" + staff_id.lower()
    if len(recent_failures(key)) >= MAX_FAILED_LOGINS:
        raise HTTPException(429, f"Too many wrong codes. Try again in {LOCK_MINUTES} minutes, or ask your manager.")
    if not EMAIL_PATTERN.match(email):
        raise HTTPException(422, "That email doesn't look right.")
    with db() as con:
        row = con.execute("SELECT * FROM staff_roster WHERE upper(staff_id) = ?", (staff_id,)).fetchone()
        ok = (row is not None and row["code_hash"] and not row["user_id"]
              and check_password(clean_code(req.activation_code), row["code_hash"]))
        if not ok:
            failed_logins.setdefault(key, []).append(time.time())
            if row is not None and row["user_id"]:
                raise HTTPException(409, "This account is already activated. Log in with your email or staff ID.")
            # Same message whether the staff ID or the code is wrong
            raise HTTPException(401, "That staff ID and activation code don't match. Check them with your manager.")
        if row["code_expires_at"] < to_iso(now_utc()):
            raise HTTPException(410, "This activation code has expired. Ask your manager for a new one.")
        if con.execute("SELECT 1 FROM users WHERE lower(email) = ?", (email,)).fetchone():
            raise HTTPException(409, "An account with this email already exists.")
        user_id = con.execute(
            "INSERT INTO users (email, staff_id, name, password_hash, clinic_id, role) VALUES (?, ?, ?, ?, ?, ?)",
            (email, row["staff_id"], row["name"], hash_password(req.password), row["clinic_id"], row["role"])).lastrowid
        con.execute("UPDATE staff_roster SET user_id = ?, code_hash = NULL WHERE id = ?", (user_id, row["id"]))
        user = con.execute(USER_SELECT + " WHERE u.id = ?", (user_id,)).fetchone()
    failed_logins.pop(key, None)
    return login_response(user)


# =====================================================================
#                              VACCINES
# =====================================================================

class VaccineIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)     # typed by staff, e.g. "Pentavalent"
    doses_per_vial: int = Field(ge=1, le=100)
    open_limit_hours: float = Field(gt=0, le=24 * 30)   # how long an opened vial can be used


class VaccineOut(VaccineIn):
    id: int
    last_price: Optional[float] = None   # price recorded on the most recent vial of this vaccine


VACCINE_SELECT = """
    SELECT vac.*,
           (SELECT v.price_per_vial FROM vials v
            WHERE v.vaccine_id = vac.id AND v.price_per_vial IS NOT NULL
            ORDER BY v.opened_at DESC LIMIT 1) AS last_price
    FROM vaccines vac
"""


def vaccine_out(row: sqlite3.Row) -> VaccineOut:
    return VaccineOut(id=row["id"], name=row["name"], doses_per_vial=row["doses_per_vial"],
                      open_limit_hours=row["open_limit_hours"], last_price=row["last_price"])


@app.get("/api/vaccines", response_model=list[VaccineOut], tags=["vaccines"])
def list_vaccines():
    with db() as con:
        rows = con.execute(VACCINE_SELECT + " ORDER BY vac.name COLLATE NOCASE").fetchall()
    return [vaccine_out(r) for r in rows]


@app.post("/api/vaccines", response_model=VaccineOut, status_code=201, tags=["vaccines"])
def add_vaccine(v: VaccineIn, user_id: int = Depends(require_user)):
    name = " ".join(v.name.split())       # tidy extra spaces
    with db() as con:
        # "bcg" and "BCG" are the same vaccine
        if con.execute("SELECT 1 FROM vaccines WHERE lower(name) = lower(?)", (name,)).fetchone():
            raise HTTPException(409, f"A vaccine called {name!r} already exists. Pick it from the list.")
        cur = con.execute(
            "INSERT INTO vaccines (name, doses_per_vial, open_limit_hours) VALUES (?, ?, ?)",
            (name, v.doses_per_vial, v.open_limit_hours),
        )
        row = con.execute(VACCINE_SELECT + " WHERE vac.id = ?", (cur.lastrowid,)).fetchone()
    return vaccine_out(row)


# =====================================================================
#                                VIALS
# =====================================================================

class VialOpen(BaseModel):
    # Either pick a stock batch (vaccine, lot and price come from it, stock goes down by one)...
    batch_id: Optional[int] = None
    # ...or give the vaccine and lot number yourself (vial not tracked in stock).
    vaccine_id: Optional[int] = None
    lot_number: Optional[str] = Field(None, max_length=50)
    # When it was opened. Leave out to mean "right now".
    # Send with a timezone, e.g. 2026-11-29T09:15:00+01:00 (JavaScript's toISOString() does this).
    opened_at: Optional[datetime] = None
    # Leave out to use the vaccine's doses_per_vial.
    doses_total: Optional[int] = Field(None, ge=1, le=100)
    # What the clinic paid for this vial. Optional; costs are only worked out from recorded prices.
    price_per_vial: Optional[float] = Field(None, ge=0, le=1_000_000)
    # How long THIS vial can be used after opening, if the vial / manufacturer says something different
    # from the vaccine's normal limit. Leave out to use the normal limit.
    open_limit_hours: Optional[float] = Field(None, gt=0, le=30 * 24)
    clinic: Optional[str] = Field(None, max_length=200)


class VialOut(BaseModel):
    id: int
    vaccine_id: int
    vaccine_name: str
    lot_number: str
    doses_total: int
    doses_given: int
    doses_left: int
    opened_at: str
    expires_at: str
    seconds_left: int        # countdown at the moment of this response; 0 once expired
    opened_by: str           # the staff member's name
    clinic: Optional[str]
    price_per_vial: Optional[float]
    status: Literal["open", "expired", "finished", "discarded"]


VIAL_SELECT = """
    SELECT v.*, vac.name AS vaccine_name, u.name AS opened_by_name,
           (SELECT COUNT(*) FROM doses d WHERE d.vial_id = v.id) AS doses_given
    FROM vials v
    JOIN vaccines vac ON vac.id = v.vaccine_id
    JOIN users u ON u.id = v.opened_by
"""


def vial_out(row: sqlite3.Row) -> VialOut:
    now = now_utc()
    expires = datetime.fromisoformat(row["expires_at"])
    seconds_left = max(0, int((expires - now).total_seconds()))
    doses_left = row["doses_total"] - row["doses_given"]

    # "expired" is worked out from the clock, so it is always up to date.
    status = row["status"]
    if status == "open" and seconds_left == 0:
        status = "expired"

    return VialOut(
        id=row["id"], vaccine_id=row["vaccine_id"], vaccine_name=row["vaccine_name"],
        lot_number=row["lot_number"], doses_total=row["doses_total"],
        doses_given=row["doses_given"], doses_left=doses_left,
        opened_at=row["opened_at"], expires_at=row["expires_at"], seconds_left=seconds_left,
        opened_by=row["opened_by_name"], clinic=row["clinic"], status=status,
        price_per_vial=row["price_per_vial"],
    )


def get_vial(con, vial_id: int, clinic_id: Optional[int] = None) -> sqlite3.Row:
    row = con.execute(VIAL_SELECT + " WHERE v.id = ?", (vial_id,)).fetchone()
    if not row or (clinic_id is not None and row["clinic_id"] != clinic_id):   # other clinics' vials don't exist for you
        raise HTTPException(404, f"No vial with id {vial_id}.")
    return row


@app.post("/api/vials", response_model=VialOut, status_code=201, tags=["vials"])
def open_vial(req: VialOpen, scope: Scope = Depends(require_clinic)):
    user_id = scope.user_id
    opened = req.opened_at or now_utc()
    if opened.tzinfo is None:
        raise HTTPException(422, "opened_at needs a timezone, e.g. 2026-11-29T09:15:00+01:00.")
    if opened > now_utc() + timedelta(minutes=5):
        raise HTTPException(422, "The opening time can't be in the future.")

    with db() as con:
        batch = None
        if req.batch_id is not None:
            batch = con.execute("SELECT * FROM batches WHERE id = ? AND clinic_id = ?",
                                (req.batch_id, scope.clinic_id)).fetchone()
            if not batch:
                raise HTTPException(404, f"No stock batch with id {req.batch_id}.")
            if batch["vials_left"] < 1:
                raise HTTPException(409, f"Batch {batch['lot_number']} has no unopened vials left.")
            if batch["expiry_date"] < opened.astimezone(timezone.utc).date().isoformat():
                raise HTTPException(409, f"Batch {batch['lot_number']} expired on {batch['expiry_date']}. Don't use it.")
            vaccine_id, lot = batch["vaccine_id"], batch["lot_number"]
            price = req.price_per_vial if req.price_per_vial is not None else batch["price_per_vial"]
        else:
            if req.vaccine_id is None or not (req.lot_number or "").strip():
                raise HTTPException(422, "Pick a stock batch, or give the vaccine and lot number.")
            vaccine_id, lot, price = req.vaccine_id, req.lot_number.strip(), req.price_per_vial

        vaccine = con.execute("SELECT * FROM vaccines WHERE id = ?", (vaccine_id,)).fetchone()
        if not vaccine:
            raise HTTPException(404, f"No vaccine with id {vaccine_id}.")
        expires = opened + timedelta(hours=req.open_limit_hours or vaccine["open_limit_hours"])
        # The vial belongs to the clinic being worked in
        clinic_name = scope.clinic_name
        cur = con.execute(
            """INSERT INTO vials (vaccine_id, lot_number, doses_total, opened_at, expires_at, opened_by, clinic,
                                  price_per_vial, batch_id, clinic_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (vaccine["id"], lot, req.doses_total or vaccine["doses_per_vial"],
             to_iso(opened), to_iso(expires), user_id, clinic_name, price, req.batch_id, scope.clinic_id),
        )
        if batch:   # one vial off the shelf
            con.execute("UPDATE batches SET vials_left = vials_left - 1 WHERE id = ?", (batch["id"],))
            con.execute("INSERT INTO stock_movements (batch_id, kind, vials, at, by_user) VALUES (?, 'opened', -1, ?, ?)",
                        (batch["id"], to_iso(now_utc()), user_id))
        return vial_out(get_vial(con, cur.lastrowid))


@app.get("/api/vials", response_model=list[VialOut], tags=["vials"])
def list_vials(status: Optional[Literal["open", "expired", "finished", "discarded", "all"]] = "open",
               scope: Scope = Depends(require_clinic)):
    """
    status=open      vials still in use (default)
    status=expired   past their time limit but not yet discarded
    status=all       everything
    Soonest to expire first.
    """
    with db() as con:
        rows = con.execute(VIAL_SELECT + " WHERE v.clinic_id = ? ORDER BY v.expires_at", (scope.clinic_id,)).fetchall()
    vials = [vial_out(r) for r in rows]
    if status != "all":
        vials = [v for v in vials if v.status == status]
    return vials


class DoseIn(BaseModel):
    count: int = Field(1, ge=1, le=100)


@app.post("/api/vials/{vial_id}/doses", response_model=VialOut, tags=["vials"])
def give_doses(vial_id: int, req: DoseIn = DoseIn(), scope: Scope = Depends(require_clinic)):
    user_id = scope.user_id
    with db() as con:
        vial = vial_out(get_vial(con, vial_id, scope.clinic_id))
        if vial.status == "expired":
            raise HTTPException(409, f"{vial.vaccine_name} vial {vial.id} has passed its time limit. Discard it.")
        if vial.status != "open":
            raise HTTPException(409, f"This vial is {vial.status}.")
        if req.count > vial.doses_left:
            raise HTTPException(409, f"Only {vial.doses_left} dose(s) left in this vial.")

        stamp = to_iso(now_utc())
        con.executemany(
            "INSERT INTO doses (vial_id, given_at, given_by) VALUES (?, ?, ?)",
            [(vial_id, stamp, user_id)] * req.count,
        )
        if req.count == vial.doses_left:
            con.execute("UPDATE vials SET status = 'finished' WHERE id = ?", (vial_id,))
        return vial_out(get_vial(con, vial_id))


def wasted_cost(price_per_vial: Optional[float], doses_wasted: int, doses_total: int) -> Optional[float]:
    """Share of the recorded vial price that was thrown away. None when no price was recorded."""
    if price_per_vial is None:
        return None
    return round(price_per_vial * doses_wasted / doses_total, 2)


# Discard reasons, checked against WHO / UNICEF vaccine-wastage guidance:
#   opened vials:   time limit passed, session ended with doses left, suspected contamination,
#                   couldn't draw all doses / reconstitution error
#   any vial:       cold chain failure / heat (VVM at discard point), frozen, broken / unreadable label,
#                   past the manufacturer's expiry date, other (needs a note)
WastageReason = Literal["time_limit_exceeded", "unused_doses", "contamination", "handling_error",
                        "temperature_excursion", "frozen", "damaged_vial", "expired_stock", "other"]


class DiscardIn(BaseModel):
    reason: WastageReason
    notes: Optional[str] = Field(None, max_length=500)


class DiscardOut(BaseModel):
    vial: VialOut
    doses_wasted: int
    reason: WastageReason
    cost: Optional[float]    # value of the wasted doses from the vial's recorded price; None if no price recorded


@app.post("/api/vials/{vial_id}/discard", response_model=DiscardOut, tags=["vials"])
def discard_vial(vial_id: int, req: DiscardIn, scope: Scope = Depends(require_clinic)):
    """
    Throw a vial away. Every dose still in it is recorded as wasted, with the reason.
    Works for open vials (e.g. damaged) and expired ones (time limit exceeded).
    """
    notes = (req.notes or "").strip() or None
    if req.reason == "other" and not notes:
        raise HTTPException(422, "Please add a note explaining the reason.")

    user_id = scope.user_id
    with db() as con:
        vial = vial_out(get_vial(con, vial_id, scope.clinic_id))
        if vial.status == "discarded":
            raise HTTPException(409, "This vial has already been discarded.")
        if vial.status == "finished":
            raise HTTPException(409, "All doses in this vial were used, so nothing was wasted.")

        con.execute(
            """INSERT INTO wastage (vial_id, doses_wasted, reason, notes, recorded_at, recorded_by)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (vial_id, vial.doses_left, req.reason, notes, to_iso(now_utc()), user_id),
        )
        con.execute("UPDATE vials SET status = 'discarded' WHERE id = ?", (vial_id,))
        updated = vial_out(get_vial(con, vial_id))

    return DiscardOut(
        vial=updated,
        doses_wasted=vial.doses_left,
        reason=req.reason,
        cost=wasted_cost(vial.price_per_vial, vial.doses_left, vial.doses_total),
    )


# =====================================================================
#                                STOCK
# =====================================================================
LOW_STOCK_VIALS = 5          # warn when a vaccine has fewer unopened vials than this
EXPIRY_WARNING_DAYS = 30     # warn when a batch expires within this many days


class BatchIn(BaseModel):
    vaccine_id: int
    lot_number: str = Field(min_length=1, max_length=50)
    manufacturer: Optional[str] = Field(None, max_length=100)
    expiry_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")   # YYYY-MM-DD
    vials: int = Field(ge=1, le=100_000)
    price_per_vial: Optional[float] = Field(None, ge=0, le=1_000_000)


class BatchOut(BaseModel):
    id: int
    vaccine_id: int
    vaccine_name: str
    lot_number: str
    manufacturer: Optional[str]
    expiry_date: str
    days_to_expiry: int          # negative once expired
    vials_received: int
    vials_left: int
    doses_left: int
    price_per_vial: Optional[float]
    status: Literal["ok", "expiring_soon", "expired"]
    vials_at_risk: int = 0       # vials expected to expire unused at the current pace of use (0 = fine or no history)


class VaccineStock(BaseModel):
    vaccine_id: int
    vaccine: str
    doses_per_vial: int
    vials_in_stock: int          # usable (not expired) unopened vials
    doses_in_stock: int
    low_stock: bool
    vials_used_per_week: Optional[float]   # real pace from the last 4 weeks; None = no history yet
    batches: list[BatchOut]      # with vials left, soonest expiry first


class StockAlert(BaseModel):
    kind: Literal["low_stock", "expiring_soon", "expired", "expiry_risk"]
    message: str


class StockReport(BaseModel):
    vaccines: list[VaccineStock]
    alerts: list[StockAlert]


BATCH_SELECT = """
    SELECT b.*, vac.name AS vaccine_name, vac.doses_per_vial
    FROM batches b JOIN vaccines vac ON vac.id = b.vaccine_id
"""


def batch_out(row: sqlite3.Row) -> BatchOut:
    today = now_utc().date()
    days = (datetime.fromisoformat(row["expiry_date"]).date() - today).days
    status = "expired" if days < 0 else "expiring_soon" if days <= EXPIRY_WARNING_DAYS else "ok"
    return BatchOut(
        id=row["id"], vaccine_id=row["vaccine_id"], vaccine_name=row["vaccine_name"],
        lot_number=row["lot_number"], manufacturer=row["manufacturer"], expiry_date=row["expiry_date"],
        days_to_expiry=days, vials_received=row["vials_received"], vials_left=row["vials_left"],
        doses_left=row["vials_left"] * row["doses_per_vial"], price_per_vial=row["price_per_vial"], status=status,
    )


@app.post("/api/batches", response_model=BatchOut, status_code=201, tags=["stock"])
def receive_batch(req: BatchIn, scope: Scope = Depends(require_clinic)):
    """Record a delivery. Receiving more of a lot already in stock adds to it."""
    try:
        datetime.fromisoformat(req.expiry_date)
    except ValueError:
        raise HTTPException(422, "Expiry date isn't a real date.")
    user_id = scope.user_id
    lot = req.lot_number.strip()
    manufacturer = (req.manufacturer or "").strip() or None
    with db() as con:
        if not con.execute("SELECT 1 FROM vaccines WHERE id = ?", (req.vaccine_id,)).fetchone():
            raise HTTPException(404, f"No vaccine with id {req.vaccine_id}.")
        existing = con.execute(
            "SELECT * FROM batches WHERE clinic_id = ? AND vaccine_id = ? AND lower(lot_number) = lower(?)",
            (scope.clinic_id, req.vaccine_id, lot)
        ).fetchone()
        if existing:
            if existing["expiry_date"] != req.expiry_date:
                raise HTTPException(409, f"Lot {lot} is already in stock with expiry {existing['expiry_date']}. "
                                         "Check the lot number or the date.")
            con.execute("UPDATE batches SET vials_received = vials_received + ?, vials_left = vials_left + ? WHERE id = ?",
                        (req.vials, req.vials, existing["id"]))
            batch_id = existing["id"]
        else:
            cur = con.execute(
                """INSERT INTO batches (clinic_id, vaccine_id, lot_number, manufacturer, expiry_date, vials_received,
                                        vials_left, price_per_vial, received_at, received_by)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (scope.clinic_id, req.vaccine_id, lot, manufacturer, req.expiry_date, req.vials, req.vials,
                 req.price_per_vial, to_iso(now_utc()), user_id),
            )
            batch_id = cur.lastrowid
        con.execute("INSERT INTO stock_movements (batch_id, kind, vials, at, by_user) VALUES (?, 'received', ?, ?, ?)",
                    (batch_id, req.vials, to_iso(now_utc()), user_id))
        return batch_out(con.execute(BATCH_SELECT + " WHERE b.id = ?", (batch_id,)).fetchone())


USAGE_WINDOW_DAYS = 28       # the pace of use is worked out from the last 4 weeks of opened vials


def usage_per_day(con, clinic_id: int) -> dict[int, float]:
    """Vials actually opened per day for each vaccine, from real records (expired-stock removals don't count)."""
    now = now_utc()
    since = now - timedelta(days=USAGE_WINDOW_DAYS)
    rows = con.execute(
        """SELECT vaccine_id, COUNT(*) AS n, MIN(opened_at) AS first
           FROM vials WHERE opened_at >= ? AND opened_at != expires_at AND clinic_id = ?
           GROUP BY vaccine_id""",
        (to_iso(since), clinic_id),
    ).fetchall()
    pace = {}
    for r in rows:
        # A clinic that started using the app 10 days ago is measured over 10 days, not 28
        days = max(1.0, (now - datetime.fromisoformat(r["first"])).total_seconds() / 86400)
        pace[r["vaccine_id"]] = r["n"] / min(days, USAGE_WINDOW_DAYS)
    return pace


WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def vaccine_days(con, clinic_id: int) -> dict[int, list[int]]:
    """{vaccine_id: [weekdays]} for the vaccines this hospital has set days for (0 = Monday)."""
    return {r["vaccine_id"]: sorted(int(x) for x in r["days"].split(",") if x != "")
            for r in con.execute("SELECT vaccine_id, days FROM vaccine_days WHERE clinic_id = ?", (clinic_id,))}


def days_text(days: list[int]) -> str:
    """[1, 3] -> 'Tuesday and Thursday'"""
    names = [WEEKDAY_NAMES[d] for d in days]
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]


def next_session(days: Optional[list[int]], after):
    """The first vaccination day strictly after the given date (None if no days are set)."""
    if not days:
        return None
    for i in range(1, 8):
        day = after + timedelta(days=i)
        if day.weekday() in days:
            return day
    return None


def sessions_between(days: list[int], first, last) -> int:
    """How many vaccination days fall from first to last (both included)."""
    if not days or last < first:
        return 0
    total = (last - first).days + 1
    weeks, rest = divmod(total, 7)
    count = weeks * len(days)
    for i in range(rest):
        if (first + timedelta(days=weeks * 7 + i)).weekday() in days:
            count += 1
    return count


def usage_per_session(con, clinic_id: int) -> dict[int, float]:
    """Vials opened per vaccination session, from real records (a session = a day vials were opened)."""
    since = now_utc() - timedelta(days=USAGE_WINDOW_DAYS)
    rows = con.execute(
        """SELECT vaccine_id, COUNT(*) AS n, COUNT(DISTINCT substr(opened_at, 1, 10)) AS sessions
           FROM vials WHERE opened_at >= ? AND opened_at != expires_at AND clinic_id = ?
           GROUP BY vaccine_id""",
        (to_iso(since), clinic_id),
    ).fetchall()
    return {r["vaccine_id"]: r["n"] / r["sessions"] for r in rows if r["sessions"]}


class Pace:
    """How fast a hospital uses one vaccine: per vaccination day if days are set, otherwise per calendar day."""

    def __init__(self, per_day: Optional[float], per_session: Optional[float], days: Optional[list[int]]):
        self.per_day, self.per_session, self.days = per_day, per_session, days or None

    def known(self) -> bool:
        return bool(self.per_session if self.days else self.per_day)

    def vials_until(self, days_ahead: int) -> float:
        """Vials expected to be opened from today until days_ahead days from now."""
        if self.days:
            today = now_utc().date()
            return (self.per_session or 0) * sessions_between(self.days, today, today + timedelta(days=max(0, days_ahead)))
        return (self.per_day or 0) * max(0, days_ahead)

    def per_week(self) -> Optional[float]:
        if self.days:
            return round(self.per_session * len(self.days), 1) if self.per_session else None
        return round(self.per_day * 7, 1) if self.per_day else None

    def describe(self, vaccine: str) -> str:
        if self.days:
            return (f"At your pace (about {self.per_session:.1f} {vaccine} vials per session, sessions on "
                    f"{days_text(self.days)})")
        return f"At your current pace (about {self.per_week():g} {vaccine} vials a week)"


def clinic_paces(con, clinic_id: int) -> dict[int, Pace]:
    per_day, per_session, days = usage_per_day(con, clinic_id), usage_per_session(con, clinic_id), vaccine_days(con, clinic_id)
    return {vid: Pace(per_day.get(vid), per_session.get(vid), days.get(vid))
            for vid in set(per_day) | set(per_session) | set(days)}


def add_expiry_risk(batches: list[BatchOut], pace: Optional[Pace]) -> None:
    """
    Soonest-expiry batches get used first. At the real pace of use (counting only the hospital's
    vaccination days, when set), how many vials of each batch will still be on the shelf on its
    expiry date? Fills in vials_at_risk.
    """
    if not pace or not pace.known():
        return                       # no history = no guess
    used_before = 0.0                # vials of earlier-expiring batches that get used first
    for b in sorted(batches, key=lambda x: x.expiry_date):
        if b.status == "expired":
            continue
        can_use_by_expiry = pace.vials_until(b.days_to_expiry) - used_before
        will_use = max(0, min(b.vials_left, int(can_use_by_expiry)))
        b.vials_at_risk = b.vials_left - will_use
        used_before += b.vials_left


@app.get("/api/stock", response_model=StockReport, tags=["stock"])
def stock(scope: Scope = Depends(require_clinic)):
    return build_stock(scope.clinic_id)


def build_stock(clinic_id: int) -> StockReport:
    with db() as con:
        vaccines = con.execute("SELECT * FROM vaccines ORDER BY name COLLATE NOCASE").fetchall()
        batches = [batch_out(r) for r in con.execute(
            BATCH_SELECT + " WHERE b.vials_left > 0 AND b.clinic_id = ? ORDER BY b.expiry_date", (clinic_id,)).fetchall()]
        ever_stocked = {r[0] for r in con.execute("SELECT DISTINCT vaccine_id FROM batches WHERE clinic_id = ?", (clinic_id,))}
        paces = clinic_paces(con, clinic_id)

    result, alerts = [], []
    for vac in vaccines:
        mine = [b for b in batches if b.vaccine_id == vac["id"]]
        pace = paces.get(vac["id"])
        add_expiry_risk(mine, pace)
        usable = [b for b in mine if b.status != "expired"]
        vials = sum(b.vials_left for b in usable)
        # Only warn about low stock for vaccines this clinic actually keeps in stock
        low = vac["id"] in ever_stocked and vials < LOW_STOCK_VIALS
        if vac["id"] not in ever_stocked and not mine:
            continue
        result.append(VaccineStock(
            vaccine_id=vac["id"], vaccine=vac["name"], doses_per_vial=vac["doses_per_vial"],
            vials_in_stock=vials, doses_in_stock=vials * vac["doses_per_vial"], low_stock=low,
            vials_used_per_week=pace.per_week() if pace else None, batches=mine,
        ))
        if low:
            alerts.append(StockAlert(kind="low_stock",
                                     message=f"Low stock: {vac['name']} has {vials} unopened vial{'s' if vials != 1 else ''} left."))
        for b in mine:
            if b.status == "expired":
                alerts.append(StockAlert(kind="expired", message=(
                    f"{vac['name']} lot {b.lot_number} expired on {b.expiry_date}: remove {b.vials_left} "
                    f"vial{'s' if b.vials_left != 1 else ''} from stock.")))
            elif b.vials_at_risk > 0:
                # The useful warning: at the real pace of use, these vials won't be used in time
                alerts.append(StockAlert(kind="expiry_risk", message=(
                    f"{pace.describe(vac['name'])}, "
                    f"{b.vials_at_risk} vial{'s' if b.vials_at_risk != 1 else ''} of lot {b.lot_number} will expire "
                    f"unused on {b.expiry_date}. Use this lot first, plan an extra session, or transfer the extras.")))
            elif b.status == "expiring_soon":
                alerts.append(StockAlert(kind="expiring_soon", message=(
                    f"{vac['name']} lot {b.lot_number} expires in {b.days_to_expiry} day{'s' if b.days_to_expiry != 1 else ''} "
                    f"({b.vials_left} vial{'s' if b.vials_left != 1 else ''} left). Use it first.")))
    order = {"expired": 0, "expiry_risk": 1, "low_stock": 2, "expiring_soon": 3}
    alerts.sort(key=lambda a: order[a.kind])
    return StockReport(vaccines=result, alerts=alerts)


@app.post("/api/batches/{batch_id}/discard-expired", response_model=BatchOut, tags=["stock"])
def discard_expired_batch(batch_id: int, scope: Scope = Depends(require_clinic)):
    """
    Take expired unopened vials off the shelf. Each one is recorded as wastage
    (reason: expired stock), so it shows up on the Wastage page with its cost.
    """
    with db() as con:
        user_id = scope.user_id
        row = con.execute(BATCH_SELECT + " WHERE b.id = ? AND b.clinic_id = ?", (batch_id, scope.clinic_id)).fetchone()
        if not row:
            raise HTTPException(404, f"No stock batch with id {batch_id}.")
        batch = batch_out(row)
        if batch.status != "expired":
            raise HTTPException(409, f"Lot {batch.lot_number} hasn't expired yet ({batch.expiry_date}).")
        if batch.vials_left == 0:
            raise HTTPException(409, "No vials left in this batch.")

        now = to_iso(now_utc())
        for _ in range(batch.vials_left):
            # Recorded like a vial that was discarded straight away, so all wastage totals include it
            cur = con.execute(
                """INSERT INTO vials (vaccine_id, lot_number, doses_total, opened_at, expires_at, opened_by, clinic,
                                      status, price_per_vial, batch_id, clinic_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 'discarded', ?, ?, ?)""",
                (batch.vaccine_id, batch.lot_number, row["doses_per_vial"], now, now, user_id,
                 scope.clinic_name, batch.price_per_vial, batch.id, scope.clinic_id),
            )
            con.execute(
                """INSERT INTO wastage (vial_id, doses_wasted, reason, notes, recorded_at, recorded_by)
                   VALUES (?, ?, 'expired_stock', ?, ?, ?)""",
                (cur.lastrowid, row["doses_per_vial"], f"Unopened, batch expired {batch.expiry_date}", now, user_id),
            )
        con.execute("INSERT INTO stock_movements (batch_id, kind, vials, at, by_user) VALUES (?, 'expired_removed', ?, ?, ?)",
                    (batch.id, -batch.vials_left, now, user_id))
        con.execute("UPDATE batches SET vials_left = 0 WHERE id = ?", (batch.id,))
        return batch_out(con.execute(BATCH_SELECT + " WHERE b.id = ?", (batch.id,)).fetchone())


# =====================================================================
#                         DAILY SESSION PLANNER
# =====================================================================
# Staff enter how many children they expect today for each vaccine (they know this
# from their register). The app works out, from those real numbers:
#   - doses already available in vials opened today
#   - how many NEW vials to open, and how many doses would be left over
#   - how many more children would use up the last vial (walk-ins, defaulters)
#   - whether there's enough stock, and which batch to open first
#   - how many children actually came on past planned days (real show-up rate)

class PlanIn(BaseModel):
    vaccine_id: int
    expected_children: int = Field(ge=0, le=10_000)
    tz_offset: int = Field(0, ge=-14 * 60, le=14 * 60)   # browser's minutes ahead of UTC (Lagos = 60)


class PlanItem(BaseModel):
    id: int
    vaccine_id: int
    vaccine: str
    doses_per_vial: int
    open_limit_hours: float
    expected_children: int
    given_today: int              # doses of this vaccine recorded today
    still_to_come: int            # expected - given (never below 0)
    doses_in_open_vials: int      # doses left in this vaccine's vials that are open right now
    new_vials_needed: int
    last_vial_children: int       # children the last new vial would serve (0 if no new vial)
    doses_left_over: int          # doses that would be thrown away if exactly the expected children come
    children_to_fill: int         # extra children that would use every dose (walk-ins, defaulters)
    stock_vials: Optional[int]    # usable unopened vials in stock (None = vaccine not tracked in stock)
    enough_stock: Optional[bool]
    open_first_lot: Optional[str] # soonest-expiry batch to open first
    open_first_expiry: Optional[str]
    past_show_up_pct: Optional[float]   # % of expected children who actually came on past planned days
    past_plan_days: int
    advice: list[str]             # plain sentences for the nurse


class TodayPlan(BaseModel):
    date: str
    items: list[PlanItem]


def limit_text(hours: float) -> str:
    """6 -> '6 hours', 672 -> '28 days'."""
    if hours >= 24 and hours % 24 == 0:
        days = int(hours // 24)
        return f"{days} day{'s' if days != 1 else ''}"
    return f"{hours:g} hour{'s' if hours != 1 else ''}"


def local_today(tz_offset: int):
    return now_utc().astimezone(timezone(timedelta(minutes=tz_offset))).date()


def build_plan_item(con, row, tz_offset: int, today) -> PlanItem:
    local = timezone(timedelta(minutes=tz_offset))
    cid = row["clinic_id"]
    vac = con.execute("SELECT * FROM vaccines WHERE id = ?", (row["vaccine_id"],)).fetchone()
    d = vac["doses_per_vial"]
    day_start = period_start(local, today)
    day_end = period_start(local, today + timedelta(days=1))

    given = con.execute(
        """SELECT COUNT(*) FROM doses d JOIN vials v ON v.id = d.vial_id
           WHERE v.vaccine_id = ? AND v.clinic_id = ? AND d.given_at >= ? AND d.given_at < ?""",
        (vac["id"], cid, day_start, day_end),
    ).fetchone()[0]
    open_doses = sum(v.doses_left for v in (vial_out(r) for r in con.execute(
        VIAL_SELECT + " WHERE v.vaccine_id = ? AND v.clinic_id = ? AND v.status = 'open'", (vac["id"], cid)).fetchall())
        if v.status == "open")

    expected = row["expected_children"]
    to_come = max(0, expected - given)
    need_from_new = max(0, to_come - open_doses)
    new_vials = -(-need_from_new // d)                    # round up
    last_vial = need_from_new - (new_vials - 1) * d if new_vials else 0
    left_over = max(0, open_doses + new_vials * d - to_come)
    to_fill = left_over

    # Stock: usable batches, soonest expiry first
    batches = con.execute(
        BATCH_SELECT + " WHERE b.vaccine_id = ? AND b.clinic_id = ? AND b.vials_left > 0 ORDER BY b.expiry_date",
        (vac["id"], cid)).fetchall()
    usable = [b for b in (batch_out(r) for r in batches) if b.status != "expired"]
    tracked = con.execute("SELECT 1 FROM batches WHERE vaccine_id = ? AND clinic_id = ? LIMIT 1",
                          (vac["id"], cid)).fetchone() is not None
    stock_vials = sum(b.vials_left for b in usable) if tracked else None

    # Real show-up rate on past planned days (last 60 days)
    past = con.execute(
        """SELECT plan_date, expected_children FROM session_plans
           WHERE vaccine_id = ? AND clinic_id = ? AND plan_date < ? AND plan_date >= ?""",
        (vac["id"], cid, today.isoformat(), (today - timedelta(days=60)).isoformat()),
    ).fetchall()
    past_expected = past_came = 0
    for p in past:
        day = datetime.fromisoformat(p["plan_date"]).date()
        came = con.execute(
            """SELECT COUNT(*) FROM doses d JOIN vials v ON v.id = d.vial_id
               WHERE v.vaccine_id = ? AND v.clinic_id = ? AND d.given_at >= ? AND d.given_at < ?""",
            (vac["id"], cid, period_start(local, day), period_start(local, day + timedelta(days=1))),
        ).fetchone()[0]
        past_expected += p["expected_children"]
        past_came += came
    show_up = round(min(100.0, past_came / past_expected * 100), 0) if past_expected else None

    # Plain advice, all from the numbers above
    name = vac["name"]
    advice = []
    days = vaccine_days(con, cid).get(vac["id"])
    after = next_session(days, today) if days else None
    after_text = f"{WEEKDAY_NAMES[after.weekday()]} {after.day} {after.strftime('%b')}" if after else None
    if days and today.weekday() not in days:
        advice.append(f"Today isn't one of your {name} days ({days_text(days)}). Check it's a planned extra session.")
    if expected == 0:
        advice.append(f"No {name} children expected today. Don't open a {name} vial unless enough children turn up.")
    elif to_come == 0:
        advice.append(f"All {expected} expected children have had {name} today.")
    else:
        if open_doses:
            advice.append(f"Use the {open_doses} dose{'s' if open_doses != 1 else ''} left in {name} vials already open first.")
        if new_vials:
            advice.append(f"Open {new_vials} new {name} vial{'s' if new_vials != 1 else ''} for the "
                          f"{to_come} child{'ren' if to_come != 1 else ''} still to come.")
        long_life = vac["open_limit_hours"] > 24   # e.g. 28-day liquid vaccines: leftovers keep for later sessions
        if long_life:
            if to_fill:
                advice.append(f"{to_fill} dose{'s' if to_fill != 1 else ''} will be left over. They can be used in "
                              f"later sessions for up to {limit_text(vac['open_limit_hours'])} after opening, if the vial "
                              f"is kept at 2-8 °C, the VVM is fine and there's no sign of contamination.")
                if after and (after - today).days * 24 < vac["open_limit_hours"]:
                    advice.append(f"Keep the opened vial in the fridge for your next {name} session on {after_text}.")
                elif after:
                    advice.append(f"Your next {name} session ({after_text}) is after the opened vial's time limit, "
                                  f"so leftovers can't be saved for it.")
        else:
            if new_vials and last_vial * 2 < d:
                advice.append(f"The last vial would serve only {last_vial} child{'ren' if last_vial != 1 else ''} "
                              f"and waste {d - last_vial} doses. Open it only once those children are actually waiting, "
                              f"or ask them to come to your next {name} session"
                              + (f" on {after_text}." if after_text else "."))
            if to_fill:
                advice.append(f"{to_fill} more child{'ren' if to_fill != 1 else ''} (walk-ins, children who missed "
                              f"earlier doses) would use up every dose.")
            if new_vials:
                advice.append(f"Each opened {name} vial must be used within {limit_text(vac['open_limit_hours'])}.")
    if stock_vials is not None and new_vials > stock_vials:
        advice.append(f"Only {stock_vials} {name} vial{'s' if stock_vials != 1 else ''} in stock: "
                      f"you need {new_vials}. Restock or move children to another day.")
    if usable and new_vials:
        advice.append(f"Open lot {usable[0].lot_number} first (expires {usable[0].expiry_date}).")
    if show_up is not None and show_up < 100 and expected:
        advice.append(f"On past planned days, {show_up:g}% of expected {name} children came. "
                      f"Expect about {round(expected * show_up / 100)} today.")

    return PlanItem(
        id=row["id"], vaccine_id=vac["id"], vaccine=name, doses_per_vial=d, open_limit_hours=vac["open_limit_hours"],
        expected_children=expected, given_today=given, still_to_come=to_come, doses_in_open_vials=open_doses,
        new_vials_needed=new_vials, last_vial_children=last_vial, doses_left_over=left_over, children_to_fill=to_fill,
        stock_vials=stock_vials, enough_stock=(stock_vials >= new_vials) if stock_vials is not None else None,
        open_first_lot=usable[0].lot_number if usable else None,
        open_first_expiry=usable[0].expiry_date if usable else None,
        past_show_up_pct=show_up, past_plan_days=len(past), advice=advice,
    )


@app.get("/api/plan", response_model=TodayPlan, tags=["planner"])
def get_plan(tz_offset: int = Query(0, ge=-14 * 60, le=14 * 60), scope: Scope = Depends(require_clinic)):
    today = local_today(tz_offset)
    with db() as con:
        rows = con.execute(
            """SELECT p.* FROM session_plans p JOIN vaccines vac ON vac.id = p.vaccine_id
               WHERE p.plan_date = ? AND p.clinic_id = ? ORDER BY vac.name COLLATE NOCASE""",
            (today.isoformat(), scope.clinic_id),
        ).fetchall()
        items = [build_plan_item(con, r, tz_offset, today) for r in rows]
    return TodayPlan(date=today.isoformat(), items=items)


@app.post("/api/plan", response_model=PlanItem, tags=["planner"])
def set_plan(req: PlanIn, scope: Scope = Depends(require_clinic)):
    """Add a vaccine to today's plan, or change its expected number of children."""
    today = local_today(req.tz_offset)
    with db() as con:
        if not con.execute("SELECT 1 FROM vaccines WHERE id = ?", (req.vaccine_id,)).fetchone():
            raise HTTPException(404, f"No vaccine with id {req.vaccine_id}.")
        con.execute(
            """INSERT INTO session_plans (clinic_id, plan_date, vaccine_id, expected_children, created_by, updated_at)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT (clinic_id, plan_date, vaccine_id)
               DO UPDATE SET expected_children = excluded.expected_children, updated_at = excluded.updated_at""",
            (scope.clinic_id, today.isoformat(), req.vaccine_id, req.expected_children, scope.user_id, to_iso(now_utc())),
        )
        row = con.execute("SELECT * FROM session_plans WHERE clinic_id = ? AND plan_date = ? AND vaccine_id = ?",
                          (scope.clinic_id, today.isoformat(), req.vaccine_id)).fetchone()
        return build_plan_item(con, row, req.tz_offset, today)


@app.delete("/api/plan/{plan_id}", status_code=204, tags=["planner"])
def delete_plan(plan_id: int, scope: Scope = Depends(require_clinic)):
    with db() as con:
        if con.execute("DELETE FROM session_plans WHERE id = ? AND clinic_id = ?",
                       (plan_id, scope.clinic_id)).rowcount == 0:
            raise HTTPException(404, "That plan line doesn't exist.")


# =====================================================================
#     VACCINATION DAYS:  GET /api/schedule   PUT /api/schedule
# =====================================================================
# Hospitals don't vaccinate every day: BCG might be Thursdays only, measles Tuesdays and Thursdays.
# Staff tick the days here. Stock warnings, the planner and the vial cards then count only those days.

class ScheduleIn(BaseModel):
    vaccine_id: int
    days: list[int] = Field(max_length=7)     # 0 = Monday ... 6 = Sunday; empty = clear

    @field_validator("days")
    @classmethod
    def valid_days(cls, value: list[int]) -> list[int]:
        if any(d < 0 or d > 6 for d in value):
            raise ValueError("Days go from 0 (Monday) to 6 (Sunday).")
        return sorted(set(value))


class UpcomingSession(BaseModel):
    date: str                        # YYYY-MM-DD
    is_today: bool


class VaccineSchedule(BaseModel):
    vaccine_id: int
    vaccine: str
    doses_per_vial: int
    open_limit_hours: float
    days: list[int]                  # empty = not set
    next_sessions: list[UpcomingSession]   # within the next 7 days, today included
    avg_children_per_session: Optional[float]   # from the last 4 weeks of real doses
    vials_per_session: Optional[int]            # if a session's children are booked together
    stock_vials: Optional[int]                  # unopened, not expired; None = not tracked


class Schedule(BaseModel):
    today: str
    vaccines: list[VaccineSchedule]  # vaccines with days set, or used/stocked here; with days set first


@app.get("/api/schedule", response_model=Schedule, tags=["planner"])
def get_schedule(tz_offset: int = Query(0, ge=-14 * 60, le=14 * 60), scope: Scope = Depends(require_clinic)):
    import math
    local = timezone(timedelta(minutes=tz_offset))
    today = local_today(tz_offset)
    since = to_iso(now_utc() - timedelta(days=USAGE_WINDOW_DAYS))
    with db() as con:
        days = vaccine_days(con, scope.clinic_id)
        used = {r[0] for r in con.execute(
            "SELECT DISTINCT vaccine_id FROM vials WHERE clinic_id = ? AND opened_at >= ?", (scope.clinic_id, since))}
        stocked = {r[0]: r[1] for r in con.execute(
            "SELECT vaccine_id, SUM(vials_left) FROM batches WHERE clinic_id = ? AND expiry_date >= ? GROUP BY vaccine_id",
            (scope.clinic_id, now_utc().date().isoformat()))}
        ever_stocked = {r[0] for r in con.execute("SELECT DISTINCT vaccine_id FROM batches WHERE clinic_id = ?",
                                                  (scope.clinic_id,))}
        wanted = set(days) | used | ever_stocked
        result = []
        for vac in con.execute("SELECT * FROM vaccines ORDER BY name COLLATE NOCASE").fetchall():
            if vac["id"] not in wanted:
                continue
            times = [r[0] for r in con.execute(
                """SELECT d.given_at FROM doses d JOIN vials v ON v.id = d.vial_id
                   WHERE v.vaccine_id = ? AND v.clinic_id = ? AND d.given_at >= ?""", (vac["id"], scope.clinic_id, since))]
            per_day: dict[str, int] = {}
            for t in times:
                key = datetime.fromisoformat(t).astimezone(local).date().isoformat()
                per_day[key] = per_day.get(key, 0) + 1
            avg = round(len(times) / len(per_day), 1) if per_day else None
            mine = days.get(vac["id"], [])
            upcoming = [UpcomingSession(date=(today + timedelta(days=i)).isoformat(), is_today=i == 0)
                        for i in range(7) if (today + timedelta(days=i)).weekday() in mine]
            result.append(VaccineSchedule(
                vaccine_id=vac["id"], vaccine=vac["name"], doses_per_vial=vac["doses_per_vial"],
                open_limit_hours=vac["open_limit_hours"], days=mine, next_sessions=upcoming,
                avg_children_per_session=avg,
                vials_per_session=max(1, math.ceil(avg / vac["doses_per_vial"])) if avg else None,
                stock_vials=stocked.get(vac["id"], 0) if vac["id"] in ever_stocked else None,
            ))
    result.sort(key=lambda v: (not v.days, v.vaccine.lower()))
    return Schedule(today=today.isoformat(), vaccines=result)


@app.put("/api/schedule", response_model=VaccineSchedule, tags=["planner"])
def set_schedule(req: ScheduleIn, tz_offset: int = Query(0, ge=-14 * 60, le=14 * 60),
                 scope: Scope = Depends(require_clinic)):
    """Set which weekdays this hospital gives a vaccine. An empty list clears it."""
    with db() as con:
        if not con.execute("SELECT 1 FROM vaccines WHERE id = ?", (req.vaccine_id,)).fetchone():
            raise HTTPException(404, f"No vaccine with id {req.vaccine_id}.")
        if req.days:
            con.execute("""INSERT INTO vaccine_days (clinic_id, vaccine_id, days, updated_by, updated_at)
                           VALUES (?, ?, ?, ?, ?)
                           ON CONFLICT (clinic_id, vaccine_id) DO UPDATE SET
                               days = excluded.days, updated_by = excluded.updated_by, updated_at = excluded.updated_at""",
                        (scope.clinic_id, req.vaccine_id, ",".join(map(str, req.days)), scope.user_id, to_iso(now_utc())))
        else:
            con.execute("DELETE FROM vaccine_days WHERE clinic_id = ? AND vaccine_id = ?", (scope.clinic_id, req.vaccine_id))
    schedule = get_schedule(tz_offset, scope)
    found = next((v for v in schedule.vaccines if v.vaccine_id == req.vaccine_id), None)
    if found:
        return found
    vac_row = None
    with db() as con:
        vac_row = con.execute("SELECT * FROM vaccines WHERE id = ?", (req.vaccine_id,)).fetchone()
    return VaccineSchedule(vaccine_id=vac_row["id"], vaccine=vac_row["name"], doses_per_vial=vac_row["doses_per_vial"],
                           open_limit_hours=vac_row["open_limit_hours"], days=[], next_sessions=[],
                           avg_children_per_session=None, vials_per_session=None, stock_vials=None)


# =====================================================================
#                 WASTAGE REPORT + HOME PAGE NUMBERS
# =====================================================================
# Both pages read the same records. Costs come ONLY from prices staff recorded
# on each vial; vials with no recorded price are counted, never guessed.

REASON_LABELS = {
    "time_limit_exceeded": "Time limit after opening passed",
    "unused_doses": "Session ended with doses left",
    "contamination": "Suspected contamination",
    "handling_error": "Couldn't draw all doses / reconstitution error",
    "temperature_excursion": "Cold chain failure / heat exposure",
    "frozen": "Frozen",
    "damaged_vial": "Broken vial or unreadable label",
    "expired_stock": "Past manufacturer's expiry date",
    "other": "Other",
}


def period_start(local: timezone, first_day) -> str:
    """Midnight (clinic time) at the start of first_day, as a UTC string for the database."""
    return datetime.combine(first_day, datetime.min.time(), tzinfo=local).astimezone(timezone.utc).isoformat(timespec="seconds")


def load_period(con, since_iso: str, until_iso: Optional[str] = None, clinic_id: Optional[int] = None):
    """One clinic's wastage records and dose times between two moments (until = now when left out)."""
    until_iso = until_iso or to_iso(now_utc() + timedelta(days=1))
    waste = con.execute(
        """SELECT w.*, v.lot_number, v.doses_total, v.price_per_vial, vac.name AS vaccine,
                  u.name AS recorded_by_name
           FROM wastage w
           JOIN vials v ON v.id = w.vial_id
           JOIN vaccines vac ON vac.id = v.vaccine_id
           JOIN users u ON u.id = w.recorded_by
           WHERE w.recorded_at >= ? AND w.recorded_at < ? AND v.clinic_id = ?
           ORDER BY w.recorded_at DESC""",
        (since_iso, until_iso, clinic_id),
    ).fetchall()
    doses = con.execute(
        """SELECT d.given_at, vac.name AS vaccine
           FROM doses d JOIN vials v ON v.id = d.vial_id JOIN vaccines vac ON vac.id = v.vaccine_id
           WHERE d.given_at >= ? AND d.given_at < ? AND v.clinic_id = ?""",
        (since_iso, until_iso, clinic_id),
    ).fetchall()
    return waste, doses


def pct(wasted: int, given: int) -> float:
    total = wasted + given
    return round(wasted / total * 100, 1) if total else 0.0


def known_cost(rows) -> tuple[Optional[float], int]:
    """(total cost of wasted doses that had a recorded price, how many discards had a price)."""
    costs = [wasted_cost(r["price_per_vial"], r["doses_wasted"], r["doses_total"]) for r in rows]
    costs = [c for c in costs if c is not None]
    return (round(sum(costs), 2) if costs else None), len(costs)


# ---------------- Wastage page:  GET /api/wastage?days=7&tz_offset=60 ----------------

class ReasonTotal(BaseModel):
    reason: str
    label: str
    vials: int
    doses: int


class VaccineTotal(BaseModel):
    vaccine: str
    vials_discarded: int
    doses_wasted: int
    doses_given: int
    wastage_pct: float
    cost: Optional[float]


class DayTotal(BaseModel):
    date: str                # YYYY-MM-DD in the clinic's time
    given: int
    wasted: int


class WastageRecord(BaseModel):
    recorded_at: str
    vaccine: str
    lot_number: str
    doses_wasted: int
    reason: str
    reason_label: str
    notes: Optional[str]
    recorded_by: str
    cost: Optional[float]    # None when no price was recorded for that vial


class WastageReport(BaseModel):
    days: int
    doses_wasted: int
    doses_given: int
    wastage_pct: float
    vials_discarded: int
    cost: Optional[float]    # only from vials with a recorded price
    priced_discards: int     # how many of the discarded vials had a price
    by_reason: list[ReasonTotal]      # biggest first
    by_vaccine: list[VaccineTotal]    # most wasted first
    by_day: list[DayTotal]            # every day in the period, oldest first
    records: list[WastageRecord]      # newest first


@app.get("/api/wastage", response_model=WastageReport, tags=["wastage"])
def wastage_report(
    days: int = Query(7, ge=1, le=366),
    tz_offset: int = Query(0, ge=-14 * 60, le=14 * 60),   # browser's minutes ahead of UTC (Lagos = 60)
    scope: Scope = Depends(require_clinic),
):
    local = timezone(timedelta(minutes=tz_offset))
    today = now_utc().astimezone(local).date()
    first_day = today - timedelta(days=days - 1)
    with db() as con:
        waste, doses = load_period(con, period_start(local, first_day), clinic_id=scope.clinic_id)

    def local_day(iso: str) -> str:
        return datetime.fromisoformat(iso).astimezone(local).date().isoformat()

    per_day = {(first_day + timedelta(days=i)).isoformat(): {"given": 0, "wasted": 0} for i in range(days)}
    given_by_vaccine: dict[str, int] = {}
    for d in doses:
        given_by_vaccine[d["vaccine"]] = given_by_vaccine.get(d["vaccine"], 0) + 1
        day = local_day(d["given_at"])
        if day in per_day:
            per_day[day]["given"] += 1

    reasons: dict[str, dict] = {}
    vaccines: dict[str, list] = {}
    records = []
    for r in waste:
        records.append(WastageRecord(
            recorded_at=r["recorded_at"], vaccine=r["vaccine"], lot_number=r["lot_number"],
            doses_wasted=r["doses_wasted"], reason=r["reason"], reason_label=REASON_LABELS[r["reason"]],
            notes=r["notes"], recorded_by=r["recorded_by_name"],
            cost=wasted_cost(r["price_per_vial"], r["doses_wasted"], r["doses_total"]),
        ))
        rs = reasons.setdefault(r["reason"], {"vials": 0, "doses": 0})
        rs["vials"] += 1
        rs["doses"] += r["doses_wasted"]
        vaccines.setdefault(r["vaccine"], []).append(r)
        day = local_day(r["recorded_at"])
        if day in per_day:
            per_day[day]["wasted"] += r["doses_wasted"]
    for name in given_by_vaccine:          # vaccines used but never wasted still count
        vaccines.setdefault(name, [])

    total_wasted = sum(r["doses_wasted"] for r in waste)
    total_given = len(doses)
    cost, priced = known_cost(waste)

    return WastageReport(
        days=days,
        doses_wasted=total_wasted,
        doses_given=total_given,
        wastage_pct=pct(total_wasted, total_given),
        vials_discarded=len(waste),
        cost=cost,
        priced_discards=priced,
        by_reason=sorted(
            (ReasonTotal(reason=k, label=REASON_LABELS[k], vials=v["vials"], doses=v["doses"]) for k, v in reasons.items()),
            key=lambda x: -x.doses,
        ),
        by_vaccine=sorted(
            (VaccineTotal(vaccine=k, vials_discarded=len(rows), doses_wasted=sum(r["doses_wasted"] for r in rows),
                          doses_given=given_by_vaccine.get(k, 0),
                          wastage_pct=pct(sum(r["doses_wasted"] for r in rows), given_by_vaccine.get(k, 0)),
                          cost=known_cost(rows)[0]) for k, rows in vaccines.items()),
            key=lambda x: -x.doses_wasted,
        ),
        by_day=[DayTotal(date=d, **v) for d, v in per_day.items()],
        records=records,
    )


# ---------------- Home page:  GET /api/dashboard?tz_offset=60 ----------------

class Dashboard(BaseModel):
    open_vials: int
    expiring_soon: int            # open, under 2 hours left
    expired_waiting: int          # past the time limit but not discarded yet
    doses_left_open: int          # doses still usable in open vials
    doses_given_today: int
    doses_given_week: int         # this week so far (since Monday)
    doses_wasted_week: int
    wastage_pct_week: float
    discards_week: int
    cost_wasted_week: Optional[float]   # only from vials with a recorded price
    priced_discards_week: int
    doses_given_prev_week: int    # last week (Monday to Sunday), for "compared with last week"
    doses_wasted_prev_week: int
    wastage_pct_prev_week: float
    top_reason_week: Optional[str]      # label of the reason that wasted the most doses
    top_reason_share: float             # % of this week's wasted doses
    last_7_days: list[DayTotal]         # oldest first
    expiring_next: list[VialOut]        # open vials, soonest first (max 5)


@app.get("/api/dashboard", response_model=Dashboard, tags=["dashboard"])
def dashboard(
    tz_offset: int = Query(0, ge=-14 * 60, le=14 * 60),
    scope: Scope = Depends(require_clinic),
):
    return build_dashboard(scope.clinic_id, tz_offset)


def build_dashboard(clinic_id: int, tz_offset: int) -> Dashboard:
    local = timezone(timedelta(minutes=tz_offset))
    today = now_utc().astimezone(local).date()
    week_start = today - timedelta(days=today.weekday())   # this Monday: the week's numbers start again every Monday
    prev_start = week_start - timedelta(days=7)            # last week, Monday to Sunday

    with db() as con:
        vials = [vial_out(r) for r in con.execute(
            VIAL_SELECT + " WHERE v.clinic_id = ? ORDER BY v.expires_at", (clinic_id,)).fetchall()]
        waste, doses = load_period(con, period_start(local, week_start), clinic_id=clinic_id)
        prev_waste, prev_doses = load_period(con, period_start(local, prev_start), period_start(local, week_start),
                                             clinic_id=clinic_id)

    def local_day(iso: str) -> str:
        return datetime.fromisoformat(iso).astimezone(local).date().isoformat()

    days = {(week_start + timedelta(days=i)).isoformat(): {"given": 0, "wasted": 0} for i in range(7)}
    for d in doses:
        day = local_day(d["given_at"])
        if day in days:
            days[day]["given"] += 1
    reasons: dict[str, int] = {}
    for w in waste:
        day = local_day(w["recorded_at"])
        if day in days:
            days[day]["wasted"] += w["doses_wasted"]
        reasons[w["reason"]] = reasons.get(w["reason"], 0) + w["doses_wasted"]

    open_now = [v for v in vials if v.status == "open"]
    given_week = len(doses)
    wasted_week = sum(w["doses_wasted"] for w in waste)
    prev_wasted = sum(w["doses_wasted"] for w in prev_waste)
    cost, priced = known_cost(waste)
    top = max(reasons.items(), key=lambda kv: kv[1]) if reasons else None

    return Dashboard(
        open_vials=len(open_now),
        expiring_soon=sum(1 for v in open_now if v.seconds_left < 2 * 3600),
        expired_waiting=sum(1 for v in vials if v.status == "expired"),
        doses_left_open=sum(v.doses_left for v in open_now),
        doses_given_today=days[today.isoformat()]["given"],
        doses_given_week=given_week,
        doses_wasted_week=wasted_week,
        wastage_pct_week=pct(wasted_week, given_week),
        discards_week=len(waste),
        cost_wasted_week=cost,
        priced_discards_week=priced,
        doses_given_prev_week=len(prev_doses),
        doses_wasted_prev_week=prev_wasted,
        wastage_pct_prev_week=pct(prev_wasted, len(prev_doses)),
        top_reason_week=REASON_LABELS[top[0]] if top else None,
        top_reason_share=round(top[1] / wasted_week * 100) if top and wasted_week else 0,
        last_7_days=[DayTotal(date=d, **v) for d, v in days.items()],
        expiring_next=open_now[:5],
    )


# ---------------- Weekly recap (Spotify-style):  GET /api/weekly?weeks_back=1&tz_offset=60 ----------------
# A week runs Monday to Sunday in the clinic's time. weeks_back=0 is this week so far,
# 1 is last week (the default: a fresh recap appears every Monday), 2 the week before, and so on.

class WeeklyRecap(BaseModel):
    week_start: str                  # Monday, YYYY-MM-DD
    week_end: str                    # Sunday, YYYY-MM-DD
    weeks_back: int
    is_current: bool                 # this week, still going
    has_older: bool                  # there are records before this week
    doses_given: int
    vials_opened: int
    doses_wasted: int
    vials_discarded: int
    wastage_pct: float
    cost: Optional[float]            # only from recorded prices
    priced_discards: int
    prev_doses_given: int            # the week before, for comparisons
    prev_wastage_pct: Optional[float]
    top_vaccine: Optional[str]       # most doses given
    top_vaccine_doses: int
    top_reason: Optional[str]
    top_reason_share: int
    busiest_day: Optional[str]       # YYYY-MM-DD
    busiest_day_doses: int
    clinic_days: int                 # vaccination days: days doses were actually given
    clean_days: int                  # of those, days with zero waste
    top_vaccinator: Optional[str]
    top_vaccinator_doses: int
    improving_weeks: int             # weeks in a row (ending this one) where wastage went down


def week_numbers(con, clinic_id: int, local: timezone, monday) -> dict:
    """Doses, vials and waste for one Monday-to-Sunday week."""
    start = period_start(local, monday)
    end = period_start(local, monday + timedelta(days=7))
    waste, doses = load_period(con, start, end, clinic_id=clinic_id)
    givers = con.execute(
        """SELECT u.name, COUNT(*) AS n FROM doses d JOIN vials v ON v.id = d.vial_id JOIN users u ON u.id = d.given_by
           WHERE d.given_at >= ? AND d.given_at < ? AND v.clinic_id = ? GROUP BY u.id ORDER BY n DESC LIMIT 1""",
        (start, end, clinic_id)).fetchone()
    opened = con.execute("SELECT COUNT(*) FROM vials WHERE opened_at >= ? AND opened_at < ? AND clinic_id = ?",
                         (start, end, clinic_id)).fetchone()[0]
    wasted = sum(w["doses_wasted"] for w in waste)
    return {"waste": waste, "doses": doses, "given": len(doses), "wasted": wasted, "opened": opened,
            "pct": pct(wasted, len(doses)), "top_giver": givers}


@app.get("/api/weekly", response_model=WeeklyRecap, tags=["dashboard"])
def weekly_recap(
    weeks_back: int = Query(1, ge=0, le=104),
    tz_offset: int = Query(0, ge=-14 * 60, le=14 * 60),
    scope: Scope = Depends(require_clinic),
):
    local = timezone(timedelta(minutes=tz_offset))
    today = now_utc().astimezone(local).date()
    this_monday = today - timedelta(days=today.weekday())
    monday = this_monday - timedelta(weeks=weeks_back)

    def local_day(iso: str) -> str:
        return datetime.fromisoformat(iso).astimezone(local).date().isoformat()

    with db() as con:
        week = week_numbers(con, scope.clinic_id, local, monday)
        prev = week_numbers(con, scope.clinic_id, local, monday - timedelta(weeks=1))
        first = con.execute(
            """SELECT MIN(d.given_at) FROM doses d JOIN vials v ON v.id = d.vial_id WHERE v.clinic_id = ?""",
            (scope.clinic_id,)).fetchone()[0]
        # Weeks in a row where wastage went down (only weeks with activity count)
        streak, newer, back = 0, week, monday
        if week["given"] + week["wasted"] > 0:
            for _ in range(26):
                back -= timedelta(weeks=1)
                older = prev if back == monday - timedelta(weeks=1) else week_numbers(con, scope.clinic_id, local, back)
                if older["given"] + older["wasted"] == 0 or newer["pct"] >= older["pct"]:
                    break
                streak += 1
                newer = older

    per_day: dict[str, dict] = {}
    by_vaccine: dict[str, int] = {}
    for d in week["doses"]:
        per_day.setdefault(local_day(d["given_at"]), {"given": 0, "wasted": 0})["given"] += 1
        by_vaccine[d["vaccine"]] = by_vaccine.get(d["vaccine"], 0) + 1
    reasons: dict[str, int] = {}
    for w in week["waste"]:
        per_day.setdefault(local_day(w["recorded_at"]), {"given": 0, "wasted": 0})["wasted"] += w["doses_wasted"]
        reasons[w["reason"]] = reasons.get(w["reason"], 0) + w["doses_wasted"]

    busiest = max(per_day.items(), key=lambda kv: kv[1]["given"]) if per_day else None
    top_vac = max(by_vaccine.items(), key=lambda kv: kv[1]) if by_vaccine else None
    top_reason = max(reasons.items(), key=lambda kv: kv[1]) if reasons else None
    cost, priced = known_cost(week["waste"])
    prev_active = prev["given"] + prev["wasted"] > 0

    return WeeklyRecap(
        week_start=monday.isoformat(),
        week_end=(monday + timedelta(days=6)).isoformat(),
        weeks_back=weeks_back,
        is_current=weeks_back == 0,
        has_older=bool(first) and local_day(first) < monday.isoformat(),
        doses_given=week["given"],
        vials_opened=week["opened"],
        doses_wasted=week["wasted"],
        vials_discarded=len(week["waste"]),
        wastage_pct=week["pct"],
        cost=cost,
        priced_discards=priced,
        prev_doses_given=prev["given"],
        prev_wastage_pct=prev["pct"] if prev_active else None,
        top_vaccine=top_vac[0] if top_vac else None,
        top_vaccine_doses=top_vac[1] if top_vac else 0,
        top_reason=REASON_LABELS[top_reason[0]] if top_reason else None,
        top_reason_share=round(top_reason[1] / week["wasted"] * 100) if top_reason and week["wasted"] else 0,
        busiest_day=busiest[0] if busiest and busiest[1]["given"] else None,
        busiest_day_doses=busiest[1]["given"] if busiest else 0,
        clinic_days=sum(1 for v in per_day.values() if v["given"] > 0),
        clean_days=sum(1 for v in per_day.values() if v["given"] > 0 and v["wasted"] == 0),
        top_vaccinator=week["top_giver"]["name"] if week["top_giver"] else None,
        top_vaccinator_doses=week["top_giver"]["n"] if week["top_giver"] else 0,
        improving_weeks=streak,
    )


# =====================================================================
#              REAL IMPACT (Impact page):  GET /api/impact?tz_offset=60
# =====================================================================
# Everything here comes from the clinic's own records - no assumptions:
#   - wastage in the clinic's FIRST weeks with WasteLess vs its LATEST weeks
#   - doses saved = waste at the starting rate minus waste actually recorded
#   - money saved only from prices staff recorded on vials
#   - booking advice per vaccine from the last 4 weeks of real doses and vials

IMPACT_WINDOW_DAYS = 14      # compare the first 14 days with the latest 14 days
MIN_HISTORY_DAYS = 14        # fewer days than this = not enough history yet


class VaccineBooking(BaseModel):
    vaccine: str
    doses_per_vial: int
    long_life: bool                 # opened vials keep for days (leftovers aren't wasted the same day)
    clinic_days: int                # days this vaccine was given in the last 4 weeks
    avg_children_per_day: float
    avg_vials_per_day: float
    vials_needed_per_day: int       # if all of a day's children were grouped
    utilization_pct: float          # share of doses in opened vials that reached a child
    busiest_from: Optional[str]     # e.g. "09:00"
    busiest_to: Optional[str]       # e.g. "11:00"
    show_up_pct: Optional[float]    # from the daily session plans
    advice: list[str]


class ImpactReport(BaseModel):
    enough_history: bool
    history_days: int
    first_record: Optional[str]     # YYYY-MM-DD
    window_days: int
    start_wastage_pct: Optional[float]
    recent_wastage_pct: Optional[float]
    recent_doses_given: int
    recent_doses_wasted: int
    doses_saved: Optional[int]      # vs. the clinic's own starting wastage rate
    money_saved: Optional[float]    # only from recorded prices; None if none recorded
    total_doses_given: int
    total_vials_opened: int
    total_vials_discarded: int
    total_doses_wasted: int
    avg_children_per_clinic_day: Optional[float]
    avg_price_per_vial: Optional[float]   # from recorded prices, for "use my clinic's numbers"
    booking: list[VaccineBooking]


@app.get("/api/impact", response_model=ImpactReport, tags=["impact"])
def impact(tz_offset: int = Query(0, ge=-14 * 60, le=14 * 60), scope: Scope = Depends(require_clinic)):
    import math
    local = timezone(timedelta(minutes=tz_offset))
    now = now_utc()
    today = now.astimezone(local).date()
    cid = scope.clinic_id
    # Real vials of THIS clinic (leaves out expired unopened vials removed from stock)
    REAL = f"v.opened_at != v.expires_at AND v.clinic_id = {int(cid)}"

    with db() as con:
        first = con.execute(f"SELECT MIN(v.opened_at) FROM vials v WHERE {REAL}").fetchone()[0]
        totals = con.execute(f"""
            SELECT (SELECT COUNT(*) FROM doses d JOIN vials v ON v.id = d.vial_id WHERE v.clinic_id = :c),
                   (SELECT COUNT(*) FROM vials v WHERE {REAL}),
                   (SELECT COUNT(*) FROM wastage w JOIN vials v ON v.id = w.vial_id WHERE v.clinic_id = :c),
                   (SELECT COALESCE(SUM(w.doses_wasted), 0) FROM wastage w JOIN vials v ON v.id = w.vial_id
                    WHERE v.clinic_id = :c)""", {"c": cid}).fetchone()
        priced = con.execute(
            """SELECT AVG(price_per_vial), SUM(price_per_vial) / SUM(doses_total) FROM vials
               WHERE price_per_vial IS NOT NULL AND clinic_id = ?""", (cid,)
        ).fetchone()
        avg_price_vial, price_per_dose = priced[0], priced[1]

        if not first:
            return ImpactReport(enough_history=False, history_days=0, first_record=None, window_days=0,
                                start_wastage_pct=None, recent_wastage_pct=None, recent_doses_given=0,
                                recent_doses_wasted=0, doses_saved=None, money_saved=None,
                                total_doses_given=0, total_vials_opened=0, total_vials_discarded=0,
                                total_doses_wasted=0, avg_children_per_clinic_day=None,
                                avg_price_per_vial=None, booking=[])

        first_day = datetime.fromisoformat(first).astimezone(local).date()
        history_days = (today - first_day).days + 1
        enough = history_days >= MIN_HISTORY_DAYS
        window = min(IMPACT_WINDOW_DAYS, history_days // 2) if enough else 0

        start_pct = recent_pct = None
        recent_given = recent_wasted = 0
        saved = money = None
        if enough:
            s_waste, s_doses = load_period(con, period_start(local, first_day),
                                           period_start(local, first_day + timedelta(days=window)), clinic_id=cid)
            r_waste, r_doses = load_period(con, period_start(local, today - timedelta(days=window - 1)), clinic_id=cid)
            s_wasted = sum(w["doses_wasted"] for w in s_waste)
            recent_wasted = sum(w["doses_wasted"] for w in r_waste)
            recent_given = len(r_doses)
            start_pct = pct(s_wasted, len(s_doses))
            recent_pct = pct(recent_wasted, recent_given)
            if start_pct < 100:
                # Waste the clinic would have had at its starting rate, for the doses it gave recently
                expected_waste = recent_given * start_pct / (100 - start_pct)
                saved = max(0, round(expected_waste - recent_wasted))
                money = round(saved * price_per_dose, 2) if price_per_dose is not None else None

        # ---- Booking advice per vaccine, last 4 weeks ----
        since = period_start(local, today - timedelta(days=27))
        booking = []
        all_days_given: dict[str, int] = {}
        for vac in con.execute("SELECT * FROM vaccines ORDER BY name COLLATE NOCASE").fetchall():
            dose_times = [r[0] for r in con.execute(
                """SELECT d.given_at FROM doses d JOIN vials v ON v.id = d.vial_id
                   WHERE v.vaccine_id = ? AND v.clinic_id = ? AND d.given_at >= ?""",
                (vac["id"], cid, since))]
            if not dose_times:
                continue
            vial_times = [r[0] for r in con.execute(
                f"SELECT v.opened_at FROM vials v WHERE v.vaccine_id = ? AND v.clinic_id = ? AND v.opened_at >= ? AND {REAL}",
                (vac["id"], cid, since))]
            per_day: dict[str, int] = {}
            hours = [0] * 24
            for t in dose_times:
                lt = datetime.fromisoformat(t).astimezone(local)
                per_day[lt.date().isoformat()] = per_day.get(lt.date().isoformat(), 0) + 1
                hours[lt.hour] += 1
            for day_key, n in per_day.items():
                all_days_given[day_key] = all_days_given.get(day_key, 0) + n
            days = len(per_day)
            d = vac["doses_per_vial"]
            avg_children = len(dose_times) / days
            avg_vials = len(vial_times) / days if vial_times else 0
            need = max(1, math.ceil(avg_children / d))
            util = round(len(dose_times) / (len(vial_times) * d) * 100, 1) if vial_times else 0.0
            peak = max(range(23), key=lambda h: hours[h] + hours[h + 1])
            long_life = vac["open_limit_hours"] > 24

            plans = con.execute(
                """SELECT plan_date, expected_children FROM session_plans
                   WHERE vaccine_id = ? AND clinic_id = ? AND plan_date < ? AND plan_date >= ?""",
                (vac["id"], cid, today.isoformat(), (today - timedelta(days=27)).isoformat())).fetchall()
            exp_total = sum(p["expected_children"] for p in plans)
            came = sum(per_day.get(p["plan_date"], 0) for p in plans)
            show_up = round(min(100.0, came / exp_total * 100)) if exp_total else None

            name = vac["name"]
            advice = [f"At a typical {name} session you vaccinate about {round(avg_children)} "
                      f"child{'ren' if round(avg_children) != 1 else ''} and open {avg_vials:.1f} "
                      f"vial{'s' if round(avg_vials, 1) != 1 else ''} ({d} doses each)."]
            if not long_life and avg_vials > need + 0.2:
                spare = avg_vials - need
                advice.append(f"Booking all of a session's {name} children into the same time slot would need only "
                              f"{need} vial{'s' if need != 1 else ''}: about {spare:.1f} fewer each session, "
                              f"or {round(spare * d * days):,} doses over these {days} sessions.")
            advice.append(f"Most {name} doses are given between {peak:02d}:00 and {peak + 2:02d}:00. "
                          f"Book children for that time.")
            if show_up is not None:
                advice.append(f"About {show_up:g}% of the children you planned for actually came. "
                              f"Book a few extra, or keep a standby list.")
            if long_life:
                advice.append(f"Opened {name} vials can be kept for later sessions, so leftover doses aren't lost the same day.")

            booking.append(VaccineBooking(
                vaccine=name, doses_per_vial=d, long_life=long_life, clinic_days=days,
                avg_children_per_day=round(avg_children, 1), avg_vials_per_day=round(avg_vials, 1),
                vials_needed_per_day=need, utilization_pct=util,
                busiest_from=f"{peak:02d}:00", busiest_to=f"{peak + 2:02d}:00", show_up_pct=show_up, advice=advice,
            ))

    booking.sort(key=lambda b: -b.avg_children_per_day * b.clinic_days)
    return ImpactReport(
        enough_history=enough, history_days=history_days, first_record=first_day.isoformat(), window_days=window,
        start_wastage_pct=start_pct, recent_wastage_pct=recent_pct, recent_doses_given=recent_given,
        recent_doses_wasted=recent_wasted, doses_saved=saved, money_saved=money,
        total_doses_given=totals[0], total_vials_opened=totals[1], total_vials_discarded=totals[2],
        total_doses_wasted=totals[3],
        avg_children_per_clinic_day=round(sum(all_days_given.values()) / len(all_days_given), 1) if all_days_given else None,
        avg_price_per_vial=round(avg_price_vial, 2) if avg_price_vial is not None else None,
        booking=booking,
    )


# =====================================================================
#            CLINICS: list, manager overview, transfers between clinics
# =====================================================================

class ClinicOut(BaseModel):
    id: int
    name: str


@app.get("/api/clinics", response_model=list[ClinicOut], tags=["clinics"])
def list_clinics(scope: Scope = Depends(require_clinic)):
    """Every clinic's name (never the sign-up codes). Used for transfers and the manager's clinic switcher."""
    with db() as con:
        return [ClinicOut(id=r["id"], name=r["name"]) for r in con.execute("SELECT id, name FROM clinics ORDER BY id")]


class TransferIn(BaseModel):
    batch_id: int            # a batch on the SENDING clinic's shelf
    to_clinic_id: int
    vials: int = Field(ge=1, le=100_000)


class TransferOut(BaseModel):
    from_clinic: str
    to_clinic: str
    vaccine: str
    lot_number: str
    vials: int
    from_vials_left: int     # left at the sending clinic for this lot
    to_vials_now: int        # the receiving clinic now has this many of this lot


@app.post("/api/transfers", response_model=TransferOut, status_code=201, tags=["clinics"])
def transfer(req: TransferIn, scope: Scope = Depends(require_clinic)):
    """
    Move unopened vials to another clinic. Staff can send from their own clinic's stock;
    managers from any clinic. The lot, expiry date, manufacturer and price go with the vials.
    """
    with db() as con:
        row = con.execute(BATCH_SELECT + " WHERE b.id = ?", (req.batch_id,)).fetchone()
        if not row or (scope.role != "manager" and row["clinic_id"] != scope.clinic_id):
            raise HTTPException(404, f"No stock batch with id {req.batch_id} at your clinic.")
        batch = batch_out(row)
        if batch.status == "expired":
            raise HTTPException(409, f"Lot {batch.lot_number} has expired. Remove it from stock instead of sending it.")
        if req.vials > batch.vials_left:
            raise HTTPException(409, f"Only {batch.vials_left} vial{'s' if batch.vials_left != 1 else ''} of lot {batch.lot_number} left.")
        if req.to_clinic_id == row["clinic_id"]:
            raise HTTPException(422, "Pick a different clinic to send the vials to.")
        to_clinic = con.execute("SELECT id, name FROM clinics WHERE id = ?", (req.to_clinic_id,)).fetchone()
        if not to_clinic:
            raise HTTPException(404, "That clinic doesn't exist.")
        from_name = con.execute("SELECT name FROM clinics WHERE id = ?", (row["clinic_id"],)).fetchone()["name"]

        now = to_iso(now_utc())
        con.execute("UPDATE batches SET vials_left = vials_left - ? WHERE id = ?", (req.vials, batch.id))
        con.execute("""INSERT INTO stock_movements (batch_id, kind, vials, at, by_user, other_clinic_id)
                       VALUES (?, 'transferred_out', ?, ?, ?, ?)""", (batch.id, -req.vials, now, scope.user_id, to_clinic["id"]))

        # Same lot at the receiving clinic? Add to it. Otherwise it becomes a new batch on their shelf.
        dest = con.execute("SELECT * FROM batches WHERE clinic_id = ? AND vaccine_id = ? AND lower(lot_number) = lower(?)",
                           (to_clinic["id"], batch.vaccine_id, batch.lot_number)).fetchone()
        if dest:
            con.execute("UPDATE batches SET vials_received = vials_received + ?, vials_left = vials_left + ? WHERE id = ?",
                        (req.vials, req.vials, dest["id"]))
            dest_id = dest["id"]
        else:
            dest_id = con.execute(
                """INSERT INTO batches (clinic_id, vaccine_id, lot_number, manufacturer, expiry_date, vials_received,
                                        vials_left, price_per_vial, received_at, received_by)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (to_clinic["id"], batch.vaccine_id, batch.lot_number, batch.manufacturer, batch.expiry_date,
                 req.vials, req.vials, batch.price_per_vial, now, scope.user_id)).lastrowid
        con.execute("""INSERT INTO stock_movements (batch_id, kind, vials, at, by_user, other_clinic_id)
                       VALUES (?, 'transferred_in', ?, ?, ?, ?)""", (dest_id, req.vials, now, scope.user_id, row["clinic_id"]))
        to_now = con.execute("SELECT vials_left FROM batches WHERE id = ?", (dest_id,)).fetchone()[0]

    return TransferOut(from_clinic=from_name, to_clinic=to_clinic["name"], vaccine=batch.vaccine_name,
                       lot_number=batch.lot_number, vials=req.vials, from_vials_left=batch.vials_left - req.vials,
                       to_vials_now=to_now)


class ClinicSummary(BaseModel):
    id: int
    name: str
    staff: int
    open_vials: int
    expiring_soon: int
    expired_waiting: int
    doses_given_week: int
    doses_wasted_week: int
    wastage_pct_week: float
    wastage_pct_prev_week: float
    cost_wasted_week: Optional[float]
    stock_vials: int
    low_stock: list[str]          # vaccine names
    alerts: int                   # stock warnings (expired, at risk, low, expiring)


class TransferSuggestion(BaseModel):
    batch_id: int
    from_clinic_id: int
    from_clinic: str
    to_clinic_id: int
    to_clinic: str
    vaccine: str
    lot_number: str
    expiry_date: str
    vials: int
    reason: str                   # plain sentence


class TransferRecord(BaseModel):
    at: str
    from_clinic: str
    to_clinic: str
    vaccine: str
    lot_number: str
    vials: int
    by: str


class ClinicsOverview(BaseModel):
    clinics: list[ClinicSummary]
    suggestions: list[TransferSuggestion]
    recent_transfers: list[TransferRecord]


@app.get("/api/clinics/overview", response_model=ClinicsOverview, tags=["clinics"])
def clinics_overview(tz_offset: int = Query(0, ge=-14 * 60, le=14 * 60), scope: Scope = Depends(require_manager)):
    """Managers: every clinic side by side, and where stock should move before it expires."""
    import math
    with db() as con:
        clinics = con.execute("SELECT id, name FROM clinics ORDER BY id").fetchall()
        staff = {r[0]: r[1] for r in con.execute("SELECT clinic_id, COUNT(*) FROM users WHERE role = 'staff' GROUP BY clinic_id")}
        paces = {c["id"]: clinic_paces(con, c["id"]) for c in clinics}

    summaries, stocks = [], {}
    for c in clinics:
        d = build_dashboard(c["id"], tz_offset)
        st = build_stock(c["id"])
        stocks[c["id"]] = st
        summaries.append(ClinicSummary(
            id=c["id"], name=c["name"], staff=staff.get(c["id"], 0), open_vials=d.open_vials,
            expiring_soon=d.expiring_soon, expired_waiting=d.expired_waiting, doses_given_week=d.doses_given_week,
            doses_wasted_week=d.doses_wasted_week, wastage_pct_week=d.wastage_pct_week,
            wastage_pct_prev_week=d.wastage_pct_prev_week, cost_wasted_week=d.cost_wasted_week,
            stock_vials=sum(v.vials_in_stock for v in st.vaccines),
            low_stock=[v.vaccine for v in st.vaccines if v.low_stock], alerts=len(st.alerts),
        ))

    # Suggested transfers: vials one clinic won't use before they expire -> a clinic that would use them
    names = {c["id"]: c["name"] for c in clinics}
    suggestions = []
    for giver in clinics:
        for vac in stocks[giver["id"]].vaccines:
            for b in vac.batches:
                if b.status == "expired" or b.vials_at_risk <= 0:
                    continue
                best = None
                for taker in clinics:
                    if taker["id"] == giver["id"]:
                        continue
                    t_vac = next((v for v in stocks[taker["id"]].vaccines if v.vaccine_id == vac.vaccine_id), None)
                    t_stock = t_vac.vials_in_stock if t_vac else 0
                    t_pace = paces[taker["id"]].get(vac.vaccine_id)
                    t_use = t_pace.vials_until(b.days_to_expiry) if t_pace and t_pace.known() else 0
                    # How many more vials the taker would actually use before this lot expires
                    need = max(math.floor(t_use) - t_stock,
                               (LOW_STOCK_VIALS - t_stock) if t_vac and t_vac.low_stock else 0)
                    if need > 0 and (best is None or need > best[1]):
                        best = (taker, need, t_vac is not None and t_vac.low_stock)
                if best:
                    taker, need, low = best
                    n = min(b.vials_at_risk, need)
                    why = (f"{names[giver['id']]} won't use {b.vials_at_risk} of these vials before they expire on "
                           f"{b.expiry_date}" + (f", and {taker['name']} is low on {vac.vaccine}." if low
                                                  else f"; {taker['name']} uses enough {vac.vaccine} to finish them in time."))
                    suggestions.append(TransferSuggestion(
                        batch_id=b.id, from_clinic_id=giver["id"], from_clinic=names[giver["id"]],
                        to_clinic_id=taker["id"], to_clinic=taker["name"], vaccine=vac.vaccine, lot_number=b.lot_number,
                        expiry_date=b.expiry_date, vials=n, reason=why))

    with db() as con:
        recent = [TransferRecord(at=r["at"], from_clinic=r["from_name"], to_clinic=r["to_name"], vaccine=r["vaccine"],
                                 lot_number=r["lot_number"], vials=-r["vials"], by=r["by_name"])
                  for r in con.execute("""
                      SELECT m.at, m.vials, b.lot_number, vac.name AS vaccine, cf.name AS from_name,
                             ct.name AS to_name, u.name AS by_name
                      FROM stock_movements m
                      JOIN batches b ON b.id = m.batch_id JOIN vaccines vac ON vac.id = b.vaccine_id
                      JOIN clinics cf ON cf.id = b.clinic_id JOIN clinics ct ON ct.id = m.other_clinic_id
                      JOIN users u ON u.id = m.by_user
                      WHERE m.kind = 'transferred_out' ORDER BY m.at DESC LIMIT 10""")]
    return ClinicsOverview(clinics=summaries, suggestions=suggestions, recent_transfers=recent)


# =====================================================================
#          SIMULATION: POST /api/simulate  (runs optimizer.py)
# =====================================================================
# optimizer.py is the AI/ML teammate's file. It must have:
#     run_simulation(payload: dict) -> dict     (the agreed JSON contract)
# This backend checks what it returns and smooths over small mismatches,
# so a newer optimizer.py can simply replace the old one.
# If optimizer.py is missing, the endpoint returns clearly-labelled placeholder numbers.
try:
    import optimizer  # noqa: E402
    print("Simulation: using optimizer.py")
except ImportError:
    optimizer = None
    print("Simulation: optimizer.py not found, using placeholder numbers")

# The dashboard's region names -> the names optimizer.py knows.
# Names it already knows pass straight through. Others fall back to its default profile.
REGION_TO_OPTIMIZER = {
    "urban_clinic": "urban_primary_clinic",
}
ALLOWED_VIAL_STATUS = {"active", "expiring_soon_fill_queue"}

# ---------- What the frontend SENDS (from readForm() in script.js) ----------
class SimulationInput(BaseModel):
    # The dashboard's three names, plus the optimizer's own names so either works
    region_profile: Literal["sub_saharan_rural_clinic", "south_asia_rural_clinic", "urban_clinic",
                            "urban_primary_clinic", "mobile_outreach_unit"] = "sub_saharan_rural_clinic"
    vaccine_type: Literal["BCG", "Measles"] = "BCG"
    doses_per_vial: int = Field(20, ge=1)          # 20 for BCG, 10 for Measles
    num_clinics: int = Field(100, ge=1)
    daily_expected_patients: int = Field(35, ge=1)
    expiry_hours: float = Field(6, gt=0)
    cost_per_vial_usd: float = Field(4.5, ge=0)


# ---------- What the frontend READS ----------
class SummaryMetrics(BaseModel):
    baseline_wastage_pct: float            # 0-100, NOT 0-1
    optimized_wastage_pct: float           # 0-100
    doses_saved: int
    vials_spared: int
    procurement_savings_usd: float
    estimated_waste_kg_avoided: float
    additional_children_immunized: int


class OpenVial(BaseModel):
    vial_id: str
    doses_remaining: int
    doses_total: int
    hours_left: float
    status: Literal["active", "expiring_soon_fill_queue"]


class Cohort(BaseModel):
    cohort_id: str
    window_label: str
    booked_patients: int
    predicted_arrivals: int
    vials_needed: int
    expected_utilization_pct: float


class SimulationResult(BaseModel):
    input: SimulationInput
    summary_metrics: SummaryMetrics
    open_vials: list[OpenVial]
    cohorts: list[Cohort]


def placeholder_simulation(inp: SimulationInput) -> dict:
    """Used only when optimizer.py is missing, so the page still works."""
    d = inp.doses_per_vial
    return {
        "input": inp.model_dump(),
        "summary_metrics": {
            "baseline_wastage_pct": 12.5, "optimized_wastage_pct": 4.6, "doses_saved": 7400,
            "vials_spared": 370, "procurement_savings_usd": round(370 * inp.cost_per_vial_usd, 2),
            "estimated_waste_kg_avoided": 12.4, "additional_children_immunized": 0,
        },
        "open_vials": [],
        "cohorts": [
            {"cohort_id": "COH-A", "window_label": "08:00 - 12:00", "booked_patients": d,
             "predicted_arrivals": round(d * 0.92), "vials_needed": 1, "expected_utilization_pct": 92.0},
        ],
    }


def tidy_optimizer_result(raw: dict, inp: SimulationInput) -> dict:
    """Make the optimizer's answer fit the contract exactly."""
    result = dict(raw)
    # Echo back what the dashboard sent (the contract's "input" block)
    result["input"] = inp.model_dump()
    # Vial statuses outside the contract (e.g. "active_cohort_filling") count as "active"
    result["open_vials"] = [
        {**v, "status": v.get("status") if v.get("status") in ALLOWED_VIAL_STATUS else "active"}
        for v in raw.get("open_vials", [])
    ]
    return result


@app.post("/api/simulate", response_model=SimulationResult, tags=["simulation"])
def simulate(inp: SimulationInput, user: Optional[int] = Depends(optional_user)) -> SimulationResult:
    if optimizer is None:
        return SimulationResult(**placeholder_simulation(inp))

    payload = inp.model_dump()
    payload["region_profile"] = REGION_TO_OPTIMIZER.get(inp.region_profile, inp.region_profile)
    try:
        raw = optimizer.run_simulation(payload)
    except Exception as error:
        raise HTTPException(500, f"The optimizer failed: {error}")

    try:
        return SimulationResult(**tidy_optimizer_result(raw, inp))
    except Exception as error:
        # The optimizer returned something outside the agreed JSON contract
        first_problem = str(error).splitlines()[:3]
        raise HTTPException(502, "The optimizer's answer doesn't match the JSON contract: " + " ".join(first_problem))


# =====================================================================
#                     DEMO DATA:  python main.py demo
# =====================================================================

DEMO_TZ = timezone(timedelta(hours=1))    # clinic time zone for the demo (Lagos, UTC+1)
DEMO_DAYS = 30
# Prices the pretend staff "typed in" for the sample history, per vial.
# Real use: staff record what they actually paid. Set to {} to leave prices out of the demo.
DEMO_PRICES = {"BCG": 4.50, "Measles-Rubella": 6.00, "Yellow Fever": 8.00}


def seed_demo():
    """Clear all vials, stock, doses, wastage and plans, then fill realistic history for two clinics."""
    import random
    rnd = random.Random(2026)              # same "random" history every time
    now = now_utc()

    with db() as con:
        for table in ("wastage", "doses", "vials", "stock_movements", "batches", "session_plans", "vaccine_days"):
            con.execute(f"DELETE FROM {table}")

        clinics = {r["code"]: r for r in con.execute("SELECT * FROM clinics")}
        rural = clinics.get("WL-HOSP-A") or con.execute("SELECT * FROM clinics ORDER BY id LIMIT 1").fetchone()   # Hospital A
        urban = clinics.get("WL-HOSP-B") or con.execute("SELECT * FROM clinics ORDER BY id DESC LIMIT 1").fetchone()  # Hospital B
        vaccines = {r["name"]: r for r in con.execute("SELECT * FROM vaccines")}

        # Extra staff so the logs show different names
        for email, staff_id, name, clinic in [
                ("chiamaka.okafor@clinic.org", "STF-101", "Chiamaka Okafor", rural),
                ("ibrahim.musa@clinic.org", "STF-102", "Ibrahim Musa", rural),
                ("kemi.adeyemi@clinic.org", "STF-201", "Kemi Adeyemi", urban),
                ("tunde.bakare@clinic.org", "STF-202", "Tunde Bakare", urban)]:
            if not con.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
                uid = con.execute(
                    "INSERT INTO users (email, staff_id, name, password_hash, clinic_id) VALUES (?, ?, ?, ?, ?)",
                    (email, staff_id, name, hash_password("demo1234"), clinic["id"])).lastrowid
                if not con.execute("SELECT 1 FROM staff_roster WHERE upper(staff_id) = ?", (staff_id,)).fetchone():
                    con.execute("""INSERT INTO staff_roster (clinic_id, staff_id, name, role, created_by, created_at, user_id)
                                   VALUES (?, ?, ?, 'staff', ?, ?, ?)""", (clinic["id"], staff_id, name, uid, to_iso(now), uid))

        def seed_clinic(clinic, plan_for_day, waste_start, waste_improve, open_now, shelf, schedule):
            staff = [r["id"] for r in con.execute(
                "SELECT id FROM users WHERE clinic_id = ? AND role = 'staff'", (clinic["id"],))]
            # Vaccination days: each vaccine is only given on its own days
            con.execute("DELETE FROM vaccine_days WHERE clinic_id = ?", (clinic["id"],))
            for name, days in schedule.items():
                con.execute("INSERT INTO vaccine_days (clinic_id, vaccine_id, days, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)",
                            (clinic["id"], vaccines[name]["id"], ",".join(map(str, days)), staff[0], to_iso(now)))

            def add_vial(vac, opened, given, discard_reason=None, notes=None):
                expires = opened + timedelta(hours=vac["open_limit_hours"])
                lot = f"{vac['name'][:3].upper()}-{rnd.randint(1000, 9999)}"
                vial_id = con.execute(
                    """INSERT INTO vials (vaccine_id, lot_number, doses_total, opened_at, expires_at, opened_by, clinic,
                                          status, price_per_vial, clinic_id)
                       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)""",
                    (vac["id"], lot, vac["doses_per_vial"], to_iso(opened), to_iso(expires), rnd.choice(staff),
                     clinic["name"], DEMO_PRICES.get(vac["name"]), clinic["id"])).lastrowid
                usable_until = min(expires, now)
                span = max(60, (usable_until - opened).total_seconds())
                times = sorted(opened + timedelta(seconds=rnd.uniform(0, span * 0.9)) for _ in range(given))
                con.executemany("INSERT INTO doses (vial_id, given_at, given_by) VALUES (?, ?, ?)",
                                [(vial_id, to_iso(t), rnd.choice(staff)) for t in times])
                left = vac["doses_per_vial"] - given
                if left == 0:
                    con.execute("UPDATE vials SET status = 'finished' WHERE id = ?", (vial_id,))
                elif discard_reason:
                    when = min(expires + timedelta(minutes=rnd.randint(5, 40)), now)
                    con.execute("""INSERT INTO wastage (vial_id, doses_wasted, reason, notes, recorded_at, recorded_by)
                                   VALUES (?, ?, ?, ?, ?, ?)""",
                                (vial_id, left, discard_reason, notes, to_iso(when), rnd.choice(staff)))
                    con.execute("UPDATE vials SET status = 'discarded' WHERE id = ?", (vial_id,))

            # ---- History: past 30 days, weekdays only; wastage falls as the clinic uses WasteLess ----
            today = now.astimezone(DEMO_TZ).date()
            for back in range(DEMO_DAYS, 0, -1):
                day = today - timedelta(days=back)
                if day.weekday() >= 5:          # closed Saturday and Sunday
                    continue
                progress = 1 - back / DEMO_DAYS
                for name, count in plan_for_day():
                    vac = vaccines.get(name)
                    if not vac or count == 0 or day.weekday() not in schedule.get(name, range(5)):
                        continue
                    given_that_day = 0
                    for _ in range(count):
                        start = datetime.combine(day, datetime.min.time(), tzinfo=DEMO_TZ) + timedelta(hours=rnd.uniform(8, 13))
                        use_share = min(1.0, rnd.uniform(waste_start, waste_start + 0.35) + waste_improve * progress)
                        given = round(vac["doses_per_vial"] * use_share)
                        reason = rnd.choices(["time_limit_exceeded", "unused_doses", "temperature_excursion",
                                              "contamination", "damaged_vial", "handling_error"],
                                             weights=[52, 33, 6, 4, 3, 2])[0]
                        notes = {"temperature_excursion": "Fridge read 10°C at morning check",
                                 "contamination": "Needle touched an unsterile surface",
                                 "damaged_vial": "Vial cracked during handling",
                                 "handling_error": "Could only draw 18 doses"}.get(reason)
                        add_vial(vac, start, given, reason, notes)
                        given_that_day += given
                    # The plan staff made that morning: more children expected than came (real no-shows)
                    con.execute("""INSERT INTO session_plans (clinic_id, plan_date, vaccine_id, expected_children,
                                                              created_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)""",
                                (clinic["id"], day.isoformat(), vac["id"], round(given_that_day / rnd.uniform(0.78, 0.92)),
                                 staff[0], to_iso(datetime.combine(day, datetime.min.time(), tzinfo=DEMO_TZ) + timedelta(hours=7))))

            # ---- Right now ----
            for name, hours_ago, given in open_now:
                add_vial(vaccines[name], now - timedelta(hours=hours_ago), given)

            # ---- Stock on the shelf ----
            for name, lot, maker, days_to_expiry, vials in shelf:
                vac = vaccines[name]
                batch_id = con.execute(
                    """INSERT INTO batches (clinic_id, vaccine_id, lot_number, manufacturer, expiry_date, vials_received,
                                            vials_left, price_per_vial, received_at, received_by)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (clinic["id"], vac["id"], lot, maker, (now.date() + timedelta(days=days_to_expiry)).isoformat(),
                     vials + 10, vials, DEMO_PRICES.get(name), to_iso(now - timedelta(days=20)), staff[0])).lastrowid
                con.execute("""INSERT INTO stock_movements (batch_id, kind, vials, at, by_user)
                               VALUES (?, 'received', ?, ?, ?)""", (batch_id, vials + 10, to_iso(now - timedelta(days=20)), staff[0]))

        SII, SANOFI = "Serum Institute of India", "Sanofi Pasteur"
        # Practice Hospital A: busier, started with high wastage
        seed_clinic(
            rural,
            plan_for_day=lambda: [("BCG", rnd.randint(1, 2)), ("Measles-Rubella", rnd.randint(1, 3)),
                                  ("Yellow Fever", rnd.choice([0, 1, 1]))],
            waste_start=0.45, waste_improve=0.25,
            open_now=[("BCG", 5.25, 13),            # ~45 min left: red
                      ("Measles-Rubella", 4.4, 6),  # ~1 h 35 left: orange
                      ("Yellow Fever", 0.5, 3),     # ~5 h 30 left
                      ("BCG", 6.8, 15),             # expired: waiting to be discarded
                      ("Measles-Rubella", 3, 10)],  # used up earlier today
            shelf=[("BCG", "BCG-24117", SII, 140, 14),
                   ("BCG", "BCG-23988", SII, 18, 3),          # expires soon: use first
                   ("Measles-Rubella", "MR-55120", SII, 95, 3),  # low stock
                   ("Yellow Fever", "YF-80211", SANOFI, 16, 12),  # some won't be used in time
                   ("Yellow Fever", "YF-79004", SANOFI, -5, 2)],  # expired: remove
            schedule={"BCG": [1, 3], "Measles-Rubella": [1, 3], "Yellow Fever": [3]})   # Tue & Thu; YF Thursdays
        # Practice Hospital B: better organised, lower wastage; low on Yellow Fever, too much Measles-Rubella
        seed_clinic(
            urban,
            plan_for_day=lambda: [("BCG", rnd.randint(1, 2)), ("Measles-Rubella", rnd.choice([0, 1])),
                                  ("Yellow Fever", rnd.choice([1, 1, 2]))],
            waste_start=0.62, waste_improve=0.18,
            open_now=[("BCG", 2.0, 9), ("Yellow Fever", 4.6, 7)],
            shelf=[("BCG", "BCG-24117", SII, 140, 11),
                   ("Measles-Rubella", "MR-55204", SII, 10, 12),  # won't be used in time
                   ("Yellow Fever", "YF-80211", SANOFI, 16, 1)],  # low stock
            schedule={"BCG": [0, 2], "Measles-Rubella": [2], "Yellow Fever": [0, 2]})   # Mon & Wed

        counts = {t: con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("vials", "doses", "wastage")}
    print(f"Demo data ready for 2 practice hospitals: {counts['vials']} vials, {counts['doses']} doses, {counts['wastage']} discards.")
    print(f"  {rural['name']}: log in as demo@wasteless.org / demo1234")
    print(f"  {urban['name']}: log in as kemi.adeyemi@clinic.org / demo1234")
    print("  District manager (sees both + suggested transfers): manager@wasteless.org / demo1234")


# ---------------- Demo server helpers (only when WASTELESS_DEMO=1) ----------------
DEMO_SERVER = os.environ.get("WASTELESS_DEMO") == "1"


@app.get("/api/demo", tags=["demo"])
def demo_status():
    return {"clear_allowed": DEMO_SERVER}


def clear_clinic_records(con, clinic_id: int) -> dict:
    """Delete one hospital's vials, doses, discards, stock and plans. Accounts, vaccines and vaccination days stay."""
    vials = "SELECT id FROM vials WHERE clinic_id = ?"
    batches = "SELECT id FROM batches WHERE clinic_id = ?"
    counts = {
        "discards": con.execute(f"DELETE FROM wastage WHERE vial_id IN ({vials})", (clinic_id,)).rowcount,
        "doses": con.execute(f"DELETE FROM doses WHERE vial_id IN ({vials})", (clinic_id,)).rowcount,
    }
    con.execute(f"DELETE FROM stock_movements WHERE batch_id IN ({batches})", (clinic_id,))
    counts["vials"] = con.execute("DELETE FROM vials WHERE clinic_id = ?", (clinic_id,)).rowcount
    counts["batches"] = con.execute("DELETE FROM batches WHERE clinic_id = ?", (clinic_id,)).rowcount
    con.execute("DELETE FROM session_plans WHERE clinic_id = ?", (clinic_id,))
    return counts


@app.post("/api/demo/clear", tags=["demo"])
def demo_clear(scope: Scope = Depends(require_manager)):
    """Managers on a practice server: wipe the records of the hospital they're looking at, to start fresh."""
    if not DEMO_SERVER:
        raise HTTPException(403, "Clearing records is switched off on this server.")
    with db() as con:
        counts = clear_clinic_records(con, scope.clinic_id)
    return {"message": f"{scope.clinic_name} is now empty: removed {counts['vials']} vials, {counts['doses']} doses, "
                       f"{counts['discards']} discards and {counts['batches']} stock batches."}


# Note: the server never fills in sample records by itself any more. Hospitals start empty and
# staff record everything. (For local testing only: `python main.py demo` still loads sample history.)


def add_manager(name: str, email: str, password: str) -> None:
    """Create a manager account from the terminal (how the very first manager gets in)."""
    email = email.strip().lower()
    if len(password) < 8:
        sys.exit("The password must be at least 8 characters.")
    with db() as con:
        if con.execute("SELECT 1 FROM users WHERE lower(email) = ?", (email,)).fetchone():
            sys.exit(f"{email} already has an account.")
        clinic = con.execute("SELECT id FROM clinics ORDER BY id LIMIT 1").fetchone()["id"]
        staff_id = "MGR-" + secrets.token_hex(2).upper()
        uid = con.execute(
            "INSERT INTO users (email, staff_id, name, password_hash, clinic_id, role) VALUES (?, ?, ?, ?, ?, 'manager')",
            (email, staff_id, " ".join(name.split()), hash_password(password), clinic)).lastrowid
        con.execute("""INSERT INTO staff_roster (clinic_id, staff_id, name, role, created_by, created_at, user_id)
                       VALUES (?, ?, ?, 'manager', ?, ?, ?)""", (clinic, staff_id, name, uid, to_iso(now_utc()), uid))
    print(f"Manager account ready: {email} (staff ID {staff_id}). They can now pre-register staff on the Clinics page.")


if __name__ == "__main__":
    import sys
    if sys.argv[1:] == ["demo"]:
        seed_demo()
    elif len(sys.argv) == 5 and sys.argv[1] == "add-manager":
        add_manager(sys.argv[2], sys.argv[3], sys.argv[4])
    else:
        print("To start the server:  python -m uvicorn main:app --reload --port 8000")
        print("To load demo data:    python main.py demo")
        print('To add a manager:     python main.py add-manager "Full Name" email@example.org password')
