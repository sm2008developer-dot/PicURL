import type { User } from 'firebase/auth';
import {
  Check,
  Clock,
  Code2,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Package,
  Pencil,
  Play,
  Plus,
  ShieldCheck,
  Terminal,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Translations } from '../lib/i18n';
import { formatBytes } from '../lib/imageProcessor';
import {
  getApiBaseOrigin,
  loadSampleApkFile,
  saveLocalFile,
  uploadFileToServer,
} from '../lib/storage';
import type { StoredFileItem, UserApiKeyItem } from '../types';

interface ApiHubProps {
  t: Translations;
  user: User | null;
  authLoading: boolean;
  onSignInGoogle: () => Promise<void>;
  apiKeys: UserApiKeyItem[];
  selectedKeyId: string | null;
  onSelectKey: (id: string) => void;
  onCreateApiKey: (
    label: string,
    autoDetectDefault: boolean,
    defaultExpirationSec: number,
  ) => Promise<void>;
  onUpdateApiKey: (
    keyItem: UserApiKeyItem,
    patch: { label: string; autoDetectDefault: boolean; defaultExpirationSec: number },
  ) => Promise<void>;
  onToggleKeyAutoDetect: (keyItem: UserApiKeyItem, nextVal: boolean) => Promise<void>;
  onDeleteApiKey: (keyItem: UserApiKeyItem) => Promise<void>;
  onApiUploaded: (item: StoredFileItem) => void;
  onNotify: (message: string) => void;
}

type CodeLang = 'html' | 'java' | 'javascript' | 'curl' | 'python' | 'php';
type EmbedSampleTab = 'html_img' | 'html_video' | 'html_download' | 'markdown' | 'bbcode';

const TTL_OPTIONS = [0, 300, 900, 3600, 21600, 86400, 604800, 2592000] as const;

