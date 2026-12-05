import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  buildSampleApkBuffer,
  inspectZipOrApkFile,
  type ApkMetadata,
  type ArchiveMetadata,
} from './apkParser.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = Boolean(process.env.VERCEL);

function resolveStorageRoot(): string {
  if (process.env.PICURL_STORAGE_DIR?.trim()) {
    return path.resolve(process.env.PICURL_STORAGE_DIR.trim());
  }
  if (IS_VERCEL) {
    return path.join(os.tmpdir(), '.picurl_data');
  }
  const preferred = path.resolve(process.cwd(), '.picurl_data');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    return path.join(os.tmpdir(), '.picurl_data');
  }
}

// Automatically selects writable persistent storage on Cloud Run / Render / Railway / AI Studio / VPS
// and safely falls back to os.tmpdir() on read-only serverless environments like Vercel.
const STORAGE_ROOT = resolveStorageRoot();
const FILES_DIR = path.resolve(STORAGE_ROOT, 'files');
const TMP_DIR = path.resolve(STORAGE_ROOT, 'tmp');
const META_PATH = path.resolve(STORAGE_ROOT, 'metadata.json');

const MIN_EXPIRATION_SEC = 60;
const MAX_EXPIRATION_SEC = 30 * 24 * 60 * 60; // 30 days
const DEFAULT_EXPIRATION_SEC = 0; // 0 = Never expires (permanent)
const SWEEP_INTERVAL_MS = 15_000;

fs.mkdirSync(FILES_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

interface UploadedMulterFile {
  path: string;
  originalname: string;
  mimetype: string;
  size: number;
}

export type FileCategory = 'image' | 'apk' | 'archive' | 'video' | 'audio' | 'document' | 'other';

interface StoredFileRecord {
  id: string;
  title: string;
  originalFilename: string;
  filename: string;
  mime: string;
  extension: string;
  category: FileCategory;
  size: number;
  originalSize: number;
  width: number;
  height: number;
  sha256: string;
  autoDetected: boolean;
  apk?: ApkMetadata;
  archive?: ArchiveMetadata;
  expiration: number;
  neverExpires: boolean;
  createdAt: number;
  expiresAt: number;
  keyHash: string | null;
  deleteTokenHash: string;
  views: number;
}

interface KeySettings {
  defaultExpiration: number;
  autoDetectDefault: boolean;
  updatedAt: number;
}

interface PersistedMeta {
  files: Record<string, StoredFileRecord>;
  revokedKeyHashes: string[];
  keySettings: Record<string, KeySettings>;
}

const API_KEY_PATTERN = /^(picurl|picuel)_[a-f0-9]{48}$/;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{6,32}$/;
const SAFE_FILENAME_PATTERN = /^([a-zA-Z0-9_-]{6,32})\.([a-z0-9]{1,12})$/;

const SAFE_INLINE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'application/pdf',
]);

const EXT_TO_MIME: Record<string, { mime: string; category: FileCategory }> = {
  png: { mime: 'image/png', category: 'image' },
  jpg: { mime: 'image/jpeg', category: 'image' },
  jpeg: { mime: 'image/jpeg', category: 'image' },
  webp: { mime: 'image/webp', category: 'image' },
  gif: { mime: 'image/gif', category: 'image' },
  avif: { mime: 'image/avif', category: 'image' },
  bmp: { mime: 'image/bmp', category: 'image' },
  ico: { mime: 'image/x-icon', category: 'image' },
  apk: { mime: 'application/vnd.android.package-archive', category: 'apk' },
  aab: { mime: 'application/octet-stream', category: 'apk' },
  xapk: { mime: 'application/octet-stream', category: 'apk' },
  zip: { mime: 'application/zip', category: 'archive' },
  rar: { mime: 'application/vnd.rar', category: 'archive' },
  '7z': { mime: 'application/x-7z-compressed', category: 'archive' },
  tar: { mime: 'application/x-tar', category: 'archive' },
  gz: { mime: 'application/gzip', category: 'archive' },
  mp4: { mime: 'video/mp4', category: 'video' },
  m4v: { mime: 'video/mp4', category: 'video' },
  webm: { mime: 'video/webm', category: 'video' },
  mov: { mime: 'video/quicktime', category: 'video' },
  mkv: { mime: 'video/x-matroska', category: 'video' },
  mp3: { mime: 'audio/mpeg', category: 'audio' },
  wav: { mime: 'audio/wav', category: 'audio' },
  ogg: { mime: 'audio/ogg', category: 'audio' },
  m4a: { mime: 'audio/mp4', category: 'audio' },
  flac: { mime: 'audio/flac', category: 'audio' },
  pdf: { mime: 'application/pdf', category: 'document' },
  doc: { mime: 'application/msword', category: 'document' },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    category: 'document',
  },
  xls: { mime: 'application/vnd.ms-excel', category: 'document' },
  xlsx: {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    category: 'document',
  },
  ppt: { mime: 'application/vnd.ms-powerpoint', category: 'document' },
  pptx: {
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    category: 'document',
  },
  txt: { mime: 'text/plain', category: 'document' },
  md: { mime: 'text/markdown', category: 'document' },
  csv: { mime: 'text/csv', category: 'document' },
  json: { mime: 'application/json', category: 'document' },
};

