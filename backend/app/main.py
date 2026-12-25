from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal

import jwt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from google import genai
from gridfs import GridFSBucket
from gridfs.errors import NoFile
from pydantic import BaseModel, ConfigDict, Field
from pymongo import MongoClient
from pymongo.collection import Collection
from pymongo.errors import DuplicateKeyError, PyMongoError
from starlette.concurrency import run_in_threadpool

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")

MONGODB_URI = os.getenv("MONGODB_URI", "").strip()
DATABASE_NAME = os.getenv("MONGODB_DATABASE", "mediora")
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
BOOTSTRAP_ADMIN_USERNAME = os.getenv("BOOTSTRAP_ADMIN_USERNAME", "").strip().lower()
BOOTSTRAP_ADMIN_PASSWORD = os.getenv("BOOTSTRAP_ADMIN_PASSWORD", "")
TOKEN_COOKIE = "mediora_session"
TOKEN_LIFETIME = timedelta(hours=8)
PASSWORD_ITERATIONS = 310_000
ROLES = {
    "super_admin",
    "hospital_admin",
    "doctor",
    "staff",
    "researcher",
    "patient",
}
HOSPITAL_ROLES = {"hospital_admin", "doctor", "staff", "researcher", "patient"}
RESOURCE_KINDS = (
    "patients",
    "staffUsers",
    "appointments",
    "activityLogs",
    "incidents",
    "patientRequests",
    "safetyChecklist",
    "exportJobs",
    "chatSessions",
)
ROLE_RESOURCES = {
    "patient": {"patients", "appointments", "activityLogs", "patientRequests", "chatSessions"},
    "doctor": set(RESOURCE_KINDS),
    "staff": set(RESOURCE_KINDS) - {"exportJobs"},
    "hospital_admin": set(RESOURCE_KINDS),
    "researcher": set(),
    "super_admin": set(),
}

mongo_client: MongoClient[dict[str, Any]] | None = None
database: Any = None
ai_client: Any = None
logger = logging.getLogger(__name__)
MAX_UPLOAD_BYTES = 35 * 1024 * 1024
SAFE_FILE_ID_PATTERN = r"^[a-zA-Z0-9_-]{4,80}$"
ALLOWED_FILE_MIMES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/heic": ".heic",
    "image/heif": ".heif",
    "image/gif": ".gif",
    "image/bmp": ".bmp",
    "image/tiff": ".tiff",
    "application/pdf": ".pdf",
}


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=256)


class AccountCreate(BaseModel):
    username: str = Field(min_length=3, max_length=80, pattern=r"^[a-zA-Z0-9._-]+$")
    password: str = Field(min_length=12, max_length=256)
    name: str = Field(min_length=1, max_length=120)
    role: Literal["hospital_admin", "patient", "doctor", "staff", "researcher"]
    phone: str = Field(min_length=1, max_length=40)
    hospitalId: str | None = Field(default=None, min_length=1, max_length=80)
    hospitalName: str | None = Field(default=None, min_length=1, max_length=160)
    patientId: str | None = None
    speciality: str | None = None


class PatientSignup(BaseModel):
    username: str = Field(min_length=3, max_length=80, pattern=r"^[a-zA-Z0-9._-]+$")
    password: str = Field(min_length=12, max_length=256)
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=1, max_length=40)
    hospitalId: str = Field(min_length=1, max_length=80)


class PatientAccessGrantRequest(BaseModel):
    hospitalId: str = Field(min_length=1, max_length=80)
    doctorName: str = Field(min_length=1, max_length=120)
    duration: Literal["30_days"]


class HospitalCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    area: str = Field(default="", max_length=120)
    city: str = Field(default="", max_length=120)
    address: str = Field(default="", max_length=240)
    phone: str = Field(default="", max_length=40)


class HospitalUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    area: str | None = Field(default=None, max_length=120)
    city: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=240)
    phone: str | None = Field(default=None, max_length=40)
    active: bool | None = None


class AccountStatusUpdate(BaseModel):
    active: bool


class AccountProfileUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=1, max_length=40)
    currentPassword: str | None = Field(default=None, max_length=256)
    newPassword: str | None = Field(default=None, min_length=12, max_length=256)


class PatientRecord(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str = Field(min_length=1, max_length=80)
    phone: str
    healthCard: dict[str, Any]
    medicines: list[dict[str, Any]]


class AppointmentRecord(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str = Field(min_length=1, max_length=80)
    patientId: str
    doctorId: str
    date: date
    startTime: str
    endTime: str
    status: str


class ParseDocumentRequest(BaseModel):
    base64Data: str | None = Field(default=None, max_length=50 * 1024 * 1024)
    mimeType: str | None = Field(default=None, max_length=100)
    fileId: str | None = Field(default=None, max_length=80)
    preferredLanguage: str | None = Field(default=None, max_length=16)


class TranslateRequest(BaseModel):
    texts: dict[str, str]
    targetLang: str = Field(min_length=1, max_length=16)
    preserveTerms: list[str] = Field(default_factory=list, max_length=40)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: str = Field(default="en", max_length=16)
    patientId: str | None = Field(default=None, max_length=80)


def password_digest(password: str, salt: bytes | None = None) -> str:
    actual_salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), actual_salt, PASSWORD_ITERATIONS
    )
    return f"{actual_salt.hex()}:{digest.hex()}"


def verify_password(password: str, saved_digest: str) -> bool:
    try:
        salt_hex, digest_hex = saved_digest.split(":", maxsplit=1)
        expected = bytes.fromhex(digest_hex)
        actual = bytes.fromhex(password_digest(password, bytes.fromhex(salt_hex)).split(":")[1])
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


def public_user(user: dict[str, Any]) -> dict[str, Any]:
    return {
        key: user[key]
        for key in (
            "id",
            "username",
            "name",
            "role",
            "phone",
            "hospitalId",
            "hospitalName",
            "patientId",
            "active",
        )
        if key in user
    }


def users_collection() -> Collection[dict[str, Any]]:
    if database is None:
        raise HTTPException(status_code=503, detail="Database is not ready")
    return database["users"]


def records_collection(kind: str) -> Collection[dict[str, Any]]:
    if database is None:
        raise HTTPException(status_code=503, detail="Database is not ready")
    return database[kind]


def normalize_legacy_role(user: dict[str, Any]) -> dict[str, Any]:
    if user.get("role") != "admin":
        return user
    migrated_role = (
        "super_admin"
        if user.get("username") == BOOTSTRAP_ADMIN_USERNAME
        else "hospital_admin"
    )
    user["role"] = migrated_role
    update = {"role": migrated_role}
    if migrated_role == "super_admin":
        user["hospitalId"] = "platform"
        user["hospitalName"] = "Mediora Platform"
        update.update({"hospitalId": "platform", "hospitalName": "Mediora Platform"})
    users_collection().update_one({"id": user["id"]}, {"$set": update})
    return user


def require_user(request: Request) -> dict[str, Any]:
    token = request.cookies.get(TOKEN_COOKIE)
    if not token or not JWT_SECRET_KEY:
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        claims = jwt.decode(token, JWT_SECRET_KEY, algorithms=["HS256"])
        user = users_collection().find_one({"id": claims.get("sub"), "active": True})
    except (jwt.PyJWTError, PyMongoError):
        raise HTTPException(status_code=401, detail="Session is invalid or expired") from None
    if not user:
        raise HTTPException(status_code=401, detail="Session is invalid or expired")
    user = normalize_legacy_role(user)
    if user.get("role") not in {"super_admin"}:
        hospital = records_collection("hospitals").find_one({"id": user.get("hospitalId")})
        if not hospital or not hospital.get("active", False):
            raise HTTPException(status_code=403, detail="This hospital is inactive")
    return user