function formatTtlLabel(sec: number, t: Translations): string {
  switch (sec) {
    case 0:
      return t.ttl.never;
    case 300:
      return t.ttl.m5;
    case 900:
      return t.ttl.m15;
    case 3600:
      return t.ttl.h1;
    case 21600:
      return t.ttl.h6;
    case 86400:
      return t.ttl.h24;
    case 604800:
      return t.ttl.d7;
    case 2592000:
      return t.ttl.d30;
    default:
      if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))}m`;
      if (sec < 86400) return `${Math.round(sec / 3600)}h`;
      return `${Math.round(sec / 86400)}d`;
  }
}

export function ApiHub({
  t,
  user,
  authLoading,
  onSignInGoogle,
  apiKeys,
  selectedKeyId,
  onSelectKey,
  onCreateApiKey,
  onUpdateApiKey,
  onToggleKeyAutoDetect,
  onDeleteApiKey,
  onApiUploaded,
  onNotify,
}: ApiHubProps) {
  const testFileInputRef = useRef<HTMLInputElement | null>(null);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyAutoDetect, setNewKeyAutoDetect] = useState(true);
  const [newKeyExpirySec, setNewKeyExpirySec] = useState<number>(0);
  const [isCreatingKey, setIsCreatingKey] = useState(false);
  const [deletingKeyId, setDeletingKeyId] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(new Set());

  // Inline Edit API Key state
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editExpirySec, setEditExpirySec] = useState<number>(0);
  const [editAutoDetect, setEditAutoDetect] = useState(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [codeLang, setCodeLang] = useState<CodeLang>('html');
  const [embedTab, setEmbedTab] = useState<EmbedSampleTab>('html_img');
  // Automatically inject the active API key by default so users can copy-paste ready code immediately
  const [autoInsertActiveKey, setAutoInsertActiveKey] = useState(true);
  const [customSnippetKey, setCustomSnippetKey] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Live API Playground state
  const [testFile, setTestFile] = useState<File | null>(null);
  const [playgroundAutoDetect, setPlaygroundAutoDetect] = useState(true);
  const [playgroundTtl, setPlaygroundTtl] = useState(0);
  const [isLoadingSampleApk, setIsLoadingSampleApk] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [uploadStats, setUploadStats] = useState<{
    loaded: number;
    total: number;
    percent: number;
  } | null>(null);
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

  // Sync playground defaults whenever the selected API key or its settings change
  useEffect(() => {
    if (!activeKeyObj) return;
    setPlaygroundTtl(activeKeyObj.defaultExpirationSec);
    setPlaygroundAutoDetect(activeKeyObj.autoDetectDefault);
  }, [activeKeyObj?.id, activeKeyObj?.defaultExpirationSec, activeKeyObj?.autoDetectDefault]);

  const activeExpirationSec = activeKeyObj?.defaultExpirationSec ?? 0;
  const activeAutoDetectStr = activeKeyObj?.autoDetectDefault === false ? 'false' : 'true';
  const expirationComment =
    activeExpirationSec === 0
      ? '0 = Never expire'
      : `${activeExpirationSec}s (${formatTtlLabel(activeExpirationSec, t)})`;

  // Live-resolved API key inside all code examples:
  // 1) Custom pasted key if user typed one
  // 2) Signed-in active key if autoInsertActiveKey is ON
  // 3) Fallback placeholder
  const resolvedSnippetKey = useMemo(() => {
    const manual = customSnippetKey.trim();
    if (manual) return manual;
    if (autoInsertActiveKey && activeKeyObj?.key) return activeKeyObj.key;
    return 'YOUR_PICURL_API_KEY';
  }, [activeKeyObj?.key, autoInsertActiveKey, customSnippetKey]);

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
      await onCreateApiKey(label, newKeyAutoDetect, newKeyExpirySec);
      setNewKeyLabel('');
    } finally {
      setIsCreatingKey(false);
    }
  };

  const startEditingKey = (keyItem: UserApiKeyItem) => {
    setEditingKeyId(keyItem.id);
    setEditLabel(keyItem.label);
    setEditExpirySec(keyItem.defaultExpirationSec);
    setEditAutoDetect(keyItem.autoDetectDefault);
  };

  const cancelEditingKey = () => {
    setEditingKeyId(null);
    setEditLabel('');
  };

  const handleSaveKeyEdit = async (e: React.FormEvent, keyItem: UserApiKeyItem) => {
    e.preventDefault();
    if (!user) return;
    const cleanLabel = editLabel.trim() || keyItem.label;
    setIsSavingEdit(true);
    try {
      await onUpdateApiKey(keyItem, {
        label: cleanLabel,
        autoDetectDefault: editAutoDetect,
        defaultExpirationSec: editExpirySec,
      });
      setEditingKeyId(null);
    } catch {
      // Error toast already handled in App
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteKey = async (keyItem: UserApiKeyItem) => {
    setDeletingKeyId(keyItem.id);
    try {
      if (editingKeyId === keyItem.id) setEditingKeyId(null);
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
      const { item, elapsedMs, rawStatus, rawJson } = await uploadFileToServer({
        blob: testFile,
        filename: testFile.name,
        title: testFile.name.replace(/\.[^.]+$/, ''),
        apiKey: activeKeyObj.key,
        expirationSec: playgroundTtl,
        autoDetect: playgroundAutoDetect,
        onProgress: ({ loaded, total, percent }) => {
          setUploadStats({ loaded, total, percent });
        },
      });

      setApiResponse({
        status: rawStatus,
        elapsedMs,
        body: JSON.stringify(rawJson, null, 2),
      });

      await saveLocalFile(item);
      onApiUploaded(item);
      onNotify('Live API upload succeeded.');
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
    html: `<!-- PicURL Instant File Upload Widget (HTML + JS) -->
<form id="picurlForm">
  <input type="file" id="picurlFile" required />
  <button type="submit">Upload to PicURL</button>
</form>
<p id="picurlResult"></p>

<script>
document.getElementById("picurlForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const file = document.getElementById("picurlFile").files[0];
  const form = new FormData();
  form.append("file", file);
  form.append("auto_detect", "${activeAutoDetectStr}");
  form.append("expiration", "${activeExpirationSec}"); // ${expirationComment}

  const res = await fetch("${baseUrl}/upload", {
    method: "POST",
    headers: { "X-API-Key": "${resolvedSnippetKey}" },
    body: form
  });
  const { data } = await res.json();
  document.getElementById("picurlResult").innerHTML =
    '<a href="' + data.url + '" target="_blank">' + data.url + '</a>';
});
</script>`,
    java: `// Java / Android (OkHttp 4) – Upload Image, Video, or APK to PicURL
