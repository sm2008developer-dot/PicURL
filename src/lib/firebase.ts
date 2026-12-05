import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { FileCategory, StoredFileItem, UserApiKeyItem } from '../types';

// User-provided Firebase configuration (project: picurl-ebc17)
const firebaseConfig = {
  apiKey: 'AIzaSyClDME7w2lOnpriZPPCSkgQ8YOA3QF4-8M',
  authDomain: 'picurl-ebc17.firebaseapp.com',
  projectId: 'picurl-ebc17',
  storageBucket: 'picurl-ebc17.firebasestorage.app',
  messagingSenderId: '829957463636',
  appId: '1:829957463636:web:5eca0b2a238f8b727e97c1',
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// Google Sign-In ONLY (no email/password or anonymous providers)
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity probe against picurl-ebc17
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase connection offline — verify Firestore is enabled in picurl-ebc17.');
    }
  }
}
void testConnection();

export function subscribeAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

const API_KEY_REGEX = /^(picurl|picuel)_[a-f0-9]{48}$/;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const SAFE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{6,32}$/;
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_-]+\.[a-z0-9]{1,12}$/;
const VALID_CATEGORIES = new Set<FileCategory>([
  'image',
  'apk',
  'archive',
  'video',
  'audio',
  'document',
  'other',
]);

function sanitizeDisplayName(name: string | null | undefined): string {
  const cleaned = (name || 'PicURL User').replace(/\s+/g, ' ').trim().slice(0, 100);
  return cleaned || 'PicURL User';
}

function sanitizeTitle(title: string): string {
  const cleaned = title.replace(/\s+/g, ' ').trim().slice(0, 140);
  return cleaned || 'untitled-file';
}

function sanitizeLabel(label: string): string {
  const cleaned = label.replace(/\s+/g, ' ').trim().slice(0, 80);
  return cleaned || 'Default API Key';
}

function sanitizeExpirationSec(sec: unknown): number {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(2592000, Math.max(60, Math.round(n)));
}

/**
 * Ensures /users/{uid} exists for the signed-in Google user (required by Master Gate rules).
 */
export async function ensureUserProfileInFirestore(user: User): Promise<void> {
  const profilePath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(ref);
    const safeName = sanitizeDisplayName(user.displayName);
    const validPhoto =
      user.photoURL && /^https:\/\/.*/.test(user.photoURL) && user.photoURL.length <= 500
        ? user.photoURL
        : undefined;

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (validPhoto) payload.photoURL = validPhoto;

      try {
        await setDoc(ref, payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, profilePath);
      }
      return;
    }

    const data = snap.data();
    if (data.displayName !== safeName || (validPhoto && data.photoURL !== validPhoto)) {
      const patch: Record<string, unknown> = {
        displayName: safeName,
        updatedAt: serverTimestamp(),
      };
      if (validPhoto) patch.photoURL = validPhoto;
      try {
        await updateDoc(ref, patch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, profilePath);
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{')) throw err;
    handleFirestoreError(err, OperationType.GET, profilePath);
  }
}

/**
 * Persistent Multi-API-Key Management in /users/{uid}/apiKeys/{keyId}
 * Keys NEVER auto-rotate or change; deleted only when user explicitly deletes them.
 */
export function subscribeUserApiKeys(
  uid: string,
  onKeys: (keys: UserApiKeyItem[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const pathStr = `users/${uid}/apiKeys`;
  const q = query(collection(db, 'users', uid, 'apiKeys'), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const keys: UserApiKeyItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdMs = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
        return {
          id: String(d.id || docSnap.id),
          label: String(d.label || 'API Key'),
          key: String(d.key || ''),
          autoDetectDefault: d.autoDetectDefault !== false,
          defaultExpirationSec:
            typeof d.defaultExpirationSec === 'number'
              ? sanitizeExpirationSec(d.defaultExpirationSec)
              : 0,
          createdAt: createdMs,
        };
      });
      keys.sort((a, b) => b.createdAt - a.createdAt);
      onKeys(keys);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, pathStr);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    },
  );
}

