import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import main


class FakeCollection:
    def __init__(self, record=None):
        self.record = record
        self.saved = None

    def find_one(self, query):
        return self.record

    def replace_one(self, query, record, upsert):
        self.saved = record

    def find(self, query):
        return []

    def count_documents(self, query):
        return 0


class FakeDatabase:
    def __init__(self, collection):
        self.collections = collection if isinstance(collection, dict) else {"default": collection}

    def __getitem__(self, name):
        return self.collections.get(name, self.collections.get("default"))


class MutableCollection:
    def __init__(self, records=(), unique_fields=()):
        self.records = [dict(record) for record in records]
        self.unique_fields = unique_fields

    @classmethod
    def matches(cls, record, query):
        for key, value in query.items():
            if key == "$or":
                if not any(cls.matches(record, clause) for clause in value):
                    return False
            elif key == "accessGrants" and "$elemMatch" in value:
                if not any(
                    cls.matches(grant, value["$elemMatch"])
                    for grant in record.get("accessGrants", [])
                ):
                    return False
            elif "." in key:
                parent, child = key.split(".", 1)
                nested = record.get(parent)
                if not isinstance(nested, list) or not any(
                    isinstance(item, dict) and item.get(child) == value
                    for item in nested
                ):
                    return False
            elif isinstance(value, dict) and any(
                operator.startswith("$") for operator in value
            ):
                if "$exists" in value and (key in record) != value["$exists"]:
                    return False
                if "$gt" in value:
                    actual = record.get(key)
                    if actual is None or actual <= value["$gt"]:
                        return False
            elif record.get(key) != value:
                return False
        return True

    def find_one(self, query):
        return next(
            (
                record
                for record in self.records
                if self.matches(record, query)
            ),
            None,
        )

    def find(self, query=None):
        query = query or {}
        return [
            record
            for record in self.records
            if self.matches(record, query)
        ]

    def insert_one(self, record):
        for field in self.unique_fields:
            if record.get(field) is not None and any(
                item.get(field) == record[field] for item in self.records
            ):
                raise DuplicateKeyError("duplicate")
        self.records.append(dict(record))

    def delete_one(self, query):
        self.records = [
            record
            for record in self.records
            if not self.matches(record, query)
        ]

    def update_one(self, query, update):
        record = self.find_one(query)
        if not record:
            return type("UpdateResult", (), {"matched_count": 0})()
        record.update(update.get("$set", {}))
        return type("UpdateResult", (), {"matched_count": 1})()


class UploadCollection:
    def __init__(self):
        self.records = {}

    def find_one(self, query):
        return self.records.get(query["_id"])


class FakeGridIn:
    def __init__(self, collection, file_id, filename, metadata):
        self.collection = collection
        self.file_id = file_id
        self.filename = filename
        self.metadata = metadata
        self.content = bytearray()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        if exc_type is None:
            self.collection.records[self.file_id] = {
                "_id": self.file_id,
                "filename": self.filename,
                "length": len(self.content),
                "metadata": self.metadata,
            }

    def write(self, content):
        self.content.extend(content)


class FakeGridFSBucket:
    def __init__(self, collection):
        self.collection = collection

    def open_upload_stream_with_id(
        self, file_id, filename, metadata, chunk_size_bytes
    ):
        return FakeGridIn(self.collection, file_id, filename, metadata)


