# PicURL Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Google-Verified Identity Only**: Every read or write on `/users/{userId}` and `/users/{userId}/images/{imageId}` requires `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`.
2. **Master Gate Parent Integrity**: A `/users/{userId}/images/{imageId}` document cannot be created or updated unless the parent `/users/{userId}` document exists.
3. **Zero Binary / Base64 Data in Firestore**: Hosted image documents strictly store metadata (`url` must match `^https?://.+` with `maxLength <= 500`, `mime` restricted to safe raster allowlist). `data:` URLs and raw base64 blobs are mathematically rejected.
4. **Immortal Identity & Timestamp Fields**: `uid`, `ownerId`, `id`, and `createdAt` are immutable after document creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
5. **Never-Expire vs. TTL Consistency**: Either `neverExpires == true && expiration == 0 && expiresAt == 0` OR `neverExpires == false && expiration > 0 && expiresAt > 0`.
6. **Strict Action-Based Updates**: Updates are partitioned into explicit actions with `affectedKeys().hasOnly(...)` combined with full `isValid*()` schema validation so shadow fields and value-poisoning attacks fail.
7. **Zero Cross-User Reads or Queries**: `allow list` on `/users/{userId}` is disabled completely; `allow list` on `/users/{userId}/images/{imageId}` enforces `isVerifiedOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Adversarial Payload / Context | Expected Result |
|---|---------------|-------------|-------------------------------|-----------------|
| 1 | Unauthenticated Read | `/users/alice` | `auth: null`, `get` | `PERMISSION_DENIED` |
| 2 | Unverified Email Spoof | `/users/alice` | `auth: { uid: 'alice', token: { email_verified: false } }`, `create` | `PERMISSION_DENIED` |
| 3 | Cross-User Profile Read (PII/API Key Theft) | `/users/alice` | `auth: { uid: 'bob', token: { email_verified: true } }`, `get` | `PERMISSION_DENIED` |
| 4 | User Directory Enumeration | `/users` | `auth: { uid: 'bob', token: { email_verified: true } }`, `list` | `PERMISSION_DENIED` |
| 5 | Shadow Field Injection (Privilege Escalation) | `/users/alice` | `create` with valid fields + `{ "isAdmin": true, "role": "superadmin" }` | `PERMISSION_DENIED` |
| 6 | Identity Spoofing on Image Create | `/users/alice/images/img_123456` | `auth: alice`, `{ ..., ownerId: "bob" }` | `PERMISSION_DENIED` |
| 7 | Orphaned Image Write (Bypassing Master Gate) | `/users/ghost/images/img_123456` | `auth: ghost` where `/users/ghost` does not exist | `PERMISSION_DENIED` |
| 8 | Base64 / XSS URL Injection into Firestore | `/users/alice/images/img_123456` | `{ ..., url: "data:image/svg+xml;base64,PHN2Zz4=", mime: "image/svg+xml" }` | `PERMISSION_DENIED` |
| 9 | Resource Poisoning (1.5KB Document ID) | `/users/alice/images/<200-char-id>` | `create` with oversized/invalid ID containing `$` | `PERMISSION_DENIED` |
| 10 | Temporal Tampering (Backdated Timestamp) | `/users/alice/images/img_123456` | `create` with client-supplied `createdAt: Timestamp(2020-01-01)` | `PERMISSION_DENIED` |
| 11 | Value Poisoning on Allowed Update Key | `/users/alice/images/img_123456` | `update` affecting `['title', 'updatedAt']` with `title: 12345` or 500-char string | `PERMISSION_DENIED` |
| 12 | Immutable Field Tampering on Update | `/users/alice/images/img_123456` | `update` trying to alter `ownerId`, `url`, or `createdAt` | `PERMISSION_DENIED` |
