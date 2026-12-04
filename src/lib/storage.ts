import sampleCoastUrl from '../assets/images/sample_architecture_coast_1796364117581.jpg';
import sampleBotanicalUrl from '../assets/images/sample_botanical_macro_1796364124390.jpg';
import type {
  ApkMetadata,
  ArchiveMetadata,
  FileCategory,
  SampleImageAsset,
  StoredFileItem,
} from '../types';

const DB_NAME = 'picurl_storage_db';
const DB_VERSION = 1;
const STORE_FILES = 'files';

export interface UploadProgressInfo {
  loaded: number;
  total: number;
  percent: number;
  speedBps: number;
}

/**
 * Resolves the API backend origin.
 * On the built-in Express server, returns '' (same-origin).
 * On static hosts like Netlify, uses VITE_API_BASE_URL if provided.
 */
export function getApiBaseOrigin(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return '';
}

export function apiUrl(path: string): string {
  const base = getApiBaseOrigin();
  return `${base}${path}`;
}

export const SAMPLE_ASSETS: SampleImageAsset[] = [
  {
    id: 'sample-coast',
    title: 'coastal-pavilion-golden-hour',
    src: sampleCoastUrl,
    filename: 'coastal-pavilion-golden-hour.jpg',
  },
  {
    id: 'sample-monstera',
    title: 'botanical-monstera-macro',
    src: sampleBotanicalUrl,
    filename: 'botanical-monstera-macro.jpg',
  },
];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB error'));
  });
}