def require_admin(user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    if user.get("role") != "hospital_admin":
        raise HTTPException(status_code=403, detail="Hospital administrator access required")
    return user


def require_super_admin(user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    if user.get("role") != "super_admin":
        raise HTTPException(status_code=403, detail="Platform administrator access required")
    return user


def require_hospital_user(user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    if user.get("role") not in {"hospital_admin", "doctor", "staff", "patient"}:
        raise HTTPException(status_code=403, detail="Clinical access is not available")
    return user


def require_clinical_user(user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    if user.get("role") not in {"doctor", "staff", "patient"}:
        raise HTTPException(status_code=403, detail="Clinical access is not available")
    return user


def add_tenant_scope(query: dict[str, Any], kind: str, user: dict[str, Any]) -> dict[str, Any]:
    role = user.get("role")
    if kind not in ROLE_RESOURCES.get(role, set()) and kind != "hospitalSettings":
        raise HTTPException(status_code=403, detail="This resource is not available")
    if role in {"super_admin", "researcher"}:
        raise HTTPException(status_code=403, detail="This resource is not available")
    if kind == "hospitalSettings":
        return {**query, "id": user["hospitalId"]}
    if kind == "chatSessions":
        return {**query, "ownerId": user["id"]}
    if kind == "exportJobs":
        return {**query, "hospitalId": user["hospitalId"]}
    if role == "patient":
        if kind == "patients":
            return {**query, "id": user.get("patientId")}
        if kind == "appointments":
            return {**query, "patientId": user.get("patientId")}
        if kind in {"patientRequests", "activityLogs"}:
            return {**query, "patientId": user.get("patientId")}
        raise HTTPException(status_code=403, detail="This resource is not available")
    if kind == "patients":
        return {
            **query,
            "$or": [
                {"hospitalId": user["hospitalId"]},
                {
                    "accessGrants": {
                        "$elemMatch": {
                            "hospitalId": user["hospitalId"],
                            "consentedByUserId": {"$exists": True},
                            "consentedAt": {"$exists": True},
                            "expiresAt": {"$gt": datetime.now(timezone.utc)},
                        }
                    }
                },
            ],
        }
    return {**query, "hospitalId": user["hospitalId"]}


def get_ai_client() -> Any:
    global ai_client
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=503, detail="GEMINI_API_KEY is not configured")
    if ai_client is None:
        ai_client = genai.Client(api_key=GEMINI_API_KEY)
    return ai_client


def files_bucket() -> GridFSBucket:
    if database is None:
        raise HTTPException(status_code=503, detail="Database is not ready")
    return GridFSBucket(database, bucket_name="uploads")


def get_authorized_file(file_id: str, user: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    if user.get("role") not in {"doctor", "staff", "patient"}:
        raise HTTPException(status_code=403, detail="File access is not available")
    if not re.fullmatch(SAFE_FILE_ID_PATTERN, file_id):
        raise HTTPException(status_code=400, detail="Invalid file id")
    file_doc = database["uploads.files"].find_one({"_id": file_id}) if database is not None else None
    if not file_doc:
        raise HTTPException(status_code=404, detail="File not found")
    metadata = file_doc.get("metadata") or {}
    patient_id = metadata.get("patientId")
    if patient_id:
        patient_scope = add_tenant_scope({"id": patient_id}, "patients", user)
        if records_collection("patients").find_one(patient_scope):
            return file_doc, metadata
    elif metadata.get("ownerId") == user["id"]:
        return file_doc, metadata
    raise HTTPException(status_code=404, detail="File not found")


def to_client_record(record: dict[str, Any]) -> dict[str, Any]:
    client_record = {
        key: value for key, value in record.items() if key not in {"_id", "ownerId"}
    }
    if client_record.get("role") == "admin":
        client_record["role"] = "hospital_admin"
    return client_record


def list_records(kind: str, user: dict[str, Any]) -> list[dict[str, Any]]:
    scope = add_tenant_scope({}, kind, user)
    return [to_client_record(item) for item in records_collection(kind).find(scope)]


def store_record(kind: str, record_id: str, payload: dict[str, Any], user: dict[str, Any]) -> None:
    role = user["role"]
    if role in {"super_admin", "researcher"}:
        raise HTTPException(status_code=403, detail="This resource is not available")
    if kind == "patients" and role == "patient" and record_id != user.get("patientId"):
        raise HTTPException(status_code=403, detail="Patients can only update their own record")
    if kind == "hospitalSettings" and role != "hospital_admin":
        raise HTTPException(status_code=403, detail="Hospital administrator access required")
    if kind == "staffUsers" and role != "hospital_admin":
        if record_id != user["id"]:
            raise HTTPException(status_code=403, detail="Hospital administrator access required")
        previous_staff = records_collection(kind).find_one({"id": record_id})
        if not previous_staff:
            raise HTTPException(status_code=404, detail="Staff record not found")
        payload = {**previous_staff, "preferredLanguage": payload.get("preferredLanguage")}
    if role == "patient":
        if kind not in ROLE_RESOURCES["patient"]:
            raise HTTPException(status_code=403, detail="This resource is not available")
        if kind in {"patientRequests", "activityLogs"} and payload.get("patientId") != user.get("patientId"):
            raise HTTPException(status_code=403, detail="Patients may only create their own records")

    existing_query = (
        add_tenant_scope({"id": record_id}, kind, user)
        if kind in RESOURCE_KINDS
        else {"id": user["hospitalId"]}
    )
    existing = records_collection(kind).find_one(existing_query)
    if existing and existing.get("hospitalId") not in (None, user.get("hospitalId")):
        has_grant = any(
            grant.get("hospitalId") == user.get("hospitalId")
            for grant in existing.get("accessGrants", [])
        )
        if kind != "patients" or not has_grant:
            raise HTTPException(status_code=404, detail="Record not found")
    if existing and kind == "patientRequests" and role == "patient":
        raise HTTPException(status_code=403, detail="Submitted requests cannot be edited")
    if kind == "activityLogs" and role == "patient" and payload.get("actorRole") != "patient":
        raise HTTPException(status_code=403, detail="Patients may only create their own activity records")
    if kind == "patients" and role == "patient":
        if not existing:
            raise HTTPException(status_code=404, detail="Patient record not found")
        requested_card = payload.get("healthCard")
        requested_card = requested_card if isinstance(requested_card, dict) else {}
        current_card = existing.get("healthCard") or {}
        editable_fields = {"name", "age", "sex", "phone", "emergencyContact"}
        requested_age = requested_card.get("age")
        if "age" in requested_card and requested_age != current_card.get("age"):
            if (
                isinstance(requested_age, bool)
                or not isinstance(requested_age, int)
                or not 0 <= requested_age <= 120
            ):
                raise HTTPException(status_code=422, detail="Age must be between 0 and 120")
        requested_sex = requested_card.get("sex")
        if (
            "sex" in requested_card
            and requested_sex != current_card.get("sex")
            and (
                not isinstance(requested_sex, str)
                or requested_sex not in {"Male", "Female", "Other"}
            )
        ):
            raise HTTPException(status_code=422, detail="Sex value is invalid")
        research_consent = payload.get("shareAnonymousResearch")
        if not isinstance(research_consent, bool):
            research_consent = existing.get("shareAnonymousResearch", False)
        updated_card = {
            **current_card,
            **{key: requested_card[key] for key in editable_fields if key in requested_card},
        }
        payload = {
            **existing,
            "healthCard": updated_card,
            "phone": updated_card.get("phone", existing.get("phone", "")),
            "preferredLanguage": payload.get(
                "preferredLanguage", existing.get("preferredLanguage")
            ),
            "shareAnonymousResearch": research_consent,
            "hospitalId": existing.get("hospitalId", user["hospitalId"]),
        }
    if kind == "patients" and role != "patient":
        if existing:
            payload = {
                **payload,
                "hospitalId": existing.get("hospitalId", user["hospitalId"]),
                "accessGrants": existing.get("accessGrants", []),
            }
        else:
            payload = {
                **payload,
                "hospitalId": user["hospitalId"],
                "accessGrants": [
                    grant
                    for grant in payload.get("accessGrants", [])
                    if grant.get("hospitalId") == user.get("hospitalId")
                ],
            }
    if kind == "appointments":
        existing_patient_id = existing.get("patientId") if existing else None
        if role == "patient" and existing_patient_id != user.get("patientId"):
            raise HTTPException(status_code=403, detail="Patients can only update their own appointments")
        if role == "patient" and payload.get("status") not in {"cancelled", existing.get("status") if existing else None}:
            raise HTTPException(status_code=403, detail="Patients may only cancel their appointments")

    saved = dict(payload)
    saved["id"] = record_id
    if kind == "chatSessions":
        saved["ownerId"] = user["id"]
    if kind != "hospitalSettings":
        if kind != "patients" or not existing:
            saved["hospitalId"] = user["hospitalId"]
    else:
        saved["id"] = user["hospitalId"]
    if kind == "patients" and role != "patient":
        if existing:
            records_collection(kind).replace_one(
                existing_query, saved, upsert=False
            )
        else:
            try:
                records_collection(kind).insert_one(saved)
            except DuplicateKeyError:
                raise HTTPException(status_code=404, detail="Record not found") from None
    else:
        records_collection(kind).replace_one({"id": record_id}, saved, upsert=True)
    if kind == "hospitalSettings":
        hospital_fields = ("name", "area", "city", "address", "phone")
        hospital_updates = {
            key: saved[key] for key in hospital_fields if key in saved
        }
        hospital_updates["updatedAt"] = datetime.now(timezone.utc)
        records_collection("hospitals").update_one(
            {"id": user["hospitalId"]}, {"$set": hospital_updates}
        )
        if "name" in hospital_updates:
            users_collection().update_many(
                {"hospitalId": user["hospitalId"]},
                {"$set": {"hospitalName": hospital_updates["name"]}},
            )
            records_collection("staffUsers").update_many(
                {"hospitalId": user["hospitalId"]},
                {"$set": {"hospitalName": hospital_updates["name"]}},
            )


def default_hospital_settings() -> dict[str, Any]:
    return {
        "name": "Clinic",
        "area": "",
        "city": "",
        "address": "",
        "phone": "",
        "registrationNumber": "",
        "abdmFacilityId": "",
        "workingHours": "",
        "defaultLanguage": "en",
        "sessionTimeoutMinutes": 30,
        "otpRequired": True,
        "lastBackupAt": "",
    }


@asynccontextmanager
async def lifespan(_: FastAPI):
    global mongo_client, database
    if not MONGODB_URI:
        raise RuntimeError("Set MONGODB_URI in backend/.env")
    if len(JWT_SECRET_KEY) < 32:
        raise RuntimeError("Set JWT_SECRET_KEY to a random secret of at least 32 characters")

    mongo_client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=10_000)
    try:
        mongo_client.admin.command("ping")
        database = mongo_client[DATABASE_NAME]
        users_collection().create_index("username", unique=True)
        users_collection().create_index("id", unique=True)
        users_collection().create_index(
            "patientId",
            unique=True,
            partialFilterExpression={
                "role": "patient",
                "patientId": {"$type": "string"},
            },
        )
        records_collection("patients").create_index("id", unique=True)
        records_collection("hospitals").create_index("id", unique=True)
        users_collection().update_many(
            {"role": "admin"}, {"$set": {"role": "hospital_admin"}}
        )
        default_hospital_id = os.getenv("BOOTSTRAP_ADMIN_HOSPITAL_ID", "hosp-default")
        default_hospital_name = os.getenv("BOOTSTRAP_ADMIN_HOSPITAL_NAME", "Clinic")
        records_collection("hospitals").update_one(
            {"id": default_hospital_id},
            {
                "$setOnInsert": {
                    "id": default_hospital_id,
                    "name": default_hospital_name,
                    "area": "",
                    "city": "",
                    "address": "",
                    "phone": "",
                    "active": True,
                    "createdAt": datetime.now(timezone.utc),
                    "updatedAt": datetime.now(timezone.utc),
                }
            },
            upsert=True,
        )
        if BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD:
            bootstrap_admin = {
                "id": secrets.token_urlsafe(18),
                "username": BOOTSTRAP_ADMIN_USERNAME,
                "passwordHash": password_digest(BOOTSTRAP_ADMIN_PASSWORD),
                "name": "Administrator",
                "role": "super_admin",
                "phone": "",
                "hospitalId": "platform",
                "hospitalName": "Mediora Platform",
                "active": True,
                "createdAt": datetime.now(timezone.utc),
            }
            users_collection().update_one(
                {"username": BOOTSTRAP_ADMIN_USERNAME},
                {"$setOnInsert": bootstrap_admin},
                upsert=True,
            )
            admin_user = users_collection().find_one(
                {"username": BOOTSTRAP_ADMIN_USERNAME}
            )
            users_collection().update_one(
                {"id": admin_user["id"]},
                {
                    "$set": {
                        "role": "super_admin",
                        "hospitalId": "platform",
                        "hospitalName": "Mediora Platform",
                    }
                },
            )
            records_collection("staffUsers").delete_one({"id": admin_user["id"]})
        for existing_user in users_collection().find(
            {"role": {"$ne": "super_admin"}, "hospitalId": {"$type": "string"}}
        ):
            existing_hospital_id = existing_user["hospitalId"]
            records_collection("hospitals").update_one(
                {"id": existing_hospital_id},
                {
                    "$setOnInsert": {
                        "id": existing_hospital_id,
                        "name": existing_user.get("hospitalName", "Hospital"),
                        "area": "",
                        "city": "",
                        "address": "",
                        "phone": "",
                        "active": True,
                        "createdAt": datetime.now(timezone.utc),
                        "updatedAt": datetime.now(timezone.utc),
                    }
                },
                upsert=True,
            )
    except PyMongoError as error:
        mongo_client.close()
        mongo_client = None
        database = None
        if getattr(error, "code", None) == 11000 or "E11000" in str(error):
            raise RuntimeError(
                "MongoDB contains duplicate values for a unique user or patient index; "
                "resolve the duplicates before starting Mediora."
            ) from error
        raise RuntimeError("Could not connect to MongoDB; verify MONGODB_URI and network access") from error
    yield
    if mongo_client is not None:
        mongo_client.close()
    mongo_client = None
    database = None


app = FastAPI(
    title="Mediora API",
    version="2.0.0",
    description="Authenticated MongoDB API for Mediora.",
    lifespan=lifespan,
)

allowed_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "MEDIORA_ALLOWED_ORIGINS",
        "http://localhost:3000,http://localhost:5173,https://mediora-rho.vercel.app"
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    if database is None:
        raise HTTPException(status_code=503, detail="Database is not ready")
    try:
        database.command("ping")
    except PyMongoError:
        raise HTTPException(status_code=503, detail="Database unavailable") from None
    return {"status": "ok"}


@app.post("/api/auth/login")
def login(body: LoginRequest, response: Response) -> dict[str, Any]:
    user = users_collection().find_one({"username": body.username.strip().lower()})
    if not user or not user.get("active") or not verify_password(
        body.password, user.get("passwordHash", "")
    ):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    user = normalize_legacy_role(user)
    if user.get("role") != "super_admin":
        hospital = records_collection("hospitals").find_one({"id": user.get("hospitalId")})
        if not hospital or not hospital.get("active", False):
            raise HTTPException(status_code=403, detail="This hospital is inactive")
    issue_session(response, user)
    return {"user": public_user(user)}


def make_patient_record(patient_id: str, name: str, phone: str, hospital_id: str) -> dict[str, Any]:
    today = date.today().isoformat()
    return {
        "id": patient_id,
        "hospitalId": hospital_id,
        "healthId": f"MED-{secrets.token_hex(4).upper()}",
        "phone": phone,
        "preferredLanguage": "en",
        "shareAnonymousResearch": False,
        "healthCard": {
            "name": name,
            "age": 0,
            "sex": "Other",
            "bloodGroup": "Not added",
            "phone": phone,
            "emergencyContact": {"name": "Not added", "phone": "", "relation": ""},
            "allergies": [],
            "longTermConditions": [],
            "pastSurgeries": [],
            "vaccines": [],
            "latestVitals": {"bp": "--", "sugar": "--", "weight": "--", "spo2": "--"},
            "lastUpdated": today,
            "lastUpdatedBy": name,
            "version": 1,
        },
        "medicines": [],
        "visits": [],
        "documents": [],
        "doctorNotes": [],
        "changeLog": [],
        "accessGrants": [],
        "notifications": [],
    }


def issue_session(response: Response, user: dict[str, Any]) -> None:
    token = jwt.encode(
        {
            "sub": user["id"],
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + TOKEN_LIFETIME,
        },
        JWT_SECRET_KEY,
        algorithm="HS256",
    )
    response.set_cookie(
        TOKEN_COOKIE,
        token,
        httponly=True,
        secure=os.getenv("MEDIORA_COOKIE_SECURE", "false").lower() == "true",
        samesite="strict",
        max_age=int(TOKEN_LIFETIME.total_seconds()),
        path="/api",
    )


def hospital_public(hospital: dict[str, Any]) -> dict[str, Any]:
    return {
        key: value
        for key, value in hospital.items()
        if key not in {"_id"}
    }


@app.get("/api/hospitals/active")
def list_active_hospitals() -> list[dict[str, Any]]:
    return [
        hospital_public(hospital)
        for hospital in records_collection("hospitals").find({"active": True})
    ]


@app.post("/api/auth/register/patient", status_code=status.HTTP_201_CREATED)
def register_patient(body: PatientSignup, response: Response) -> dict[str, Any]:
    hospital = records_collection("hospitals").find_one(
        {"id": body.hospitalId, "active": True}
    )
    if not hospital:
        raise HTTPException(status_code=404, detail="Active hospital not found")
    patient_id = f"pat-{secrets.token_urlsafe(16)}"
    user = {
        "id": secrets.token_urlsafe(18),
        "username": body.username.lower(),
        "passwordHash": password_digest(body.password),
        "name": body.name,
        "role": "patient",
        "phone": body.phone,
        "hospitalId": hospital["id"],
        "hospitalName": hospital["name"],
        "patientId": patient_id,
        "active": True,
        "createdAt": datetime.now(timezone.utc),
    }
    patient = make_patient_record(patient_id, body.name, body.phone, hospital["id"])
    try:
        users_collection().insert_one(user)
        records_collection("patients").insert_one(patient)
    except DuplicateKeyError:
        users_collection().delete_one({"id": user["id"]})
        records_collection("patients").delete_one({"id": patient_id})
        raise HTTPException(status_code=409, detail="Username already exists") from None
    except PyMongoError as error:
        users_collection().delete_one({"id": user["id"]})
        records_collection("patients").delete_one({"id": patient_id})
        raise HTTPException(
            status_code=503, detail="Could not create patient account"
        ) from error
    issue_session(response, user)
    return {"user": public_user(user)}


@app.post("/api/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response, _: dict[str, Any] = Depends(require_user)) -> Response:
    response.delete_cookie(TOKEN_COOKIE, path="/api", httponly=True, samesite="strict")
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@app.get("/api/auth/me")
def current_user(user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    return public_user(user)


@app.put("/api/auth/me")
def update_current_user(
    body: AccountProfileUpdate,
    user: dict[str, Any] = Depends(require_user),
) -> dict[str, Any]:
    update: dict[str, Any] = {"name": body.name.strip(), "phone": body.phone.strip()}
    if body.newPassword:
        if not body.currentPassword or not verify_password(
            body.currentPassword, user.get("passwordHash", "")
        ):
            raise HTTPException(status_code=400, detail="Current password is incorrect")
        update["passwordHash"] = password_digest(body.newPassword)
    users_collection().update_one({"id": user["id"]}, {"$set": update})
    user.update({key: value for key, value in update.items() if key != "passwordHash"})
    if user.get("role") in {"doctor", "staff", "hospital_admin"}:
        records_collection("staffUsers").update_one(
            {"id": user["id"], "hospitalId": user["hospitalId"]},
            {"$set": {"name": user["name"], "phone": user["phone"]}},
        )
    if user.get("role") == "patient" and user.get("patientId"):
        records_collection("patients").update_one(
            {
                "id": user["patientId"],
                "hospitalId": user["hospitalId"],
            },
            {
                "$set": {
                    "healthCard.name": user["name"],
                    "healthCard.phone": user["phone"],
                    "phone": user["phone"],
                }
            },
        )
    return public_user(user)


@app.post("/api/admin/users", status_code=status.HTTP_201_CREATED)
def create_account(
    body: AccountCreate, actor: dict[str, Any] = Depends(require_user)
) -> dict[str, Any]:
    if actor["role"] == "super_admin":
        if body.role != "hospital_admin" or not body.hospitalId:
            raise HTTPException(
                status_code=403,
                detail="Platform administrators can create hospital administrators only",
            )
        hospital_id = body.hospitalId
    elif actor["role"] == "hospital_admin":
        if body.role not in {"patient", "doctor", "staff", "researcher"}:
            raise HTTPException(status_code=403, detail="Role cannot be created by this account")
        hospital_id = actor["hospitalId"]
    else:
        raise HTTPException(status_code=403, detail="Hospital administrator access required")

    hospital = records_collection("hospitals").find_one(
        {"id": hospital_id, "active": True}
    )
    if not hospital:
        raise HTTPException(status_code=404, detail="Active hospital not found")
    if body.role == "patient" and not body.patientId:
        raise HTTPException(status_code=422, detail="Patient accounts must be linked to a patient record")
    linked_patient = (
        records_collection("patients").find_one(
            {"id": body.patientId, "hospitalId": hospital_id}
        )
        if body.patientId
        else None
    )
    if body.patientId and not linked_patient:
        raise HTTPException(status_code=404, detail="Patient record not found")

    user = {
        "id": secrets.token_urlsafe(18),
        "username": body.username.lower(),
        "passwordHash": password_digest(body.password),
        "name": body.name,
        "role": body.role,
        "phone": body.phone,
        "hospitalId": hospital["id"],
        "hospitalName": hospital["name"],
        "patientId": body.patientId,
        "active": True,
        "createdAt": datetime.now(timezone.utc),
    }
    staff_user = None
    if body.role in {"doctor", "staff", "hospital_admin"}:
        staff_user = {
            "id": user["id"],
            "name": body.name,
            "phone": body.phone,
            "role": "hospital_admin" if body.role == "hospital_admin" else body.role,
            "speciality": body.speciality,
            "hospitalId": user["hospitalId"],
            "hospitalName": user["hospitalName"],
            "active": True,
        }
    try:
        users_collection().insert_one(user)
        if staff_user:
            records_collection("staffUsers").insert_one(staff_user)
    except DuplicateKeyError:
        users_collection().delete_one({"id": user["id"]})
        records_collection("staffUsers").delete_one({"id": user["id"]})
        raise HTTPException(
            status_code=409, detail="Username or patient account already exists"
        ) from None
    except PyMongoError as error:
        users_collection().delete_one({"id": user["id"]})
        records_collection("staffUsers").delete_one({"id": user["id"]})
        raise HTTPException(status_code=503, detail="Could not create account") from error
    return public_user(user)


@app.get("/api/admin/users")
def list_hospital_users(
    admin: dict[str, Any] = Depends(require_admin),
) -> list[dict[str, Any]]:
    return [
        public_user(user)
        for user in users_collection().find(
            {"hospitalId": admin["hospitalId"], "role": {"$ne": "super_admin"}}
        )
    ]


@app.patch("/api/admin/users/{user_id}/status")
def update_hospital_user_status(
    user_id: str,
    body: AccountStatusUpdate,
    admin: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    if user_id == admin["id"] and not body.active:
        raise HTTPException(status_code=400, detail="You cannot disable your own account")
    target = users_collection().find_one(
        {"id": user_id, "hospitalId": admin["hospitalId"]}
    )
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    users_collection().update_one({"id": user_id}, {"$set": {"active": body.active}})
    records_collection("staffUsers").update_one(
        {"id": user_id, "hospitalId": admin["hospitalId"]},
        {"$set": {"active": body.active}},
    )
    target["active"] = body.active
    return public_user(target)


@app.get("/api/super-admin/overview")
def platform_overview(
    _: dict[str, Any] = Depends(require_super_admin),
) -> dict[str, int]:
    return {
        "hospitals": records_collection("hospitals").count_documents({}),
        "activeHospitals": records_collection("hospitals").count_documents(
            {"active": True}
        ),
        "hospitalAdmins": users_collection().count_documents(
            {"role": "hospital_admin"}
        ),
        "activeUsers": users_collection().count_documents({"active": True}),
    }


@app.get("/api/super-admin/hospitals")
def list_hospitals(
    _: dict[str, Any] = Depends(require_super_admin),
) -> list[dict[str, Any]]:
    return [
        hospital_public(hospital)
        for hospital in records_collection("hospitals").find({})
    ]


@app.post("/api/super-admin/hospitals", status_code=status.HTTP_201_CREATED)
def create_hospital(
    body: HospitalCreate,
    _: dict[str, Any] = Depends(require_super_admin),
) -> dict[str, Any]:
    hospital = {
        **body.model_dump(),
        "id": f"hosp-{secrets.token_urlsafe(12)}",
        "active": True,
        "createdAt": datetime.now(timezone.utc),
        "updatedAt": datetime.now(timezone.utc),
    }
    records_collection("hospitals").insert_one(hospital)
    return hospital_public(hospital)


@app.put("/api/super-admin/hospitals/{hospital_id}")
def update_hospital(
    hospital_id: str,
    body: HospitalUpdate,
    _: dict[str, Any] = Depends(require_super_admin),
) -> dict[str, Any]:
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="No hospital changes were provided")
    changes["updatedAt"] = datetime.now(timezone.utc)
    result = records_collection("hospitals").find_one_and_update(
        {"id": hospital_id},
        {"$set": changes},
        return_document=True,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Hospital not found")
    if "name" in changes:
        users_collection().update_many(
            {"hospitalId": hospital_id},
            {"$set": {"hospitalName": changes["name"]}},
        )
        records_collection("staffUsers").update_many(
            {"hospitalId": hospital_id},
            {"$set": {"hospitalName": changes["name"]}},
        )
    return hospital_public(result)


@app.get("/api/super-admin/hospital-admins")
def list_hospital_admins(
    hospitalId: str,
    _: dict[str, Any] = Depends(require_super_admin),
) -> list[dict[str, Any]]:
    return [
        public_user(user)
        for user in users_collection().find(
            {"hospitalId": hospitalId, "role": "hospital_admin"}
        )
    ]


@app.patch("/api/super-admin/hospital-admins/{user_id}/status")
def update_hospital_admin_status(
    user_id: str,
    body: AccountStatusUpdate,
    _: dict[str, Any] = Depends(require_super_admin),
) -> dict[str, Any]:
    target = users_collection().find_one({"id": user_id, "role": "hospital_admin"})
    if not target:
        raise HTTPException(status_code=404, detail="Hospital administrator not found")
    users_collection().update_one({"id": user_id}, {"$set": {"active": body.active}})
    target["active"] = body.active
    return public_user(target)


@app.get("/api/research/summary")
def research_summary(
    researcher: dict[str, Any] = Depends(require_user),
) -> dict[str, Any]:
    if researcher.get("role") != "researcher":
        raise HTTPException(status_code=403, detail="Researcher access required")
    hospital_id = researcher["hospitalId"]
    eligible_patients = records_collection("patients").count_documents(
        {"hospitalId": hospital_id, "shareAnonymousResearch": True}
    )
    return {
        "hospitalName": researcher["hospitalName"],
        "eligiblePatientCount": eligible_patients if eligible_patients >= 5 else None,
        "suppressed": eligible_patients < 5,
    }


@app.get("/api/bootstrap")
def bootstrap(user: dict[str, Any] = Depends(require_user)) -> dict[str, Any]:
    if user.get("role") in {"super_admin", "researcher"}:
        raise HTTPException(status_code=403, detail="Use the role-specific dashboard API")
    allowed = ROLE_RESOURCES[user["role"]]
    result = {
        kind: list_records(kind, user) if kind in allowed else []
        for kind in RESOURCE_KINDS
    }
    if user["role"] == "hospital_admin":
        settings = records_collection("hospitalSettings").find_one(
            {"id": user["hospitalId"]}
        )
        result["hospitalSettings"] = (
            to_client_record(settings)
            if settings
            else {
                **default_hospital_settings(),
                "name": user.get("hospitalName", ""),
            }
        )
    else:
        result["hospitalSettings"] = {
            **default_hospital_settings(),
            "name": user.get("hospitalName", ""),
        }
    result["user"] = public_user(user)
    return result


@app.get("/api/patients")
def list_patients(user: dict[str, Any] = Depends(require_user)) -> list[dict[str, Any]]:
    return list_records("patients", user)


@app.get("/api/patients/lookup")
def lookup_patient_by_username(
    username: str, user: dict[str, Any] = Depends(require_user)
) -> dict[str, Any]:
    if user.get("role") != "doctor":
        raise HTTPException(status_code=403, detail="Doctor access required")

    account = users_collection().find_one(
        {
            "username": username.strip().lower(),
            "role": "patient",
            "active": True,
        }
    )
    if not account or not account.get("patientId"):
        raise HTTPException(status_code=404, detail="No accessible patient account was found")

    scope = add_tenant_scope(
        {"id": account["patientId"]}, "patients", user
    )
    patient = records_collection("patients").find_one(scope)
    if not patient:
        raise HTTPException(status_code=404, detail="No accessible patient account was found")
    return to_client_record(patient)


@app.post("/api/patients/me/access-grants")
def grant_own_patient_access(
    body: PatientAccessGrantRequest,
    user: dict[str, Any] = Depends(require_user),
) -> dict[str, Any]:
    if user.get("role") != "patient" or not user.get("patientId"):
        raise HTTPException(status_code=403, detail="Patient access required")

    hospital = records_collection("hospitals").find_one(
        {"id": body.hospitalId, "active": True}
    )
    patient = records_collection("patients").find_one({"id": user["patientId"]})
    if not hospital or not patient:
        raise HTTPException(status_code=404, detail="Hospital or patient record not found")

    consented_at = datetime.now(timezone.utc)
    grant = {
        "id": secrets.token_urlsafe(18),
        "hospitalId": hospital["id"],
        "hospitalName": hospital["name"],
        "doctorName": body.doctorName.strip(),
        "grantedOn": consented_at.strftime("%d %b"),
        "duration": body.duration,
        "consentedAt": consented_at.isoformat(),
        "consentedByUserId": user["id"],
        "expiresAt": consented_at + timedelta(days=30),
    }
    grants = [
        existing
        for existing in patient.get("accessGrants", [])
        if existing.get("hospitalId") != hospital["id"]
    ]
    records_collection("patients").update_one(
        {"id": patient["id"]},
        {"$set": {"accessGrants": [grant, *grants]}},
    )
    return grant


@app.delete(
    "/api/patients/me/access-grants/{grant_id}",
    status_code=204,
)
def revoke_own_patient_access(
    grant_id: str, user: dict[str, Any] = Depends(require_user)
) -> Response:
    if user.get("role") != "patient" or not user.get("patientId"):
        raise HTTPException(status_code=403, detail="Patient access required")

    collection = records_collection("patients")
    patient = collection.find_one({"id": user["patientId"]})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient record not found")
    grants = patient.get("accessGrants", [])
    updated_grants = [grant for grant in grants if grant.get("id") != grant_id]
    if len(updated_grants) == len(grants):
        raise HTTPException(status_code=404, detail="Access grant not found")
    collection.update_one(
        {"id": patient["id"]},
        {"$set": {"accessGrants": updated_grants}},
    )
    return Response(status_code=204)


@app.put("/api/patients/{patient_id}")
def save_patient(
    patient_id: str, patient: PatientRecord, user: dict[str, Any] = Depends(require_user)
) -> dict[str, Any]:
    if patient.id != patient_id:
        raise HTTPException(status_code=400, detail="Path ID does not match patient ID")
    payload = patient.model_dump()
    store_record("patients", patient_id, payload, user)
    return payload


@app.put("/api/resources/{kind}/{record_id}")
def save_resource(
    kind: str,
    record_id: str,
    payload: dict[str, Any],
    user: dict[str, Any] = Depends(require_user),
) -> dict[str, Any]:
    if kind not in {*RESOURCE_KINDS, "hospitalSettings"}:
        raise HTTPException(status_code=404, detail="Resource type not found")
    if payload.get("id", record_id) != record_id:
        raise HTTPException(status_code=400, detail="Path ID does not match resource ID")
    store_record(kind, record_id, payload, user)
    if kind == "staffUsers" and user["role"] == "hospital_admin":
        users_collection().update_one(
            {"id": record_id, "hospitalId": user["hospitalId"]},
            {"$set": {"active": bool(payload.get("active", True))}},
        )
    return payload


@app.get("/api/appointments")
def list_appointments(user: dict[str, Any] = Depends(require_user)) -> list[dict[str, Any]]:
    return list_records("appointments", user)


def has_appointment_conflict(
    candidate: dict[str, Any], user: dict[str, Any], exclude_id: str | None = None
) -> bool:
    query = {
        "doctorId": candidate["doctorId"],
        "date": candidate["date"],
        "status": {"$ne": "cancelled"},
        "id": {"$ne": exclude_id} if exclude_id else {"$exists": True},
    }
    query["hospitalId"] = user["hospitalId"]
    for existing in records_collection("appointments").find(query):
        if candidate["startTime"] < existing["endTime"] and existing["startTime"] < candidate["endTime"]:
            return True
    return False


PARSE_DOCUMENT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "documentType": {
            "type": "string",
            "enum": ["prescription", "lab_report", "consult_slip", "discharge_summary", "scan_report", "id_card", "other"],
        },
        "detectedLanguage": {"type": "string"},
        "originalText": {"type": "string"},
        "confidence": {"type": "number"},
        "qualityNote": {"type": "string"},
        "patient": {
            "type": "object",
            "properties": {
                "name": {"type": "string"},
                "age": {"type": "string"},
                "sex": {"type": "string", "enum": ["Male", "Female", "Other", ""]},
                "phone": {"type": "string"},
                "id": {"type": "string"},
            },
            "required": ["name", "age", "sex", "phone", "id"],
        },
        "hospital": {"type": "string"},
        "doctor": {
            "type": "object",
            "properties": {"name": {"type": "string"}, "speciality": {"type": "string"}},
            "required": ["name", "speciality"],
        },
        "date": {"type": "string"},
        "reason": {"type": "string"},
        "diagnoses": {"type": "array", "items": {"type": "string"}},
        "allergies": {"type": "array", "items": {"type": "string"}},
        "medicines": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "dose": {"type": "string"},
                    "frequency": {"type": "string"},
                    "durationDays": {"type": "number"},
                    "instructions": {"type": "string"},
                    "forWhat": {"type": "string"},
                    "action": {"type": "string", "enum": ["new", "continue", "stop", "change"]},
                },
                "required": ["name", "dose", "frequency", "durationDays", "instructions", "forWhat", "action"],
            },
        },
        "labs": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "value": {"type": "string"},
                    "unit": {"type": "string"},
                    "refRange": {"type": "string"},
                    "flag": {"type": "string", "enum": ["normal", "high", "low"]},
                },
                "required": ["name", "value", "unit", "refRange", "flag"],
            },
        },
        "vitals": {
            "type": "object",
            "properties": {
                "bp": {"type": "string"},
                "sugar": {"type": "string"},
                "weight": {"type": "string"},
                "spo2": {"type": "string"},
            },
            "required": ["bp", "sugar", "weight", "spo2"],
        },
        "followUpDate": {"type": "string"},
        "notes": {"type": "string"},
        "fieldConfidence": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"fieldPath": {"type": "string"}, "score": {"type": "number"}},
                "required": ["fieldPath", "score"],
            },
        },
        "fieldBoxes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "fieldPath": {"type": "string"},
                    "page": {"type": "number"},
                    "x": {"type": "number"},
                    "y": {"type": "number"},
                    "w": {"type": "number"},
                    "h": {"type": "number"},
                },
                "required": ["fieldPath", "page", "x", "y", "w", "h"],
            },
        },
    },
    "required": [
        "documentType", "detectedLanguage", "originalText", "confidence", "qualityNote",
        "patient", "hospital", "doctor", "date", "reason", "diagnoses", "allergies",
        "medicines", "labs", "vitals", "followUpDate", "notes", "fieldConfidence", "fieldBoxes",
    ],
}


