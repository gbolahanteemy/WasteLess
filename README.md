# WasteLess

**Smart vaccine vial tracking that helps clinics stop throwing away vaccine.**
Built for **SDG 12: Responsible Consumption and Production**, in healthcare.

Multi-dose vaccine vials (BCG has 20 doses, measles 10) must be thrown away a few hours after
opening. At a typical walk-in clinic, a nurse opens a vial for one child, too few others arrive in
time, and the remaining doses are wasted. WasteLess tracks every open vial with a live countdown,
warns staff before time runs out, helps them plan how many vials to open, and records exactly what
was wasted and why, for one clinic or a whole district.

Prototype Link:https://wasteless-frontend.vercel.app

---

## What it does

| Area | What it does |
|---|---|
| **Vial tracking** | Register a vial when it's opened (vaccine, lot, time, price). Live countdown using each vaccine's time limit after opening: 6 hours for powder vaccines, up to 28 days for liquid ones, or what the manufacturer says. |
| **Alerts** | A red banner for vials about to expire, low stock, batches expiring soon, and stock that won't be used in time at the clinic's real pace. |
| **Dose tracking** | Record doses one at a time or several at once. |
| **Wastage records** | Discard a vial with a reason checked against WHO/UNICEF guidance: time limit passed, session ended, suspected contamination, cold chain failure, frozen, broken vial, expired, and more. |
| **Daily session planner** | Staff enter how many children they expect today; the app says how many vials to open, what would be left over, which batch to use first, and how many children usually turn up. |
| **Stock** | Record deliveries by batch (lot, manufacturer, expiry, price). Vials are opened from the soonest-expiring batch first. Expired stock is removed and counted as wastage. |
| **Real impact** | From the clinic's own records only: wastage in its first weeks vs now, doses saved, children who could be vaccinated, money saved (from recorded prices, never guessed). Shown as plain sentences instead of charts. |
| **Many clinics** | Every record belongs to a clinic, and staff only see their own. District managers compare clinics side by side, switch between them, and move stock between clinics, with suggested transfers. |
| **Impact estimate** | An optimizer estimates what WasteLess could save across 1 to 10,000+ clinics. |
| **Secure access** | Accounts by invitation only: a manager pre-registers staff and gives them a one-time activation code. Hashed passwords, signed login tokens, instant access removal, lockout after 5 wrong passwords. |

Pages: **Home**, **Open Vials** (planner + vials), **Stock**, **Wastage**, **Impact**, and
**Clinics** (managers only).

---

## Tech stack

| Part | Built with |
|---|---|
| Frontend | HTML, CSS and plain JavaScript (no framework, no build step) |
| Backend | Python, **FastAPI**, **Uvicorn** |
| Database | **SQLite** (one file, `wasteless.db`, nothing to install) |
| Impact estimate | `optimizer.py` (Python) |
| Security | PBKDF2-SHA256 password hashing, HMAC-signed tokens |

---

## Project structure

```
WasteLess/
├── frontend/
│   ├── config.js                           where the backend runs (the one line to change online)
│   ├── login.html, login.css, login.js     log in / activate your account
│   ├── index.html, style.css, script.js    the dashboard (all pages)
│   ├── mock-data.js                        old sample-data mode (not used with the backend)
│   └── logo-icon.png, favicon.png
└── backend/
    ├── main.py                             the API: database, access, vials, stock, planner, reports, clinics
    ├── optimizer.py                        the impact simulation
    ├── requirements.txt
    ├── Procfile                            how hosting services start the server
    └── .python-version                     Python version for hosting services
```

---

## Running it on your computer

Requires **Python 3.10+** and a web browser.

**1. Start the backend**
```bash
cd backend
python -m pip install -r requirements.txt
python main.py demo                                   # optional: realistic demo data for two clinics
python -m uvicorn main:app --reload --port 8000
```
Leave this terminal open. API docs: <http://localhost:8000/docs>

**2. Open the frontend**