export async function loadLocalFiles(): Promise<StoredFileItem[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readonly');
      const req = tx.objectStore(STORE_FILES).getAll();
      req.onsuccess = () => {
        const items = (req.result as StoredFileItem[]) || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveLocalFile(item: StoredFileItem): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readwrite');
      tx.objectStore(STORE_FILES).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export async function deleteLocalFile(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readwrite');
      tx.objectStore(STORE_FILES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export function inferFileCategory(filename: string, mime: string): FileCategory {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  if (ext === 'apk' || ext === 'aab' || ext === 'xapk' || mime.includes('android.package')) {
    return 'apk';
  }
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp'].includes(ext)) {
    return 'image';
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'archive';
  if (mime.startsWith('video/') || ['mp4', 'm4v', 'webm', 'mov', 'mkv'].includes(ext)) return 'video';
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) return 'audio';
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'json'].includes(ext)) {
    return 'document';
  }
  return 'other';
}

export async function mintServerApiKey(): Promise<string> {
  const res = await fetch(apiUrl('/api/v1/keys'), { method: 'POST' });
  const json = await res.json();
  if (!res.ok || !json.success || !json.data?.api_key) {
    throw new Error(json.error || 'Could not generate API key');
  }
  return json.data.api_key as string;
}

export async function revokeServerApiKey(apiKey: string): Promise<void> {
  await fetch(apiUrl('/api/v1/keys/revoke'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
    body: JSON.stringify({ key: apiKey }),
  });
}

interface ServerFilePayload {
  id: string;
  title: string;
  original_filename?: string;
  filename: string;
  url: string;
  download_url?: string;
  relative_url?: string;
  delete_token?: string;
  mime: string;
  extension: string;
  category: FileCategory;
  size: number;
  original_size: number;
  width: number;
  height: number;
  sha256?: string;
  auto_detected?: boolean;
  apk?: ApkMetadata | null;
  archive?: ArchiveMetadata | null;
  expiration: number;
  never_expires?: boolean;
  created_at: number;
  expires_at: number;
  views: number;
}

export function mapServerFile(data: ServerFilePayload): StoredFileItem {
  const neverExpires = Boolean(data.never_expires || data.expiration === 0 || data.expires_at === 0);
  return {
    id: data.id,
    title: data.title,
    originalFilename: data.original_filename,
    filename: data.filename,
    url: data.url,
    downloadUrl: data.download_url || `${data.url}?download=1`,
    relativeUrl: data.relative_url,
    deleteToken: data.delete_token,
    mime: data.mime,
    extension: data.extension,
    category: data.category || 'other',
    size: data.size,
    originalSize: data.original_size || data.size,
    width: data.width || 0,
    height: data.height || 0,
    sha256: data.sha256,
    autoDetected: data.auto_detected,
    apk: data.apk || null,
    archive: data.archive || null,
    expiration: neverExpires ? 0 : data.expiration,
    neverExpires,
    createdAt: data.created_at,
    expiresAt: neverExpires ? 0 : data.expires_at,
    views: data.views || 0,
    isLocalOnly: false,
  };
}

/**
 * Uploads ANY file with real-time byte-level progress (loaded, total, percent, speedBps)
 * via XMLHttpRequest. Works for both Guests (/api/v1/public-upload) and API Key holders (/api/v1/upload).
 */
export function uploadFileToServer(params: {
  blob: Blob;
  filename: string;
  title: string;
  apiKey?: string | null;
  expirationSec: number;
  autoDetect?: boolean;
  width?: number;
  height?: number;
  originalSize?: number;
  onProgress?: (info: UploadProgressInfo) => void;
}): Promise<{ item: StoredFileItem; elapsedMs: number }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', params.blob, params.filename);
    form.append('name', params.title);
    form.append('expiration', String(params.expirationSec));
    form.append('auto_detect', params.autoDetect === false ? 'false' : 'true');
    if (params.width) form.append('width', String(params.width));
    if (params.height) form.append('height', String(params.height));
    if (params.originalSize) form.append('originalSize', String(params.originalSize));

    const endpoint = apiUrl(params.apiKey ? '/api/v1/upload' : '/api/v1/public-upload');
    const xhr = new XMLHttpRequest();
    const startedAt = performance.now();
    const expectedTotal = Math.max(1, params.blob.size);

    xhr.open('POST', endpoint, true);
    if (params.apiKey) {
      xhr.setRequestHeader('X-API-Key', params.apiKey);
    }

    xhr.upload.onprogress = (evt) => {
      if (!params.onProgress) return;
      const total = evt.lengthComputable && evt.total > 0 ? evt.total : expectedTotal;
      const loaded = Math.min(evt.loaded, total);
      const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
      const percent = Math.min(100, Math.round((loaded / total) * 100));
      const speedBps = Math.round(loaded / elapsedSec);
      params.onProgress({ loaded, total, percent, speedBps });
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || '{}');
        if (xhr.status < 200 || xhr.status >= 300 || !json.success || !json.data) {
          reject(new Error(json.error || `Upload failed (HTTP ${xhr.status})`));
          return;
        }
        if (params.onProgress) {
          params.onProgress({
            loaded: expectedTotal,
            total: expectedTotal,
            percent: 100,
            speedBps: Math.round(expectedTotal / Math.max(0.05, (performance.now() - startedAt) / 1000)),
          });
        }
        resolve({
          item: mapServerFile(json.data as ServerFilePayload),
          elapsedMs: Number(json.elapsed_ms || Math.round(performance.now() - startedAt)),
        });
      } catch {
        reject(new Error(`Upload failed (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));

    xhr.send(form);
  });
}

export async function fetchServerFilesForKeys(apiKeys: string[]): Promise<StoredFileItem[]> {
  if (apiKeys.length === 0) return [];
  const results = await Promise.all(
    apiKeys.map(async (key) => {
      try {
        const res = await fetch(apiUrl('/api/v1/files'), { headers: { 'X-API-Key': key } });
        if (!res.ok) return [];
        const json = await res.json();
        if (!json.success || !Array.isArray(json.data)) return [];
        return (json.data as ServerFilePayload[]).map(mapServerFile);
      } catch {
        return [];
      }
    }),
  );
  return results.flat();
}

export async function updateServerFile(
  id: string,
  auth: { apiKey?: string | null; deleteToken?: string | null },
  patch: { name?: string; expiration?: number },
): Promise<StoredFileItem> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth.apiKey) headers['X-API-Key'] = auth.apiKey;
  const queryStr = auth.deleteToken ? `?token=${encodeURIComponent(auth.deleteToken)}` : '';

  const res = await fetch(apiUrl(`/api/v1/files/${encodeURIComponent(id)}${queryStr}`), {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  const json = await res.json();
  if (!res.ok || !json.success || !json.data) {
    throw new Error(json.error || 'Update failed');
  }
  return mapServerFile(json.data as ServerFilePayload);
}

export async function deleteServerFile(
  id: string,
  auth: { apiKey?: string | null; deleteToken?: string | null },
): Promise<void> {
  const headers: Record<string, string> = {};
  if (auth.apiKey) headers['X-API-Key'] = auth.apiKey;
  const queryStr = auth.deleteToken ? `?token=${encodeURIComponent(auth.deleteToken)}` : '';

  const res = await fetch(apiUrl(`/api/v1/files/${encodeURIComponent(id)}${queryStr}`), {
    method: 'DELETE',
    headers,
  });
  if (!res.ok && res.status !== 404) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error || 'Delete failed');
  }
}

export async function loadSampleFiles(): Promise<File[]> {
  const files: File[] = [];
  for (const asset of SAMPLE_ASSETS) {
    const res = await fetch(asset.src);
    if (!res.ok) continue;
    const blob = await res.blob();
    files.push(new File([blob], asset.filename, { type: blob.type || 'image/jpeg' }));
  }
  return files;
}

export async function loadSampleApkFile(): Promise<File> {
  const res = await fetch(apiUrl('/api/v1/sample-apk'));
  if (!res.ok) throw new Error('Could not load sample APK');
  const blob = await res.blob();
  return new File([blob], 'picurl-store-demo-2.4.0.apk', {
    type: 'application/vnd.android.package-archive',
  });
}
