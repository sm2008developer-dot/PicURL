import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  ImagePlus,
  Link2,
  Loader2,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Translations } from '../lib/i18n';
import {
  downloadBlob,
  formatBytes,
  formatSavingsPercent,
  isSafeDisplayUrl,
  mimeToExtension,
  processImageClientSide,
  readImageDimensions,
} from '../lib/imageProcessor';
import { loadSampleFiles } from '../lib/storage';
import type { OutputFormat, ProcessingOptions, StoredFileItem } from '../types';

export interface OptimizerItem {
  id: string;
  file: File;
  name: string;
  originalUrl: string;
  originalSize: number;
  originalWidth: number;
  originalHeight: number;
  originalMime: string;
  optimizedUrl?: string;
  optimizedBlob?: Blob;
  optimizedSize?: number;
  optimizedWidth?: number;
  optimizedHeight?: number;
  optimizedMime?: string;
  hostedResult?: StoredFileItem;
  isProcessing: boolean;
}

interface OptimizerLabProps {
  t: Translations;
  expirationSec: number;
  onExpirationChange: (sec: number) => void;
  onHostOptimized: (
    name: string,
    blob: Blob,
    width: number,
    height: number,
    mime: string,
    originalSize: number,
  ) => Promise<StoredFileItem>;
  onOpenEditor: (item: OptimizerItem) => void;
  onNotify: (message: string) => void;
}

