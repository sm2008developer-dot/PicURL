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

const PRIVATE_AISTUDIO_PREVIEW_RE = /^https?:\/\/ais-(dev|pre)-[^/]+\.run\.app$/i;

let forceSameOriginFallback = false;

/**
 * Resolves the API backend origin safely across every hosting provider.
 * - Uses same-origin ('') on Vercel, Google AI Studio, Cloud Run, Render, Railway, and local Node.
 * - Automatically ignores private AI Studio preview URLs (ais-pre-/ais-dev-*.run.app) when accessed
 *   cross-origin from an external domain (like *.vercel.app), preventing CORS/auth-proxy network errors.
 * - Automatically falls back to same-origin if a configured cross-origin VITE_API_BASE_URL fails.
 */
export function getApiBaseOrigin(): string {
  if (forceSameOriginFallback) return '';

  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!configured) return '';

  if (typeof window !== 'undefined') {
    const currentOrigin = window.location.origin.replace(/\/+$/, '');
    if (configured === currentOrigin) return '';
    // Private AI Studio proxy URLs require Google session cookies and block cross-origin browser XHR
    if (PRIVATE_AISTUDIO_PREVIEW_RE.test(configured)) {
      return '';
    }
  }
  return configured;
}

export function apiUrl(path: string, ignoreBase = false): string {
  const base = ignoreBase ? '' : getApiBaseOrigin();
  return `${base}${path}`;
}

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const base = getApiBaseOrigin();
  if (!base) {
    return fetch(path, init);
  }
  try {
    return await fetch(`${base}${path}`, init);
  } catch {
    // Cross-origin backend unreachable/CORS-blocked -> switch cleanly to same-origin API
    forceSameOriginFallback = true;
    return fetch(path, init);
  }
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
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'json', 'html'].includes(ext)) {
    return 'document';
  }
  return 'other';
}

export async function mintServerApiKey(opts?: {
  defaultExpirationSec?: number;
  autoDetectDefault?: boolean;
}): Promise<string> {
  const res = await apiFetch('/api/v1/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      default_expiration: opts?.defaultExpirationSec ?? 0,
      auto_detect: opts?.autoDetectDefault !== false,
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.success || !json.data?.api_key) {
    throw new Error(json.error || 'Could not generate API key');
  }
  return json.data.api_key as string;
}

export async function syncServerApiKeySettings(
  apiKey: string,
  settings: { defaultExpirationSec: number; autoDetectDefault: boolean },
): Promise<void> {
  const res = await apiFetch('/api/v1/keys/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
    body: JSON.stringify({
      default_expiration: settings.defaultExpirationSec,
      auto_detect: settings.autoDetectDefault,
    }),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error || 'Could not sync API key settings');
  }
}

export async function revokeServerApiKey(apiKey: string): Promise<void> {
  await apiFetch('/api/v1/keys/revoke', {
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
  share_url?: string;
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
    shareUrl: data.share_url || data.url.replace(/\/(f|i)\//, '/p/'),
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

function sendXhrUpload(
  endpoint: string,
  params: {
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
  },
): Promise<{ item: StoredFileItem; elapsedMs: number; rawStatus: number; rawJson: unknown }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', params.blob, params.filename);
    form.append('name', params.title);
    form.append('expiration', String(params.expirationSec));
    form.append('auto_detect', params.autoDetect === false ? 'false' : 'true');
    if (params.width) form.append('width', String(params.width));
    if (params.height) form.append('height', String(params.height));
    if (params.originalSize) form.append('originalSize', String(params.originalSize));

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
      if (xhr.status === 413) {
        reject(
          new Error(
            'File exceeds Vercel Serverless 4.5 MB limit. Compress images in Image Studio or host backend on Cloud Run/Render for unlimited file sizes.',
          ),
        );
        return;
      }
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
            speedBps: Math.round(
              expectedTotal / Math.max(0.05, (performance.now() - startedAt) / 1000),
            ),
          });
        }
        resolve({
          item: mapServerFile(json.data as ServerFilePayload),
          elapsedMs: Number(json.elapsed_ms || Math.round(performance.now() - startedAt)),
          rawStatus: xhr.status,
          rawJson: json,
        });
      } catch {
        reject(new Error(`Server returned an unexpected response (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('NETWORK_UPLOAD_ERROR'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));

    xhr.send(form);
  });
}

/**
 * Uploads ANY file with real-time byte-level progress (loaded, total, percent, speedBps)
 * via XMLHttpRequest. Automatically falls back to same-origin API if a cross-origin
 * VITE_API_BASE_URL is unreachable or blocked by CORS/auth proxy.
 */
export async function uploadFileToServer(params: {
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
}): Promise<{ item: StoredFileItem; elapsedMs: number; rawStatus: number; rawJson: unknown }> {
  const routePath = params.apiKey ? '/api/v1/upload' : '/api/v1/public-upload';
  const base = getApiBaseOrigin();

  try {
    return await sendXhrUpload(`${base}${routePath}`, params);
  } catch (err) {
    const isNetworkErr = err instanceof Error && err.message === 'NETWORK_UPLOAD_ERROR';
    if (isNetworkErr && base) {
      forceSameOriginFallback = true;
      try {
        return await sendXhrUpload(routePath, params);
      } catch (fallbackErr) {
        if (fallbackErr instanceof Error && fallbackErr.message === 'NETWORK_UPLOAD_ERROR') {
          throw new Error(
            'Upload server could not be reached. Please check your internet connection or remove any invalid VITE_API_BASE_URL.',
          );
        }
        throw fallbackErr;
      }
    }
    if (isNetworkErr) {
      throw new Error(
        'Upload server could not be reached. Please check your internet connection and retry.',
      );
    }
    throw err;
  }
}

export async function fetchServerFilesForKeys(apiKeys: string[]): Promise<StoredFileItem[]> {
  if (apiKeys.length === 0) return [];
  const results = await Promise.all(
    apiKeys.map(async (key) => {
      try {
        const res = await apiFetch('/api/v1/files', { headers: { 'X-API-Key': key } });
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

  const res = await apiFetch(`/api/v1/files/${encodeURIComponent(id)}${queryStr}`, {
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

  const res = await apiFetch(`/api/v1/files/${encodeURIComponent(id)}${queryStr}`, {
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
  const res = await apiFetch('/api/v1/sample-apk');
  if (!res.ok) throw new Error('Could not load sample APK');
  const blob = await res.blob();
  return new File([blob], 'picurl-store-demo-2.4.0.apk', {
    type: 'application/vnd.android.package-archive',
  });
}
