import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Package,
  Play,
  Plus,
  ShieldCheck,
  Terminal,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { Translations } from '../lib/i18n';
import { formatBytes } from '../lib/imageProcessor';
import { apiUrl, getApiBaseOrigin, loadSampleApkFile, mapServerFile, saveLocalFile } from '../lib/storage';
import type { StoredFileItem, UserApiKeyItem } from '../types';

interface ApiHubProps {
  t: Translations;
  user: User | null;
  authLoading: boolean;
  onSignInGoogle: () => Promise<void>;
  apiKeys: UserApiKeyItem[];
  selectedKeyId: string | null;
  onSelectKey: (id: string) => void;
  onCreateApiKey: (label: string, autoDetectDefault: boolean) => Promise<void>;
  onToggleKeyAutoDetect: (keyItem: UserApiKeyItem, nextVal: boolean) => Promise<void>;
  onDeleteApiKey: (keyItem: UserApiKeyItem) => Promise<void>;
  onApiUploaded: (item: StoredFileItem) => void;
  onNotify: (message: string) => void;
}

type CodeLang = 'curl' | 'javascript' | 'html' | 'python';

export function ApiHub({
  t,
  user,
  authLoading,
  onSignInGoogle,
  apiKeys,
  selectedKeyId,
  onSelectKey,
  onCreateApiKey,
  onToggleKeyAutoDetect,
  onDeleteApiKey,
  onApiUploaded,
  onNotify,
}: ApiHubProps) {
  const testFileInputRef = useRef<HTMLInputElement | null>(null);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyAutoDetect, setNewKeyAutoDetect] = useState(true);
  const [isCreatingKey, setIsCreatingKey] = useState(false);
  const [deletingKeyId, setDeletingKeyId] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(new Set());

  const [codeLang, setCodeLang] = useState<CodeLang>('curl');
  const [includeRealKeyInCode, setIncludeRealKeyInCode] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Live API Playground state
  const [testFile, setTestFile] = useState<File | null>(null);
  const [playgroundAutoDetect, setPlaygroundAutoDetect] = useState(true);
  const [playgroundTtl, setPlaygroundTtl] = useState(0);
  const [isLoadingSampleApk, setIsLoadingSampleApk] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [uploadStats, setUploadStats] = useState<{ loaded: number; total: number; percent: number } | null>(null);
  const [apiResponse, setApiResponse] = useState<{
    status: number;
    elapsedMs: number;
    body: string;
  } | null>(null);

  const origin =
    getApiBaseOrigin() ||
    (typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://your-picurl-host');

  const baseUrl = `${origin}/api/v1`;
  const uploadEndpoint = `${baseUrl}/upload?auto_detect=true`;
  const cdnBaseUrl = `${origin}/f/`;

  const activeKeyObj = useMemo(
    () => apiKeys.find((k) => k.id === selectedKeyId) || apiKeys[0] || null,
    [apiKeys, selectedKeyId],
  );

  const snippetKey =
    includeRealKeyInCode && activeKeyObj?.key ? activeKeyObj.key : 'YOUR_PICURL_API_KEY';

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      onNotify('Copy failed.');
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsCreatingKey(true);
    try {
      const label = newKeyLabel.trim() || `API Key #${apiKeys.length + 1}`;
      await onCreateApiKey(label, newKeyAutoDetect);
      setNewKeyLabel('');
    } finally {
      setIsCreatingKey(false);
    }
  };

  const handleDeleteKey = async (keyItem: UserApiKeyItem) => {
    setDeletingKeyId(keyItem.id);
    try {
      await onDeleteApiKey(keyItem);
    } finally {
      setDeletingKeyId(null);
    }
  };

  const handleLoadSampleApk = async () => {
    setIsLoadingSampleApk(true);
    try {
      const apkFile = await loadSampleApkFile();
      setTestFile(apkFile);
      setPlaygroundAutoDetect(true);
      onNotify('Sample APK loaded into Playground.');
    } catch {
      onNotify('Could not load sample APK.');
    } finally {
      setIsLoadingSampleApk(false);
    }
  };

  const handleRunPlayground = async () => {
    if (!user || !activeKeyObj) {
      onNotify('Sign in with Google and create an API key first.');
      return;
    }
    if (!testFile) {
      onNotify('Select a file or click Test Sample APK first.');
      return;
    }

    setIsSending(true);
    setUploadStats({ loaded: 0, total: Math.max(1, testFile.size), percent: 0 });
    const t0 = performance.now();
    try {
      const form = new FormData();
      form.append('file', testFile, testFile.name);
      form.append('name', testFile.name.replace(/\.[^.]+$/, ''));
      form.append('expiration', String(playgroundTtl));
      form.append('auto_detect', playgroundAutoDetect ? 'true' : 'false');

      const result = await new Promise<{ status: number; text: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', apiUrl('/api/v1/upload'), true);
        xhr.setRequestHeader('X-API-Key', activeKeyObj.key);
        xhr.upload.onprogress = (evt) => {
          const total = evt.lengthComputable && evt.total > 0 ? evt.total : Math.max(1, testFile.size);
          const loaded = Math.min(evt.loaded, total);
          setUploadStats({
            loaded,
            total,
            percent: Math.min(100, Math.round((loaded / total) * 100)),
          });
        };
        xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText || '{}' });
        xhr.onerror = () => reject(new Error('Network error'));
        xhr.send(form);
      });

      const elapsedMs = Math.round(performance.now() - t0);
      const json = JSON.parse(result.text);
      setApiResponse({
        status: result.status,
        elapsedMs: Number(json.elapsed_ms || elapsedMs),
        body: JSON.stringify(json, null, 2),
      });

      if (result.status >= 200 && result.status < 300 && json.success && json.data) {
        const mapped = mapServerFile(json.data);
        await saveLocalFile(mapped);
        onApiUploaded(mapped);
        onNotify('Live API upload succeeded.');
      }
    } catch (err) {
      setApiResponse({
        status: 500,
        elapsedMs: Math.round(performance.now() - t0),
        body: JSON.stringify(
          { success: false, error: err instanceof Error ? err.message : 'Request failed' },
          null,
          2,
        ),
      });
    } finally {
      setIsSending(false);
      setUploadStats(null);
    }
  };

  const codeSnippets: Record<CodeLang, string> = {
    curl: `curl -X POST "${baseUrl}/upload?auto_detect=true&expiration=0" \\
  -H "X-API-Key: ${snippetKey}" \\
  -F "file=@my-app-release.apk"`,
    javascript: `const form = new FormData();
form.append("file", fileInput.files[0]); // Any image, APK, ZIP, PDF, video
form.append("auto_detect", "true");      // Auto-extracts APK package, versionCode, SDKs
form.append("expiration", "0");          // 0 = Never expire

const res = await fetch("${baseUrl}/upload", {
  method: "POST",
  headers: { "X-API-Key": "${snippetKey}" },
  body: form,
});
const { data } = await res.json();
console.log(data.url, data.download_url, data.apk);`,
    html: `<form id="uploadForm">
  <input type="file" id="fileInput" required />
  <button type="submit">Upload to PicURL</button>
</form>
<script>
document.getElementById("uploadForm").onsubmit = async (e) => {
  e.preventDefault();
  const fd = new FormData();
  fd.append("file", document.getElementById("fileInput").files[0]);
  fd.append("auto_detect", "true");
  const r = await fetch("${baseUrl}/upload", {
    method: "POST",
    headers: { "X-API-Key": "${snippetKey}" },
    body: fd
  });
  console.log(await r.json());
};
</script>`,
    python: `import requests

with open("my-app-release.apk", "rb") as f:
    res = requests.post(
        "${baseUrl}/upload",
        headers={"X-API-Key": "${snippetKey}"},
        data={"auto_detect": "true", "expiration": "0"},
        files={"file": f},
    )
payload = res.json()["data"]
print(payload["url"], payload.get("apk"))`,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          {t.api.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          {t.api.subtitle}
        </p>
      </div>

      {/* Dedicated Base URL & Direct Endpoints Box (Copy without needing code templates) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              {t.api.baseUrlTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.api.baseUrlSubtitle}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            { id: 'base_url', label: 'Base URL', value: baseUrl },
            { id: 'upload_ep', label: 'Upload + Auto-Detect', value: uploadEndpoint },
            { id: 'cdn_base', label: 'Direct CDN File Base', value: cdnBaseUrl },
          ].map((entry) => (
            <div
              key={entry.id}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {entry.label}
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(entry.value, entry.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                >
                  {copiedId === entry.id ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>{t.queue.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <input
                type="text"
                readOnly
                value={entry.value}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full bg-transparent text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none truncate"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Google-Gated Unlimited Persistent API Key Manager */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        {!user ? (
          <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-start gap-3.5 max-w-xl">
              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  {t.api.loginRequiredTitle}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t.api.loginRequiredDesc}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={() => void onSignInGoogle()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {authLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              <span>{authLoading ? t.auth.signingIn : t.auth.signInGoogle}</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {/* Create Unlimited Persistent Keys Header & Form */}
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    {t.api.keysTitle} ({apiKeys.length})
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {t.api.keysNote}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{user.email || user.displayName}</span>
                </span>
              </div>

              <form onSubmit={(e) => void handleCreateKey(e)} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={newKeyLabel}
                  onChange={(e) => setNewKeyLabel(e.target.value)}
                  maxLength={80}
                  placeholder={t.api.newKeyPlaceholder}
                  className="flex-1 min-w-0 px-3.5 py-2 min-h-[40px] text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
                <label className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={newKeyAutoDetect}
                    onChange={(e) => setNewKeyAutoDetect(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Auto-Detect</span>
                </label>
                <button
                  type="submit"
                  disabled={isCreatingKey}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {isCreatingKey ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>{isCreatingKey ? t.api.creatingKey : t.api.createKeyBtn}</span>
                </button>
              </form>
            </div>

            {/* Key List */}
            {apiKeys.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                {t.api.noKeysYet}
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {apiKeys.map((k) => {
                  const isActive = activeKeyObj?.id === k.id;
                  const isRevealed = revealedKeys.has(k.id);
                  const maskedKey = `${k.key.slice(0, 12)}••••••••••••••••••••••••••••${k.key.slice(-6)}`;

                  return (
                    <li
                      key={k.id}
                      className={`p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                        isActive ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <input
                            type="radio"
                            name="active-api-key"
                            checked={isActive}
                            onChange={() => onSelectKey(k.id)}
                            aria-label={`Use ${k.label}`}
                            className="h-4 w-4 text-blue-600 border-slate-300"
                          />
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">
                            {k.label}
                          </span>
                          <span className="text-xs font-mono text-slate-400">
                            · {new Date(k.createdAt).toLocaleDateString()}
                          </span>
                          {isActive && (
                            <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                              · Active
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 pl-6">
                          <code className="text-xs font-mono text-slate-700 dark:text-slate-300 truncate max-w-full">
                            {isRevealed ? k.key : maskedKey}
                          </code>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pl-6 lg:pl-0 shrink-0">
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={k.autoDetectDefault}
                            onChange={(e) => void onToggleKeyAutoDetect(k, e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                          />
                          <Cpu className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Auto-Detect</span>
                        </label>

                        <button
                          type="button"
                          onClick={() => toggleReveal(k.id)}
                          aria-label={isRevealed ? 'Hide key' : 'Show key'}
                          className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => void copyText(k.key, `key_${k.id}`)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
                        >
                          {copiedId === `key_${k.id}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === `key_${k.id}` ? t.queue.copied : t.api.copyKey}</span>
                        </button>

                        <button
                          type="button"
                          disabled={deletingKeyId === k.id}
                          onClick={() => void handleDeleteKey(k)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                        >
                          {deletingKeyId === k.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>{t.api.deleteKey}</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Live API & APK Auto-Detect Playground */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              {t.api.playgroundTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.api.playgroundDesc}
            </p>
          </div>

          <input
            ref={testFileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setTestFile(f);
              e.target.value = '';
            }}
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => testFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{t.api.selectTestFile}</span>
            </button>
            <button
              type="button"
              disabled={isLoadingSampleApk}
              onClick={() => void handleLoadSampleApk()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {isLoadingSampleApk ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Package className="w-3.5 h-3.5" />
              )}
              <span>{t.api.loadSampleApk}</span>
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[260px]">
              {testFile ? `${testFile.name} (${formatBytes(testFile.size)})` : 'No file selected'}
            </span>

            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={playgroundAutoDetect}
                onChange={(e) => setPlaygroundAutoDetect(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>auto_detect=true</span>
            </label>

            <select
              value={playgroundTtl}
              onChange={(e) => setPlaygroundTtl(Number(e.target.value))}
              aria-label="Test file expiry"
              className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200"
            >
              <option value={0}>{t.ttl.never}</option>
              <option value={300}>{t.ttl.m5}</option>
              <option value={3600}>{t.ttl.h1}</option>
              <option value={86400}>{t.ttl.h24}</option>
            </select>
          </div>

          <button
            type="button"
            disabled={isSending || !user || !activeKeyObj || !testFile}
            onClick={() => void handleRunPlayground()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {isSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>
              {isSending && uploadStats
                ? `${uploadStats.percent}% (${formatBytes(uploadStats.loaded)})`
                : isSending
                  ? t.api.sending
                  : t.api.sendRequest}
            </span>
          </button>
        </div>

        {isSending && uploadStats && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400">
              <span>
                {formatBytes(uploadStats.loaded)} / {formatBytes(uploadStats.total)}
              </span>
              <span>{uploadStats.percent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 transition-[width] duration-150"
                style={{ width: `${Math.max(2, uploadStats.percent)}%` }}
              />
            </div>
          </div>
        )}

        {apiResponse && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {t.api.response}
              </span>
              <span
                className={
                  apiResponse.status >= 200 && apiResponse.status < 300
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-red-600 dark:text-red-400 font-semibold'
                }
              >
                HTTP {apiResponse.status} · {apiResponse.elapsedMs}ms
              </span>
            </div>
            <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-80 leading-relaxed">
              {apiResponse.body}
            </pre>
          </div>
        )}
      </section>

      {/* Optional Code Snippets & REST Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-slate-500" />
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                {t.api.codeExamples}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeKeyObj && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeRealKeyInCode}
                    onChange={(e) => setIncludeRealKeyInCode(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>{t.api.includeKeyInCode}</span>
                </label>
              )}
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['curl', 'javascript', 'html', 'python'] as CodeLang[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setCodeLang(lang)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      codeLang === lang
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lang === 'curl'
                      ? 'cURL'
                      : lang === 'javascript'
                        ? 'JS'
                        : lang === 'html'
                          ? 'HTML'
                          : 'Python'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="relative">
            <pre className="p-4 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
              {codeSnippets[codeLang]}
            </pre>
            <button
              type="button"
              onClick={() => void copyText(codeSnippets[codeLang], 'code_snippet')}
              className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors"
            >
              {copiedId === 'code_snippet' ? (
                <Check className="w-3 h-3" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedId === 'code_snippet' ? t.queue.copied : 'Copy'}</span>
            </button>
          </div>
        </section>

        {/* REST API Endpoints Table */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              {t.api.endpointsTitle}
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {[
              {
                method: 'POST',
                path: '/api/v1/upload',
                desc: 'Upload any file/APK (Header: X-API-Key). Supports auto_detect=true & expiration=0.',
              },
              {
                method: 'GET',
                path: '/api/v1/files',
                desc: 'List all files uploaded by your API key with sizes, SHA-256 & APK metadata.',
              },
              {
                method: 'PATCH',
                path: '/api/v1/files/:id',
                desc: 'Rename file title or change expiration TTL (0 = never expires).',
              },
              {
                method: 'DELETE',
                path: '/api/v1/files/:id',
                desc: 'Permanently delete a hosted file from server storage.',
              },
              {
                method: 'GET',
                path: '/f/:filename',
                desc: 'High-speed CDN delivery (?download=1 forces direct file download).',
              },
            ].map((ep) => (
              <div key={`${ep.method}_${ep.path}`} className="p-3.5 space-y-1">
                <div className="flex items-center gap-2 font-mono">
                  <span
                    className={`font-semibold ${
                      ep.method === 'POST'
                        ? 'text-blue-600 dark:text-blue-400'
                        : ep.method === 'DELETE'
                          ? 'text-red-600 dark:text-red-400'
                          : ep.method === 'PATCH'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {ep.method}
                  </span>
                  <span className="text-slate-900 dark:text-slate-100">{ep.path}</span>
                </div>
                <p className="text-slate-500 dark:text-slate-400 leading-relaxed">{ep.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