export async function createUserApiKeyInFirestore(
  uid: string,
  label: string,
  rawKey: string,
  autoDetectDefault = true,
  defaultExpirationSec = 0,
): Promise<UserApiKeyItem> {
  if (!API_KEY_REGEX.test(rawKey)) {
    throw new Error('Invalid API key format.');
  }
  const keyId = `key_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  if (!SAFE_ID_REGEX.test(keyId)) throw new Error('Invalid key ID.');

  const pathStr = `users/${uid}/apiKeys/${keyId}`;
  const cleanLabel = sanitizeLabel(label);
  const cleanExpiry = sanitizeExpirationSec(defaultExpirationSec);

  try {
    await setDoc(doc(db, 'users', uid, 'apiKeys', keyId), {
      id: keyId,
      ownerId: uid,
      label: cleanLabel,
      key: rawKey,
      autoDetectDefault: Boolean(autoDetectDefault),
      defaultExpirationSec: cleanExpiry,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, pathStr);
  }

  return {
    id: keyId,
    label: cleanLabel,
    key: rawKey,
    autoDetectDefault: Boolean(autoDetectDefault),
    defaultExpirationSec: cleanExpiry,
    createdAt: Date.now(),
  };
}

export async function updateUserApiKeyInFirestore(
  uid: string,
  keyId: string,
  patch: {
    label?: string;
    autoDetectDefault?: boolean;
    defaultExpirationSec?: number;
  },
): Promise<void> {
  if (!SAFE_ID_REGEX.test(keyId)) return;
  const pathStr = `users/${uid}/apiKeys/${keyId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.label !== undefined) {
    payload.label = sanitizeLabel(patch.label);
  }
  if (patch.autoDetectDefault !== undefined) {
    payload.autoDetectDefault = Boolean(patch.autoDetectDefault);
  }
  if (patch.defaultExpirationSec !== undefined) {
    payload.defaultExpirationSec = sanitizeExpirationSec(patch.defaultExpirationSec);
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'apiKeys', keyId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, pathStr);
  }
}

export async function updateUserApiKeyAutoDetect(
  uid: string,
  keyId: string,
  autoDetectDefault: boolean,
): Promise<void> {
  await updateUserApiKeyInFirestore(uid, keyId, { autoDetectDefault });
}

