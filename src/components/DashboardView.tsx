import {
  Archive,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  File as FileIcon,
  FileAudio,
  FileText,
  FileVideo,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  Link2,
  Package,
  Pencil,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Translations } from '../lib/i18n';
import {
  downloadBlob,
  formatBytes,
  formatCountdown,
  formatEmbedCode,
  isSafeDisplayUrl,
} from '../lib/imageProcessor';
import type { FileCategory, LinkFormat, StoredFileItem } from '../types';

interface DashboardViewProps {
  files: StoredFileItem[];
  t: Translations;
  onRename: (item: StoredFileItem, nextTitle: string) => Promise<void>;
  onDelete: (item: StoredFileItem) => Promise<void>;
  onBulkDelete: (items: StoredFileItem[]) => Promise<void>;
  onUpdateExpiry: (item: StoredFileItem, expirationSec: number) => Promise<void>;
  onEditImage: (item: StoredFileItem) => void;
  onUploadNew: () => void;
  onNotify: (message: string) => void;
}

type CategoryFilter = 'all' | 'image' | 'apk' | 'archive' | 'media' | 'document' | 'local';
type SortMode = 'newest' | 'largest' | 'expiring';

function CategoryTileIcon({ category, className }: { category: FileCategory; className?: string }) {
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

export function DashboardView({
  files,
  t,
  onRename,
  onDelete,
  onBulkDelete,
  onUpdateExpiry,
  onEditImage,
  onUploadNew,
  onNotify,
}: DashboardViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [linkFormat, setLinkFormat] = useState<LinkFormat>('direct');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const stats = useMemo(() => {
    const totalFiles = files.length;
    const activeLinks = files.filter(
      (f) => !f.isLocalOnly && (f.neverExpires || f.expiresAt === 0 || f.expiresAt > nowTick),
    ).length;
    const totalStorage = files.reduce((sum, f) => sum + (f.size || 0), 0);
    const apkCount = files.filter((f) => f.category === 'apk').length;
    return { totalFiles, activeLinks, totalStorage, apkCount };
  }, [files, nowTick]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files
      .filter((item) => {
        if (categoryFilter === 'local') {
          if (!item.isLocalOnly) return false;
        } else if (categoryFilter === 'media') {
          if (item.category !== 'video' && item.category !== 'audio') return false;
        } else if (categoryFilter !== 'all') {
          if (item.category !== categoryFilter) return false;
        }

        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.filename.toLowerCase().includes(q) ||
          item.extension.toLowerCase().includes(q) ||
          (item.apk?.package_name || '').toLowerCase().includes(q) ||
          (item.apk?.version_name || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortMode === 'largest') return b.size - a.size;
        if (sortMode === 'expiring') {
          const aExp = a.isLocalOnly || a.neverExpires || a.expiresAt === 0 ? Infinity : a.expiresAt;
          const bExp = b.isLocalOnly || b.neverExpires || b.expiresAt === 0 ? Infinity : b.expiresAt;
          return aExp - bExp;
        }
        return b.createdAt - a.createdAt;
      });
  }, [files, search, categoryFilter, sortMode]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
    } catch {
      onNotify('Copy failed.');
    }
  };

  const handleCopySelected = () => {
    const lines = filtered
      .filter((item) => selectedIds.has(item.id) && !item.isLocalOnly && item.url)
      .map((item) =>
        formatEmbedCode(item.url, item.title, linkFormat, item.category === 'image', item.shareUrl),
      );
    if (lines.length === 0) {
      onNotify('No hosted links in selection.');
      return;
    }
    void copyText(lines.join('\n'), 'bulk_copy');
  };

  const handleDeleteSelected = async () => {
    const targets = files.filter((f) => selectedIds.has(f.id));
    if (targets.length === 0) return;
    await onBulkDelete(targets);
    setSelectedIds(new Set());
  };

  const handleDownloadItem = async (item: StoredFileItem) => {
    const href = item.isLocalOnly
      ? item.localDataUrl || ''
      : item.downloadUrl || (item.url ? `${item.url}?download=1` : '');
    if (!href) return;

    if (item.isLocalOnly && item.localDataUrl) {
      try {
        const res = await fetch(item.localDataUrl);
        const blob = await res.blob();
        downloadBlob(blob, `${item.title}.${item.extension}`);
      } catch {
        onNotify('Download failed.');
      }
      return;
    }

    const a = document.createElement('a');
    a.href = href;
    a.download = `${item.title}.${item.extension}`;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const filterTabs: { id: CategoryFilter; label: string }[] = [
    { id: 'all', label: t.dashboard.all },
    { id: 'image', label: t.dashboard.images },
    { id: 'apk', label: t.dashboard.apks },
    { id: 'archive', label: t.dashboard.archives },
    { id: 'media', label: t.dashboard.media },
    { id: 'document', label: t.dashboard.docs },
    { id: 'local', label: t.dashboard.local },
  ];

  const expiryChoices = [
    { value: 0, label: t.ttl.never },
    { value: 300, label: t.ttl.m5 },
    { value: 3600, label: t.ttl.h1 },
    { value: 86400, label: t.ttl.h24 },
    { value: 604800, label: t.ttl.d7 },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            {t.dashboard.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.dashboard.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onUploadNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="w-4 h-4" />
          <span>{t.nav.startUpload}</span>
        </button>
      </div>

      {/* 4-Column Unboxed Storage Stat Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.totalFiles}
          </div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {stats.totalFiles}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.activeLinks}
          </div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {stats.activeLinks}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.totalStorage}
          </div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBytes(stats.totalStorage)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.dashboard.apkCount}
          </div>
          <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.apkCount}
          </div>
        </div>
      </section>

      {/* Filter, Search, Sort & Link Format Controls */}
      <section className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.dashboard.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sort Select */}
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort files"
              className="px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
            >
              <option value="newest">{t.dashboard.sortNewest}</option>
              <option value="largest">{t.dashboard.sortLargest}</option>
              <option value="expiring">{t.dashboard.sortExpiring}</option>
            </select>

            {/* Embed Link Format Selector */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg overflow-x-auto max-w-full">
              {(['direct', 'share', 'download', 'html', 'markdown', 'bbcode'] as LinkFormat[]).map(
                (fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setLinkFormat(fmt)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      linkFormat === fmt
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {fmt === 'direct'
                      ? 'Direct'
                      : fmt === 'share'
                        ? 'Share'
                        : fmt === 'download'
                          ? 'Download'
                          : fmt === 'html'
                            ? 'HTML'
                            : fmt === 'markdown'
                              ? 'MD'
                              : 'BBCode'}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800">
          {filterTabs.map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`relative px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-blue-600 dark:text-blue-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400" />
                )}
              </button>
            );
          })}
        </div>

        {/* Bulk Selection Bar */}
        {selectedIds.size > 0 && (
          <div className="px-4 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium font-mono tabular-nums text-blue-800 dark:text-blue-300">
              {selectedIds.size} {t.dashboard.selectedCount}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySelected}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-md transition-colors"
              >
                {copiedId === 'bulk_copy' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'bulk_copy' ? t.queue.copied : t.dashboard.copySelected}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteSelected()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.dashboard.deleteSelected}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* File Grid / Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] py-16 px-6 text-center">
          <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mb-4">
            <FileIcon className="w-6 h-6" />
          </div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            {t.dashboard.emptyTitle}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t.dashboard.emptyDesc}
          </p>
          <button
            type="button"
            onClick={onUploadNew}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>{t.dashboard.uploadFirst}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const isSelected = selectedIds.has(item.id);
            const isPermanent = Boolean(item.neverExpires || item.expiresAt === 0);
            const isExpired =
              !item.isLocalOnly && !isPermanent && item.expiresAt > 0 && item.expiresAt <= nowTick;
            const thumbSrc =
              item.category === 'image' ? item.localDataUrl || item.url : '';
            const embedCode =
              !item.isLocalOnly && item.url
                ? formatEmbedCode(
                    item.url,
                    item.title,
                    linkFormat,
                    item.category === 'image',
                    item.shareUrl,
                  )
                : '';

            return (
              <article
                key={item.id}
                className={`rounded-xl border bg-white dark:bg-[#111827] p-4 sm:p-5 flex flex-col gap-3.5 transition-colors ${
                  isSelected
                    ? 'border-blue-500 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Top Row: Select + Preview/Icon + Title + Actions */}
                <div className="flex items-start gap-3.5">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(item.id)}
                    aria-label={`Select ${item.title}`}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
                  />

                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-center shrink-0">
                    {thumbSrc && isSafeDisplayUrl(thumbSrc) ? (
                      <img
                        src={thumbSrc}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <CategoryTileIcon
                        category={item.category}
                        className={`w-6 h-6 ${
                          item.category === 'apk'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-blue-600 dark:text-blue-400'
                        }`}
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {editingTitleId === item.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void onRename(item, titleDraft);
                              setEditingTitleId(null);
                            } else if (e.key === 'Escape') {
                              setEditingTitleId(null);
                            }
                          }}
                          autoFocus
                          className="flex-1 min-w-0 px-2 py-1 text-sm rounded border border-blue-500 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            void onRename(item, titleDraft);
                            setEditingTitleId(null);
                          }}
                          className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700"
                        >
                          {t.dashboard.save}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTitleId(null)}
                          className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          {t.dashboard.cancel}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.title}
                        </h3>
                        <span className="text-[11px] font-mono uppercase text-slate-400 shrink-0">
                          .{item.extension}
                        </span>
                      </div>
                    )}

                    {/* Unboxed Metadata Line */}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{formatBytes(item.size)}</span>
                      {item.width > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.width}×{item.height}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      {item.isLocalOnly ? (
                        <span className="text-slate-600 dark:text-slate-300">
                          {t.dashboard.localBadge}
                        </span>
                      ) : isPermanent ? (
                        <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                          <InfinityIcon className="w-3.5 h-3.5" />
                          <span>{t.dashboard.permanentBadge}</span>
                        </span>
                      ) : isExpired ? (
                        <span className="text-red-600 dark:text-red-400">{t.dashboard.expired}</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          {t.dashboard.expiresIn} {formatCountdown(item.expiresAt)}
                        </span>
                      )}
                    </div>

                    {/* SHA-256 Digest if available */}
                    {item.sha256 && (
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono text-slate-400 dark:text-slate-500">
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[200px]">SHA256: {item.sha256.slice(0, 16)}…</span>
                        <button
                          type="button"
                          onClick={() => void copyText(item.sha256!, `sha_${item.id}`)}
                          className="text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                        >
                          {copiedId === `sha_${item.id}` ? t.queue.copied : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* APK Package Auto-Detected Details */}
                {item.apk && (
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 text-xs">
                    <div className="col-span-2 sm:col-span-1 min-w-0">
                      <span className="block text-[11px] text-slate-400">Package</span>
                      <span className="font-mono text-slate-900 dark:text-slate-100 font-medium break-all">
                        {item.apk.package_name || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400">Version</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                        {item.apk.version_name || '—'}{' '}
                        {item.apk.version_code !== null && `(${item.apk.version_code})`}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400">SDK</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                        Min {item.apk.min_sdk ?? '—'} · Target {item.apk.target_sdk ?? '—'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Hosted Link Copy Bar */}
                {embedCode && (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                      <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        readOnly
                        value={embedCode}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full bg-transparent text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none truncate"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(embedCode, item.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === item.id ? t.queue.copied : t.queue.copyLink}</span>
                    </button>
                  </div>
                )}

                {/* Bottom Action Strip */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTitleId(item.id);
                        setTitleDraft(item.title);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{t.dashboard.rename}</span>
                    </button>

                    {item.category === 'image' && (
                      <button
                        type="button"
                        onClick={() => onEditImage(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>{t.dashboard.editImage}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleDownloadItem(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.dashboard.download}</span>
                    </button>

                    {!item.isLocalOnly && item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{t.dashboard.openFile}</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!item.isLocalOnly && (
                      <div className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <select
                          aria-label={t.dashboard.extendExpiry}
                          value={isPermanent ? 0 : item.expiration}
                          onChange={(e) => void onUpdateExpiry(item, Number(e.target.value))}
                          className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-700 dark:text-slate-300 focus:outline-none focus:border-blue-500"
                        >
                          {expiryChoices.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => void onDelete(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.dashboard.deleteNow}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