def public_file_metadata(file_id: str, file_doc: dict[str, Any]) -> dict[str, Any]:
    metadata = file_doc.get("metadata") or {}
    return {
        "ok": True,
        "id": file_id,
        "fileName": metadata.get("fileName", file_doc.get("filename", "document")),
        "mimeType": metadata.get("mimeType", file_doc.get("contentType", "application/octet-stream")),
        "size": file_doc.get("length", 0),
        "pageCount": metadata.get("pageCount", 1),
        "sha256": metadata.get("sha256", ""),
        "uploadedBy": metadata.get("uploadedBy", ""),
        "uploadedAt": metadata.get("uploadedAt", ""),
        "linkedVisitId": metadata.get("linkedVisitId"),
        "url": f"/api/files/{file_id}",
    }


@app.post("/api/files")
async def upload_file(
    file: UploadFile = File(...),
    linkedVisitId: str | None = Form(default=None),
    patientId: str | None = Form(default=None),
    pageCount: int | None = Form(default=None),
    user: dict[str, Any] = Depends(require_clinical_user),
) -> dict[str, Any]:
    file_id = f"f-{secrets.token_hex(18)}"
    if patientId and len(patientId) > 80:
        raise HTTPException(status_code=422, detail="Invalid patient id")
    if linkedVisitId and len(linkedVisitId) > 80:
        raise HTTPException(status_code=422, detail="Invalid visit id")
    safe_mime = (file.content_type or "").lower().strip()
    if safe_mime not in ALLOWED_FILE_MIMES:
        raise HTTPException(status_code=415, detail="Unsupported file type")

    content = bytearray()
    while chunk := await file.read(1024 * 1024):
        content.extend(chunk)
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="File exceeds 35 MB limit")
    if not content:
        raise HTTPException(status_code=400, detail="Empty file payload")

    linked_patient_id = patientId
    if user["role"] == "patient":
        if patientId and patientId != user.get("patientId"):
            raise HTTPException(status_code=404, detail="Patient record not found")
        linked_patient_id = user.get("patientId")
    if linked_patient_id:
        scope = add_tenant_scope({"id": linked_patient_id}, "patients", user)
        if not records_collection("patients").find_one(scope):
            raise HTTPException(status_code=404, detail="Patient record not found")

    filename = re.split(r"[\\/]", file.filename or "document")[-1][:180]
    ext = ALLOWED_FILE_MIMES[safe_mime]
    computed_pages = pageCount if pageCount and pageCount > 0 else 1
    if safe_mime == "application/pdf" and (not pageCount or pageCount <= 0):
        page_matches = re.findall(rb"/Type\s*/Page(?![sA-Za-z])", content)
        computed_pages = len(page_matches) or 1
    metadata = {
        "fileName": filename or f"document{ext}",
        "mimeType": safe_mime,
        "sha256": hashlib.sha256(content).hexdigest(),
        "pageCount": computed_pages,
        "uploadedBy": user.get("name", "User")[:120],
        "uploadedAt": datetime.now(timezone.utc).isoformat(),
        "linkedVisitId": (linkedVisitId or "")[:80] or None,
        "ownerId": user["id"],
        "hospitalId": user["hospitalId"],
        "patientId": linked_patient_id,
    }
    with files_bucket().open_upload_stream_with_id(
        file_id,
        filename or f"document{ext}",
        metadata=metadata,
        chunk_size_bytes=1024 * 1024,
    ) as grid_in:
        grid_in.write(bytes(content))
    file_doc = database["uploads.files"].find_one({"_id": file_id})
    if not file_doc:
        raise HTTPException(status_code=500, detail="Uploaded file metadata is unavailable")
    return public_file_metadata(file_id, file_doc)


