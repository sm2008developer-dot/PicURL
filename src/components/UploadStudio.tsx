import {
  Archive,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  File as FileIcon,
  FileAudio,
  FileText,
  FileVideo,
  FolderOpen,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  Link2,
  Loader2,
  Package,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  UploadCloud,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Translations } from '../lib/i18n';
import {
  blobToDataUrl,
  formatBytes,
  formatCountdown,
  formatEmbedCode,
  isSafeDisplayUrl,
  mimeToExtension,
  readImageDimensions,
} from '../lib/imageProcessor';
import {
  inferFileCategory,
  loadSampleApkFile,
  loadSampleFiles,
  saveLocalFile,
  uploadFileToServer,
} from '../lib/storage';
import type { FileCategory, LinkFormat, QueuedFile, StoredFileItem } from '../types';

interface UploadStudioProps {
  t: Translations;
  activeApiKey: string | null;
  expirationSec: number;
  onExpirationChange: (sec: number) => void;
  autoDetect: boolean;
  onAutoDetectChange: (enabled: boolean) => void;
  queue: QueuedFile[];
  onQueueChange: React.Dispatch<React.SetStateAction<QueuedFile[]>>;
  onFilesAdded: (items: StoredFileItem[]) => void;
  onGoToDashboard: () => void;
  onGoToOptimizer: () => void;
  externalTriggerCount: number;
  onNotify: (message: string) => void;
}

// Unlimited file size supported via streaming disk uploads

function CategoryIcon({ category, className }: { category: FileCategory; className?: string }) {
  switch (category) {
    case 'apk':
      return <Package className={className} />;
    case 'archive':
      return <Archive className={className} />;
    case 'video':
      return <FileVideo className={className} />;
    case 'audio':
      return <FileAudio className={className} />;
    case 'document':
      return <FileText className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    default:
      return <FileIcon className={className} />;
  }
}

