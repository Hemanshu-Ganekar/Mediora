import { jsPDF } from 'jspdf';
import { ExportJob, Patient } from '../types';
import { computePatientStatus } from './patientClinical';
import { visitIsoDate } from './search';

export function maskPhoneLast4(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length <= 4) return phone;
  return `•••••• ${digits.slice(-4)}`;
}

function csvCell(val: unknown): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportPatientsCsv(
  patients: Patient[],
  sections: ExportJob['sections'],
  hospitalName: string
): void {
  const headers: string[] = ['Health ID', 'Name', 'Phone (Masked)', 'Hospital', 'Export Date'];
  if (sections.healthCard) {
    headers.push('Age', 'Sex', 'Blood Group', 'Status', 'Allergies', 'Long-term Conditions', 'BP', 'Sugar', 'Weight', 'SpO2');
  }
  if (sections.medicines) {
    headers.push('Current Medicines');
  }
  if (sections.visits) {
    headers.push('Visit History');
  }
  if (sections.reports) {
    headers.push('Reports List');
  }

  const exportDate = todayIso();
  const rows: string[] = [headers.map(csvCell).join(',')];

  for (const p of patients) {
    const hc = p.healthCard;
    const st = computePatientStatus(p);
    const cols: unknown[] = [p.healthId, hc.name, maskPhoneLast4(p.phone), hospitalName, exportDate];

    if (sections.healthCard) {
      cols.push(
        hc.age,
        hc.sex,
        hc.bloodGroup,
        st.status,
        hc.allergies.join('; '),
        hc.longTermConditions.join('; '),
        hc.latestVitals.bp,
        hc.latestVitals.sugar,
        hc.latestVitals.weight,
        hc.latestVitals.spo2
      );
    }
    if (sections.medicines) {
      const meds = p.medicines
        .filter((m) => m.active)
        .map((m) => `${m.name} ${m.dose} (${m.frequency})`)
        .join('; ');
      cols.push(meds);
    }
    if (sections.visits) {
      const visits = p.visits
        .map((v) => `${visitIsoDate(v)}: ${v.reason} - ${v.whatWasFound} (${v.doctorName})`)
        .join(' | ');
      cols.push(visits);
    }
    if (sections.reports) {
      const reps = p.documents
        .map((d) => `${visitIsoDate(d)}: ${d.title} [${d.status}]`)
        .join(' | ');
      cols.push(reps);
    }

    rows.push(cols.map(csvCell).join(','));
  }

  // UTF-8 with BOM so Excel opens Hindi/Marathi Devanagari correctly
  const bom = '\uFEFF';
  const blob = new Blob([bom + rows.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerBlobDownload(blob, `patients-${exportDate}.csv`);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text || '').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : ['—'];
}

function createA4Canvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; W: number; H: number } {
  const W = 1240; // ~150 DPI A4 width
  const H = 1754; // ~150 DPI A4 height
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  return { canvas, ctx, W, H };
}

