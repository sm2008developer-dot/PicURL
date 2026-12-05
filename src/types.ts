export type ActiveTab = 'upload' | 'dashboard' | 'optimizer' | 'api' | 'privacy' | 'terms';

export type Language = 'en' | 'bn';

export type OutputFormat = 'original' | 'image/webp' | 'image/jpeg' | 'image/png';

export type ResizeMode = 'original' | 'max-width' | 'exact';

export type HostingMode = 'hosted' | 'local';

export type CropPreset = 'free' | '1:1' | '16:9' | '4:3' | '9:16';

export type LinkFormat = 'direct' | 'share' | 'download' | 'html' | 'markdown' | 'bbcode';

export type FileCategory = 'image' | 'apk' | 'archive' | 'video' | 'audio' | 'document' | 'other';

export interface ApkMetadata {
  package_name: string | null;
  version_name: string | null;
  version_code: number | null;
  min_sdk: number | null;
  target_sdk: number | null;
  compile_sdk: number | null;
  permissions: string[];
  abis: string[];
  signed: boolean;
  has_dex: boolean;
  file_count: number;
}

export interface ArchiveMetadata {
  file_count: number;
  top_entries: string[];
  is_apk: boolean;
}

export interface UserApiKeyItem {
  id: string;
  label: string;
  key: string;
  autoDetectDefault: boolean;
  defaultExpirationSec: number; // 0 = Never expire (permanent)
  createdAt: number;
}

export interface ProcessingOptions {
  autoOptimize: boolean;
  quality: number;
  format: OutputFormat;
  resizeMode: ResizeMode;
  maxWidth: number;
  width: number;
  height: number;
  lockAspect: boolean;
  expirationSec: number; // 0 = Never expire (permanent)
  hostingMode: HostingMode;
}

export interface ImageEditState {
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
  grayscale: boolean;
  cropPreset: CropPreset;
  cropScale: number;
  cropOffsetX: number;
  cropOffsetY: number;
  format: OutputFormat;
  quality: number;
  targetWidth: number;
  targetHeight: number;
  lockAspect: boolean;
}

export interface QueuedFile {
  localId: string;
  file: File;
  name: string;
  extension: string;
  category: FileCategory;
  previewUrl?: string;
  size: number;
  width: number;
  height: number;
  mime: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  uploadProgress?: number;
  uploadedBytes?: number;
  uploadSpeedBps?: number;
  error?: string;
  elapsedMs?: number;
  result?: StoredFileItem;
}

export interface StoredFileItem {
  id: string;
  title: string;
  originalFilename?: string;
  filename: string;
  url: string;
  shareUrl?: string;
  downloadUrl?: string;
  relativeUrl?: string;
  deleteToken?: string;
  mime: string;
  extension: string;
  category: FileCategory;
  size: number;
  originalSize: number;
  width: number;
  height: number;
  sha256?: string;
  autoDetected?: boolean;
  apk?: ApkMetadata | null;
  archive?: ArchiveMetadata | null;
  expiration: number;
  neverExpires?: boolean;
  createdAt: number;
  expiresAt: number;
  views: number;
  isLocalOnly?: boolean;
  localDataUrl?: string;
}

// Backward-compatible alias
export type StoredImageItem = StoredFileItem;

export interface SampleImageAsset {
  id: string;
  title: string;
  src: string;
  filename: string;
}
