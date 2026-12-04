import {
  Check,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  Loader2,
  Lock,
  RotateCcw,
  RotateCw,
  Unlock,
  UploadCloud,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Translations } from '../lib/i18n';
import {
  createDefaultEditState,
  downloadBlob,
  formatBytes,
  isSafeDisplayUrl,
  mimeToExtension,
  renderEditedImage,
} from '../lib/imageProcessor';
import type { CropPreset, ImageEditState, OutputFormat } from '../types';

export interface EditorTarget {
  mode: 'queue' | 'dashboard';
  id: string;
  name: string;
  src: string;
  mime: string;
  width: number;
  height: number;
  originalSize: number;
  initialEdit?: ImageEditState;
}

interface ImageEditorModalProps {
  target: EditorTarget | null;
  t: Translations;
  onClose: () => void;
  onApplyToQueue?: (
    localId: string,
    blob: Blob,
    width: number,
    height: number,
    mime: string,
    editState: ImageEditState,
  ) => void;
  onHostEdited?: (
    name: string,
    blob: Blob,
    width: number,
    height: number,
    mime: string,
    originalSize: number,
  ) => Promise<void>;
}

const CROP_PRESETS: { value: CropPreset; label: string }[] = [
  { value: 'free', label: 'Full' },
  { value: '1:1', label: '1:1' },
  { value: '16:9', label: '16:9' },
  { value: '4:3', label: '4:3' },
  { value: '9:16', label: '9:16' },
];

