import type { HealthDocument, Visit } from '../types';

// Devanagari / transliterated multilingual alias dictionary for typo-tolerant search
const MULTILINGUAL_ALIASES: Record<string, string[]> = {
  fever: ['ताप', 'बुखार', 'bukhar', 'taap', 'jwar', 'ज्वर'],
  bp: ['रक्तदाब', 'बीपी', 'blood pressure', 'high bp', 'hypertension'],
  sugar: ['शुगर', 'मधुमेह', 'साखर', 'diabetes', 'glucose', 'hba1c', 'fasting'],
  cough: ['खांसी', 'खोकला', 'khansi', 'khokla', 'cold', 'सर्दी'],
  throat: ['गला', 'घसा', 'infection'],
  thyroid: ['थायराइड', 'थायरॉईड', 'tsh'],
  cholesterol: ['कोलेस्ट्रॉल', 'कोलेस्टरॉल', 'heart', 'हृदय', 'cardiac'],
  acidity: ['एसिडिटी', 'गॅस', 'stomach', 'पोट'],
  knee: ['गुडघा', 'घुटना', 'joint', 'pain', 'दर्द', 'दुखी'],
  iron: ['लोह', 'आयरन', 'hemoglobin', 'hb', 'tired', 'थकान', 'थकवा'],
  city: ['सिटी', 'hospital', 'अस्पताल', 'रुग्णालय'],
  pune: ['पुणे', 'kothrud', 'कोथरूड'],
  mumbai: ['मुंबई', 'andheri', 'अंधेरी'],
  sahyadri: ['सह्याद्री', 'clinic', 'क्लिनिक'],
  janata: ['जनता'],
  dec: ['december', 'दिसंबर', 'डिसेंबर'],
  nov: ['november', 'नवंबर', 'नोव्हेंबर'],
  oct: ['october', 'अक्टूबर', 'ऑक्टोबर'],
  sep: ['september', 'सितंबर', 'सप्टेंबर'],
  rao: ['राव', 'ananya', 'अनन्या'],
  joshi: ['जोशी', 'rohan', 'रोहन'],
  deshmukh: ['देशमुख', 'kabir', 'कबीर'],
  nair: ['नायर', 'meera', 'मीरा'],
  paracetamol: ['पैरासिटामोल', 'पॅरासिटामॉल', 'crocin'],
  metformin: ['मेटफॉर्मिन'],
  telma: ['टेल्मा'],
  atorva: ['एटोर्वा', 'अ‍ॅटोर्वा'],
  aspirin: ['एस्पिरिन', 'अ‍ॅस्पिरिन'],
};