@app.get("/api/files/{file_id}/meta")
def read_file_metadata(
    file_id: str, user: dict[str, Any] = Depends(require_clinical_user)
) -> dict[str, Any]:
    file_doc, _ = get_authorized_file(file_id, user)
    return public_file_metadata(file_id, file_doc)


@app.get("/api/files/{file_id}")
def read_file(
    file_id: str,
    download: int = 0,
    user: dict[str, Any] = Depends(require_clinical_user),
) -> StreamingResponse:
    _, metadata = get_authorized_file(file_id, user)
    try:
        grid_out = files_bucket().open_download_stream(file_id)
    except NoFile:
        raise HTTPException(status_code=404, detail="File not found") from None

    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", metadata.get("fileName", "document"))
    headers = {"X-Content-Type-Options": "nosniff"}
    if download == 1:
        headers["Content-Disposition"] = f'attachment; filename="{safe_name}"'
    else:
        headers["Cache-Control"] = "private, no-store"
    if metadata.get("mimeType") == "image/svg+xml":
        headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

    def chunks():
        try:
            while chunk := grid_out.read(1024 * 1024):
                yield chunk
        finally:
            grid_out.close()

    return StreamingResponse(
        chunks(),
        media_type=metadata.get("mimeType", "application/octet-stream"),
        headers=headers,
    )