import okhttp3.*;
import java.io.File;

public class PicUrlUploader {
  public static void main(String[] args) throws Exception {
    OkHttpClient client = new OkHttpClient();
    File file = new File("my-app-release.apk");

    RequestBody body = new MultipartBody.Builder()
      .setType(MultipartBody.FORM)
      .addFormDataPart("file", file.getName(),
        RequestBody.create(file, MediaType.parse("application/octet-stream")))
      .addFormDataPart("auto_detect", "${activeAutoDetectStr}")
      .addFormDataPart("expiration", "${activeExpirationSec}")
      .build();

    Request request = new Request.Builder()
      .url("${baseUrl}/upload")
      .addHeader("X-API-Key", "${resolvedSnippetKey}")
      .post(body)
      .build();

    try (Response response = client.newCall(request).execute()) {
      System.out.println(response.body().string());
    }
  }
}`,
    javascript: `const form = new FormData();
form.append("file", fileInput.files[0]); // Image, APK, ZIP, PDF, Video
form.append("auto_detect", "${activeAutoDetectStr}"); // Extracts APK package, versionCode & SDKs
form.append("expiration", "${activeExpirationSec}"); // ${expirationComment}

const res = await fetch("${baseUrl}/upload", {
  method: "POST",
  headers: { "X-API-Key": "${resolvedSnippetKey}" },
  body: form,
});
const { data } = await res.json();
console.log("Direct URL:", data.url);
console.log("Share Card:", data.share_url);
console.log("APK Info:", data.apk);`,
    curl: `curl -X POST "${baseUrl}/upload?auto_detect=${activeAutoDetectStr}&expiration=${activeExpirationSec}" \\
  -H "X-API-Key: ${resolvedSnippetKey}" \\
  -F "file=@my-app-release.apk"`,
    python: `import requests

with open("my-app-release.apk", "rb") as f:
    res = requests.post(
        "${baseUrl}/upload",
        headers={"X-API-Key": "${resolvedSnippetKey}"},
        data={"auto_detect": "${activeAutoDetectStr}", "expiration": "${activeExpirationSec}"},
        files={"file": f},
    )
payload = res.json()["data"]
print("Direct URL:", payload["url"])
print("Share Card:", payload.get("share_url"))
print("APK Info:", payload.get("apk"))`,
    php: `<?php