function sha256Text(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let idx = 0;
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024;
    idx += 1;
  }
  return `${v >= 100 || idx === 0 ? v.toFixed(0) : v.toFixed(2)} ${units[idx]}`;
}

function sanitizeTitle(input: unknown, fallback = 'untitled-file'): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input
    .replace(/[\r\n\t\0<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
}

function sanitizeExtension(rawExt: string): string {
  const clean = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
  if (!clean) return 'bin';
  if (clean === 'jpeg') return 'jpg';
  return clean;
}

function parseExpiration(input: unknown): number {
  if (input === 0 || input === '0' || input === 'never' || input === 'permanent') {
    return 0;
  }
  if (input === undefined || input === null || input === '') {
    return DEFAULT_EXPIRATION_SEC;
  }
  const parsed = Number(input);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }
  return Math.min(MAX_EXPIRATION_SEC, Math.max(MIN_EXPIRATION_SEC, Math.round(parsed)));
}

function parseAutoDetect(input: unknown): boolean {
  if (input === false || input === 'false' || input === '0' || input === 'off') {
    return false;
  }
  return true;
}

function detectFileSignature(header: Buffer): { mime: string; ext: string; category: FileCategory } | null {
  if (header.length < 4) return null;
  if (header.length >= 8 && header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47) {
    return { mime: 'image/png', ext: 'png', category: 'image' };
  }
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg', category: 'image' };
  }
  if (header.length >= 6 && header[0] === 0x47 && header[1] === 0x49 && header[2] === 0x46 && header[3] === 0x38) {
    return { mime: 'image/gif', ext: 'gif', category: 'image' };
  }
  if (
    header.length >= 12 &&
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp', category: 'image' };
  }
  if (header.length >= 12 && header.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = header.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') {
      return { mime: 'image/avif', ext: 'avif', category: 'image' };
    }
    return { mime: 'video/mp4', ext: 'mp4', category: 'video' };
  }
  if (header.subarray(0, 4).toString('ascii') === '%PDF') {
    return { mime: 'application/pdf', ext: 'pdf', category: 'document' };
  }
  if (header[0] === 0x50 && header[1] === 0x4b && (header[2] === 0x03 || header[2] === 0x05)) {
    return { mime: 'application/zip', ext: 'zip', category: 'archive' };
  }
  if (header[0] === 0x1f && header[1] === 0x8b) {
    return { mime: 'application/gzip', ext: 'gz', category: 'archive' };
  }
  if (header.subarray(0, 3).toString('ascii') === 'ID3') {
    return { mime: 'audio/mpeg', ext: 'mp3', category: 'audio' };
  }
  return null;
}

function getSafeFilePath(filename: string): string | null {
  if (!SAFE_FILENAME_PATTERN.test(filename)) return null;
  const resolved = path.resolve(FILES_DIR, filename);
  if (!resolved.startsWith(FILES_DIR + path.sep)) return null;
  return resolved;
}

