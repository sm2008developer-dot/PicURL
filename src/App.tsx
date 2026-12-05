/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { User } from 'firebase/auth';
import {
  Check,
  Globe,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiHub } from './components/ApiHub';
import { DashboardView } from './components/DashboardView';
import { type EditorTarget, ImageEditorModal } from './components/ImageEditorModal';
import { Navbar } from './components/Navbar';
import { OptimizerLab, type OptimizerItem } from './components/OptimizerLab';
import { PrivacyPolicyView } from './components/PrivacyPolicyView';
import { UploadStudio } from './components/UploadStudio';
import {
  createUserApiKeyInFirestore,
  deleteFileFromFirestore,
  deleteUserApiKeyFromFirestore,
  ensureUserProfileInFirestore,
  renameFileInFirestore,
  saveFileMetadataToFirestore,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuth,
  subscribeUserApiKeys,
  subscribeUserFiles,
  updateFileExpiryInFirestore,
  updateUserApiKeyInFirestore,
} from './lib/firebase';
import { TRANSLATIONS } from './lib/i18n';
import { blobToDataUrl, mimeToExtension } from './lib/imageProcessor';
import {
  deleteLocalFile,
  deleteServerFile,
  fetchServerFilesForKeys,
  loadLocalFiles,
  mintServerApiKey,
  revokeServerApiKey,
  saveLocalFile,
  syncServerApiKeySettings,
  updateServerFile,
  uploadFileToServer,
} from './lib/storage';
import type { ActiveTab, Language, QueuedFile, StoredFileItem, UserApiKeyItem } from './types';

const LANG_KEY = 'picurl_lang_v2';
const THEME_KEY = 'picurl_theme_v2';

const TAB_TO_PATH: Record<ActiveTab, string> = {
  upload: '/',
  dashboard: '/storage',
  optimizer: '/studio',
  api: '/api',
  privacy: '/privacy',
  terms: '/terms',
};

const ROUTE_SEO: Record<ActiveTab, { title: string; description: string }> = {
  upload: {
    title: 'PicURL – Free Unlimited File, Video & APK Hosting with API',
    description:
      'Upload images, videos, APKs & unlimited files free with instant direct URLs, APK Auto-Detect API, Image Studio & fast CDN. No signup needed.',
  },
  dashboard: {
    title: 'Storage & File History – PicURL Cloud CDN',
    description:
      'Manage uploaded images, videos, APK packages, SHA-256 hashes, direct download links, and link expiration from your PicURL storage dashboard.',
  },
  optimizer: {
    title: 'Image Studio – Compress, Convert WebP & Create URL | PicURL',
    description:
      'Compress, resize, crop, and convert photos to WebP, JPEG, or PNG locally in your browser and generate instant PicURL direct links in one click.',
  },
  api: {
    title: 'Developer Storage & APK Auto-Detect REST API – PicURL',
    description:
      'Integrate PicURL REST API into your app store or website with unlimited persistent API keys, copyable Base URL, and automatic APK manifest parsing.',
  },
  privacy: {
    title: 'Privacy Policy – PicURL Secure File & APK Storage',
    description:
      'Read the PicURL Privacy Policy to learn how we protect uploaded files, strip EXIF metadata, secure Google Sign-In, and keep your API keys private.',
  },
  terms: {
    title: 'Terms of Service – PicURL Cloud Storage & REST API',
    description:
      'Review PicURL Terms of Service, acceptable use guidelines, file ownership rights, and fair developer API usage policies.',
  },
};

function pathToTab(pathname: string): ActiveTab {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // Keep raw pathname
  }
  const clean = decoded.replace(/\/+$/, '').toLowerCase() || '/';
  if (clean === '/storage' || clean === '/dashboard' || clean === '/স্টোরেজ') return 'dashboard';
  if (clean === '/studio' || clean === '/optimizer' || clean === '/ইমেজ-স্টুডিও') return 'optimizer';
  if (clean === '/api' || clean === '/এপিআই') return 'api';
  if (clean === '/privacy' || clean === '/privacy-policy' || clean === '/প্রাইভেসি') return 'privacy';
  if (clean === '/terms' || clean === '/terms-of-service' || clean === '/শর্তাবলি') return 'terms';
  return 'upload';
}