def decode_document_payload(encoded: str) -> bytes:
    if encoded.startswith("data:") and "," in encoded:
        encoded = encoded.split(",", maxsplit=1)[1]
    try:
        content = base64.b64decode(encoded, validate=True)
    except (ValueError, base64.binascii.Error):
        raise HTTPException(status_code=400, detail="Invalid base64 file data") from None
    if not content:
        raise HTTPException(status_code=400, detail="Empty file payload")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 35 MB limit")
    return content


@app.post("/api/parse-document")
async def parse_document(
    body: ParseDocumentRequest, user: dict[str, Any] = Depends(require_clinical_user)
) -> dict[str, Any]:
    if body.fileId:
        _, metadata = get_authorized_file(body.fileId, user)
        try:
            grid_out = files_bucket().open_download_stream(body.fileId)
            content = grid_out.read()
        except NoFile:
            raise HTTPException(status_code=404, detail="File not found") from None
        finally:
            if "grid_out" in locals():
                grid_out.close()
        mime_type = metadata.get("mimeType", "image/jpeg")
    elif body.base64Data:
        content = decode_document_payload(body.base64Data)
        mime_type = (body.mimeType or "image/jpeg").lower()
        if mime_type not in ALLOWED_FILE_MIMES:
            raise HTTPException(status_code=415, detail="Unsupported document type")
    else:
        raise HTTPException(status_code=400, detail="Missing file data")

    client = get_ai_client()
    input_block = (
        {"type": "document", "mime_type": "application/pdf", "data": base64.b64encode(content).decode("ascii")}
        if mime_type == "application/pdf"
        else {"type": "image", "mime_type": mime_type, "data": base64.b64encode(content).decode("ascii")}
    )
    lang_hint = (
        f' The viewer prefers "{body.preferredLanguage}", so preserve the original script in originalText and normalize structured keys into English where possible.'
        if body.preferredLanguage and body.preferredLanguage != "en"
        else ""
    )
    prompt = (
        "Identify the medical document type and extract only what is visibly present. Never guess or invent missing values. "
        "Handle handwriting, English/Hindi/Marathi/mixed-language text, rotated or blurry photos. Put the detected language "
        "code in detectedLanguage and verbatim key text in originalText. For fieldBoxes, include normalized 0-1000 "
        "coordinates {fieldPath, page, x, y, w, h} for key visible fields. If a location is unclear, omit it. "
        "Return fieldConfidence scores from 0 to 1."
        + lang_hint
    )
    try:
        interaction = await run_in_threadpool(
            lambda: client.interactions.create(
                model="gemini-4-hydrogen",
                input=[input_block, {"type": "text", "text": prompt}],
                system_instruction=(
                    "Read medical documents for Indian patients. Never fabricate clinical facts. "
                    "Keep drug names and numeric lab values exact."
                ),
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": PARSE_DOCUMENT_SCHEMA,
                },
                store=False,
            )
        )
        raw = (interaction.output_text or "").strip()
        if not raw:
            raise ValueError("The document model returned an empty response")
        parsed = json.loads(raw)
        confidence = {
            item["fieldPath"]: item["score"]
            for item in parsed.get("fieldConfidence", [])
            if isinstance(item, dict)
            and isinstance(item.get("fieldPath"), str)
            and isinstance(item.get("score"), (int, float))
        }
        boxes = {}
        for box in parsed.get("fieldBoxes", []):
            if not isinstance(box, dict) or not all(
                isinstance(box.get(key), (int, float)) for key in ("x", "y", "w", "h")
            ):
                continue
            boxes[box["fieldPath"]] = {
                "page": max(1, box.get("page", 1)),
                "x": max(0, min(1000, box["x"])),
                "y": max(0, min(1000, box["y"])),
                "w": max(10, min(1000, box["w"])),
                "h": max(10, min(1000, box["h"])),
            }
        return {
            "ok": True,
            "isDemo": False,
            "data": {**parsed, "fieldConfidence": confidence, "fieldBoxes": boxes},
        }
    except Exception as error:
        logger.exception("Document parsing failed")
        raise HTTPException(status_code=502, detail="Document parsing failed") from error