export async function deleteUserApiKeyFromFirestore(uid: string, keyId: string): Promise<void> {
  if (!SAFE_ID_REGEX.test(keyId)) return;
  const pathStr = `users/${uid}/apiKeys/${keyId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'apiKeys', keyId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, pathStr);
  }
}

/**
 * Lightweight universal file metadata sync in /users/{uid}/files/{fileId}.
 * Never writes raw binaries or data URLs into Firestore.
 */
export async function saveFileMetadataToFirestore(
  uid: string,
  item: StoredFileItem,
): Promise<void> {
  if (item.isLocalOnly) return;
  if (!SAFE_FILE_ID_REGEX.test(item.id)) return;
  if (!SAFE_FILENAME_REGEX.test(item.filename)) return;
  if (!/^https?:\/\/.+/.test(item.url) || item.url.length > 500) return;

  const docPath = `users/${uid}/files/${item.id}`;
  const neverExpires = Boolean(item.neverExpires || item.expiration === 0 || item.expiresAt === 0);
  const expiration = neverExpires
    ? 0
    : Math.min(2592000, Math.max(60, Math.round(item.expiration || 86400)));
  const expiresAt = neverExpires
    ? 0
    : Math.max(Date.now() + 60_000, Math.round(item.expiresAt || Date.now() + expiration * 1000));

  const category: FileCategory = VALID_CATEGORIES.has(item.category) ? item.category : 'other';
  const safeExt = item.extension.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'bin';

  const payload: Record<string, unknown> = {
    id: item.id,
    ownerId: uid,
    title: sanitizeTitle(item.title),
    filename: item.filename.slice(0, 80),
    url: item.url.slice(0, 500),
    mime: (item.mime || 'application/octet-stream').slice(0, 120),
    extension: safeExt,
    category,
    size: Math.max(1, Math.round(item.size)),
    originalSize: Math.max(1, Math.round(item.originalSize || item.size)),
    width: Math.min(20000, Math.max(0, Math.round(item.width || 0))),
    height: Math.min(20000, Math.max(0, Math.round(item.height || 0))),
    expiration,
    neverExpires,
    expiresAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (item.sha256 && item.sha256.length <= 64) {
    payload.sha256 = item.sha256;
  }
  if (item.apk?.package_name) {
    payload.apkPackage = item.apk.package_name.slice(0, 180);
  }
  if (item.apk?.version_name) {
    payload.apkVersionName = item.apk.version_name.slice(0, 64);
  }
  if (typeof item.apk?.version_code === 'number' && item.apk.version_code >= 0) {
    payload.apkVersionCode = Math.round(item.apk.version_code);
  }
  if (typeof item.apk?.min_sdk === 'number' && item.apk.min_sdk >= 0 && item.apk.min_sdk <= 100) {
    payload.apkMinSdk = Math.round(item.apk.min_sdk);
  }
  if (typeof item.apk?.target_sdk === 'number' && item.apk.target_sdk >= 0 && item.apk.target_sdk <= 100) {
    payload.apkTargetSdk = Math.round(item.apk.target_sdk);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'files', item.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export function subscribeUserFiles(
  uid: string,
  onFiles: (items: StoredFileItem[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const collectionPath = `users/${uid}/files`;
  const q = query(collection(db, 'users', uid, 'files'), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StoredFileItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdMs = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
        const neverExpires = Boolean(d.neverExpires || d.expiresAt === 0);
        const category = VALID_CATEGORIES.has(d.category) ? (d.category as FileCategory) : 'other';
        const url = String(d.url || '');

        return {
          id: String(d.id || docSnap.id),
          title: String(d.title || 'file'),
          filename: String(d.filename || ''),
          url,
          downloadUrl: url ? `${url}?download=1` : undefined,
          mime: String(d.mime || 'application/octet-stream'),
          extension: String(d.extension || 'bin'),
          category,
          size: Number(d.size || 0),
          originalSize: Number(d.originalSize || d.size || 0),
          width: Number(d.width || 0),
          height: Number(d.height || 0),
          sha256: typeof d.sha256 === 'string' ? d.sha256 : undefined,
          apk: d.apkPackage
            ? {
                package_name: String(d.apkPackage),
                version_name: d.apkVersionName ? String(d.apkVersionName) : null,
                version_code: typeof d.apkVersionCode === 'number' ? d.apkVersionCode : null,
                min_sdk: typeof d.apkMinSdk === 'number' ? d.apkMinSdk : null,
                target_sdk: typeof d.apkTargetSdk === 'number' ? d.apkTargetSdk : null,
                compile_sdk: null,
                permissions: [],
                abis: [],
                signed: true,
                has_dex: true,
                file_count: 0,
              }
            : null,
          expiration: neverExpires ? 0 : Number(d.expiration || 0),
          neverExpires,
          createdAt: createdMs,
          expiresAt: neverExpires ? 0 : Number(d.expiresAt || 0),
          views: 0,
          isLocalOnly: false,
        };
      });

      items.sort((a, b) => b.createdAt - a.createdAt);
      onFiles(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    },
  );
}

export async function renameFileInFirestore(
  uid: string,
  fileId: string,
  newTitle: string,
): Promise<void> {
  if (!SAFE_FILE_ID_REGEX.test(fileId)) return;
  const docPath = `users/${uid}/files/${fileId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'files', fileId), {
      title: sanitizeTitle(newTitle),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('No document to update') || msg.includes('not-found')) return;
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function updateFileExpiryInFirestore(
  uid: string,
  fileId: string,
  expirationSec: number,
  expiresAt: number,
): Promise<void> {
  if (!SAFE_FILE_ID_REGEX.test(fileId)) return;
  const docPath = `users/${uid}/files/${fileId}`;
  const neverExpires = expirationSec === 0;
  try {
    await updateDoc(doc(db, 'users', uid, 'files', fileId), {
      expiration: neverExpires ? 0 : Math.min(2592000, Math.max(60, Math.round(expirationSec))),
      neverExpires,
      expiresAt: neverExpires ? 0 : Math.max(Date.now() + 60_000, Math.round(expiresAt)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('No document to update') || msg.includes('not-found')) return;
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function deleteFileFromFirestore(uid: string, fileId: string): Promise<void> {
  if (!SAFE_FILE_ID_REGEX.test(fileId)) return;
  const docPath = `users/${uid}/files/${fileId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'files', fileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}