function mergeFiles(
  localFiles: StoredFileItem[],
  serverFiles: StoredFileItem[],
  cloudFiles: StoredFileItem[],
): StoredFileItem[] {
  const byId = new Map<string, StoredFileItem>();

  for (const item of localFiles) {
    byId.set(item.id, item);
  }

  for (const item of serverFiles) {
    const prev = byId.get(item.id);
    byId.set(item.id, {
      ...prev,
      ...item,
      deleteToken: item.deleteToken || prev?.deleteToken,
      localDataUrl: prev?.localDataUrl,
      apk: item.apk || prev?.apk || null,
    });
  }

  for (const item of cloudFiles) {
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else {
      byId.set(item.id, {
        ...item,
        ...prev,
        title: item.title || prev.title,
        expiration: item.expiration,
        neverExpires: item.neverExpires,
        expiresAt: item.expiresAt,
        apk: prev.apk || item.apk || null,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    typeof window !== 'undefined' ? pathToTab(window.location.pathname) : 'upload',
  );
  const [lang, setLang] = useState<Language>(() => {
    try {
      return localStorage.getItem(LANG_KEY) === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  // Google Auth (Firebase project: picurl-ebc17)
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Unlimited persistent user API keys (Google Sign-In required)
  const [apiKeys, setApiKeys] = useState<UserApiKeyItem[]>([]);
  const [selectedKeyId, setSelectedKeyId] = useState<string | null>(null);

  // Upload preferences (Default: Never Expire + Auto-Detect ON)
  const [expirationSec, setExpirationSec] = useState<number>(0);
  const [autoDetect, setAutoDetect] = useState<boolean>(true);
  const [queue, setQueue] = useState<QueuedFile[]>([]);

  // Unified Storage State (Local + Server + Firestore)
  const [localFiles, setLocalFiles] = useState<StoredFileItem[]>([]);
  const [serverFiles, setServerFiles] = useState<StoredFileItem[]>([]);
  const [cloudFiles, setCloudFiles] = useState<StoredFileItem[]>([]);

  const [editorTarget, setEditorTarget] = useState<EditorTarget | null>(null);
  const [uploadTriggerCount, setUploadTriggerCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const t = TRANSLATIONS[lang];

  // Clean multi-page History API navigation (/, /storage, /studio, /api)
  const navigateToTab = useCallback((nextTab: ActiveTab) => {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const nextPath = TAB_TO_PATH[nextTab];
      if (window.location.pathname !== nextPath) {
        window.history.pushState({ tab: nextTab }, '', nextPath);
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveTab(pathToTab(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Dynamic per-page SEO title, description, canonical, and OpenGraph tags
  useEffect(() => {
    const meta = ROUTE_SEO[activeTab];
    document.title = meta.title;
    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };
    setMeta('meta[name="description"]', meta.description);
    setMeta('meta[property="og:title"]', meta.title);
    setMeta('meta[property="og:description"]', meta.description);
    setMeta('meta[name="twitter:title"]', meta.title);
    setMeta('meta[name="twitter:description"]', meta.description);

    const canonicalUrl = `${window.location.origin}${TAB_TO_PATH[activeTab]}`;
    const absoluteLogoUrl = `${window.location.origin}/logo.png`;
    setMeta('meta[property="og:url"]', canonicalUrl);
    setMeta('meta[property="og:image"]', absoluteLogoUrl);
    setMeta('meta[name="twitter:image"]', absoluteLogoUrl);
    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;
  }, [activeTab]);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Apply Dark Mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // Ignore
    }
  }, [lang]);

  // Load local IndexedDB file history on boot
  useEffect(() => {
    void loadLocalFiles().then((loaded) => setLocalFiles(loaded));
  }, []);

  // Subscribe to Firebase Google Auth
  useEffect(() => {
    const unsub = subscribeAuth((nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setApiKeys([]);
        setSelectedKeyId(null);
        setCloudFiles([]);
        setServerFiles([]);
      }
    });
    return () => unsub();
  }, []);

  // When Google user signs in: ensure profile, subscribe to persistent API keys & cloud file history
  useEffect(() => {
    if (!user) return;
    let active = true;
    let unsubKeys: (() => void) | null = null;
    let unsubFiles: (() => void) | null = null;

    const initCloud = async () => {
      try {
        await ensureUserProfileInFirestore(user);
        if (!active) return;

        unsubKeys = subscribeUserApiKeys(
          user.uid,
          (keys) => {
            if (!active) return;
            setApiKeys(keys);
            setSelectedKeyId((prev) =>
              prev && keys.some((k) => k.id === prev) ? prev : keys[0]?.id || null,
            );
          },
          () => {
            if (active) {
              notify(
                'Firestore access blocked — verify firestore.rules is published in picurl-ebc17.',
              );
            }
          },
        );

        unsubFiles = subscribeUserFiles(user.uid, (items) => {
          if (active) setCloudFiles(items);
        });
      } catch {
        if (active) {
          notify('Signed in with Google. Publish firestore.rules in picurl-ebc17 for cloud sync.');
        }
      }
    };

    void initCloud();

    return () => {
      active = false;
      if (unsubKeys) unsubKeys();
      if (unsubFiles) unsubFiles();
    };
  }, [user, notify]);

  // Sync server-hosted files & key default settings belonging to the signed-in user's API keys
  useEffect(() => {
    if (apiKeys.length === 0) {
      setServerFiles([]);
      return;
    }
    let cancelled = false;
    void fetchServerFilesForKeys(apiKeys.map((k) => k.key)).then((fetched) => {
      if (!cancelled) setServerFiles(fetched);
    });
    for (const k of apiKeys) {
      void syncServerApiKeySettings(k.key, {
        defaultExpirationSec: k.defaultExpirationSec,
        autoDetectDefault: k.autoDetectDefault,
      }).catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [apiKeys]);

  const activeKeyObj = useMemo(
    () => apiKeys.find((k) => k.id === selectedKeyId) || apiKeys[0] || null,
    [apiKeys, selectedKeyId],
  );

  const allFiles = useMemo(
    () => mergeFiles(localFiles, serverFiles, cloudFiles),
    [localFiles, serverFiles, cloudFiles],
  );

  const handleSignInGoogle = async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      notify('Signed in with Google.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (msg.includes('unauthorized-domain')) {
        notify('Add this preview domain to Firebase Auth Authorized Domains in picurl-ebc17.');
      } else if (!msg.includes('popup-closed-by-user')) {
        notify(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOutGoogle = async () => {
    try {
      await signOutGoogle();
      notify('Signed out.');
    } catch {
      notify('Could not sign out.');
    }
  };

  // Unlimited persistent API key actions (only changed/deleted by explicit user action)
  const handleCreateApiKey = async (
    label: string,
    autoDetectDefault: boolean,
    defaultExpirationSec: number,
  ) => {
    if (!user) return;
    try {
      const rawKey = await mintServerApiKey({ defaultExpirationSec, autoDetectDefault });
      const created = await createUserApiKeyInFirestore(
        user.uid,
        label,
        rawKey,
        autoDetectDefault,
        defaultExpirationSec,
      );
      setSelectedKeyId(created.id);
      notify(`API key "${created.label}" created.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create API key.');
    }
  };

  const handleUpdateApiKey = async (
    keyItem: UserApiKeyItem,
    patch: { label: string; autoDetectDefault: boolean; defaultExpirationSec: number },
  ) => {
    if (!user) return;
    try {
      await updateUserApiKeyInFirestore(user.uid, keyItem.id, patch);
      await syncServerApiKeySettings(keyItem.key, {
        defaultExpirationSec: patch.defaultExpirationSec,
        autoDetectDefault: patch.autoDetectDefault,
      }).catch(() => undefined);
      notify(`API key "${patch.label}" updated.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        notify('Update firestore.rules in Firebase Console (picurl-ebc17) to save key edits.');
      } else {
        notify('Could not update API key settings.');
      }
      throw err;
    }
  };

  const handleToggleKeyAutoDetect = async (keyItem: UserApiKeyItem, nextVal: boolean) => {
    if (!user) return;
    try {
      await updateUserApiKeyInFirestore(user.uid, keyItem.id, { autoDetectDefault: nextVal });
      await syncServerApiKeySettings(keyItem.key, {
        defaultExpirationSec: keyItem.defaultExpirationSec,
        autoDetectDefault: nextVal,
      }).catch(() => undefined);
    } catch {
      notify('Could not update key setting.');
    }
  };

  const handleDeleteApiKey = async (keyItem: UserApiKeyItem) => {
    if (!user) return;
    try {
      await revokeServerApiKey(keyItem.key).catch(() => undefined);
      await deleteUserApiKeyFromFirestore(user.uid, keyItem.id);
      notify(`API key "${keyItem.label}" permanently deleted.`);
    } catch {
      notify('Could not delete API key.');
    }
  };

  const registerUploadedFiles = useCallback(
    (items: StoredFileItem[]) => {
      if (items.length === 0) return;
      setLocalFiles((prev) => {
        const nextMap = new Map(prev.map((i) => [i.id, i]));
        for (const item of items) nextMap.set(item.id, item);
        return Array.from(nextMap.values()).sort((a, b) => b.createdAt - a.createdAt);
      });

      if (user) {
        for (const item of items) {
          void saveFileMetadataToFirestore(user.uid, item).catch(() => undefined);
        }
      }
    },
    [user],
  );

  // Host an optimized or edited image from Image Studio or ImageEditorModal
  const handleHostOptimizedOrEdited = useCallback(
    async (
      name: string,
      blob: Blob,
      width: number,
      height: number,
      mime: string,
      originalSize: number,
    ): Promise<StoredFileItem> => {
      const ext = mimeToExtension(mime);
      const { item } = await uploadFileToServer({
        blob,
        filename: `${name}.${ext}`,
        title: name,
        apiKey: activeKeyObj?.key || null,
        expirationSec,
        autoDetect: false,
        width,
        height,
        originalSize,
      });

      const localThumb =
        blob.size <= 1_200_000 ? await blobToDataUrl(blob).catch(() => undefined) : undefined;
      const fullItem: StoredFileItem = { ...item, localDataUrl: localThumb };
      await saveLocalFile(fullItem);
      registerUploadedFiles([fullItem]);
      notify('Optimized image URL created.');
      return fullItem;
    },
    [activeKeyObj?.key, expirationSec, notify, registerUploadedFiles],
  );

  const handleRenameFile = async (item: StoredFileItem, nextTitle: string) => {
    const clean = nextTitle.trim();
    if (!clean) return;

    const updated: StoredFileItem = { ...item, title: clean };
    await saveLocalFile(updated);
    setLocalFiles((prev) => prev.map((f) => (f.id === item.id ? updated : f)));

    if (!item.isLocalOnly) {
      await updateServerFile(
        item.id,
        { apiKey: activeKeyObj?.key, deleteToken: item.deleteToken },
        { name: clean },
      ).catch(() => undefined);
      if (user) {
        await renameFileInFirestore(user.uid, item.id, clean).catch(() => undefined);
      }
    }
    notify('File renamed.');
  };

  const handleUpdateExpiry = async (item: StoredFileItem, nextExpirationSec: number) => {
    const neverExpires = nextExpirationSec === 0;
    const nextExpiresAt = neverExpires ? 0 : Date.now() + nextExpirationSec * 1000;
    const updated: StoredFileItem = {
      ...item,
      expiration: nextExpirationSec,
      neverExpires,
      expiresAt: nextExpiresAt,
    };

    await saveLocalFile(updated);
    setLocalFiles((prev) => prev.map((f) => (f.id === item.id ? updated : f)));

    if (!item.isLocalOnly) {
      await updateServerFile(
        item.id,
        { apiKey: activeKeyObj?.key, deleteToken: item.deleteToken },
        { expiration: nextExpirationSec },
      ).catch(() => undefined);
      if (user) {
        await updateFileExpiryInFirestore(
          user.uid,
          item.id,
          nextExpirationSec,
          nextExpiresAt,
        ).catch(() => undefined);
      }
    }
    notify(neverExpires ? 'Link set to never expire.' : 'Link expiration updated.');
  };

  const handleDeleteFile = async (item: StoredFileItem) => {
    await deleteLocalFile(item.id);
    setLocalFiles((prev) => prev.filter((f) => f.id !== item.id));
    setServerFiles((prev) => prev.filter((f) => f.id !== item.id));

    if (!item.isLocalOnly) {
      await deleteServerFile(item.id, {
        apiKey: activeKeyObj?.key,
        deleteToken: item.deleteToken,
      }).catch(() => undefined);
      if (user) {
        await deleteFileFromFirestore(user.uid, item.id).catch(() => undefined);
      }
    }
    notify('File deleted.');
  };

  const handleBulkDelete = async (items: StoredFileItem[]) => {
    for (const item of items) {
      await handleDeleteFile(item);
    }
  };

  const handleOpenDashboardEditor = (item: StoredFileItem) => {
    const src = item.localDataUrl || item.url;
    if (!src) return;
    setEditorTarget({
      mode: 'dashboard',
      id: item.id,
      name: item.title,
      src,
      mime: item.mime,
      width: item.width || 1280,
      height: item.height || 720,
      originalSize: item.originalSize || item.size,
    });
  };

  const handleOpenOptimizerEditor = (item: OptimizerItem) => {
    setEditorTarget({
      mode: 'dashboard',
      id: item.id,
      name: item.name,
      src: item.originalUrl,
      mime: item.originalMime,
      width: item.originalWidth || 1280,
      height: item.originalHeight || 720,
      originalSize: item.originalSize,
    });
  };

  const handleQuickUpload = () => {
    navigateToTab('upload');
    setUploadTriggerCount((c) => c + 1);
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8FAFC] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col">
      <Navbar
        activeTab={activeTab}
        onTabChange={navigateToTab}
        onQuickUpload={handleQuickUpload}
        t={t}
        dashboardCount={allFiles.length}
      />

      {/* Clean Workspace Utility Strip (Google Auth + Language + Theme outside Top Bar) */}
      <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-[#0F1522]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {user ? (
              <>
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <span className="font-medium text-slate-700 dark:text-slate-200 truncate max-w-[180px] sm:max-w-xs">
                  {user.displayName || user.email}
                </span>
                <span className="hidden sm:inline text-slate-400">·</span>
                <span className="hidden sm:inline font-mono text-emerald-600 dark:text-emerald-400">
                  {t.auth.synced} ({apiKeys.length} API)
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOutGoogle()}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors ml-1 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.auth.signOut}</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleSignInGoogle()}
                  className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-60"
                >
                  {authLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  <span>{authLoading ? t.auth.signingIn : t.auth.signInGoogle}</span>
                </button>
                <span className="hidden sm:inline text-slate-400">·</span>
                <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
                  {t.auth.guestHint}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors font-medium"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Toggle color theme"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors font-medium"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-12">
        {activeTab === 'upload' && (
          <UploadStudio
            t={t}
            activeApiKey={activeKeyObj?.key || null}
            expirationSec={expirationSec}
            onExpirationChange={setExpirationSec}
            autoDetect={autoDetect}
            onAutoDetectChange={setAutoDetect}
            queue={queue}
            onQueueChange={setQueue}
            onFilesAdded={registerUploadedFiles}
            onGoToDashboard={() => navigateToTab('dashboard')}
            onGoToOptimizer={() => navigateToTab('optimizer')}
            externalTriggerCount={uploadTriggerCount}
            onNotify={notify}
          />
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            files={allFiles}
            t={t}
            onRename={handleRenameFile}
            onDelete={handleDeleteFile}
            onBulkDelete={handleBulkDelete}
            onUpdateExpiry={handleUpdateExpiry}
            onEditImage={handleOpenDashboardEditor}
            onUploadNew={() => navigateToTab('upload')}
            onNotify={notify}
          />
        )}

        {activeTab === 'optimizer' && (
          <OptimizerLab
            t={t}
            expirationSec={expirationSec}
            onExpirationChange={setExpirationSec}
            onHostOptimized={handleHostOptimizedOrEdited}
            onOpenEditor={handleOpenOptimizerEditor}
            onNotify={notify}
          />
        )}

        {activeTab === 'api' && (
          <ApiHub
            t={t}
            user={user}
            authLoading={authLoading}
            onSignInGoogle={handleSignInGoogle}
            apiKeys={apiKeys}
            selectedKeyId={selectedKeyId}
            onSelectKey={setSelectedKeyId}
            onCreateApiKey={handleCreateApiKey}
            onUpdateApiKey={handleUpdateApiKey}
            onToggleKeyAutoDetect={handleToggleKeyAutoDetect}
            onDeleteApiKey={handleDeleteApiKey}
            onApiUploaded={(item) => registerUploadedFiles([item])}
            onNotify={notify}
          />
        )}
        {(activeTab === 'privacy' || activeTab === 'terms') && (
          <PrivacyPolicyView
            lang={lang}
            section={activeTab}
            onSwitchSection={(nextSec) => navigateToTab(nextSec)}
            onBackHome={() => navigateToTab('upload')}
          />
        )}
      </main>

      {/* Clean SEO Footer with Custom Logo, Code Garage & SM Developer Attribution, Multi-Page Links & Privacy Policy */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1522] pb-16 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <img
              src="/logo.png"
              alt="PicURL by Code Garage"
              width={24}
              height={24}
              className="w-6 h-6 rounded-md object-cover shrink-0"
            />
            <span className="font-display font-semibold text-slate-900 dark:text-white">
              PicURL
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {lang === 'bn' ? 'কোম্পানি:' : 'By'}{' '}
              <strong className="font-semibold text-slate-800 dark:text-slate-200">
                Code Garage
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {lang === 'bn' ? 'ডেভেলপার:' : 'Developer:'}{' '}
              <strong className="font-semibold text-slate-800 dark:text-slate-200">
                SM Developer
              </strong>
            </span>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-4">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigateToTab('upload');
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {t.nav.upload}
            </a>
            <a
              href="/storage"
              onClick={(e) => {
                e.preventDefault();
                navigateToTab('dashboard');
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {t.nav.dashboard}
            </a>
            <a
              href="/studio"
              onClick={(e) => {
                e.preventDefault();
                navigateToTab('optimizer');
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {t.nav.optimizer}
            </a>
            <a
              href="/api"
              onClick={(e) => {
                e.preventDefault();
                navigateToTab('api');
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {t.nav.api}
            </a>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigateToTab('privacy');
              }}
              className={`transition-colors ${
                activeTab === 'privacy'
                  ? 'text-blue-600 dark:text-blue-400 font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'bn' ? 'প্রাইভেসি পলিসি' : 'Privacy Policy'}
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigateToTab('terms');
              }}
              className={`transition-colors ${
                activeTab === 'terms'
                  ? 'text-blue-600 dark:text-blue-400 font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'bn' ? 'শর্তাবলি' : 'Terms'}
            </a>
          </nav>
        </div>
      </footer>

      {/* Image Editor Modal */}
      <ImageEditorModal
        target={editorTarget}
        t={t}
        onClose={() => setEditorTarget(null)}
        onHostEdited={async (name, blob, width, height, mime, originalSize) => {
          await handleHostOptimizedOrEdited(name, blob, width, height, mime, originalSize);
        }}
      />

      {/* Minimal Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 max-w-sm px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-lg flex items-center gap-2"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