export function UploadStudio({
  t,
  activeApiKey,
  expirationSec,
  onExpirationChange,
  autoDetect,
  onAutoDetectChange,
  queue,
  onQueueChange,
  onFilesAdded,
  onGoToDashboard,
  onGoToOptimizer,
  externalTriggerCount,
  onNotify,
}: UploadStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [loadingSampleType, setLoadingSampleType] = useState<'img' | 'apk' | null>(null);
  const [activeLinkFormat, setActiveLinkFormat] = useState<LinkFormat>('direct');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const uploadSingleItem = useCallback(
    async (item: QueuedFile): Promise<StoredFileItem | null> => {
      onQueueChange((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                status: 'uploading',
                uploadProgress: 0,
                uploadedBytes: 0,
                uploadSpeedBps: 0,
                error: undefined,
              }
            : q,
        ),
      );

      try {
        const safeExt = item.extension || 'bin';
        const uploadFilename = `${item.name}.${safeExt}`;
        let lastUiTick = 0;

        const { item: uploaded, elapsedMs } = await uploadFileToServer({
          blob: item.file,
          filename: uploadFilename,
          title: item.name,
          apiKey: activeApiKey,
          expirationSec,
          autoDetect,
          width: item.width,
          height: item.height,
          originalSize: item.size,
          onProgress: ({ loaded, percent, speedBps }) => {
            const now = performance.now();
            if (percent < 100 && now - lastUiTick < 60) return;
            lastUiTick = now;
            onQueueChange((prev) =>
              prev.map((q) =>
                q.localId === item.localId
                  ? {
                      ...q,
                      uploadProgress: percent,
                      uploadedBytes: loaded,
                      uploadSpeedBps: speedBps,
                    }
                  : q,
              ),
            );
          },
        });

        let localThumb: string | undefined;
        if (uploaded.category === 'image' && item.size <= 1_200_000) {
          localThumb = await blobToDataUrl(item.file).catch(() => undefined);
        }

        const fullRecord: StoredFileItem = { ...uploaded, localDataUrl: localThumb };
        await saveLocalFile(fullRecord);

        onQueueChange((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? {
                  ...q,
                  status: 'done',
                  uploadProgress: 100,
                  uploadedBytes: item.size,
                  elapsedMs,
                  result: fullRecord,
                }
              : q,
          ),
        );

        return fullRecord;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed';
        onQueueChange((prev) =>
          prev.map((q) =>
            q.localId === item.localId ? { ...q, status: 'error', error: message } : q,
          ),
        );
        return null;
      }
    },
    [activeApiKey, autoDetect, expirationSec, onQueueChange],
  );

  const enqueueAndAutoUpload = useCallback(
    async (fileList: FileList | File[]) => {
      const validFiles = Array.from(fileList).filter((file) => file.size > 0);
      if (validFiles.length === 0) return;

      const prepared: QueuedFile[] = [];
      for (const file of validFiles) {
        const category = inferFileCategory(file.name, file.type);
        const ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
        let width = 0;
        let height = 0;
        let previewUrl: string | undefined;

        if (category === 'image' && file.type !== 'image/svg+xml') {
          try {
            const dims = await readImageDimensions(file);
            width = dims.width;
            height = dims.height;
            previewUrl = dims.previewUrl;
          } catch {
            // Non-decodable image fallback
          }
        }

        prepared.push({
          localId: `f_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
          file,
          name: file.name.replace(/\.[^.]+$/, '') || 'file',
          extension: ext,
          category,
          previewUrl,
          size: file.size,
          width,
          height,
          mime: file.type || 'application/octet-stream',
          status: 'pending',
        });
      }

      if (prepared.length === 0) return;
      onQueueChange((prev) => [...prepared, ...prev]);

      // Ultra-fast parallel upload (up to 4 concurrent files at once)
      setIsUploadingBatch(true);
      const uploadedRecords: StoredFileItem[] = [];
      const concurrency = 4;
      for (let i = 0; i < prepared.length; i += concurrency) {
        const chunk = prepared.slice(i, i + concurrency);
        const results = await Promise.all(chunk.map((item) => uploadSingleItem(item)));
        for (const r of results) {
          if (r) uploadedRecords.push(r);
        }
      }

      if (uploadedRecords.length > 0) {
        onFilesAdded(uploadedRecords);
        onNotify(`${uploadedRecords.length} file(s) uploaded and live.`);
      }
      setIsUploadingBatch(false);
    },
    [onFilesAdded, onNotify, onQueueChange, uploadSingleItem],
  );

  // Trigger file picker when header Upload button is clicked
  const prevTriggerRef = useRef(externalTriggerCount);
  useEffect(() => {
    if (externalTriggerCount !== prevTriggerRef.current) {
      prevTriggerRef.current = externalTriggerCount;
      fileInputRef.current?.click();
    }
  }, [externalTriggerCount]);

  // Clipboard Ctrl+V screenshot paste support
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pasted: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            const ext = file.type.startsWith('image/') ? mimeToExtension(file.type) : 'bin';
            pasted.push(
              new File([file], file.name || `clipboard-${Date.now()}.${ext}`, {
                type: file.type || 'application/octet-stream',
              }),
            );
          }
        }
      }
      if (pasted.length > 0) {
        void enqueueAndAutoUpload(pasted);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [enqueueAndAutoUpload]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void enqueueAndAutoUpload(e.dataTransfer.files);
    }
  };

  const handleLoadSamples = async () => {
    setLoadingSampleType('img');
    try {
      const files = await loadSampleFiles();
      await enqueueAndAutoUpload(files);
    } catch {
      onNotify('Could not load sample images.');
    } finally {
      setLoadingSampleType(null);
    }
  };

  const handleLoadSampleApk = async () => {
    setLoadingSampleType('apk');
    try {
      const apkFile = await loadSampleApkFile();
      await enqueueAndAutoUpload([apkFile]);
    } catch {
      onNotify('Could not load sample APK.');
    } finally {
      setLoadingSampleType(null);
    }
  };

  const retryFailed = async () => {
    const failed = queue.filter((q) => q.status === 'error' || q.status === 'pending');
    if (failed.length === 0) return;
    setIsUploadingBatch(true);
    const added: StoredFileItem[] = [];
    for (const item of failed) {
      const res = await uploadSingleItem(item);
      if (res) added.push(res);
    }
    if (added.length > 0) onFilesAdded(added);
    setIsUploadingBatch(false);
  };

  const removeQueued = (localId: string) => {
    onQueueChange((prev) => {
      const target = prev.find((q) => q.localId === localId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.localId !== localId);
    });
  };

  const clearQueue = () => {
    queue.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    onQueueChange([]);
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      onNotify('Copy failed.');
    }
  };

  const completedItems = queue.filter((q) => q.status === 'done' && q.result);
  const failedOrPendingCount = queue.filter((q) => q.status === 'error' || q.status === 'pending').length;

  const copyAllLinks = () => {
    const lines = completedItems
      .filter((q) => q.result)
      .map((q) =>
        formatEmbedCode(
          q.result!.url,
          q.result!.title,
          activeLinkFormat,
          q.result!.category === 'image',
          q.result!.shareUrl,
        ),
      );
    if (lines.length > 0) void copyText(lines.join('\n'), 'all_links');
  };

  const ttlOptions = [
    { value: 0, label: t.ttl.never },
    { value: 300, label: t.ttl.m5 },
    { value: 900, label: t.ttl.m15 },
    { value: 3600, label: t.ttl.h1 },
    { value: 21600, label: t.ttl.h6 },
    { value: 86400, label: t.ttl.h24 },
    { value: 604800, label: t.ttl.d7 },
  ];

  return (
    <div className="space-y-8">
      {/* Focused Hero Header */}
      <section className="space-y-4">
        <div className="max-w-3xl">
          <h1
            className="text-3xl sm:text-4xl lg:text-[42px] font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.15]"
            style={{ textWrap: 'balance' }}
          >
            {t.hero.title}
          </h1>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            {t.hero.subtitle}
          </p>
        </div>

        {/* Beginner-Friendly 3-Step Flow Indicator (Clean Unboxed Typography) */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">01</span>
            <span>Drop or choose any file</span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">→</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">02</span>
            <span>Auto-upload &amp; detect metadata</span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">→</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">03</span>
            <span>Copy Direct URL, Share Card, or HTML embed</span>
          </span>
        </div>
      </section>

      {/* Clean Single-Focus Universal Dropzone (No compression sliders cluttering upload) */}
      <section className="space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`group relative rounded-xl border-2 border-dashed transition-all duration-150 cursor-pointer px-6 py-10 sm:py-14 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            isDragging
              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-400'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:border-blue-500 dark:hover:border-blue-500'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                void enqueueAndAutoUpload(e.target.files);
                e.target.value = '';
              }
            }}
          />

          <div className="mx-auto w-13 h-13 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4 transition-transform duration-150 group-hover:-translate-y-0.5">
            {isUploadingBatch ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : (
              <UploadCloud className="w-6 h-6" />
            )}
          </div>

          <h2 className="text-lg sm:text-xl font-display font-semibold text-slate-900 dark:text-white">
            {t.hero.dropTitle}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            {t.hero.dropSubtitle}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <span className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap">
              <UploadCloud className="w-4 h-4" />
              {t.hero.browseFiles}
            </span>

            <button
              type="button"
              disabled={loadingSampleType !== null}
              onClick={(e) => {
                e.stopPropagation();
                void handleLoadSampleApk();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {loadingSampleType === 'apk' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Package className="w-4 h-4" />
              )}
              <span>{t.hero.trySampleApk}</span>
            </button>

            <button
              type="button"
              disabled={loadingSampleType !== null}
              onClick={(e) => {
                e.stopPropagation();
                void handleLoadSamples();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {loadingSampleType === 'img' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderOpen className="w-4 h-4" />
              )}
              <span>{t.hero.trySamples}</span>
            </button>
          </div>

          <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">{t.hero.pasteHint}</p>
        </div>

        {/* Compact Single-Row Upload Options Bar: Expiry + Auto-Detect + Link to Separate Image Studio */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {/* Link Expiry Selector */}
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-slate-400 shrink-0" />
              <label
                htmlFor="upload-expiry-select"
                className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
              >
                {t.hero.expiryLabel}:
              </label>
              <select
                id="upload-expiry-select"
                value={expirationSec}
                onChange={(e) => onExpirationChange(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              >
                {ttlOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Auto-Detect Metadata Toggle */}
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoDetect}
                onChange={(e) => onAutoDetectChange(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <Cpu className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="font-medium">{t.hero.autoDetectLabel}</span>
            </label>
          </div>

          {/* Clean redirect to Separate Image Optimizer & Editor Studio */}
          <button
            type="button"
            onClick={onGoToOptimizer}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors whitespace-nowrap self-start md:self-auto"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>{t.hero.openOptimizer}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {/* Live Uploaded Queue & Instant Links + APK Inspector */}
        {queue.length > 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  {t.queue.title}
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {completedItems.length}/{queue.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {failedOrPendingCount > 0 && (
                  <button
                    type="button"
                    disabled={isUploadingBatch}
                    onClick={() => void retryFailed()}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Retry ({failedOrPendingCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  + {t.queue.addMore}
                </button>
                <button
                  type="button"
                  onClick={clearQueue}
                  disabled={isUploadingBatch}
                  className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {t.queue.clearAll}
                </button>
              </div>
            </div>

            {completedItems.length > 0 && (
              <div className="px-4 sm:px-5 py-2.5 bg-slate-50 dark:bg-[#0D131F] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
                  {(['direct', 'share', 'download', 'html', 'markdown', 'bbcode'] as LinkFormat[]).map(
                    (fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setActiveLinkFormat(fmt)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          activeLinkFormat === fmt
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {fmt === 'direct'
                          ? 'Direct URL'
                          : fmt === 'share'
                            ? 'Share Card'
                            : fmt === 'download'
                              ? 'Download'
                              : fmt === 'html'
                                ? 'HTML'
                                : fmt === 'markdown'
                                  ? 'Markdown'
                                  : 'BBCode'}
                      </button>
                    ),
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={copyAllLinks}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {copiedId === 'all_links' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'all_links' ? t.queue.copied : t.queue.copyAllLinks}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoToDashboard}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {t.queue.openDashboard}
                  </button>
                </div>
              </div>
            )}

            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {queue.map((item) => {
                const res = item.result;
                const embedCode = res
                  ? formatEmbedCode(
                      res.url,
                      res.title,
                      activeLinkFormat,
                      res.category === 'image',
                      res.shareUrl,
                    )
                  : null;
                const isPermanent = Boolean(res?.neverExpires || res?.expiresAt === 0);

                return (
                  <li key={item.localId} className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-start gap-4">
                      {/* Thumbnail or Crisp File Type Tile */}
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-center shrink-0">
                        {item.previewUrl && isSafeDisplayUrl(item.previewUrl) ? (
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <CategoryIcon
                            category={res?.category || item.category}
                            className={`w-6 h-6 ${
                              (res?.category || item.category) === 'apk'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-blue-600 dark:text-blue-400'
                            }`}
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {res?.title || item.name}
                            <span className="ml-1.5 text-xs font-mono font-normal text-slate-400 uppercase">
                              .{res?.extension || item.extension}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeQueued(item.localId)}
                            title={t.queue.remove}
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Unboxed Metadata Line */}
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <span>{formatBytes(res?.size || item.size)}</span>
                          {item.width > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {item.width}×{item.height}
                              </span>
                            </>
                          )}
                          {item.elapsedMs !== undefined && item.elapsedMs > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.elapsedMs}ms</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          {item.status === 'uploading' && (
                            <span className="text-blue-600 dark:text-blue-400 inline-flex items-center gap-1.5 font-medium">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>
                                {formatBytes(item.uploadedBytes ?? 0)} / {formatBytes(item.size)} ·{' '}
                                {item.uploadProgress ?? 0}%
                                {item.uploadSpeedBps && item.uploadSpeedBps > 0
                                  ? ` · ${formatBytes(item.uploadSpeedBps)}/s`
                                  : ''}
                              </span>
                            </span>
                          )}
                          {item.status === 'done' && res && (
                            <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 font-medium">
                              {isPermanent ? (
                                <>
                                  <InfinityIcon className="w-3.5 h-3.5" />
                                  <span>{t.dashboard.permanentBadge}</span>
                                </>
                              ) : (
                                <span>
                                  {t.queue.done} · {t.dashboard.expiresIn} {formatCountdown(res.expiresAt)}
                                </span>
                              )}
                            </span>
                          )}
                          {item.status === 'error' && (
                            <span className="text-red-600 dark:text-red-400 font-medium inline-flex items-center gap-2 flex-wrap">
                              <span>{item.error || t.queue.error}</span>
                              <button
                                type="button"
                                disabled={isUploadingBatch}
                                onClick={() => void uploadSingleItem(item).then((r) => r && onFilesAdded([r]))}
                                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-sans font-semibold disabled:opacity-50"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Retry</span>
                              </button>
                            </span>
                          )}
                        </div>

                        {/* Live Upload Progress Bar (Bytes + Percentage %) */}
                        {item.status === 'uploading' && (
                          <div className="mt-2.5 space-y-1">
                            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-blue-600 dark:bg-blue-500 transition-[width] duration-150 ease-out"
                                style={{ width: `${Math.max(2, item.uploadProgress ?? 0)}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {/* Auto-Detected APK Metadata Breakdown */}
                        {res?.apk && (
                          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs">
                            <div>
                              <span className="text-slate-400 block text-[11px]">Package Name</span>
                              <span className="font-mono text-slate-900 dark:text-slate-100 font-medium break-all">
                                {res.apk.package_name || 'N/A'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[11px]">Version</span>
                              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                                {res.apk.version_name || '—'}{' '}
                                {res.apk.version_code !== null && `(Code ${res.apk.version_code})`}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[11px]">Android SDK</span>
                              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                                Min {res.apk.min_sdk ?? '—'} · Target {res.apk.target_sdk ?? '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[11px]">ABIs / Integrity</span>
                              <span className="font-mono text-slate-900 dark:text-slate-100 font-medium">
                                {res.apk.abis.length > 0 ? res.apk.abis.join(', ') : 'Universal'}{' '}
                                {res.apk.signed ? '· Signed' : ''}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Instant Shareable URL Bar */}
                    {embedCode && res && (
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1">
                        <div className="flex-1 min-w-[200px] flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                          <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <input
                            type="text"
                            readOnly
                            value={embedCode}
                            onFocus={(e) => e.currentTarget.select()}
                            className="w-full bg-transparent text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none truncate"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void copyText(embedCode, item.localId)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            {copiedId === item.localId ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>{t.queue.copied}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>{t.queue.copyLink}</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                res.shareUrl || res.url.replace(/\/(f|i)\//, '/p/'),
                                `share_${item.localId}`,
                              )
                            }
                            title="Copy Rich Social Share Card Link"
                            className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                          >
                            {copiedId === `share_${item.localId}` ? (
                              <Check className="w-4 h-4 text-emerald-500" />
                            ) : (
                              <Share2 className="w-4 h-4" />
                            )}
                          </button>
                          <a
                            href={res.downloadUrl || `${res.url}?download=1`}
                            title={t.queue.download}
                            className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                          <a
                            href={res.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={t.dashboard.openFile}
                            className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Clean Hairline-Divided Platform Pillars */}
      <section className="pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            01. {t.pillars.universalTitle}
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.pillars.universalDesc}
          </p>
        </div>
        <div>
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            02. {t.pillars.apkTitle}
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.pillars.apkDesc}
          </p>
        </div>
        <div>
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            03. {t.pillars.apiTitle}
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.pillars.apiDesc}
          </p>
        </div>
      </section>
    </div>
  );
}