export function OptimizerLab({
  t,
  expirationSec,
  onExpirationChange,
  onHostOptimized,
  onOpenEditor,
  onNotify,
}: OptimizerLabProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<OptimizerItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [splitPercent, setSplitPercent] = useState(50);
  const [format, setFormat] = useState<OutputFormat>('image/webp');
  const [quality, setQuality] = useState(0.8);
  const [maxWidth, setMaxWidth] = useState(1920);
  const [hostingId, setHostingId] = useState<string | null>(null);
  const [isHostingAll, setIsHostingAll] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedItem = items.find((i) => i.id === selectedId) || items[0] || null;

  const addFiles = async (fileList: FileList | File[]) => {
    const valid = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') && f.type !== 'image/svg+xml' && f.size > 0,
    );
    if (valid.length === 0) return;

    const added: OptimizerItem[] = [];
    for (const file of valid) {
      try {
        const { width, height, previewUrl } = await readImageDimensions(file);
        added.push({
          id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          file,
          name: file.name.replace(/\.[^.]+$/, '') || 'image',
          originalUrl: previewUrl,
          originalSize: file.size,
          originalWidth: width,
          originalHeight: height,
          originalMime: file.type || 'image/jpeg',
          isProcessing: true,
        });
      } catch {
        // Skip unreadable image
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...added, ...prev]);
      setSelectedId((prev) => prev || added[0].id);
    }
  };

  // Client-side Canvas batch optimization
  useEffect(() => {
    if (items.length === 0) return;
    let cancelled = false;

    const opts: ProcessingOptions = {
      autoOptimize: true,
      quality,
      format,
      resizeMode: maxWidth > 0 ? 'max-width' : 'original',
      maxWidth,
      width: maxWidth || 1920,
      height: 1080,
      lockAspect: true,
      expirationSec,
      hostingMode: 'local',
    };

    const timer = setTimeout(async () => {
      for (const item of items) {
        if (cancelled) return;
        try {
          const result = await processImageClientSide(item.file, item.originalMime, opts);
          if (cancelled) return;
          const nextUrl = URL.createObjectURL(result.blob);
          setItems((prev) =>
            prev.map((curr) => {
              if (curr.id !== item.id) return curr;
              if (curr.optimizedUrl) URL.revokeObjectURL(curr.optimizedUrl);
              return {
                ...curr,
                optimizedUrl: nextUrl,
                optimizedBlob: result.blob,
                optimizedSize: result.blob.size,
                optimizedWidth: result.width,
                optimizedHeight: result.height,
                optimizedMime: result.mime,
                isProcessing: false,
              };
            }),
          );
        } catch {
          if (!cancelled) {
            setItems((prev) =>
              prev.map((curr) => (curr.id === item.id ? { ...curr, isProcessing: false } : curr)),
            );
          }
        }
      }
    }, 110);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [items.length, format, quality, maxWidth, expirationSec]);

  const handleLoadSamples = async () => {
    setLoadingSamples(true);
    try {
      const files = await loadSampleFiles();
      await addFiles(files);
    } catch {
      onNotify('Could not load sample images.');
    } finally {
      setLoadingSamples(false);
    }
  };

  const handleDownloadAll = () => {
    const ready = items.filter((i) => i.optimizedBlob);
    ready.forEach((item, index) => {
      setTimeout(() => {
        if (item.optimizedBlob) {
          const ext = mimeToExtension(item.optimizedMime || item.originalMime);
          downloadBlob(item.optimizedBlob, `${item.name}-optimized.${ext}`);
        }
      }, index * 160);
    });
  };

  const handleHostSingle = async (item: OptimizerItem) => {
    if (!item.optimizedBlob) return;
    setHostingId(item.id);
    try {
      const hosted = await onHostOptimized(
        item.name,
        item.optimizedBlob,
        item.optimizedWidth || item.originalWidth,
        item.optimizedHeight || item.originalHeight,
        item.optimizedMime || item.originalMime,
        item.originalSize,
      );
      setItems((prev) =>
        prev.map((curr) => (curr.id === item.id ? { ...curr, hostedResult: hosted } : curr)),
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setHostingId(null);
    }
  };

  const handleHostAll = async () => {
    const ready = items.filter((i) => i.optimizedBlob && !i.hostedResult);
    if (ready.length === 0) return;
    setIsHostingAll(true);
    try {
      for (const item of ready) {
        await handleHostSingle(item);
      }
      onNotify(`Created ${ready.length} hosted URL(s).`);
    } finally {
      setIsHostingAll(false);
    }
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

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.originalUrl);
        if (target.optimizedUrl) URL.revokeObjectURL(target.optimizedUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const totalOrig = items.reduce((sum, i) => sum + i.originalSize, 0);
  const totalOpt = items.reduce((sum, i) => sum + (i.optimizedSize ?? i.originalSize), 0);
  const totalSavedPct = formatSavingsPercent(totalOrig, totalOpt);

  const ttlOptions = [
    { value: 0, label: t.ttl.never },
    { value: 300, label: t.ttl.m5 },
    { value: 3600, label: t.ttl.h1 },
    { value: 86400, label: t.ttl.h24 },
    { value: 604800, label: t.ttl.d7 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            {t.optimizer.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {t.optimizer.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <ImagePlus className="w-4 h-4" />
            <span>{t.hero.browseFiles}</span>
          </button>
          {items.length > 0 && (
            <>
              <button
                type="button"
                disabled={isHostingAll || !items.some((i) => i.optimizedBlob && !i.hostedResult)}
                onClick={() => void handleHostAll()}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {isHostingAll ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <UploadCloud className="w-4 h-4" />
                )}
                <span>{t.optimizer.hostAllOnPicurl}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadAll}
                className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>{t.optimizer.downloadAll}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void addFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Dedicated Compression, Format, Resize & Link Expiry Controls */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
            {t.controls.format}
          </label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                ['image/webp', 'WebP'],
                ['image/jpeg', 'JPEG'],
                ['image/png', 'PNG'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFormat(val)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                  format === val
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">{t.controls.quality}</span>
            <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
              {Math.round(quality * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={15}
            max={100}
            value={Math.round(quality * 100)}
            onChange={(e) => setQuality(Number(e.target.value) / 100)}
            className="w-full"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
            {t.controls.maxWidth}
          </label>
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {[
              { value: 0, label: 'Orig' },
              { value: 1920, label: '1920' },
              { value: 1280, label: '1280' },
              { value: 800, label: '800' },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setMaxWidth(opt.value)}
                className={`py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors ${
                  maxWidth === opt.value
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>{t.hero.expiryLabel}</span>
          </label>
          <select
            value={expirationSec}
            onChange={(e) => onExpirationChange(Number(e.target.value))}
            className="w-full px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
          >
            {ttlOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {items.length === 0 ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files) void addFiles(e.dataTransfer.files);
          }}
          className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] py-14 px-6 text-center"
        >
          <div className="mx-auto w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
            <SlidersHorizontal className="w-6 h-6" />
          </div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            {t.optimizer.dropHint}
          </h2>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {t.optimizer.zeroServerNote}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <ImagePlus className="w-4 h-4" />
              <span>{t.hero.browseFiles}</span>
            </button>
            <button
              type="button"
              disabled={loadingSamples}
              onClick={() => void handleLoadSamples()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              {loadingSamples ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderOpen className="w-4 h-4" />
              )}
              <span>{t.hero.trySamples}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive Before / After Split Inspector + Instant Hosted URL Bar */}
          {selectedItem && (
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
                  {t.optimizer.compareTitle}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {formatBytes(selectedItem.originalSize)} →{' '}
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatBytes(selectedItem.optimizedSize ?? selectedItem.originalSize)}
                  </span>
                </div>
              </div>

              <div className="relative aspect-[16/10] checkerboard-bg overflow-hidden select-none">
                {isSafeDisplayUrl(selectedItem.optimizedUrl || selectedItem.originalUrl) && (
                  <img
                    src={selectedItem.optimizedUrl || selectedItem.originalUrl}
                    alt={`${selectedItem.name} optimized`}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-contain"
                  />
                )}
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                >
                  {isSafeDisplayUrl(selectedItem.originalUrl) && (
                    <img
                      src={selectedItem.originalUrl}
                      alt={`${selectedItem.name} original`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
                <div
                  className="absolute inset-y-0 w-0.5 bg-white shadow-md pointer-events-none"
                  style={{ left: `${splitPercent}%` }}
                />
                <span className="absolute top-3 left-3 px-2 py-1 rounded bg-slate-900/75 text-white text-[11px] font-mono">
                  {t.optimizer.before} · {formatBytes(selectedItem.originalSize)}
                </span>
                <span className="absolute top-3 right-3 px-2 py-1 rounded bg-slate-900/75 text-white text-[11px] font-mono">
                  {t.optimizer.after} · {formatBytes(selectedItem.optimizedSize ?? selectedItem.originalSize)}
                </span>
              </div>

              <div className="px-4 py-3.5 bg-slate-50 dark:bg-[#0D131F] border-t border-slate-200 dark:border-slate-800 space-y-3">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={splitPercent}
                  aria-label="Comparison split position"
                  onChange={(e) => setSplitPercent(Number(e.target.value))}
                  className="w-full"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t.optimizer.zeroServerNote}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenEditor(selectedItem)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{t.optimizer.editPhoto}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!selectedItem.optimizedBlob || hostingId === selectedItem.id}
                      onClick={() => void handleHostSingle(selectedItem)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors disabled:opacity-50"
                    >
                      {hostingId === selectedItem.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UploadCloud className="w-3.5 h-3.5" />
                      )}
                      <span>{t.optimizer.hostOnPicurl}</span>
                    </button>
                  </div>
                </div>

                {/* Instant Hosted Direct URL Output right inside Image Studio */}
                {selectedItem.hostedResult && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                    <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0B0F17] border border-emerald-300 dark:border-emerald-900">
                      <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <input
                        type="text"
                        readOnly
                        value={selectedItem.hostedResult.url}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full bg-transparent text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none truncate"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(selectedItem.hostedResult!.url, selectedItem.id)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {copiedId === selectedItem.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === selectedItem.id ? t.queue.copied : t.queue.copyLink}</span>
                    </button>
                    <a
                      href={selectedItem.hostedResult.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Batch Optimized List */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Batch ({items.length})
              </span>
              <span className="text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                {totalSavedPct > 0
                  ? `-${totalSavedPct}% (${formatBytes(totalOrig - totalOpt)} saved)`
                  : formatBytes(totalOpt)}
              </span>
            </div>

            <ul className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[480px] overflow-y-auto">
              {items.map((item) => {
                const saved = item.optimizedSize
                  ? formatSavingsPercent(item.originalSize, item.optimizedSize)
                  : 0;
                const active = selectedItem?.id === item.id;
                return (
                  <li
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={`p-3.5 flex items-center gap-3 cursor-pointer transition-colors ${
                      active
                        ? 'bg-blue-50/60 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 checkerboard-bg shrink-0">
                      <img
                        src={item.optimizedUrl || item.originalUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {item.name}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatBytes(item.originalSize)} →{' '}
                        {item.optimizedSize ? formatBytes(item.optimizedSize) : '...'}
                        {saved > 0 && (
                          <span className="ml-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                            -{saved}%
                          </span>
                        )}
                      </div>
                      {item.hostedResult && (
                        <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 truncate mt-0.5">
                          {t.optimizer.hostedUrlReady}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.optimizedBlob) {
                            const ext = mimeToExtension(item.optimizedMime || item.originalMime);
                            downloadBlob(item.optimizedBlob, `${item.name}-optimized.${ext}`);
                          }
                        }}
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded"
                        title={t.queue.download}
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeItem(item.id);
                        }}
                        className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded"
                        title={t.queue.remove}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