@app.post("/api/translate")
async def translate_text(
    body: TranslateRequest, user: dict[str, Any] = Depends(require_hospital_user)
) -> dict[str, Any]:
    del user
    if not body.texts:
        return {"ok": True, "targetLang": body.targetLang, "translations": {}}
    if (
        len(body.texts) > 40
        or any(len(key) > 80 or len(text) > 5000 for key, text in body.texts.items())
        or any(len(term) > 100 for term in body.preserveTerms)
    ):
        raise HTTPException(status_code=413, detail="Translation request is too large")
    language_names = {
        "en": "English",
        "hi": "Hindi (Devanagari, simple everyday words)",
        "mr": "Marathi (Devanagari, simple everyday words)",
        "gu": "Gujarati",
        "ta": "Tamil",
        "te": "Telugu",
        "kn": "Kannada",
        "bn": "Bengali",
        "ml": "Malayalam",
        "pa": "Punjabi (Gurmukhi)",
    }
    if body.targetLang not in language_names:
        raise HTTPException(status_code=422, detail="Unsupported target language")
    client = get_ai_client()
    entries = [(key, text) for key, text in body.texts.items() if text.strip()]
    if not entries:
        return {"ok": True, "targetLang": body.targetLang, "translations": {}}
    schema = {
        "type": "object",
        "properties": {
            "items": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {"key": {"type": "string"}, "text": {"type": "string"}},
                    "required": ["key", "text"],
                },
            }
        },
        "required": ["items"],
    }
    prompt = (
        f"Translate each text value into plain {language_names.get(body.targetLang, body.targetLang)} "
        "so a patient can understand it easily. Never translate medicine names, mg/mcg doses, blood "
        "pressure numbers, lab numbers, or units. "
        + (
            f"Keep these terms unchanged: {', '.join(body.preserveTerms)}. "
            if body.preserveTerms
            else ""
        )
        + f"Input entries: {json.dumps([{'key': key, 'text': text} for key, text in entries], ensure_ascii=False)}"
    )
    try:
        interaction = await run_in_threadpool(
            lambda: client.interactions.create(
                model="gemini-4-hydrogen",
                input=prompt,
                system_instruction=(
                    "You are a careful medical translator. Use simple everyday words. "
                    "Never change numbers, doses, or drug names."
                ),
                response_format={"type": "text", "mime_type": "application/json", "schema": schema},
                store=False,
            )
        )
        raw = (interaction.output_text or "").strip()
        if not raw:
            raise ValueError("The translation model returned an empty response")
        parsed = json.loads(raw)
        allowed_keys = {key for key, _ in entries}
        translations = {
            item["key"]: item["text"]
            for item in parsed.get("items", [])
            if isinstance(item, dict)
            and item.get("key") in allowed_keys
            and isinstance(item.get("text"), str)
        }
        return {"ok": True, "targetLang": body.targetLang, "translations": translations}
    except Exception as error:
        logger.exception("Translation failed")
        raise HTTPException(status_code=502, detail="Translation failed") from error


