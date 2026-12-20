# Security Specification — q4r.ir Short Link Platform

## 1. Data Invariants

1. **Identity Ownership**: Every `links/{slug}` and `passwordUnlocks/{unlockId}` document must carry `ownerId == request.auth.uid` on creation, and `ownerId` + `createdAt` + `slug` are strictly immutable on update.
2. **Public Projection Isolation**: `publicLinks/{slug}` never exposes `ownerId`. When `isPasswordProtected == true`, `publicLinks/{slug}.targetUrl` MUST be `""` (empty string) so locked URLs cannot be read from public metadata.
3. **No Plaintext Passwords**: Passwords are never stored in Firestore. Protected links derive an unguessable document ID in `passwordUnlocks/{unlockId}` using salted SHA-256 (`slug + "__" + sha256(slug + ":q4r:" + password).slice(0, 32)`).
4. **No Public Enumeration**: `publicLinks` and `passwordUnlocks` forbid public `list` queries. `links` `list` strictly enforces `resource.data.ownerId == request.auth.uid`.
5. **Strict URL Schemes**: Only `http://` and `https://` URLs are allowed in `originalUrl`, `finalUrl`, and `targetUrl` (blocking `javascript:`, `data:`, and `vbscript:` injection).
6. **Atomic Creation Sync**: Creating `links/{slug}` requires `existsAfter(/databases/$(database)/documents/publicLinks/$(slug))`. Creating `publicLinks/{slug}` or `passwordUnlocks/{unlockId}` requires `getAfter(/databases/$(database)/documents/links/$(slug)).data.ownerId == request.auth.uid`.
7. **Immutable Click Logs**: `links/{slug}/clicks/{clickId}` accepts append-only `create` only when the parent `publicLinks/{slug}` exists, with strict field/type/size checks and `createdAt == request.time`. Click logs cannot be updated; only the link owner can read/list/delete them.

## 2. Dirty Dozen Adversarial Payloads (Must All Be Denied)

1. **Identity Spoofing on Link Create**: `{ "slug": "promo", "ownerId": "victim_uid", ... }` signed in as `attacker_uid` → DENIED (`incoming().ownerId == request.auth.uid`).
2. **Shadow Field Injection on Create**: `{ ...validLink, "isAdmin": true }` → DENIED (`keys().hasOnly(...)`).
3. **Javascript XSS Scheme**: `{ ...validLink, "originalUrl": "javascript:alert(1)", "finalUrl": "javascript:alert(1)" }` → DENIED (URL regex guard).
4. **Password Leak in PublicLink**: `{ "slug": "secret", "isPasswordProtected": true, "targetUrl": "https://private.example.com", ... }` → DENIED (`!data.isPasswordProtected || data.targetUrl == ''`).
5. **Unauthenticated Link List Scrape**: `LIST /links` without auth → DENIED.
6. **Cross-User Link Read/List**: `LIST /links` as User B without `where('ownerId', '==', userB)` → DENIED (`resource.data.ownerId == request.auth.uid`).
7. **Slug/ID Poisoning (1KB Slug)**: `CREATE /links/<1024-char-string>` → DENIED (`isValidSlug`).
8. **Immutable Field Tampering**: `UPDATE /links/promo` changing `ownerId`, `slug`, or `createdAt` → DENIED (`affectedKeys().hasOnly(...)` + equality guard).
9. **Spoofed Timestamp**: `CREATE /links/promo` with client timestamp `"2020-01-01T00:00:00Z"` → DENIED (`createdAt == request.time`).
10. **Public Enumeration of Unlock Hashes**: `LIST /passwordUnlocks` unauthenticated or by non-owner → DENIED.
11. **Orphan Click Event**: `CREATE /links/nonexistent/clicks/c1` → DENIED (`exists(/databases/$(database)/documents/publicLinks/$(slug))`).
12. **Click Device Enum Poisoning / Oversized Referrer**: `CREATE /links/promo/clicks/c2` with `{ "device": "smartfridge", "referrer": "<500 chars>" }` → DENIED (`device in [...]`, `size() <= 120`).
