import type { FileMeta } from '../types';
import { apiUrl } from './api';

const IDB_NAME = 'mediora-original-files';
const IDB_STORE = 'files';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readFromIdb(id: string): Promise<{ blob: Blob; meta: FileMeta } | null> {
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return 'sha256-unavailable';
}

export async function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export async function estimateLocalPdfPages(file: File): Promise<number> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return 1;
  }
  try {
    const text = await file.text();
    const matches = text.match(/\/Type\s*\/Page(?![sA-Za-z])/g);
    return matches && matches.length > 0 ? matches.length : 1;
  } catch {
    return 1;
  }
}

export const ACCEPTED_DOC_MIME_LIST = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
  'image/bmp',
  'image/tiff',
  'application/pdf',
].join(',');

export const ACCEPTED_DOC_EXTENSIONS =
  '.jpg,.jpeg,.png,.webp,.heic,.heif,.gif,.bmp,.tiff,.tif,.pdf';

export function isHeicOrTiff(mimeType: string, fileName: string): boolean {
  const m = (mimeType || '').toLowerCase();
  const n = (fileName || '').toLowerCase();
  return (
    m.includes('heic') ||
    m.includes('heif') ||
    m.includes('tiff') ||
    n.endsWith('.heic') ||
    n.endsWith('.heif') ||
    n.endsWith('.tiff') ||
    n.endsWith('.tif')
  );
}

/**
 * Store untouched original file bytes on the authenticated API.
 * Never keeps base64 in Zustand state.
 */
export async function storeOriginalFile(
  file: File,
  uploadedBy: string,
  linkedVisitId?: string,
  patientId?: string
): Promise<FileMeta> {
  const arrayBuffer = await file.arrayBuffer();
  const sha256 = await computeSha256Hex(arrayBuffer);
  const pageCount = await estimateLocalPdfPages(file);
  const mimeType =
    file.type ||
    (file.name.toLowerCase().endsWith('.pdf')
      ? 'application/pdf'
      : file.name.toLowerCase().endsWith('.heic')
      ? 'image/heic'
      : file.name.toLowerCase().endsWith('.tiff') || file.name.toLowerCase().endsWith('.tif')
      ? 'image/tiff'
      : 'image/jpeg');

  const form = new FormData();
  form.append('file', new Blob([file], { type: mimeType }), file.name);
  form.append('pageCount', String(pageCount));
  if (linkedVisitId) form.append('linkedVisitId', linkedVisitId);
  if (patientId) form.append('patientId', patientId);

  const response = await fetch(apiUrl('/files'), {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.detail === 'string'
        ? data.detail
        : typeof data.error === 'string'
          ? data.error
          : 'Could not save the file to the backend.'
    );
  }
  return {
    id: data.id,
    fileName: data.fileName || file.name,
    mimeType: data.mimeType || mimeType,
    size: data.size || file.size,
    pageCount: data.pageCount || pageCount,
    sha256: data.sha256 || sha256,
    uploadedBy: data.uploadedBy || uploadedBy,
    uploadedAt: data.uploadedAt || new Date().toISOString(),
    linkedVisitId,
    url: apiUrl(`/files/${encodeURIComponent(data.id)}`),
    storage: 'server',
  };
}

const blobUrlCache = new Map<string, string>();

export async function resolveFileDisplayUrl(meta: FileMeta): Promise<string> {
  if (meta.storage === 'server') {
    return apiUrl(`/files/${encodeURIComponent(meta.id)}`);
  }
  const cached = blobUrlCache.get(meta.id);
  if (cached) return cached;
  const entry = await readFromIdb(meta.id);
  if (!entry) return '';
  const url = URL.createObjectURL(entry.blob);
  blobUrlCache.set(meta.id, url);
  return url;
}

export async function triggerOriginalDownload(meta: FileMeta): Promise<void> {
  if (meta.storage === 'server') {
    const a = document.createElement('a');
    a.href = `${apiUrl(`/files/${encodeURIComponent(meta.id)}`)}?download=1`;
    a.download = meta.fileName || 'original-document';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  const url = await resolveFileDisplayUrl(meta);
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = meta.fileName || 'original-document';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