const FORMATS: { value: OutputFormat; label: string }[] = [
  { value: 'image/webp', label: 'WebP' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/png', label: 'PNG' },
];

export function ImageEditorModal({
  target,
  t,
  onClose,
  onApplyToQueue,
  onHostEdited,
}: ImageEditorModalProps) {
  const [edit, setEdit] = useState<ImageEditState>(() =>
    createDefaultEditState(target?.width || 1280, target?.height || 720),
  );
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [outDims, setOutDims] = useState({ width: 0, height: 0, mime: 'image/webp' });
  const [isRendering, setIsRendering] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setEdit(
      target.initialEdit ||
        createDefaultEditState(
          target.width || 1280,
          target.height || 720,
          target.mime === 'image/png' ? 'image/png' : 'image/webp',
          0.86,
        ),
    );
  }, [target]);

  // Live debounced client-side Canvas rendering
  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    let createdUrl = '';

    const timer = setTimeout(async () => {
      setIsRendering(true);
      try {
        const res = await renderEditedImage(target.src, target.mime, edit);
        if (cancelled) return;
        createdUrl = URL.createObjectURL(res.blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
        setPreviewBlob(res.blob);
        setOutDims({ width: res.width, height: res.height, mime: res.mime });
      } catch {
        // Keep last preview if transient decode error
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    }, 110);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [target, edit]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!target) return null;

  const handleReset = () => {
    setEdit(
      createDefaultEditState(
        target.width || 1280,
        target.height || 720,
        target.mime === 'image/png' ? 'image/png' : 'image/webp',
        0.86,
      ),
    );
  };

  const handleApply = () => {
    if (!previewBlob || !onApplyToQueue) return;
    onApplyToQueue(target.id, previewBlob, outDims.width, outDims.height, outDims.mime, edit);
    onClose();
  };

  const handleHostNew = async () => {
    if (!previewBlob || !onHostEdited) return;
    setIsSaving(true);
    try {
      await onHostEdited(
        `${target.name}-edited`,
        previewBlob,
        outDims.width,
        outDims.height,
        outDims.mime,
        target.originalSize,
      );
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownload = () => {
    if (!previewBlob) return;
    const ext = mimeToExtension(outDims.mime);
    downloadBlob(previewBlob, `${target.name}-edited.${ext}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t.editor.title}
    >
      <div className="w-full max-w-5xl max-h-[92vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white truncate">
              {t.editor.title}
            </h2>
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              {target.name} · {outDims.width || target.width}×{outDims.height || target.height} ·{' '}
              {previewBlob ? formatBytes(previewBlob.size) : formatBytes(target.originalSize)}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              {t.editor.reset}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Live Canvas Preview Stage */}
          <div className="lg:col-span-7 p-4 sm:p-6 bg-slate-100 dark:bg-[#0B0F17] flex flex-col items-center justify-center min-h-[260px] sm:min-h-[380px] relative">
            <div className="relative max-w-full max-h-[52vh] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 checkerboard-bg flex items-center justify-center">
              {isSafeDisplayUrl(previewUrl || target.src) && (
                <img
                  src={previewUrl || target.src}
                  alt={target.name}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[52vh] object-contain block"
                />
              )}
              {isRendering && (
                <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-md bg-slate-900/80 text-white text-[11px] font-mono inline-flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Rendering</span>
                </div>
              )}
            </div>
          </div>

          {/* Editor Tool Sidebar */}
          <div className="lg:col-span-5 p-5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 space-y-5 overflow-y-auto">
            {/* Transform */}
            <div>
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                {t.editor.transform}
              </h3>
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEdit((prev) => ({ ...prev, rotate: (prev.rotate + 270) % 360 }))
                  }
                  className="flex flex-col items-center gap-1 py-2 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="text-[11px]">-90°</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEdit((prev) => ({ ...prev, rotate: (prev.rotate + 90) % 360 }))
                  }
                  className="flex flex-col items-center gap-1 py-2 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="text-[11px]">+90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEdit((prev) => ({ ...prev, flipH: !prev.flipH }))}
                  className={`flex flex-col items-center gap-1 py-2 px-2 rounded-lg border text-xs transition-colors ${
                    edit.flipH
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <FlipHorizontal2 className="w-4 h-4" />
                  <span className="text-[11px]">{t.editor.flipH}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEdit((prev) => ({ ...prev, flipV: !prev.flipV }))}
                  className={`flex flex-col items-center gap-1 py-2 px-2 rounded-lg border text-xs transition-colors ${
                    edit.flipV
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <FlipVertical2 className="w-4 h-4" />
                  <span className="text-[11px]">{t.editor.flipV}</span>
                </button>
              </div>
            </div>

            {/* Crop Presets & Zoom */}
            <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.editor.crop}
              </h3>
              <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {CROP_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() =>
                      setEdit((prev) => ({
                        ...prev,
                        cropPreset: preset.value,
                        cropOffsetX: 0,
                        cropOffsetY: 0,
                      }))
                    }
                    className={`py-1.5 text-xs font-mono rounded-md transition-colors ${
                      edit.cropPreset === preset.value
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                  <span>{t.editor.cropZoom}</span>
                  <span className="font-mono tabular-nums">{Math.round(edit.cropScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={Math.round(edit.cropScale * 100)}
                  onChange={(e) =>
                    setEdit((prev) => ({ ...prev, cropScale: Number(e.target.value) / 100 }))
                  }
                  className="w-full"
                />
              </div>
            </div>

            {/* Color & Tone Adjustments */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.editor.adjustments}
                </h3>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={edit.grayscale}
                    onChange={(e) => setEdit((prev) => ({ ...prev, grayscale: e.target.checked }))}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.editor.grayscale}</span>
                </label>
              </div>

              {(
                [
                  ['brightness', t.editor.brightness, 50, 150],
                  ['contrast', t.editor.contrast, 50, 150],
                  ['saturation', t.editor.saturation, 0, 200],
                ] as const
              ).map(([field, label, min, max]) => (
                <div key={field}>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                    <span>{label}</span>
                    <span className="font-mono tabular-nums">{edit[field]}%</span>
                  </div>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    value={edit[field]}
                    onChange={(e) =>
                      setEdit((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>
              ))}
            </div>

            {/* Resize & Output Format */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.editor.output}
              </h3>

              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {FORMATS.map((fmt) => (
                  <button
                    key={fmt.value}
                    type="button"
                    onClick={() => setEdit((prev) => ({ ...prev, format: fmt.value }))}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                      edit.format === fmt.value
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    {t.controls.width}
                  </label>
                  <input
                    type="number"
                    min={32}
                    max={8192}
                    value={edit.targetWidth}
                    onChange={(e) => {
                      const nextW = Math.max(32, Number(e.target.value) || target.width);
                      const ratio = target.height / Math.max(1, target.width);
                      setEdit((prev) => ({
                        ...prev,
                        targetWidth: nextW,
                        targetHeight: prev.lockAspect ? Math.round(nextW * ratio) : prev.targetHeight,
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    {t.controls.height}
                  </label>
                  <input
                    type="number"
                    min={32}
                    max={8192}
                    value={edit.targetHeight}
                    onChange={(e) =>
                      setEdit((prev) => ({
                        ...prev,
                        targetHeight: Math.max(32, Number(e.target.value) || target.height),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setEdit((prev) => ({ ...prev, lockAspect: !prev.lockAspect }))}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400"
                >
                  {edit.lockAspect ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{t.controls.lockRatio}</span>
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Q: {Math.round(edit.quality * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={25}
                max={100}
                value={Math.round(edit.quality * 100)}
                onChange={(e) =>
                  setEdit((prev) => ({ ...prev, quality: Number(e.target.value) / 100 }))
                }
                className="w-full"
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            {t.editor.estimatedSize}:{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              {previewBlob ? formatBytes(previewBlob.size) : '...'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!previewBlob}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.editor.downloadEdited}</span>
            </button>

            {target.mode === 'queue' && onApplyToQueue && (
              <button
                type="button"
                onClick={handleApply}
                disabled={!previewBlob}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{t.editor.applyQueue}</span>
              </button>
            )}

            {target.mode === 'dashboard' && onHostEdited && (
              <button
                type="button"
                onClick={() => void handleHostNew()}
                disabled={!previewBlob || isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UploadCloud className="w-3.5 h-3.5" />
                )}
                <span>{t.editor.saveAndHost}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