$ch = curl_init("${baseUrl}/upload");
$post = [
  "file" => new CURLFile("photo.png"),
  "auto_detect" => "${activeAutoDetectStr}",
  "expiration" => "${activeExpirationSec}"
];
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => ["X-API-Key: ${resolvedSnippetKey}"],
  CURLOPT_POSTFIELDS => $post
]);
$response = curl_exec($ch);
curl_close($ch);
echo $response;`,
  };

  const embedSnippets: Record<EmbedSampleTab, { label: string; code: string }> = {
    html_img: {
      label: 'HTML Image',
      code: `<img src="${cdnBaseUrl}YOUR_FILE_ID.webp" alt="Hosted on PicURL" loading="lazy" />`,
    },
    html_video: {
      label: 'HTML Video',
      code: `<video controls playsinline preload="metadata" src="${cdnBaseUrl}YOUR_VIDEO_ID.mp4"></video>`,
    },
    html_download: {
      label: 'HTML Download',
      code: `<a href="${cdnBaseUrl}YOUR_APP_ID.apk?download=1" download>Download APK via PicURL</a>`,
    },
    markdown: {
      label: 'Markdown',
      code: `![Hosted on PicURL](${cdnBaseUrl}YOUR_FILE_ID.webp)`,
    },
    bbcode: {
      label: 'BBCode',
      code: `[img]${cdnBaseUrl}YOUR_FILE_ID.webp[/img]`,
    },
  };

  const codeLangTabs: { id: CodeLang; label: string }[] = [
    { id: 'html', label: 'HTML' },
    { id: 'java', label: 'Java' },
    { id: 'javascript', label: 'JS' },
    { id: 'curl', label: 'cURL' },
    { id: 'python', label: 'Python' },
    { id: 'php', label: 'PHP' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          {t.api.title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
          {t.api.subtitle}
        </p>
      </div>

      {/* Dedicated Base URL & Direct Endpoints Box */}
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
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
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

              <form
                onSubmit={(e) => void handleCreateKey(e)}
                className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch"
              >
                <input
                  type="text"
                  value={newKeyLabel}
                  onChange={(e) => setNewKeyLabel(e.target.value)}
                  maxLength={80}
                  placeholder={t.api.newKeyPlaceholder}
                  className="md:col-span-5 min-w-0 px-3.5 py-2 min-h-[42px] text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />

                <div className="md:col-span-3 flex items-center gap-2 px-3 py-1.5 min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    value={newKeyExpirySec}
                    onChange={(e) => setNewKeyExpirySec(Number(e.target.value))}
                    aria-label={t.api.defaultExpiryLabel}
                    title={t.api.defaultExpiryLabel}
                    className="w-full min-w-0 bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                  >
                    {TTL_OPTIONS.map((sec) => (
                      <option key={sec} value={sec} className="bg-white dark:bg-[#111827]">
                        {formatTtlLabel(sec, t)}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="md:col-span-2 inline-flex items-center justify-center md:justify-start gap-2 px-3 py-2 min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newKeyAutoDetect}
                    onChange={(e) => setNewKeyAutoDetect(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span className="truncate">Auto-Detect</span>
                </label>

                <button
                  type="submit"
                  disabled={isCreatingKey}
                  className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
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

            {apiKeys.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                {t.api.noKeysYet}
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {apiKeys.map((k) => {
                  const isActive = activeKeyObj?.id === k.id;
                  const isEditing = editingKeyId === k.id;
                  const isRevealed = revealedKeys.has(k.id);
                  const maskedKey = `${k.key.slice(0, 12)}••••••••••••••••••••••••••••${k.key.slice(-6)}`;

                  return (
                    <li
                      key={k.id}
                      className={`p-4 sm:px-5 space-y-3 transition-colors ${
                        isActive ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <input
                              type="radio"
                              name="active-api-key"
                              checked={isActive}
                              onChange={() => {
                                onSelectKey(k.id);
                                setCustomSnippetKey('');
                                setAutoInsertActiveKey(true);
                              }}
                              aria-label={`Use ${k.label}`}
                              className="h-4 w-4 text-blue-600 border-slate-300"
                            />
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {k.label}
                            </span>
                            <span className="text-xs font-mono text-slate-400">
                              · {new Date(k.createdAt).toLocaleDateString()}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-medium ${
                                k.defaultExpirationSec === 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              <span>{formatTtlLabel(k.defaultExpirationSec, t)}</span>
                            </span>
                            {isActive && (
                              <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                                · Active in Code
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
                            onClick={() => (isEditing ? cancelEditingKey() : startEditingKey(k))}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              isEditing
                                ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t.api.editKey}</span>
                          </button>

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
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                          >
                            {deletingKeyId === k.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            <span>{t.api.deleteKey}</span>
                          </button>
                        </div>
                      </div>

                      {/* Inline Edit Drawer for Name, Default File Retention & Auto-Detect */}
                      {isEditing && (
                        <form
                          onSubmit={(e) => void handleSaveKeyEdit(e, k)}
                          className="ml-0 sm:ml-6 p-3.5 rounded-lg border border-blue-200 dark:border-blue-900/70 bg-white dark:bg-[#0B0F17] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                        >
                          <div className="sm:col-span-4 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {t.api.editKey} Name
                            </label>
                            <input
                              type="text"
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              maxLength={80}
                              required
                              className="w-full px-3 py-2 min-h-[38px] text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                            />
                          </div>

                          <div className="sm:col-span-4 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {t.api.defaultExpiryLabel}
                            </label>
                            <select
                              value={editExpirySec}
                              onChange={(e) => setEditExpirySec(Number(e.target.value))}
                              className="w-full px-3 py-2 min-h-[38px] text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                            >
                              {TTL_OPTIONS.map((sec) => (
                                <option key={sec} value={sec}>
                                  {formatTtlLabel(sec, t)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-4 flex flex-wrap items-end justify-between sm:justify-end gap-2 pt-2 sm:pt-4">
                            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer mr-auto sm:mr-2">
                              <input
                                type="checkbox"
                                checked={editAutoDetect}
                                onChange={(e) => setEditAutoDetect(e.target.checked)}
                                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                              />
                              <span>Auto-Detect</span>
                            </label>

                            <button
                              type="button"
                              onClick={cancelEditingKey}
                              className="inline-flex items-center gap-1 px-3 py-2 min-h-[36px] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>{t.api.cancelEdit}</span>
                            </button>

                            <button
                              type="submit"
                              disabled={isSavingEdit}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors disabled:opacity-60"
                            >
                              {isSavingEdit ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>{t.api.saveChanges}</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Code Generator (HTML, Java, JS, cURL, Python, PHP) with Auto + Custom API Key Injection & Embed Codes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 space-y-5">
          {/* Interactive Multi-Language Code Builder */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                    {t.api.codeExamples}
                  </h2>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
                  {codeLangTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCodeLang(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        codeLang === tab.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Automatic or Custom API Key Live Injector */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
                <div className="relative flex-1 min-w-0">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={customSnippetKey}
                    onChange={(e) => setCustomSnippetKey(e.target.value)}
                    placeholder={
                      activeKeyObj
                        ? `Auto-filled: ${activeKeyObj.label} (or paste another API key)`
                        : 'Paste your PicURL API key here to auto-insert into code...'
                    }
                    className="w-full pl-8 pr-3 py-2 min-h-[38px] text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>

                {activeKeyObj && (
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={autoInsertActiveKey && !customSnippetKey.trim()}
                      onChange={(e) => {
                        setCustomSnippetKey('');
                        setAutoInsertActiveKey(e.target.checked);
                      }}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>{t.api.includeKeyInCode}</span>
                  </label>
                )}
              </div>
            </div>

            <div className="relative">
              <pre className="p-4 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                {codeSnippets[codeLang]}
              </pre>
              <button
                type="button"
                onClick={() => void copyText(codeSnippets[codeLang], 'code_snippet')}
                className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors shadow-sm"
              >
                {copiedId === 'code_snippet' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'code_snippet' ? t.queue.copied : 'Copy Code'}</span>
              </button>
            </div>
          </div>

          {/* Quick Copyable Embed Templates (HTML Image / Video / Download / Markdown / BBCode) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Embed Code Templates
                </h2>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
                {(Object.keys(embedSnippets) as EmbedSampleTab[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEmbedTab(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      embedTab === key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {embedSnippets[key].label}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 dark:bg-[#0B0F17] flex items-center gap-2">
              <code className="flex-1 min-w-0 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-nowrap py-1">
                {embedSnippets[embedTab].code}
              </code>
              <button
                type="button"
                onClick={() => void copyText(embedSnippets[embedTab].code, `embed_${embedTab}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {copiedId === `embed_${embedTab}` ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === `embed_${embedTab}` ? t.queue.copied : 'Copy'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* REST API Endpoints Table */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              {t.api.endpointsTitle}
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {[
              {
                method: 'POST',
                path: '/api/v1/upload',
                desc: 'Upload any file/APK (Header: X-API-Key). Uses your key default expiry automatically unless overridden.',
              },
              {
                method: 'PATCH',
                path: '/api/v1/keys/settings',
                desc: 'Update default file expiration (0 = forever) & auto-detect policy for your API key.',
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
                desc: 'High-speed raw CDN delivery (?download=1 forces direct file download).',
              },
              {
                method: 'GET',
                path: '/p/:filename',
                desc: 'Rich social share card page with PicURL title, description, logo & media preview.',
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{t.api.selectTestFile}</span>
            </button>
            <button
              type="button"
              disabled={isLoadingSampleApk}
              onClick={() => void handleLoadSampleApk()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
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
              className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200"
            >
              {TTL_OPTIONS.map((sec) => (
                <option key={sec} value={sec}>
                  {formatTtlLabel(sec, t)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={isSending || !user || !activeKeyObj || !testFile}
            onClick={() => void handleRunPlayground()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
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
    </div>
  );
}