def build_chat_context(request: ChatRequest, user: dict[str, Any]) -> dict[str, Any]:
    if user["role"] in {"patient", "doctor"}:
        patient_id = user.get("patientId") if user["role"] == "patient" else request.patientId
        if not patient_id:
            return {}
        scope = add_tenant_scope({"id": patient_id}, "patients", user)
        patient = records_collection("patients").find_one(scope)
        if not patient:
            raise HTTPException(status_code=404, detail="Patient record not found")
        health_card = patient.get("healthCard") or {}
        visits = patient.get("visits") or []
        visit_fields = (
            ("id", "date", "doctorName", "reason", "whatWasFound", "treatmentGiven")
            if user["role"] == "doctor"
            else ("id", "date", "doctorName", "reason", "whatWasFound")
        )
        appointments = records_collection("appointments").find(
            {
                "patientId": patient_id,
                "date": {"$gte": date.today().isoformat()},
                "status": {"$nin": ["cancelled", "done"]},
                "hospitalId": user["hospitalId"],
            }
        )
        next_appointment = sorted(
            appointments, key=lambda item: (item.get("date", ""), item.get("startTime", ""))
        )
        context: dict[str, Any] = {
            "patientName": (health_card.get("name") or "")[:120],
            "conditions": health_card.get("longTermConditions", [])[:20],
            "allergies": health_card.get("allergies", [])[:20],
            "vitals": health_card.get("latestVitals") or {},
            "medicines": [
                {
                    key: medicine.get(key)
                    for key in ("name", "dose", "frequency", "forWhat")
                    if medicine.get(key) is not None
                }
                for medicine in (patient.get("medicines") or [])
                if medicine.get("active")
            ][:30],
            "visits": [
                {
                    key: visit.get(key)
                    for key in visit_fields
                    if visit.get(key) is not None
                }
                for visit in visits[:6]
            ],
        }
        if user["role"] == "patient":
            if next_appointment:
                context["nextAppointment"] = {
                    key: next_appointment[0].get(key)
                    for key in ("date", "startTime", "doctorName", "hospitalName")
                }
        return context

    today = date.today().isoformat()
    if user["role"] == "staff":
        waiting = records_collection("appointments").count_documents(
            {"hospitalId": user["hospitalId"], "date": today, "status": "arrived"}
        )
        return {"waitingCount": waiting}

    waiting = records_collection("appointments").count_documents(
        {"hospitalId": user["hospitalId"], "date": today, "status": "arrived"}
    )
    open_requests = records_collection("patientRequests").count_documents(
        {"hospitalId": user["hospitalId"], "status": {"$ne": "done"}}
    )
    unconfirmed_scans = 0
    for patient in records_collection("patients").find({"hospitalId": user["hospitalId"]}):
        unconfirmed_scans += sum(
            1
            for document in patient.get("documents", [])
            if document.get("status") == "waiting_confirmation"
        )
    return {"stats": {"waiting": waiting, "openRequests": open_requests, "unconfirmedScans": unconfirmed_scans}}