function loadMetadata(): PersistedMeta {
  try {
    if (fs.existsSync(META_PATH)) {
      const raw = fs.readFileSync(META_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedMeta> & {
        images?: Record<string, StoredFileRecord>;
      };
      const files = parsed.files || parsed.images || {};
      const revokedKeyHashes = Array.isArray(parsed.revokedKeyHashes)
        ? parsed.revokedKeyHashes
        : [];
      const keySettings =
        parsed.keySettings && typeof parsed.keySettings === 'object' ? parsed.keySettings : {};
      return { files, revokedKeyHashes, keySettings };
    }
  } catch {
    // Fresh metadata store
  }
  return { files: {}, revokedKeyHashes: [], keySettings: {} };
}

const store: PersistedMeta = loadMetadata();
const revokedKeySet = new Set<string>(store.revokedKeyHashes);

function saveMetadata(): void {
  try {
    store.revokedKeyHashes = Array.from(revokedKeySet);
    const tempPath = `${META_PATH}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(store), 'utf8');
    fs.renameSync(tempPath, META_PATH);
  } catch {
    // Non-fatal
  }
}

function deleteRecordFiles(record: StoredFileRecord): void {
  const filePath = getSafeFilePath(record.filename);
  if (filePath) {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // Ignore
    }
  }
}

function purgeExpiredFiles(): number {
  const now = Date.now();
  let removed = 0;
  for (const [id, record] of Object.entries(store.files)) {
    const isPermanent = Boolean(record.neverExpires || record.expiresAt === 0);
    if (!isPermanent && now >= record.expiresAt) {
      deleteRecordFiles(record);
      delete store.files[id];
      removed += 1;
    }
  }
  if (removed > 0) saveMetadata();
  return removed;
}

purgeExpiredFiles();
if (!IS_VERCEL) {
  const sweepTimer = setInterval(purgeExpiredFiles, SWEEP_INTERVAL_MS);
  sweepTimer.unref();
}

interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (bucket.count >= maxRequests) {
      res.status(429).json({
        success: false,
        error: 'Rate limit exceeded. Please wait a moment and try again.',
      });
      return;
    }

    bucket.count += 1;
    next();
  };
}

function extractApiKey(req: Request): string | null {
  const headerKey = req.header('x-api-key');
  if (typeof headerKey === 'string' && headerKey.trim()) return headerKey.trim();

  const authHeader = req.header('authorization');
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  if (typeof req.query.key === 'string' && req.query.key.trim()) return req.query.key.trim();
  if (req.body && typeof req.body.key === 'string' && req.body.key.trim()) return req.body.key.trim();
  return null;
}

function validateApiKey(rawKey: string | null): { valid: boolean; keyHash?: string; error?: string } {
  if (!rawKey || !API_KEY_PATTERN.test(rawKey)) {
    return {
      valid: false,
      error: 'Missing or invalid API key. Sign in on PicURL to create a persistent API key.',
    };
  }
  const hash = sha256Text(rawKey);
  if (revokedKeySet.has(hash)) {
    return {
      valid: false,
      error: 'This API key has been deleted/revoked by its owner.',
    };
  }
  return { valid: true, keyHash: hash };
}

function getBaseUrl(req: Request): string {
  const forwardedProto = req.header('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host =
    req.header('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.header('host') ||
    `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function serializeRecord(record: StoredFileRecord, baseUrl: string, deleteToken?: string) {
  const directUrl = `${baseUrl}/f/${record.filename}`;
  const shareUrl = `${baseUrl}/p/${record.filename}`;
  const downloadUrl = `${directUrl}?download=1`;
  const safeAlt = escapeHtmlAttr(record.title);
  const safeMdAlt = record.title.replace(/[\[\]()]/g, '');
  const isImg = record.category === 'image';

  return {
    id: record.id,
    title: record.title,
    original_filename: record.originalFilename,
    filename: record.filename,
    url: directUrl,
    share_url: shareUrl,
    download_url: downloadUrl,
    relative_url: `/f/${record.filename}`,
    delete_url: deleteToken
      ? `${baseUrl}/api/v1/files/${record.id}?token=${encodeURIComponent(deleteToken)}`
      : undefined,
    delete_token: deleteToken,
    mime: record.mime,
    extension: record.extension,
    category: record.category,
    size: record.size,
    size_formatted: formatBytesHuman(record.size),
    original_size: record.originalSize,
    width: record.width,
    height: record.height,
    sha256: record.sha256,
    auto_detected: record.autoDetected,
    apk: record.apk || null,
    archive: record.archive || null,
    expiration: record.expiration,
    never_expires: Boolean(record.neverExpires || record.expiresAt === 0),
    created_at: record.createdAt,
    expires_at: record.neverExpires ? 0 : record.expiresAt,
    views: record.views,
    embed: {
      direct: directUrl,
      share: shareUrl,
      download: downloadUrl,
      html: isImg
        ? `<img src="${directUrl}" alt="${safeAlt}" />`
        : `<a href="${downloadUrl}" download>${safeAlt}</a>`,
      markdown: isImg ? `![${safeMdAlt}](${directUrl})` : `[${safeMdAlt}](${downloadUrl})`,
      bbcode: isImg ? `[img]${directUrl}[/img]` : `[url=${downloadUrl}]${safeAlt}[/url]`,
    },
  };
}

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, TMP_DIR),
  filename: (_req, _file, cb) =>
    cb(null, `up_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`),
});

const uploadMiddleware = multer({
  storage: diskStorage,
  limits: {
    files: 1,
    fields: 16,
  },
});

function acceptFileOrImageField(req: Request, res: Response, next: NextFunction): void {
  const contentType = req.header('content-type') || '';
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }
  uploadMiddleware.fields([
    { name: 'file', maxCount: 1 },
    { name: 'image', maxCount: 1 },
  ])(req, res, (err) => {
    if (err) {
      res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : 'File upload failed.',
      });
      return;
    }
    next();
  });
}