class TenantAccessTests(unittest.TestCase):
    def setUp(self):
        self.user = {"id": "doctor-1", "role": "doctor", "hospitalId": "clinic-1"}
        self.original_overrides = main.app.dependency_overrides.copy()
        main.app.dependency_overrides[main.require_user] = lambda: self.user

    def tearDown(self):
        main.app.dependency_overrides.clear()
        main.app.dependency_overrides.update(self.original_overrides)

    def test_doctors_can_list_own_and_patient_granted_records(self):
        scope = main.add_tenant_scope({}, "patients", self.user)
        self.assertEqual(
            scope["$or"][0],
            {"hospitalId": "clinic-1"},
        )
        grant_scope = scope["$or"][1]["accessGrants"]["$elemMatch"]
        self.assertEqual(grant_scope["hospitalId"], "clinic-1")
        self.assertEqual(grant_scope["consentedByUserId"], {"$exists": True})
        self.assertEqual(grant_scope["consentedAt"], {"$exists": True})
        self.assertIsInstance(grant_scope["expiresAt"]["$gt"], datetime)

    def test_doctor_username_lookup_returns_same_hospital_patient_without_creating_records(self):
        users = MutableCollection(
            [
                {
                    "id": "patient-user-1",
                    "username": "existingpatient",
                    "role": "patient",
                    "active": True,
                    "patientId": "patient-1",
                }
            ]
        )
        patients = MutableCollection(
            [
                {
                    "id": "patient-1",
                    "hospitalId": "clinic-1",
                    "healthCard": {"name": "Existing Patient"},
                    "accessGrants": [],
                }
            ]
        )
        database = FakeDatabase({"users": users, "patients": patients})
        client = TestClient(main.app)
        with patch.object(main, "database", database):
            first = client.get("/api/patients/lookup?username=ExistingPatient")
            second = client.get("/api/patients/lookup?username=existingpatient")
        client.close()
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json()["id"], "patient-1")
        self.assertEqual(second.json()["id"], "patient-1")
        self.assertEqual(len(users.records), 1)
        self.assertEqual(len(patients.records), 1)

    def test_doctor_lookup_hides_missing_non_patient_and_ungranted_accounts(self):
        users = MutableCollection(
            [
                {
                    "id": "staff-1",
                    "username": "notapatient",
                    "role": "doctor",
                    "active": True,
                    "patientId": "patient-1",
                },
                {
                    "id": "patient-user-1",
                    "username": "otherclinicpatient",
                    "role": "patient",
                    "active": True,
                    "patientId": "patient-2",
                },
                {
                    "id": "patient-user-2",
                    "username": "expiredgrantpatient",
                    "role": "patient",
                    "active": True,
                    "patientId": "patient-3",
                },
            ]
        )
        patients = MutableCollection(
            [
                {
                    "id": "patient-1",
                    "hospitalId": "clinic-1",
                    "accessGrants": [],
                },
                {
                    "id": "patient-2",
                    "hospitalId": "clinic-2",
                    "accessGrants": [{"hospitalId": "clinic-3"}],
                },
                {
                    "id": "patient-3",
                    "hospitalId": "clinic-2",
                    "accessGrants": [
                        {
                            "hospitalId": "clinic-1",
                            "consentedByUserId": "patient-user-2",
                            "consentedAt": "2025-01-01T00:00:00+00:00",
                            "expiresAt": datetime.now(timezone.utc)
                            - timedelta(days=1),
                        }
                    ],
                },
            ]
        )
        client = TestClient(main.app)
        with patch.object(
            main, "database", FakeDatabase({"users": users, "patients": patients})
        ):
            missing = client.get("/api/patients/lookup?username=unknown")
            wrong_role = client.get("/api/patients/lookup?username=notapatient")
            no_consent = client.get(
                "/api/patients/lookup?username=otherclinicpatient"
            )
            expired_consent = client.get(
                "/api/patients/lookup?username=expiredgrantpatient"
            )
        client.close()
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(wrong_role.status_code, 404)
        self.assertEqual(no_consent.status_code, 404)
        self.assertEqual(expired_consent.status_code, 404)
        self.assertEqual(
            missing.json()["detail"],
            wrong_role.json()["detail"],
        )
        self.assertEqual(
            missing.json()["detail"],
            no_consent.json()["detail"],
        )
        self.assertEqual(
            missing.json()["detail"],
            expired_consent.json()["detail"],
        )

    def test_patient_consent_grant_enables_cross_hospital_lookup_and_can_be_revoked(self):
        users = MutableCollection(
            [
                {
                    "id": "patient-user-1",
                    "username": "consentingpatient",
                    "role": "patient",
                    "active": True,
                    "patientId": "patient-2",
                }
            ]
        )
        patients = MutableCollection(
            [
                {
                    "id": "patient-2",
                    "hospitalId": "clinic-2",
                    "healthCard": {"name": "Consenting Patient"},
                    "accessGrants": [],
                }
            ]
        )
        hospitals = MutableCollection(
            [{"id": "clinic-1", "name": "Clinic One", "active": True}]
        )
        database = FakeDatabase(
            {"users": users, "patients": patients, "hospitals": hospitals}
        )
        client = TestClient(main.app)
        with patch.object(main, "database", database):
            denied = client.get(
                "/api/patients/lookup?username=consentingpatient"
            )
            main.app.dependency_overrides[main.require_user] = lambda: {
                "id": "patient-user-1",
                "role": "patient",
                "hospitalId": "clinic-2",
                "patientId": "patient-2",
            }
            grant_response = client.post(
                "/api/patients/me/access-grants",
                json={
                    "hospitalId": "clinic-1",
                    "doctorName": "Dr. Clinic",
                    "duration": "30_days",
                },
            )
            grant = grant_response.json()
            main.app.dependency_overrides[main.require_user] = lambda: self.user
            allowed = client.get(
                "/api/patients/lookup?username=consentingpatient"
            )
            main.app.dependency_overrides[main.require_user] = lambda: {
                "id": "patient-user-1",
                "role": "patient",
                "hospitalId": "clinic-2",
                "patientId": "patient-2",
            }
            revoked = client.delete(
                f"/api/patients/me/access-grants/{grant['id']}"
            )
            main.app.dependency_overrides[main.require_user] = lambda: self.user
            denied_after_revoke = client.get(
                "/api/patients/lookup?username=consentingpatient"
            )
        client.close()
        self.assertEqual(denied.status_code, 404)
        self.assertEqual(grant_response.status_code, 200)
        self.assertEqual(grant["hospitalName"], "Clinic One")
        self.assertEqual(grant["consentedByUserId"], "patient-user-1")
        self.assertTrue(grant["consentedAt"])
        self.assertTrue(grant["expiresAt"])
        grant_expiry = datetime.fromisoformat(
            grant["expiresAt"].replace("Z", "+00:00")
        )
        self.assertGreater(grant_expiry, datetime.now(timezone.utc) + timedelta(days=29))
        self.assertLess(grant_expiry, datetime.now(timezone.utc) + timedelta(days=31))
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.json()["id"], "patient-2")
        self.assertEqual(revoked.status_code, 204)
        self.assertEqual(denied_after_revoke.status_code, 404)

    def test_admin_reads_are_scoped_to_their_hospital(self):
        self.assertEqual(
            main.add_tenant_scope(
                {}, "staffUsers", {**self.user, "role": "hospital_admin"}
            ),
            {"hospitalId": "clinic-1"},
        )

    def test_platform_and_research_roles_cannot_query_clinical_records(self):
        for role in ("super_admin", "researcher"):
            with self.subTest(role=role):
                with self.assertRaises(main.HTTPException) as raised:
                    main.add_tenant_scope(
                        {}, "patients", {**self.user, "role": role}
                    )
                self.assertEqual(raised.exception.status_code, 403)

    def test_matching_patient_grant_allows_doctor_record_update(self):
        collection = FakeCollection(
            {
                "id": "patient-1",
                "hospitalId": "clinic-2",
                "accessGrants": [{"hospitalId": "clinic-1"}],
            }
        )
        with patch.object(main, "database", FakeDatabase(collection)):
            main.store_record(
                "patients",
                "patient-1",
                {"id": "patient-1", "healthCard": {}, "medicines": []},
                self.user,
            )
        self.assertEqual(collection.saved["id"], "patient-1")

    def test_ungranted_cross_clinic_record_update_is_hidden(self):
        collection = FakeCollection(
            {
                "id": "patient-1",
                "hospitalId": "clinic-2",
                "accessGrants": [{"hospitalId": "clinic-3"}],
            }
        )
        with patch.object(main, "database", FakeDatabase(collection)):
            with self.assertRaises(main.HTTPException) as raised:
                main.store_record(
                    "patients",
                    "patient-1",
                    {"id": "patient-1", "healthCard": {}, "medicines": []},
                    self.user,
                )
        self.assertEqual(raised.exception.status_code, 404)
        self.assertIsNone(collection.saved)

    def test_doctor_cannot_overwrite_a_patient_record_outside_their_scope(self):
        patients = MutableCollection(
            [
                {
                    "id": "patient-2",
                    "hospitalId": "clinic-2",
                    "accessGrants": [],
                }
            ],
            unique_fields=("id",),
        )
        with patch.object(main, "database", FakeDatabase({"patients": patients})):
            with self.assertRaises(main.HTTPException) as raised:
                main.store_record(
                    "patients",
                    "patient-2",
                    {"id": "patient-2", "healthCard": {}, "medicines": []},
                    self.user,
                )
        self.assertEqual(raised.exception.status_code, 404)
        self.assertEqual(patients.records[0]["hospitalId"], "clinic-2")

    def test_doctor_cannot_change_patient_granted_access(self):
        grants = [{"hospitalId": "clinic-1"}]
        collection = FakeCollection(
            {"id": "patient-1", "hospitalId": "clinic-1", "accessGrants": grants}
        )
        with patch.object(main, "database", FakeDatabase(collection)):
            main.store_record(
                "patients",
                "patient-1",
                {
                    "id": "patient-1",
                    "healthCard": {},
                    "medicines": [],
                    "accessGrants": [{"hospitalId": "clinic-3"}],
                },
                self.user,
            )
        self.assertEqual(collection.saved["accessGrants"], grants)

    def test_patient_profile_write_preserves_clinical_and_tenant_fields(self):
        patient = {
            "id": "patient-1",
            "hospitalId": "clinic-1",
            "healthId": "MED-123",
            "phone": "111",
            "healthCard": {
                "name": "Old name",
                "age": 52,
                "sex": "Male",
                "phone": "111",
                "allergies": ["allergy"],
            },
            "medicines": [{"name": "Prescribed medicine"}],
            "visits": [{"id": "visit-1"}],
            "accessGrants": [{"hospitalId": "clinic-2"}],
            "shareAnonymousResearch": True,
        }
        patient_user = {
            "id": "patient-user",
            "role": "patient",
            "hospitalId": "clinic-1",
            "patientId": "patient-1",
        }
        collection = FakeCollection(patient)
        with patch.object(main, "database", FakeDatabase(collection)):
            main.store_record(
                "patients",
                "patient-1",
                {
                    **patient,
                    "hospitalId": "clinic-9",
                    "healthId": "changed-id",
                    "healthCard": {
                        "name": "Updated name",
                        "age": 45,
                        "sex": "Female",
                        "phone": "222",
                        "allergies": [],
                    },
                    "medicines": [],
                    "visits": [],
                    "accessGrants": [],
                    "shareAnonymousResearch": False,
                },
                patient_user,
            )
        self.assertEqual(collection.saved["hospitalId"], "clinic-1")
        self.assertEqual(collection.saved["healthId"], "MED-123")
        self.assertEqual(collection.saved["healthCard"]["name"], "Updated name")
        self.assertEqual(collection.saved["healthCard"]["age"], 45)
        self.assertEqual(collection.saved["healthCard"]["sex"], "Female")
        self.assertEqual(collection.saved["healthCard"]["allergies"], ["allergy"])
        self.assertEqual(collection.saved["medicines"], patient["medicines"])
        self.assertEqual(collection.saved["visits"], patient["visits"])
        self.assertEqual(collection.saved["accessGrants"], patient["accessGrants"])
        self.assertFalse(collection.saved["shareAnonymousResearch"])

    def test_patient_profile_rejects_invalid_age_and_sex(self):
        patient = {
            "id": "patient-1",
            "hospitalId": "clinic-1",
            "healthCard": {"name": "Patient", "age": 30, "sex": "Other"},
            "medicines": [],
        }
        patient_user = {
            "id": "patient-user",
            "role": "patient",
            "hospitalId": "clinic-1",
            "patientId": "patient-1",
        }
        for field_value in (("age", 150), ("age", "unknown"), ("sex", {"malformed": True})):
            with self.subTest(field=field_value[0], value=field_value[1]):
                collection = FakeCollection(patient)
                payload = {
                    **patient,
                    "healthCard": {
                        **patient["healthCard"],
                        field_value[0]: field_value[1],
                    },
                }
                with patch.object(main, "database", FakeDatabase(collection)):
                    with self.assertRaises(main.HTTPException) as raised:
                        main.store_record(
                            "patients", "patient-1", payload, patient_user
                        )
                self.assertEqual(raised.exception.status_code, 422)
                self.assertIsNone(collection.saved)

    def test_hospital_record_creation_ignores_client_hospital_id(self):
        collection = FakeCollection()
        with patch.object(main, "database", FakeDatabase(collection)):
            main.store_record(
                "appointments",
                "appointment-1",
                {
                    "id": "appointment-1",
                    "hospitalId": "clinic-9",
                    "patientId": "patient-1",
                },
                self.user,
            )
        self.assertEqual(collection.saved["hospitalId"], "clinic-1")

    def test_patient_query_is_pinned_to_linked_patient_id(self):
        patient_user = {
            "id": "patient-user",
            "role": "patient",
            "hospitalId": "clinic-1",
            "patientId": "patient-1",
        }
        self.assertEqual(
            main.add_tenant_scope({"id": "patient-2"}, "patients", patient_user),
            {"id": "patient-1"},
        )

    def test_patient_cannot_change_path_id_to_read_or_write_another_record(self):
        main.app.dependency_overrides[main.require_user] = lambda: {
            "id": "patient-user",
            "role": "patient",
            "hospitalId": "clinic-1",
            "patientId": "patient-1",
        }
        client = TestClient(main.app)
        response = client.put(
            "/api/patients/patient-2",
            json={
                "id": "patient-2",
                "phone": "555",
                "healthCard": {},
                "medicines": [],
            },
        )
        client.close()
        self.assertEqual(response.status_code, 403)

    def test_patient_self_registration_creates_a_unique_linked_profile(self):
        users = MutableCollection(unique_fields=("username", "id", "patientId"))
        patients = MutableCollection(unique_fields=("id",))
        hospitals = MutableCollection(
            [{"id": "clinic-1", "name": "Clinic", "active": True}]
        )
        database = FakeDatabase(
            {"users": users, "patients": patients, "hospitals": hospitals}
        )
        body = main.PatientSignup(
            username="newpatient",
            password="long-enough-password",
            name="New Patient",
            phone="555",
            hospitalId="clinic-1",
        )
        response = main.Response()
        with (
            patch.object(main, "database", database),
            patch.object(main, "JWT_SECRET_KEY", "a" * 40),
        ):
            result = main.register_patient(body, response)
        saved_user = users.find_one({"username": "newpatient"})
        linked_record = patients.find_one({"id": saved_user["patientId"]})
        self.assertEqual(result["user"]["role"], "patient")
        self.assertEqual(saved_user["hospitalId"], "clinic-1")
        self.assertEqual(linked_record["hospitalId"], "clinic-1")
        self.assertFalse(linked_record["shareAnonymousResearch"])
        self.assertTrue(response.headers.get("set-cookie"))
        with patch.object(main, "database", database):
            with self.assertRaises(main.HTTPException) as raised:
                main.register_patient(body, main.Response())
        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual(len(users.records), 1)
        self.assertEqual(len(patients.records), 1)

    def test_hospital_admin_cannot_choose_another_hospital_for_new_users(self):
        users = MutableCollection(unique_fields=("username", "id", "patientId"))
        hospitals = MutableCollection(
            [
                {"id": "clinic-1", "name": "Clinic One", "active": True},
                {"id": "clinic-2", "name": "Clinic Two", "active": True},
            ]
        )
        database = FakeDatabase(
            {
                "users": users,
                "hospitals": hospitals,
                "patients": MutableCollection(),
                "staffUsers": MutableCollection(),
            }
        )
        body = main.AccountCreate(
            username="clinicresearcher",
            password="long-enough-password",
            name="Researcher",
            role="researcher",
            phone="555",
            hospitalId="clinic-2",
        )
        with patch.object(main, "database", database):
            created = main.create_account(
                body,
                {
                    "id": "admin-1",
                    "role": "hospital_admin",
                    "hospitalId": "clinic-1",
                    "hospitalName": "Clinic One",
                },
            )
        self.assertEqual(created["hospitalId"], "clinic-1")
        self.assertEqual(users.find_one({"username": "clinicresearcher"})["hospitalId"], "clinic-1")

    def test_only_super_admin_can_provision_hospital_administrators(self):
        body = main.AccountCreate(
            username="newhospitaladmin",
            password="long-enough-password",
            name="Hospital Admin",
            role="hospital_admin",
            phone="555",
            hospitalId="clinic-1",
        )
        with self.assertRaises(main.HTTPException) as raised:
            main.create_account(
                body,
                {
                    "id": "hospital-admin-1",
                    "role": "hospital_admin",
                    "hospitalId": "clinic-1",
                    "hospitalName": "Clinic",
                },
            )
        self.assertEqual(raised.exception.status_code, 403)

    def test_patient_registration_rejects_inactive_hospital(self):
        users = MutableCollection(unique_fields=("username", "id", "patientId"))
        database = FakeDatabase(
            {
                "users": users,
                "patients": MutableCollection(unique_fields=("id",)),
                "hospitals": MutableCollection(
                    [{"id": "clinic-1", "name": "Clinic", "active": False}]
                ),
            }
        )
        body = main.PatientSignup(
            username="newpatient",
            password="long-enough-password",
            name="New Patient",
            phone="555",
            hospitalId="clinic-1",
        )
        with patch.object(main, "database", database):
            with self.assertRaises(main.HTTPException) as raised:
                main.register_patient(body, main.Response())
        self.assertEqual(raised.exception.status_code, 404)
        self.assertEqual(users.records, [])

    def test_unlinked_file_is_only_available_to_its_uploader(self):
        collection = FakeCollection(
            {"_id": "file-1", "metadata": {"ownerId": "doctor-1"}}
        )
        with patch.object(main, "database", FakeDatabase({"uploads.files": collection})):
            self.assertEqual(
                main.get_authorized_file("file-1", self.user)[0]["_id"],
                "file-1",
            )
            with self.assertRaises(main.HTTPException) as raised:
                main.get_authorized_file(
                    "file-1", {**self.user, "id": "doctor-2"}
                )
        self.assertEqual(raised.exception.status_code, 404)

    def test_patient_assistant_context_uses_linked_patient_and_hides_treatment(self):
        patient = {
            "id": "patient-1",
            "hospitalId": "clinic-1",
            "healthCard": {"name": "Patient"},
            "visits": [{"id": "visit-1", "treatmentGiven": "restricted note"}],
        }
        collections = {
            "patients": FakeCollection(patient),
            "appointments": FakeCollection(),
        }
        request = main.ChatRequest(message="summarize", patientId="patient-2")
        with patch.object(main, "database", FakeDatabase(collections)):
            context = main.build_chat_context(
                request,
                {
                    "id": "patient-user",
                    "role": "patient",
                    "patientId": "patient-1",
                    "hospitalId": "clinic-1",
                },
            )
        self.assertEqual(context["patientName"], "Patient")
        self.assertNotIn("treatmentGiven", context["visits"][0])

    def test_file_upload_persists_metadata_and_bytes_in_gridfs(self):
        files_collection = UploadCollection()
        database = FakeDatabase({"uploads.files": files_collection})
        bucket = FakeGridFSBucket(files_collection)
        client = TestClient(main.app)
        with (
            patch.object(main, "database", database),
            patch.object(main, "files_bucket", return_value=bucket),
        ):
            response = client.post(
                "/api/files",
                data={"pageCount": "2"},
                files={"file": ("scan.pdf", b"%PDF-1.4 test", "application/pdf")},
            )
        client.close()
        self.assertEqual(response.status_code, 200)
        response_data = response.json()
        saved = files_collection.records[response_data["id"]]
        self.assertEqual(response_data["fileName"], "scan.pdf")
        self.assertEqual(saved["length"], len(b"%PDF-1.4 test"))
        self.assertEqual(saved["metadata"]["ownerId"], "doctor-1")

    def test_translate_returns_unavailable_without_ai_key(self):
        client = TestClient(main.app)
        with patch.object(main, "GEMINI_API_KEY", ""):
            response = client.post(
                "/api/translate",
                json={"texts": {"main": "some note"}, "targetLang": "hi"},
            )
        client.close()
        self.assertEqual(response.status_code, 503)

    def test_hospital_user_cannot_open_platform_admin_api(self):
        client = TestClient(main.app)
        response = client.get("/api/super-admin/overview")
        client.close()
        self.assertEqual(response.status_code, 403)

    def test_researcher_cannot_open_clinical_bootstrap(self):
        main.app.dependency_overrides[main.require_user] = lambda: {
            "id": "researcher-1",
            "role": "researcher",
            "hospitalId": "clinic-1",
            "hospitalName": "Clinic",
        }
        client = TestClient(main.app)
        response = client.get("/api/bootstrap")
        client.close()
        self.assertEqual(response.status_code, 403)


if __name__ == "__main__":
    unittest.main()