export function normalizeQuery(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/[·,.\-/()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandTokenAliases(token: string): string[] {
  const out = new Set<string>([token]);
  for (const [canon, aliases] of Object.entries(MULTILINGUAL_ALIASES)) {
    const all = [canon, ...aliases].map((s) => s.toLowerCase());
    if (all.some((a) => a === token || (token.length >= 3 && a.includes(token)))) {
      all.forEach((a) => out.add(a));
    }
  }
  return Array.from(out);
}

function levenshtein(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function fuzzyMatchesText(query: string, haystack: string): boolean {
  const qNorm = normalizeQuery(query);
  if (!qNorm) return true;
  const hNorm = normalizeQuery(haystack);
  if (!hNorm) return false;
  if (hNorm.includes(qNorm)) return true;

  const hWords = hNorm.split(' ');
  const qTokens = qNorm.split(' ').filter(Boolean);

  return qTokens.every((token) => {
    const candidates = expandTokenAliases(token);
    return candidates.some((cand) => {
      if (hNorm.includes(cand)) return true;
      if (cand.length >= 4) {
        const maxDist = cand.length >= 7 ? 2 : 1;
        return hWords.some((w) => w.length >= 3 && levenshtein(cand, w) <= maxDist);
      }
      return false;
    });
  });
}

export function visitToSearchableText(v: Visit, docs: HealthDocument[] = []): string {
  const linkedDocs = docs.filter((d) => v.attachedDocumentIds.includes(d.id));
  const docText = linkedDocs
    .map((d) =>
      [
        d.title,
        d.rawTextSearchable || '',
        d.parsedFields.originalText || '',
        d.parsedFields.hospital,
        d.parsedFields.doctor.name,
        d.parsedFields.reason,
        ...d.parsedFields.diagnoses,
        ...d.parsedFields.medicines.map((m) => m.name),
        ...d.parsedFields.labs.map((l) => `${l.name} ${l.value}`),
      ].join(' ')
    )
    .join(' ');

  return [
    v.hospitalName,
    v.doctorName,
    v.doctorSpeciality,
    v.reason,
    v.whatWasFound,
    v.treatmentGiven,
    v.date,
    v.isoDate || '',
    v.isoDate?.startsWith('2026') ? '2026' : '',
    ...v.testsDone.map((t) => `${t.name} ${t.value}`),
    ...v.medicinesChanged.map((m) => `${m.name} ${m.forWhat}`),
    docText,
  ].join(' ');
}

export function docToSearchableText(d: HealthDocument): string {
  return [
    d.title,
    d.type.replace('_', ' '),
    d.date,
    d.isoDate || '',
    d.hospitalName,
    d.doctorName,
    d.originalMeta?.fileName || '',
    d.rawTextSearchable || '',
    d.parsedFields.originalText || '',
    d.parsedFields.reason,
    ...d.parsedFields.diagnoses,
    ...d.parsedFields.medicines.map((m) => `${m.name} ${m.forWhat}`),
    ...d.parsedFields.labs.map((l) => `${l.name} ${l.value}`),
  ].join(' ');
}

export interface SearchSuggestion {
  category: 'hospital' | 'doctor' | 'illness' | 'medicine';
  value: string;
  label: string;
  sublabel?: string;
}

export function buildGroupedSuggestions(
  query: string,
  visits: Visit[],
  docs: HealthDocument[] = []
): Record<'hospital' | 'doctor' | 'illness' | 'medicine', SearchSuggestion[]> {
  const hospitalMap = new Map<string, SearchSuggestion>();
  const doctorMap = new Map<string, SearchSuggestion>();
  const illnessMap = new Map<string, SearchSuggestion>();
  const medicineMap = new Map<string, SearchSuggestion>();

  for (const v of visits) {
    const hKey = v.hospitalId || v.hospitalName;
    if (v.hospitalName && !hospitalMap.has(hKey)) {
      hospitalMap.set(hKey, {
        category: 'hospital',
        value: v.hospitalName,
        label: v.hospitalName,
      });
    }
    if (v.doctorName && !doctorMap.has(v.doctorName)) {
      doctorMap.set(v.doctorName, {
        category: 'doctor',
        value: v.doctorName,
        label: v.doctorName,
        sublabel: v.doctorSpeciality,
      });
    }
    if (v.whatWasFound && !illnessMap.has(v.whatWasFound)) {
      illnessMap.set(v.whatWasFound, {
        category: 'illness',
        value: v.whatWasFound,
        label: v.whatWasFound,
      });
    }
    if (v.reason && !illnessMap.has(v.reason)) {
      illnessMap.set(v.reason, {
        category: 'illness',
        value: v.reason,
        label: v.reason,
      });
    }
    for (const m of v.medicinesChanged) {
      if (m.name && !medicineMap.has(m.name)) {
        medicineMap.set(m.name, {
          category: 'medicine',
          value: m.name,
          label: m.name,
          sublabel: m.forWhat,
        });
      }
    }
  }

  for (const d of docs) {
    const hKey = d.hospitalId || d.hospitalName;
    if (d.hospitalName && !hospitalMap.has(hKey)) {
      hospitalMap.set(hKey, {
        category: 'hospital',
        value: d.hospitalName,
        label: d.hospitalName,
      });
    }
    if (d.doctorName && d.doctorName !== 'Pending' && !doctorMap.has(d.doctorName)) {
      doctorMap.set(d.doctorName, {
        category: 'doctor',
        value: d.doctorName,
        label: d.doctorName,
      });
    }
    for (const m of d.parsedFields.medicines || []) {
      if (m.name && !medicineMap.has(m.name)) {
        medicineMap.set(m.name, {
          category: 'medicine',
          value: m.name,
          label: m.name,
          sublabel: m.forWhat,
        });
      }
    }
  }

  const filterMax3 = (items: SearchSuggestion[]) =>
    items
      .filter((item) =>
        !query.trim()
          ? true
          : fuzzyMatchesText(query, `${item.label} ${item.sublabel || ''}`)
      )
      .slice(0, 3);

  return {
    hospital: filterMax3(Array.from(hospitalMap.values())),
    doctor: filterMax3(Array.from(doctorMap.values())),
    illness: filterMax3(Array.from(illnessMap.values())),
    medicine: filterMax3(Array.from(medicineMap.values())),
  };
}

export function splitHighlightParts(
  text: string,
  query: string
): Array<{ text: string; match: boolean }> {
  const safeText = text || '';
  const qTokens = normalizeQuery(query)
    .split(' ')
    .filter((t) => t.length >= 2);
  if (qTokens.length === 0 || !safeText) return [{ text: safeText, match: false }];

  const escaped = qTokens
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = safeText.split(re);
  return parts
    .filter((p) => p.length > 0)
    .map((p) => ({
      text: p,
      match: qTokens.some((t) => p.toLowerCase() === t.toLowerCase()),
    }));
}

export function visitIsoDate(v: { isoDate?: string; date: string }): string {
  if (v.isoDate) return v.isoDate;
  const parsed = Date.parse(`${v.date} 2026`);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return '2026-01-01';
}