async function handleFileUpload(req: Request, res: Response, requireKey: boolean): Promise<void> {
  const startedAt = Date.now();
  let keyHash: string | null = null;
  const rawKey = extractApiKey(req);

  if (requireKey || rawKey) {
    const check = validateApiKey(rawKey);
    if (!check.valid) {
      const filesMap = req.files as Record<string, UploadedMulterFile[]> | undefined;
      const uploadedTmp = filesMap?.file?.[0] || filesMap?.image?.[0];
      if (uploadedTmp?.path && fs.existsSync(uploadedTmp.path)) {
        try {
          fs.unlinkSync(uploadedTmp.path);
        } catch {
          // Ignore
        }
      }
      res.status(401).json({ success: false, error: check.error });
      return;
    }
    keyHash = check.keyHash!;
  }

  const filesMap = req.files as Record<string, UploadedMulterFile[]> | undefined;
  const uploadedFile = filesMap?.file?.[0] || filesMap?.image?.[0];

  let tempFilePath: string | null = null;
  let originalName = 'file.bin';
  let declaredMime = '';
  let fileSize = 0;

  try {
    if (uploadedFile) {
      tempFilePath = uploadedFile.path;
      originalName = uploadedFile.originalname || 'file.bin';
      declaredMime = uploadedFile.mimetype || '';
      fileSize = uploadedFile.size;
    } else if (req.body && (typeof req.body.file === 'string' || typeof req.body.image === 'string')) {
      const rawData = String(req.body.file || req.body.image).trim();
      const base64Payload = rawData.includes(',') ? rawData.slice(rawData.indexOf(',') + 1) : rawData;
      if (!/^[A-Za-z0-9+/=\s]+$/.test(base64Payload)) {
        res.status(400).json({ success: false, error: 'Invalid base64 payload.' });
        return;
      }
      const buf = Buffer.from(base64Payload, 'base64');
      if (buf.length === 0) {
        res.status(400).json({ success: false, error: 'Uploaded file is empty.' });
        return;
      }
      tempFilePath = path.join(TMP_DIR, `b64_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`);
      fs.writeFileSync(tempFilePath, buf);
      fileSize = buf.length;
      originalName = typeof req.body.filename === 'string' ? req.body.filename : 'upload.bin';
    } else {
      res.status(400).json({
        success: false,
        error: 'No file provided. Send multipart form field "file" (or "image") or base64 JSON.',
      });
      return;
    }

    if (fileSize <= 0) {
      res.status(400).json({ success: false, error: 'Uploaded file is empty.' });
      return;
    }

    const fd = fs.openSync(tempFilePath, 'r');
    const headerBuf = Buffer.alloc(32);
    const bytesRead = fs.readSync(fd, headerBuf, 0, 32, 0);
    fs.closeSync(fd);
    const header = headerBuf.subarray(0, bytesRead);

    const extFromName = path.extname(originalName).replace(/^\./, '').toLowerCase();
    const detectedSig = detectFileSignature(header);

    let finalExt = sanitizeExtension(extFromName || detectedSig?.ext || 'bin');
    let finalMime =
      EXT_TO_MIME[finalExt]?.mime ||
      detectedSig?.mime ||
      (declaredMime && declaredMime.length <= 100 ? declaredMime : 'application/octet-stream');
    let category: FileCategory =
      EXT_TO_MIME[finalExt]?.category || detectedSig?.category || 'other';

    if (detectedSig && detectedSig.category === 'image') {
      finalExt = detectedSig.ext;
      finalMime = detectedSig.mime;
      category = 'image';
    }

    const keyPref = keyHash ? store.keySettings[keyHash] : undefined;
    const rawAutoDetect =
      req.body?.auto_detect ??
      req.body?.autoDetect ??
      req.query.auto_detect ??
      req.query.autoDetect;
    const autoDetect =
      rawAutoDetect !== undefined && rawAutoDetect !== ''
        ? parseAutoDetect(rawAutoDetect)
        : keyPref
          ? keyPref.autoDetectDefault
          : true;

    let apkMeta: ApkMetadata | undefined;
    let archiveMeta: ArchiveMetadata | undefined;

    if (
      autoDetect &&
      (detectedSig?.ext === 'zip' ||
        finalExt === 'apk' ||
        finalExt === 'zip' ||
        finalExt === 'aab' ||
        finalExt === 'xapk')
    ) {
      const inspected = inspectZipOrApkFile(tempFilePath);
      if (inspected) {
        archiveMeta = inspected.archive;
        if (inspected.apk) {
          apkMeta = inspected.apk;
          category = 'apk';
          if (!extFromName || extFromName === 'zip' || extFromName === 'bin') {
            finalExt = 'apk';
          }
          finalMime = 'application/vnd.android.package-archive';
        }
      }
    }

    const fileHash = await sha256File(tempFilePath);
    purgeExpiredFiles();

    const id = crypto.randomBytes(8).toString('base64url');
    const filename = `${id}.${finalExt}`;
    const targetPath = getSafeFilePath(filename);

    if (!targetPath) {
      res.status(500).json({ success: false, error: 'Storage path validation failed.' });
      return;
    }

    try {
      fs.renameSync(tempFilePath, targetPath);
    } catch {
      fs.copyFileSync(tempFilePath, targetPath);
      fs.unlinkSync(tempFilePath);
    }
    tempFilePath = null;

    const rawExpiration = req.body?.expiration ?? req.query.expiration;
    const expiration =
      rawExpiration !== undefined && rawExpiration !== ''
        ? parseExpiration(rawExpiration)
        : keyPref
          ? parseExpiration(keyPref.defaultExpiration)
          : DEFAULT_EXPIRATION_SEC;
    const neverExpires = expiration === 0;
    const now = Date.now();

    const fallbackTitle = originalName.replace(/\.[^.]+$/, '') || 'file';
    const title = sanitizeTitle(
      req.body?.name ?? req.query.name,
      sanitizeTitle(fallbackTitle, 'file'),
    );
    const width = Math.max(0, Math.min(20000, Math.round(Number(req.body?.width) || 0)));
    const height = Math.max(0, Math.min(20000, Math.round(Number(req.body?.height) || 0)));
    const originalSize = Math.max(fileSize, Math.round(Number(req.body?.originalSize) || fileSize));
    const deleteToken = crypto.randomBytes(18).toString('base64url');

    const record: StoredFileRecord = {
      id,
      title,
      originalFilename: sanitizeTitle(originalName, filename),
      filename,
      mime: finalMime,
      extension: finalExt,
      category,
      size: fileSize,
      originalSize,
      width,
      height,
      sha256: fileHash,
      autoDetected: autoDetect,
      apk: apkMeta,
      archive: archiveMeta,
      expiration,
      neverExpires,
      createdAt: now,
      expiresAt: neverExpires ? 0 : now + expiration * 1000,
      keyHash,
      deleteTokenHash: sha256Text(deleteToken),
      views: 0,
    };

    store.files[id] = record;
    saveMetadata();

    const baseUrl = getBaseUrl(req);
    res.status(200).json({
      success: true,
      status: 200,
      elapsed_ms: Date.now() - startedAt,
      data: serializeRecord(record, baseUrl, deleteToken),
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'Upload processing failed.',
    });
  } finally {
    if (tempFilePath && fs.existsSync(tempFilePath)) {
      try {
        fs.unlinkSync(tempFilePath);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api/v1', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-API-Key, Accept, Origin, X-Requested-With',
    );
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  app.get('/api/v1/health', (_req, res) => {
    res.json({ ok: true, runtime: IS_VERCEL ? 'vercel' : 'node' });
  });

  app.get('/sitemap.xml', (req, res) => {
    const base = getBaseUrl(req);
    const today = new Date().toISOString().slice(0, 10);
    const pages = [
      { path: '/', priority: '1.0', changefreq: 'daily' },
      { path: '/storage', priority: '0.9', changefreq: 'daily' },
      { path: '/studio', priority: '0.9', changefreq: 'weekly' },
      { path: '/api', priority: '0.9', changefreq: 'weekly' },
      { path: '/privacy', priority: '0.7', changefreq: 'monthly' },
      { path: '/terms', priority: '0.6', changefreq: 'monthly' },
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages
  .map(
    (p) => `  <url>
    <loc>${base}${p.path}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  });

  app.get('/robots.txt', (req, res) => {
    const base = getBaseUrl(req);
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(`User-agent: *\nAllow: /\nDisallow: /api/v1/keys\nSitemap: ${base}/sitemap.xml\n`);
  });

  const cachedSampleApk = buildSampleApkBuffer();
  app.get('/api/v1/sample-apk', (_req, res) => {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="picurl-store-demo-2.4.0.apk"');
    res.send(cachedSampleApk);
  });

  app.post('/api/v1/keys', rateLimit(40, 60_000), (req, res) => {
    const rawKey = `picurl_${crypto.randomBytes(24).toString('hex')}`;
    const defaultExpiration = parseExpiration(
      req.body?.default_expiration ?? req.body?.defaultExpirationSec ?? 0,
    );
    const autoDetectDefault = parseAutoDetect(
      req.body?.auto_detect ?? req.body?.autoDetectDefault ?? true,
    );
    const now = Date.now();
    store.keySettings[sha256Text(rawKey)] = {
      defaultExpiration,
      autoDetectDefault,
      updatedAt: now,
    };
    saveMetadata();
    res.status(201).json({
      success: true,
      data: {
        api_key: rawKey,
        default_expiration: defaultExpiration,
        auto_detect: autoDetectDefault,
        created_at: now,
      },
    });
  });

  const updateKeySettingsHandler = (req: Request, res: Response) => {
    const check = validateApiKey(extractApiKey(req));
    if (!check.valid || !check.keyHash) {
      res.status(401).json({ success: false, error: check.error });
      return;
    }

    const prev = store.keySettings[check.keyHash] || {
      defaultExpiration: DEFAULT_EXPIRATION_SEC,
      autoDetectDefault: true,
      updatedAt: Date.now(),
    };

    const rawExp = req.body?.default_expiration ?? req.body?.defaultExpirationSec;
    const rawAuto = req.body?.auto_detect ?? req.body?.autoDetectDefault;

    const nextSettings: KeySettings = {
      defaultExpiration:
        rawExp !== undefined && rawExp !== '' ? parseExpiration(rawExp) : prev.defaultExpiration,
      autoDetectDefault:
        rawAuto !== undefined && rawAuto !== '' ? parseAutoDetect(rawAuto) : prev.autoDetectDefault,
      updatedAt: Date.now(),
    };

    store.keySettings[check.keyHash] = nextSettings;
    saveMetadata();

    res.json({
      success: true,
      data: {
        default_expiration: nextSettings.defaultExpiration,
        auto_detect: nextSettings.autoDetectDefault,
        updated_at: nextSettings.updatedAt,
      },
    });
  };
  app.patch('/api/v1/keys/settings', rateLimit(120, 60_000), updateKeySettingsHandler);
  app.post('/api/v1/keys/settings', rateLimit(120, 60_000), updateKeySettingsHandler);

  app.post('/api/v1/keys/revoke', rateLimit(60, 60_000), (req, res) => {
    const rawKey = extractApiKey(req);
    if (!rawKey || !API_KEY_PATTERN.test(rawKey)) {
      res.status(400).json({ success: false, error: 'Invalid API key format.' });
      return;
    }
    const hash = sha256Text(rawKey);
    revokedKeySet.add(hash);
    delete store.keySettings[hash];
    saveMetadata();
    res.json({ success: true, data: { revoked: true } });
  });

  app.post('/api/v1/upload', rateLimit(120, 60_000), acceptFileOrImageField, (req, res) => {
    void handleFileUpload(req, res, true);
  });

  app.post('/api/v1/public-upload', rateLimit(120, 60_000), acceptFileOrImageField, (req, res) => {
    void handleFileUpload(req, res, false);
  });

  const listHandler = (req: Request, res: Response) => {
    const check = validateApiKey(extractApiKey(req));
    if (!check.valid || !check.keyHash) {
      res.status(401).json({ success: false, error: check.error });
      return;
    }

    purgeExpiredFiles();
    const baseUrl = getBaseUrl(req);
    const owned = Object.values(store.files)
      .filter((r) => r.keyHash !== null && timingSafeHexEqual(r.keyHash, check.keyHash!))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => serializeRecord(r, baseUrl));

    res.json({ success: true, data: owned });
  };
  app.get('/api/v1/files', rateLimit(120, 60_000), listHandler);
  app.get('/api/v1/images', rateLimit(120, 60_000), listHandler);

  const patchHandler = (req: Request, res: Response) => {
    const { id } = req.params;
    if (!SAFE_ID_PATTERN.test(id)) {
      res.status(400).json({ success: false, error: 'Invalid file ID.' });
      return;
    }

    purgeExpiredFiles();
    const record = store.files[id];
    if (!record) {
      res.status(404).json({ success: false, error: 'File not found or already expired.' });
      return;
    }

    const rawKey = extractApiKey(req);
    const token =
      typeof req.query.token === 'string'
        ? req.query.token.trim()
        : typeof req.body?.token === 'string'
          ? req.body.token.trim()
          : '';

    const keyCheck = validateApiKey(rawKey);
    const byKey =
      Boolean(keyCheck.valid && keyCheck.keyHash && record.keyHash) &&
      timingSafeHexEqual(record.keyHash!, keyCheck.keyHash!);
    const byToken = Boolean(token) && timingSafeHexEqual(record.deleteTokenHash, sha256Text(token));

    if (!byKey && !byToken) {
      res.status(403).json({ success: false, error: 'Not authorized to modify this file.' });
      return;
    }

    if (typeof req.body?.name === 'string') {
      record.title = sanitizeTitle(req.body.name, record.title);
    }

    if (req.body?.expiration !== undefined) {
      const nextExp = parseExpiration(req.body.expiration);
      record.expiration = nextExp;
      record.neverExpires = nextExp === 0;
      record.expiresAt = nextExp === 0 ? 0 : Date.now() + nextExp * 1000;
    }

    saveMetadata();
    res.json({ success: true, data: serializeRecord(record, getBaseUrl(req)) });
  };
  app.patch('/api/v1/files/:id', rateLimit(90, 60_000), patchHandler);
  app.patch('/api/v1/images/:id', rateLimit(90, 60_000), patchHandler);

  const deleteHandler = (req: Request, res: Response) => {
    const { id } = req.params;
    if (!SAFE_ID_PATTERN.test(id)) {
      res.status(400).json({ success: false, error: 'Invalid file ID.' });
      return;
    }

    purgeExpiredFiles();
    const record = store.files[id];
    if (!record) {
      res.status(404).json({ success: false, error: 'File not found or already deleted.' });
      return;
    }

    const rawKey = extractApiKey(req);
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';

    const keyCheck = validateApiKey(rawKey);
    const byKey =
      Boolean(keyCheck.valid && keyCheck.keyHash && record.keyHash) &&
      timingSafeHexEqual(record.keyHash!, keyCheck.keyHash!);
    const byToken = Boolean(token) && timingSafeHexEqual(record.deleteTokenHash, sha256Text(token));

    if (!byKey && !byToken) {
      res.status(403).json({ success: false, error: 'Not authorized to delete this file.' });
      return;
    }

    deleteRecordFiles(record);
    delete store.files[id];
    saveMetadata();

    res.json({ success: true, data: { id, deleted: true } });
  };
  app.delete('/api/v1/files/:id', rateLimit(90, 60_000), deleteHandler);
  app.delete('/api/v1/images/:id', rateLimit(90, 60_000), deleteHandler);

  const serveFileHandler = (req: Request, res: Response) => {
    const { filename } = req.params;
    const match = SAFE_FILENAME_PATTERN.exec(filename);
    if (!match) {
      res.status(404).type('text/plain').send('File not found');
      return;
    }

    const id = match[1];
    const record = store.files[id];
    if (!record || record.filename !== filename) {
      res.status(404).type('text/plain').send('File not found or expired');
      return;
    }

    const now = Date.now();
    const isPermanent = Boolean(record.neverExpires || record.expiresAt === 0);
    if (!isPermanent && now >= record.expiresAt) {
      deleteRecordFiles(record);
      delete store.files[id];
      saveMetadata();
      res.status(410).type('text/plain').send('File expired and auto-deleted');
      return;
    }

    const filePath = getSafeFilePath(record.filename);
    if (!filePath || !fs.existsSync(filePath)) {
      delete store.files[id];
      saveMetadata();
      res.status(404).type('text/plain').send('File not found');
      return;
    }

    const stat = fs.statSync(filePath);
    const totalSize = stat.size;
    if (req.method === 'GET' && !req.headers.range) {
      record.views += 1;
    }

    const forceDownload = req.query.download === '1' || req.query.download === 'true';
    const allowInline = !forceDownload && SAFE_INLINE_MIMES.has(record.mime);
    const cacheSeconds = isPermanent
      ? 604800
      : Math.min(Math.max(1, Math.floor((record.expiresAt - now) / 1000)), 3600);

    const safeDownloadName = `${record.title.replace(/[^a-zA-Z0-9._\- ]/g, '_')}.${record.extension}`;

    res.setHeader('Content-Type', allowInline ? record.mime : 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      allowInline
        ? `inline; filename="${safeDownloadName}"`
        : `attachment; filename="${safeDownloadName}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      allowInline
        ? "default-src 'none'; media-src 'self'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors *"
        : "default-src 'none'; sandbox",
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', `public, max-age=${cacheSeconds}`);

    if (req.method === 'HEAD') {
      res.setHeader('Content-Length', String(totalSize));
      res.status(200).end();
      return;
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, '').split('-');
      const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
      const end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), totalSize - 1) : totalSize - 1;

      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || start > end) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        res.status(416).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
      });
      stream.pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(totalSize));
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    stream.pipe(res);
  };
  app.get('/f/:filename', serveFileHandler);
  app.head('/f/:filename', serveFileHandler);
  app.get('/i/:filename', serveFileHandler);
  app.head('/i/:filename', serveFileHandler);

  // Rich social share card & preview page (/p/:filename) so shared links display PicURL Title, Description, Logo & Media Preview
  app.get('/p/:filename', (req, res) => {
    const { filename } = req.params;
    const match = SAFE_FILENAME_PATTERN.exec(filename);
    const baseUrl = getBaseUrl(req);
    const logoUrl = `${baseUrl}/logo.png`;

    if (!match) {
      res.status(404).type('text/plain').send('File not found');
      return;
    }

    const id = match[1];
    const record = store.files[id];
    if (!record || record.filename !== filename) {
      const notFoundHtml = `<!doctype html>
<html lang="en"><head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>PicURL – Free Unlimited File, Video &amp; APK Hosting</title>
<meta name="description" content="Upload and share images, videos, APKs, and files free on PicURL by Code Garage (SM Developer)." />
<link rel="icon" type="image/png" href="${logoUrl}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="PicURL · Code Garage" />
<meta property="og:title" content="PicURL – Free Unlimited File, Video &amp; APK Hosting" />
<meta property="og:description" content="Upload and share images, videos, APKs, and files free on PicURL by Code Garage (SM Developer)." />
<meta property="og:image" content="${logoUrl}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="${logoUrl}" />
</head><body style="margin:0;background:#0B0F17;color:#F8FAFC;font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center;">
<div style="max-width:440px;">
  <img src="${logoUrl}" alt="PicURL" width="56" height="56" style="border-radius:14px;margin-bottom:16px;" />
  <h1 style="margin:0 0 8px;font-size:20px;">File not found or expired</h1>
  <p style="margin:0 0 20px;font-size:14px;color:#94A3B8;">This shared file link is no longer available on this server.</p>
  <a href="${baseUrl}/" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#2563EB;color:#fff;text-decoration:none;font-weight:600;font-size:14px;">Open PicURL</a>
</div></body></html>`;
      res.status(404).type('text/html; charset=utf-8').send(notFoundHtml);
      return;
    }

    const directUrl = `${baseUrl}/f/${record.filename}`;
    const downloadUrl = `${directUrl}?download=1`;
    const shareUrl = `${baseUrl}/p/${record.filename}`;
    const safeTitle = escapeHtmlAttr(record.title);
    const sizeText = escapeHtmlAttr(formatBytesHuman(record.size));
    const extUpper = escapeHtmlAttr(record.extension.toUpperCase());
    const ogTitle = `${safeTitle} – PicURL by Code Garage`;
    const ogDesc = `Preview or download ${safeTitle}.${escapeHtmlAttr(record.extension)} (${sizeText}) hosted free on PicURL by Code Garage (SM Developer).`;
    const primaryOgImage = record.category === 'image' ? directUrl : logoUrl;

    let mediaPreviewHtml = `<div style="padding:36px 20px;text-align:center;background:#0B0F17;border-radius:10px;border:1px solid #1E293B;">
      <div style="font-size:13px;font-family:monospace;color:#60A5FA;margin-bottom:8px;">.${extUpper} · ${sizeText}</div>
      <div style="font-size:16px;font-weight:600;color:#F8FAFC;word-break:break-word;">${safeTitle}.${escapeHtmlAttr(record.extension)}</div>
    </div>`;

    if (record.category === 'image') {
      mediaPreviewHtml = `<div style="background:#0B0F17;border-radius:10px;border:1px solid #1E293B;overflow:hidden;display:flex;justify-content:center;align-items:center;max-height:70vh;">
        <img src="${directUrl}" alt="${safeTitle}" style="max-width:100%;max-height:70vh;object-fit:contain;display:block;" />
      </div>`;
    } else if (record.category === 'video') {
      mediaPreviewHtml = `<div style="background:#000;border-radius:10px;border:1px solid #1E293B;overflow:hidden;">
        <video controls playsinline preload="metadata" src="${directUrl}" style="width:100%;max-height:70vh;display:block;"></video>
      </div>`;
    } else if (record.category === 'audio') {
      mediaPreviewHtml = `<div style="padding:28px;background:#0B0F17;border-radius:10px;border:1px solid #1E293B;text-align:center;">
        <audio controls src="${directUrl}" style="width:100%;max-width:480px;"></audio>
      </div>`;
    }

    const apkBlock = record.apk
      ? `<div style="margin-top:16px;padding:14px;border-radius:10px;background:#0B0F17;border:1px solid #1E293B;display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;font-size:12px;">
          <div><div style="color:#94A3B8;">Package</div><div style="font-family:monospace;color:#F8FAFC;margin-top:2px;word-break:break-all;">${escapeHtmlAttr(record.apk.package_name || 'N/A')}</div></div>
          <div><div style="color:#94A3B8;">Version</div><div style="font-family:monospace;color:#F8FAFC;margin-top:2px;">${escapeHtmlAttr(record.apk.version_name || '—')} (${record.apk.version_code ?? '—'})</div></div>
          <div><div style="color:#94A3B8;">SDK</div><div style="font-family:monospace;color:#F8FAFC;margin-top:2px;">Min ${record.apk.min_sdk ?? '—'} · Target ${record.apk.target_sdk ?? '—'}</div></div>
        </div>`
      : '';

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${ogTitle}</title>
  <meta name="description" content="${ogDesc}" />
  <link rel="canonical" href="${shareUrl}" />
  <link rel="icon" type="image/png" href="${logoUrl}" />
  <link rel="apple-touch-icon" href="${baseUrl}/apple-touch-icon.png" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="PicURL · Code Garage" />
  <meta property="og:title" content="${ogTitle}" />
  <meta property="og:description" content="${ogDesc}" />
  <meta property="og:url" content="${shareUrl}" />
  <meta property="og:image" content="${primaryOgImage}" />
  <meta property="og:image:alt" content="${safeTitle} hosted on PicURL" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${ogTitle}" />
  <meta name="twitter:description" content="${ogDesc}" />
  <meta name="twitter:image" content="${primaryOgImage}" />
</head>
<body style="margin:0;background:#0B0F17;color:#F8FAFC;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:100vh;display:flex;flex-direction:column;">
  <header style="border-bottom:1px solid #1E293B;background:#0F1522;padding:14px 20px;">
    <div style="max-width:900px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;">
      <a href="${baseUrl}/" style="display:flex;align-items:center;gap:10px;text-decoration:none;color:#fff;font-weight:700;font-size:17px;">
        <img src="${logoUrl}" alt="PicURL Logo" width="32" height="32" style="border-radius:8px;object-fit:cover;" />
        <span>PicURL</span>
      </a>
      <a href="${baseUrl}/" style="padding:8px 14px;border-radius:8px;background:#2563EB;color:#fff;text-decoration:none;font-size:13px;font-weight:600;">Upload Files</a>
    </div>
  </header>
  <main style="flex:1;max-width:900px;width:100%;margin:0 auto;padding:24px 16px;box-sizing:border-box;">
    <div style="background:#111827;border:1px solid #1E293B;border-radius:14px;padding:20px;">
      ${mediaPreviewHtml}
      ${apkBlock}
      <div style="margin-top:18px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
        <div style="min-width:0;">
          <h1 style="margin:0;font-size:18px;font-weight:700;word-break:break-word;">${safeTitle}</h1>
          <div style="margin-top:4px;font-size:12px;color:#94A3B8;font-family:monospace;">.${extUpper} · ${sizeText}</div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <a href="${directUrl}" target="_blank" rel="noopener noreferrer" style="padding:9px 14px;border-radius:8px;border:1px solid #334155;color:#E2E8F0;text-decoration:none;font-size:13px;font-weight:600;">Open Raw File</a>
          <a href="${downloadUrl}" download style="padding:9px 16px;border-radius:8px;background:#2563EB;color:#fff;text-decoration:none;font-size:13px;font-weight:600;">Download (${sizeText})</a>
        </div>
      </div>
    </div>
  </main>
  <footer style="border-top:1px solid #1E293B;padding:16px 20px;text-align:center;font-size:12px;color:#94A3B8;">
    PicURL · A <strong style="color:#E2E8F0;">Code Garage</strong> Product · Developed by <strong style="color:#E2E8F0;">SM Developer</strong>
  </footer>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(html);
  });

  return app;
}