Open `frontend/login.html` in your browser (double-click it, or use VS Code's Live Server).

### Demo accounts (after `python main.py demo`)

| Who | Email | Password |
|---|---|---|
| Nurse, Rural Clinic | `demo@wasteless.org` | `demo1234` |
| Nurse, Urban Health Centre | `kemi.adeyemi@clinic.org` | `demo1234` |
| District manager | `manager@wasteless.org` | `demo1234` |

`python main.py demo` **deletes** all vials, stock, doses and wastage first. Run it just before a
demo (the "open right now" vials are timed from that moment), never on real data.

### Who can sign in

1. Create the first manager from the terminal:
   ```bash
   cd backend
   python main.py add-manager "Full Name" manager@example.org a-strong-password
   ```
2. The manager pre-registers each staff member on the **Clinics** page and gets a one-time
   **staff ID + activation code** (valid 7 days).
3. The staff member clicks **"Activate your account"** on the login page and sets their own password.

---

## Deploying online

The frontend is static files (e.g. **Vercel**); the backend is one Python app (e.g. **Railway**).

**Backend (Railway):** root directory `backend`; it starts with the `Procfile`. Add a **volume** mounted at
`/data` and set these variables:

| Variable | Value |
|---|---|
| `WASTELESS_SECRET` | a long random value (signs login tokens) |
| `WASTELESS_DB` | `/data/wasteless.db` (keeps the database on the volume) |
| `WASTELESS_FRONTEND_URL` | your frontend's address, e.g. `https://wasteless.vercel.app` |
| `WASTELESS_DEMO` | `1` only for a demo server (fills demo data; managers get "Reset demo data") |

**Frontend (Vercel):** root directory `frontend`, framework "Other", no build command. Put the backend's
address in **`frontend/config.js`**:
```js
const BACKEND_URL = "https://your-backend.up.railway.app";
```

For real use: leave `WASTELESS_DEMO` unset and create the first manager with
`python main.py add-manager ...` on the server.

---

## API overview

All endpoints except login, activation and simulate need `Authorization: Bearer <token>`.
Managers can add `X-Clinic-Id: <id>` to look at another clinic. Full, interactive docs: `/docs`.

| Endpoint | Purpose |
|---|---|
| `POST /api/login` | Email or staff ID + password → token |
| `POST /api/activate` | First sign-in with staff ID + activation code |
| `GET/POST /api/roster`, `POST /api/roster/{id}/new-code`, `/remove`, `/restore` | Managers: staff access |
| `GET/POST /api/vaccines` | Vaccine list (any name can be added) |
| `POST /api/vials`, `GET /api/vials` | Open a vial; list vials with countdown |
| `POST /api/vials/{id}/doses` | Record dose(s) given |
| `POST /api/vials/{id}/discard` | Discard with a reason |
| `POST /api/batches`, `GET /api/stock`, `POST /api/batches/{id}/discard-expired` | Stock |
| `GET/POST /api/plan`, `DELETE /api/plan/{id}` | Daily session planner |
| `GET /api/dashboard` | Home page numbers |
| `GET /api/wastage?days=7` | Wastage report |
| `GET /api/impact` | Real impact + booking advice from the clinic's records |
| `GET /api/clinics`, `GET /api/clinics/overview`, `POST /api/transfers` | Clinics and transfers |
| `POST /api/simulate` | Impact estimate (runs `optimizer.py`) |

### `POST /api/simulate`: the team's JSON contract

Request:
```json
{
  "region_profile": "sub_saharan_rural_clinic",
  "vaccine_type": "BCG",
  "doses_per_vial": 20,
  "num_clinics": 100,
  "daily_expected_patients": 35,
  "expiry_hours": 6,
  "cost_per_vial_usd": 4.5
}
```
Response: `input` (echoed), `summary_metrics` (`baseline_wastage_pct`, `optimized_wastage_pct`,
`doses_saved`, `vials_spared`, `procurement_savings_usd`, `estimated_waste_kg_avoided`,
`additional_children_immunized`), `open_vials` and `cohorts`. Percentages are 0–100.

`optimizer.py` provides `run_simulation(payload: dict) -> dict`. It can be replaced with a newer
version at any time; the backend checks its answer against the contract, and returns
clearly-labelled placeholder numbers if the file is missing.

---

## Notes

- The database upgrades itself: a `wasteless.db` from an older version keeps all its records.
- `wasteless.db` is not committed to Git, because it holds clinic data and accounts.
- Vaccine time limits and doses per vial are starting points from the WHO multi-dose vial policy;
  staff should always follow the vial label and their national policy.

## Team

Built by a team of three roles:
- **AI/ML:** the optimizer and impact simulation (`optimizer.py`)
- **Backend:** the API, database, security and data logic (`backend/main.py`)
- **Frontend:** the dashboard design and pages (`frontend/`)