function drawWatermarkAndHeader(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  hospitalName: string,
  doctorName: string,
  confidentialLabel: string,
  pageNum: number,
  totalPages: number
) {
  // Subtle diagonal watermark
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.font = 'bold 110px "Noto Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = 'rgba(21, 26, 24, 0.035)';
  ctx.textAlign = 'center';
  ctx.fillText(confidentialLabel.toUpperCase(), 0, 0);
  ctx.restore();

  // Top Header Strip
  ctx.fillStyle = '#EEF2EC';
  ctx.fillRect(0, 0, W, 118);

  ctx.fillStyle = '#151A18';
  ctx.font = 'bold 30px "Noto Sans", "Noto Sans Devanagari", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(hospitalName, 64, 56);

  ctx.fillStyle = '#5A655F';
  ctx.font = '20px "Noto Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText(`${doctorName} · ${todayIso()}`, 64, 90);

  // Confidential pill
  ctx.fillStyle = '#151A18';
  ctx.beginPath();
  ctx.roundRect(W - 264, 38, 200, 44, 22);
  ctx.fill();
  ctx.fillStyle = '#C6F432';
  ctx.font = 'bold 18px "Noto Sans", "Noto Sans Devanagari", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(confidentialLabel, W - 164, 67);

  // Footer
  ctx.strokeStyle = '#DCE4DE';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, H - 82);
  ctx.lineTo(W - 64, H - 82);
  ctx.stroke();

  ctx.fillStyle = '#65706A';
  ctx.font = '18px "Noto Sans", "Noto Sans Devanagari", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Mediora · Confidential patient record', 64, H - 44);
  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNum} of ${totalPages}`, W - 64, H - 44);
  ctx.textAlign = 'left';
}

export async function exportPatientsPdf(
  patients: Patient[],
  sections: ExportJob['sections'],
  opts: {
    hospitalName: string;
    doctorName: string;
    confidentialLabel?: string;
    onProgress?: (pct: number) => void;
  }
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const confidential = opts.confidentialLabel || 'Confidential';
  const hasCover = patients.length > 1;
  const totalPages = (hasCover ? 1 : 0) + patients.length;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let pageNum = 0;

  if (hasCover) {
    pageNum += 1;
    const { canvas, ctx, W, H } = createA4Canvas();
    drawWatermarkAndHeader(ctx, W, H, opts.hospitalName, opts.doctorName, confidential, pageNum, totalPages);

    ctx.fillStyle = '#151A18';
    ctx.font = 'bold 54px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText('Patient Records Export', 64, 320);

    ctx.fillStyle = '#5A655F';
    ctx.font = '26px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(`${patients.length} patients included · ${todayIso()}`, 64, 380);

    const includedLabels = [
      sections.healthCard ? 'Health card summary' : null,
      sections.medicines ? 'Current medicines' : null,
      sections.visits ? 'Visit history' : null,
      sections.reports ? 'Reports list' : null,
    ].filter(Boolean);

    ctx.fillStyle = '#F4F8F4';
    ctx.beginPath();
    ctx.roundRect(64, 440, W - 128, 170, 24);
    ctx.fill();

    ctx.fillStyle = '#151A18';
    ctx.font = 'bold 24px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText('Included sections:', 96, 495);
    ctx.fillStyle = '#1D6B39';
    ctx.font = '22px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(includedLabels.join('  ·  ') || 'Basic identity', 96, 545);

    // Table of contents
    let y = 680;
    ctx.fillStyle = '#151A18';
    ctx.font = 'bold 24px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText('Included Patients', 64, y);
    y += 42;
    ctx.font = '20px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    patients.slice(0, 26).forEach((p, idx) => {
      ctx.fillStyle = '#151A18';
      ctx.fillText(`${idx + 1}. ${p.healthCard.name}`, 64, y);
      ctx.fillStyle = '#65706A';
      ctx.fillText(`${p.healthId} · ${maskPhoneLast4(p.phone)}`, 580, y);
      y += 34;
    });
    if (patients.length > 26) {
      ctx.fillStyle = '#65706A';
      ctx.fillText(`+${patients.length - 26} more patients`, 64, y + 10);
    }

    pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    opts.onProgress?.(Math.round((pageNum / totalPages) * 100));
    await new Promise((r) => setTimeout(r, 0));
  }

  for (let i = 0; i < patients.length; i++) {
    const p = patients[i];
    const hc = p.healthCard;
    const st = computePatientStatus(p);
    pageNum += 1;
    if (pageNum > 1) pdf.addPage();

    const { canvas, ctx, W, H } = createA4Canvas();
    drawWatermarkAndHeader(ctx, W, H, opts.hospitalName, opts.doctorName, confidential, pageNum, totalPages);

    let y = 178;

    // Patient Title
    ctx.fillStyle = '#151A18';
    ctx.font = 'bold 40px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(hc.name, 64, y);
    y += 40;

    ctx.fillStyle = '#5A655F';
    ctx.font = '22px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillText(
      `${p.healthId} · ${hc.age} ${hc.sex} · Blood ${hc.bloodGroup} · ${maskPhoneLast4(p.phone)} · Status: ${st.status.toUpperCase()}`,
      64,
      y
    );
    y += 42;

    // Red Allergies box
    if (hc.allergies.length > 0) {
      ctx.fillStyle = '#FEE2E2';
      ctx.beginPath();
      ctx.roundRect(64, y - 8, W - 128, 56, 14);
      ctx.fill();
      ctx.fillStyle = '#B42318';
      ctx.font = 'bold 24px "Noto Sans", "Noto Sans Devanagari", sans-serif';
      ctx.fillText(`Allergies: ${hc.allergies.join(', ')}`, 86, y + 29);
      y += 74;
    }

    const drawSectionHeading = (title: string) => {
      if (y > H - 200) return;
      ctx.fillStyle = '#151A18';
      ctx.font = 'bold 25px "Noto Sans", "Noto Sans Devanagari", sans-serif';
      ctx.fillText(title, 64, y);
      y += 10;
      ctx.strokeStyle = '#C6F432';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.lineTo(260, y);
      ctx.stroke();
      y += 32;
    };

    if (sections.healthCard) {
      drawSectionHeading('Health Card Summary');
      ctx.fillStyle = '#151A18';
      ctx.font = '21px "Noto Sans", "Noto Sans Devanagari", sans-serif';
      ctx.fillText(
        `Conditions: ${hc.longTermConditions.join(', ') || 'None'}`,
        64,
        y
      );
      y += 34;
      ctx.fillText(
        `Latest Vitals: BP ${hc.latestVitals.bp || '--'} · Sugar ${hc.latestVitals.sugar || '--'} · Weight ${hc.latestVitals.weight || '--'} · SpO2 ${hc.latestVitals.spo2 || '--'}`,
        64,
        y
      );
      y += 34;
      ctx.fillText(
        `Emergency contact: ${hc.emergencyContact.name} (${maskPhoneLast4(hc.emergencyContact.phone)})`,
        64,
        y
      );
      y += 48;
    }

    if (sections.medicines) {
      drawSectionHeading('Current Medicines');
      const activeMeds = p.medicines.filter((m) => m.active);
      ctx.font = '20px "Noto Sans", "Noto Sans Devanagari", sans-serif';
      if (activeMeds.length === 0) {
        ctx.fillStyle = '#65706A';
        ctx.fillText('No active medicines.', 64, y);
        y += 34;
      } else {
        for (const m of activeMeds.slice(0, 10)) {
          if (y > H - 150) break;
          ctx.fillStyle = '#151A18';
          ctx.fillText(`• ${m.name} ${m.dose} — ${m.frequency} (${m.forWhat})`, 76, y);
          y += 32;
        }
      }
      y += 24;
    }

    if (sections.visits) {
      drawSectionHeading('Visit History');
      ctx.font = '20px "Noto Sans", "Noto Sans Devanagari", sans-serif';
      if (p.visits.length === 0) {
        ctx.fillStyle = '#65706A';
        ctx.fillText('No visits recorded.', 64, y);
        y += 32;
      } else {
        for (const v of p.visits.slice(0, 8)) {
          if (y > H - 160) break;
          const summary = `${v.date} · ${v.hospitalName} (${v.doctorName}): ${v.reason} — ${v.whatWasFound}`;
          const lines = wrapCanvasText(ctx, summary, W - 150);
          ctx.fillStyle = '#151A18';
          for (const ln of lines) {
            if (y > H - 140) break;
            ctx.fillText(ln, 76, y);
            y += 28;
          }
          y += 8;
        }
      }
      y += 20;
    }

    if (sections.reports) {
      drawSectionHeading('Reports List');
      ctx.font = '20px "Noto Sans", "Noto Sans Devanagari", sans-serif';
      if (p.documents.length === 0) {
        ctx.fillStyle = '#65706A';
        ctx.fillText('No reports uploaded.', 64, y);
        y += 32;
      } else {
        for (const d of p.documents.slice(0, 8)) {
          if (y > H - 130) break;
          ctx.fillStyle = '#151A18';
          ctx.fillText(`• ${d.date} · ${d.title} (${d.status})`, 76, y);
          y += 30;
        }
      }
    }

    pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
    opts.onProgress?.(Math.round((pageNum / totalPages) * 100));
    await new Promise((r) => setTimeout(r, 0));
  }

  pdf.save(`patients-${todayIso()}.pdf`);
}

export async function exportSummaryReportPdf(
  title: string,
  subtitle: string,
  rows: Array<{ label: string; value: string }>,
  footerNote: string
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  const { canvas, ctx, W, H } = createA4Canvas();
  drawWatermarkAndHeader(ctx, W, H, subtitle, 'Hospital Admin', 'Summary', 1, 1);

  ctx.fillStyle = '#151A18';
  ctx.font = 'bold 42px "Noto Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText(title, 64, 210);

  let y = 300;
  for (const r of rows) {
    ctx.fillStyle = '#F4F8F4';
    ctx.beginPath();
    ctx.roundRect(64, y - 34, W - 128, 68, 16);
    ctx.fill();

    ctx.fillStyle = '#5A655F';
    ctx.font = '24px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(r.label, 96, y + 10);

    ctx.fillStyle = '#151A18';
    ctx.font = 'bold 28px "Noto Sans", "Noto Sans Devanagari", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(r.value, W - 96, y + 10);
    y += 88;
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#65706A';
  ctx.font = '20px "Noto Sans", "Noto Sans Devanagari", sans-serif';
  ctx.fillText(footerNote, 64, y + 40);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297);
  pdf.save(`hospital-summary-${todayIso()}.pdf`);
}
