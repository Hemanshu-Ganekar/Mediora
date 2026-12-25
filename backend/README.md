# Mediora FastAPI backend

The FastAPI service provides authenticated clinical data APIs backed by MongoDB.
It does not seed demo patients, staff, or appointments. A new database starts
with empty clinical collections; an administrator provisions accounts and
records through the application.

## Configuration

Create `backend/.env` from `backend/.env.example` and set:

- `MONGODB_URI`: MongoDB connection string for your deployment.
- `MONGODB_DATABASE`: database name.
- `JWT_SECRET_KEY`: a private random secret of at least 32 characters.
- `BOOTSTRAP_ADMIN_USERNAME` and `BOOTSTRAP_ADMIN_PASSWORD`: initial
  Super Admin credentials. Set these before the first launch.
- `GEMINI_API_KEY`: optional; enables document parsing, medical-text translation,
  and the assistant. Those endpoints return an explicit unavailable response
  when it is not configured; they do not return demo answers.
- `MEDIORA_COOKIE_SECURE=true` in HTTPS deployments.
- `MEDIORA_ALLOWED_ORIGINS` if the frontend is served from a different origin.

Keep `.env` private and never commit real credentials. Rotate any credentials
that have been shared or exposed.

## Run locally

Prerequisites: Python 3.10+ and Node.js.

From the repository root, create and activate a virtual environment, then
install backend dependencies:

```powershell
py -m venv backend\.venv
backend\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
```

Start FastAPI:

```powershell
uvicorn app.main:app --app-dir backend --reload
```

In another terminal, start the Vite frontend:

```powershell
npm --prefix frontend run dev
```

The FastAPI API is available at `http://localhost:8000`; interactive API docs
are at `http://localhost:8000/docs`. Vite proxies all `/api` endpoints to
FastAPI. Files are stored in MongoDB GridFS; clinical records and file metadata
are scoped to the signed-in user and hospital. For production, serve the built
frontend as static assets and route `/api` through the same-origin HTTPS reverse
proxy to FastAPI so HttpOnly cookies work correctly.

## Authentication and data

Authentication uses username/password credentials and a signed HttpOnly cookie.
The cookie is scoped to `/api`; use HTTPS and enable `MEDIORA_COOKIE_SECURE` in
production.

### Roles and tenant boundaries

- **Super Admin**: the bootstrap account. Registers and activates/deactivates
  hospitals, creates hospital administrators, and sees platform-level counts;
  it cannot read clinical records.
- **Hospital Admin**: manages users and settings for its own hospital. It cannot
  create platform or other-hospital administrators.
- **Doctor / Staff**: hospital-scoped clinical and operational access.
- **Researcher**: sees only the hospital's aggregate count of patients who opted
  in to anonymous research. Counts below five are suppressed; patient records,
  files, appointments, and admin APIs are unavailable.
- **Patient**: can self-register for an active hospital, receives a generated
  patient record, and can access only that linked record and their own
  appointments and requests. Patient profile updates cannot overwrite clinical
  history, prescriptions, or hospital access grants. Patients can update their
  name, age, sex, phone, and emergency contact. Patients grant and revoke clinic
  access through dedicated endpoints; each grant records the consenting account
  and timestamp and expires after 30 days.

The API enforces the role and hospital scope independently of frontend routes.
Hospital IDs and patient IDs from request bodies are not trusted as ownership
proof. Usernames and patient-account links have unique MongoDB indexes.
Doctors can look up an existing patient account by username. A patient from
another hospital is returned only while that patient has an active, unexpired
grant for the requesting hospital; lookup never creates a duplicate account or
patient record.

`BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` provision the platform
Super Admin. On startup, legacy `admin` accounts are migrated to
`hospital_admin`; the configured bootstrap account is promoted to `super_admin`.
The configured bootstrap hospital is added to the hospital registry if missing.
Patients can register from the sign-in page; staff accounts are provisioned by
their hospital administrator, and hospital administrators are provisioned by
the Super Admin.

MongoDB stores application records in the configured database. The API scopes
records to the authenticated user, patient, or hospital. Do not expose the
database to public networks or use real health data until deployment security,
backups, access controls, and regulatory requirements have been reviewed.
