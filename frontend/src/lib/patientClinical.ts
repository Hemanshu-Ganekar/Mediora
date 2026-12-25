import { Patient, PatientStatus } from '../types';

export function hasAllergyConflict(patient: Patient): string | null {
  const allergies = patient.healthCard.allergies.map((allergy) => allergy.toLowerCase());
  if (allergies.length === 0) return null;
  for (const medicine of patient.medicines) {
    if (!medicine.active) continue;
    const medicineName = medicine.name.toLowerCase();
    for (const allergy of allergies) {
      if (
        medicineName.includes(allergy) ||
        (allergy.includes('penicillin') &&
          (medicineName.includes('amox') ||
            medicineName.includes('ampicillin') ||
            medicineName.includes('augmentin'))) ||
        (allergy.includes('sulfa') && medicineName.includes('sulf'))
      ) {
        return `${medicine.name} conflicts with ${allergy} allergy`;
      }
    }
  }
  return null;
}

export function computePatientStatus(patient: Patient): {
  status: PatientStatus;
  reason: string;
} {
  if (patient.statusOverride) {
    return {
      status: patient.statusOverride.status,
      reason: patient.statusOverride.reason,
    };
  }

  const conflict = hasAllergyConflict(patient);
  if (conflict) return { status: 'urgent', reason: conflict };

  const bpMatch = patient.healthCard.latestVitals.bp.match(/(\d+)\s*\/\s*(\d+)/);
  const systolic = bpMatch ? Number(bpMatch[1]) : 0;
  const diastolic = bpMatch ? Number(bpMatch[2]) : 0;
  const sugar = Number(patient.healthCard.latestVitals.sugar.replace(/\D/g, '')) || 0;
  const spo2 = Number(patient.healthCard.latestVitals.spo2.replace(/\D/g, '')) || 99;

  if (systolic >= 160 || diastolic >= 100 || sugar >= 260 || (spo2 > 0 && spo2 < 92)) {
    if (systolic >= 160 || diastolic >= 100) {
      return { status: 'urgent', reason: `BP very high (${patient.healthCard.latestVitals.bp})` };
    }
    if (spo2 > 0 && spo2 < 92) {
      return { status: 'urgent', reason: `Low oxygen (${patient.healthCard.latestVitals.spo2})` };
    }
    return { status: 'urgent', reason: `Sugar very high (${sugar})` };
  }

  const flaggedMismatches = patient.documents.reduce(
    (count, document) => count + (document.fieldFlags?.filter((flag) => !flag.resolved).length || 0),
    0
  );
  if (flaggedMismatches > 0) {
    return { status: 'watch', reason: `${flaggedMismatches} field flagged for review` };
  }

  const missedTotal = patient.medicines
    .filter((medicine) => medicine.active)
    .reduce((count, medicine) => count + medicine.missedThisWeek, 0);
  const waitingDocs = patient.documents.filter(
    (document) => document.status === 'waiting_confirmation' || document.status === 'not_read'
  ).length;

  if (systolic >= 140 || diastolic >= 90) {
    return { status: 'watch', reason: `BP slightly high (${patient.healthCard.latestVitals.bp})` };
  }
  if (sugar >= 160) return { status: 'watch', reason: `Sugar high (${sugar})` };
  if (missedTotal >= 3) return { status: 'watch', reason: `${missedTotal} missed doses this week` };
  if (waitingDocs > 0) return { status: 'watch', reason: `${waitingDocs} report waiting to confirm` };
  return { status: 'stable', reason: 'All checks normal' };
}