EMERGENCY_PATTERN = re.compile(
    r"(chest pain|heart attack|severe bleeding|unconscious|not breathing|can't breathe|cannot breathe|stroke|suicide|overdose|छाती में दर्द|दिल का दौरा|बेहोश|सांस नहीं|खून बह|छातीत दुख|हृदयविकार|बेशुद्ध|श्वास|रक्तस्राव)",
    re.IGNORECASE,
)
STOP_OR_DOSE_PATTERN = re.compile(
    r"(stop taking|stop my|should i stop|change dose|increase dose|decrease dose|double dose|reduce dose|band kar|band karu|दवा बंद|डोस बदल|गोळी बंद|औषध बंद)",
    re.IGNORECASE,
)


def sse_event(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.post("/api/chat")
def chat(
    body: ChatRequest, user: dict[str, Any] = Depends(require_hospital_user)
) -> StreamingResponse:
    message = body.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Empty message")
    language = body.language if re.fullmatch(r"[a-zA-Z-]{2,16}", body.language) else "en"
    emergency = EMERGENCY_PATTERN.search(message)
    dosage_safety = user["role"] == "patient" and STOP_OR_DOSE_PATTERN.search(message)
    client = None if emergency or dosage_safety else get_ai_client()
    context = (
        build_chat_context(body, user)
        if not emergency and not dosage_safety
        else {}
    )

    def stream_events():
        if emergency:
            text = (
                "यह गंभीर आपात स्थिति हो सकती है। तुरंत 108 पर कॉल करें या नज़दीकी आपातकालीन अस्पताल जाएं।"
                if language == "hi"
                else "ही गंभीर आणीबाणी असू शकते. लगेच 108 वर कॉल करा किंवा जवळच्या आपत्कालीन रुग्णालयात जा."
                if language == "mr"
                else "This may be a medical emergency. Call 108 now or go to the nearest emergency hospital right away."
            )
            yield sse_event({"type": "meta", "emergency": True, "demo": False})
            yield sse_event({"type": "delta", "text": text})
            yield sse_event({"type": "done"})
            return
        if dosage_safety:
            text = (
                "मैं दवा बंद करने या डोस बदलने की सलाह नहीं दे सकता। कृपया अपने डॉक्टर से पूछें।"
                if language == "hi"
                else "मी औषध बंद करण्याचा किंवा डोस बदलण्याचा सल्ला देऊ शकत नाही. कृपया डॉक्टरांना विचारा."
                if language == "mr"
                else "I cannot recommend stopping a medicine or changing a dose. Please ask your doctor."
            )
            yield sse_event({"type": "meta", "emergency": False, "demo": False})
            yield sse_event({"type": "delta", "text": text})
            yield sse_event({"type": "done"})
            return

        lang_label = {
            "hi": "Hindi (simple Devanagari)",
            "mr": "Marathi (simple Devanagari)",
        }.get(language, "English (simple plain words)")
        role_rules = {
            "patient": (
                "Help the patient understand only their own health card, visits, medicines, and app. "
                "Never diagnose or recommend starting, stopping, or changing doses. Never mention doctor-only notes."
            ),
            "doctor": (
                "Help the doctor summarize the authorized patient's record and draft visit notes. "
                "Never claim you saved anything."
            ),
            "staff": (
                "Help front-desk staff with queue and appointments. Never provide clinical advice or content."
            ),
            "hospital_admin": (
                "Help the hospital administrator with schedules and privacy operations. Never expose clinical content."
            ),
        }
        visits = context.get("visits", [])
        sources = [
            {"label": f"From visit {visit.get('date')} · {visit.get('doctorName')}", "visitId": visit.get("id")}
            for visit in visits[:2]
        ]
        yield sse_event({"type": "meta", "demo": False, "emergency": False, "sources": sources})
        try:
            model_stream = client.interactions.create(
                model="gemini-helium",
                input=f"Authorized context JSON:\n{json.dumps(context, ensure_ascii=False)}\n\nUser question:\n{message}",
                system_instruction="\n".join(
                    [
                        f"You are Mediora Assistant. Respond in {lang_label}.",
                        "Keep answers short and plain (maximum five lines unless asked).",
                        'Use only facts in the provided JSON context. If missing, say "Not in the records".',
                        'For emergencies, say "Call 108 now" immediately.',
                        role_rules[user["role"]],
                    ]
                ),
                stream=True,
                store=False,
            )
            for event in model_stream:
                delta = getattr(event, "delta", None)
                if (
                    getattr(event, "event_type", None) == "step.delta"
                    and getattr(delta, "type", None) == "text"
                    and getattr(delta, "text", None)
                ):
                    yield sse_event({"type": "delta", "text": delta.text})
            yield sse_event({"type": "done"})
        except Exception:
            logger.exception("Assistant request failed")
            yield sse_event({"type": "error", "error": "Assistant request failed"})

    return StreamingResponse(
        stream_events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


@app.post("/api/appointments", status_code=status.HTTP_201_CREATED)
def create_appointment(
    appointment: AppointmentRecord, user: dict[str, Any] = Depends(require_hospital_user)
) -> dict[str, Any]:
    payload = appointment.model_dump(mode="json")
    if user["role"] == "patient" and payload["patientId"] != user.get("patientId"):
        raise HTTPException(status_code=403, detail="Patients can only book for themselves")
    patient_scope = add_tenant_scope({"id": payload["patientId"]}, "patients", user)
    if not records_collection("patients").find_one(patient_scope):
        raise HTTPException(status_code=404, detail="Patient record not found")
    if has_appointment_conflict(payload, user):
        raise HTTPException(status_code=409, detail="Doctor already has an appointment in this time slot")
    payload["hospitalId"] = user["hospitalId"]
    try:
        records_collection("appointments").insert_one(payload)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="Appointment already exists") from None
    return payload


@app.put("/api/appointments/{appointment_id}")
def update_appointment(
    appointment_id: str,
    appointment: AppointmentRecord,
    user: dict[str, Any] = Depends(require_hospital_user),
) -> dict[str, Any]:
    if appointment.id != appointment_id:
        raise HTTPException(status_code=400, detail="Path ID does not match appointment ID")
    payload = appointment.model_dump(mode="json")
    existing = records_collection("appointments").find_one(
        add_tenant_scope({"id": appointment_id}, "appointments", user)
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if user["role"] == "patient" and payload["patientId"] != user.get("patientId"):
        raise HTTPException(status_code=403, detail="Patients can only update their own appointments")
    patient_scope = add_tenant_scope({"id": payload["patientId"]}, "patients", user)
    if not records_collection("patients").find_one(patient_scope):
        raise HTTPException(status_code=404, detail="Patient record not found")
    slot_changed = any(
        existing.get(field) != payload[field] for field in ("date", "startTime", "endTime")
    )
    if slot_changed and has_appointment_conflict(payload, user, exclude_id=appointment_id):
        raise HTTPException(status_code=409, detail="Doctor already has an appointment in this time slot")
    payload["hospitalId"] = user["hospitalId"]
    store_record("appointments", appointment_id, payload, user)
    return payload


@app.get("/", include_in_schema=False)
def root() -> dict[str, str]:
    return {"service": "Mediora API", "docs": "/docs"}
