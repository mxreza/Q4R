import {
  collection,
  doc,
  getDoc,
  getDocs,
  getCountFromServer,
  query,
  where,
  limit,
  writeBatch,
  addDoc,
  serverTimestamp,
  updateDoc,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import {
  FIELD_LIMITS,
  SLUG_REGEX,
  UTM_ID_REGEX,
  buildFinalUrlWithUtm,
  deriveUnlockDocId,
  deriveUtmId,
  hasAnyUtm,
  parseClientEnvironment,
  sanitizeUtmId,
  type ClickEvent,
  type LinkFormInput,
  type PublicLink,
  type PublicUtm,
  type ShortLink,
  type UserProfile,
  type UtmProfile,
  type UtmProfileInput,
} from './link-utils';

export function normalizeUtmProfiles(inputs?: UtmProfileInput[]): UtmProfileInput[] {
  if (!inputs || inputs.length === 0) return [];
  const usedIds = new Set<string>();
  const out: UtmProfileInput[] = [];

  for (let i = 0; i < inputs.length && out.length < FIELD_LIMITS.maxUtmProfiles; i++) {
    const raw = inputs[i];
    const utmSource = (raw.utmSource || '').trim().slice(0, FIELD_LIMITS.utmSourceMax);
    const utmMedium = (raw.utmMedium || '').trim().slice(0, FIELD_LIMITS.utmMediumMax);
    const utmCampaign = (raw.utmCampaign || '').trim().slice(0, FIELD_LIMITS.utmCampaignMax);
    const utmTerm = (raw.utmTerm || '').trim().slice(0, FIELD_LIMITS.utmTermMax);
    const utmContent = (raw.utmContent || '').trim().slice(0, FIELD_LIMITS.utmContentMax);
    const label = (raw.label || '').trim().slice(0, FIELD_LIMITS.utmLabelMax);

    if (!hasAnyUtm({ utmSource, utmMedium, utmCampaign, utmTerm, utmContent })) {
      continue;
    }

    const id = deriveUtmId(
      { id: raw.id, utmSource, utmCampaign, label },
      usedIds,
      out.length + 1
    );
    usedIds.add(id);

    out.push({
      id,
      label: label || utmSource || utmCampaign || id,
      utmSource,
      utmMedium,
      utmCampaign,
      utmTerm,
      utmContent,
    });
  }

  return out;
}

export async function checkSlugAvailable(slug: string): Promise<boolean> {
  if (!SLUG_REGEX.test(slug)) return false;
  const path = `publicLinks/${slug}`;
  try {
    const snap = await getDoc(doc(db, 'publicLinks', slug));
    return !snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllLinks(ownerId: string): Promise<ShortLink[]> {
  if (!ownerId) return [];
  const path = 'links';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as ShortLink), slug: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLinkUtms(slug: string): Promise<UtmProfile[]> {
  if (!SLUG_REGEX.test(slug)) return [];
  const path = `links/${slug}/utms`;
  try {
    const q = query(
      collection(db, 'links', slug, 'utms'),
      where('slug', '==', slug),
      limit(FIELD_LIMITS.maxUtmProfiles)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({
      ...(d.data() as Omit<UtmProfile, 'id'>),
      id: d.id,
    }));
    return rows.sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return ta - tb;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicUtm(slug: string, utmId: string): Promise<PublicUtm | null> {
  if (!SLUG_REGEX.test(slug) || !UTM_ID_REGEX.test(utmId)) return null;
  const path = `publicLinks/${slug}/utms/${utmId}`;
  try {
    const snap = await getDoc(doc(db, 'publicLinks', slug, 'utms', utmId));
    if (!snap.exists()) return null;
    return snap.data() as PublicUtm;
  } catch {
    return null;
  }
}

export async function fetchLinkClickCount(slug: string): Promise<number> {
  const path = `links/${slug}/clicks`;
  try {
    const q = query(collection(db, 'links', slug, 'clicks'), where('slug', '==', slug));
    const snap = await getCountFromServer(q);
    return snap.data().count;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLinkClicks(slug: string, maxRows = 250): Promise<ClickEvent[]> {
  const path = `links/${slug}/clicks`;
  try {
    const q = query(
      collection(db, 'links', slug, 'clicks'),
      where('slug', '==', slug),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({
      ...(d.data() as Omit<ClickEvent, 'id'>),
      id: d.id,
    }));
    // Sort client-side to avoid requiring a composite index
    return rows.sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createShortLink(
  ownerId: string,
  input: LinkFormInput
): Promise<UtmProfileInput[]> {
  if (!ownerId) {
    throw new Error('Authentication required');
  }
  const slug = input.slug.trim();
  const title = input.title.trim().slice(0, FIELD_LIMITS.titleMax);
  const originalUrl = input.originalUrl.trim().slice(0, FIELD_LIMITS.originalUrlMax);

  const normalizedProfiles = normalizeUtmProfiles(input.utmProfiles);
  const fallbackUtm = {
    utmSource: input.utmSource.trim().slice(0, FIELD_LIMITS.utmSourceMax),
    utmMedium: input.utmMedium.trim().slice(0, FIELD_LIMITS.utmMediumMax),
    utmCampaign: input.utmCampaign.trim().slice(0, FIELD_LIMITS.utmCampaignMax),
    utmTerm: input.utmTerm.trim().slice(0, FIELD_LIMITS.utmTermMax),
    utmContent: input.utmContent.trim().slice(0, FIELD_LIMITS.utmContentMax),
  };

  const finalProfiles =
    normalizedProfiles.length > 0
      ? normalizedProfiles
      : hasAnyUtm(fallbackUtm)
        ? normalizeUtmProfiles([{ id: '', label: fallbackUtm.utmSource || 'utm-1', ...fallbackUtm }])
        : [];

  const primaryUtm = finalProfiles[0] ?? fallbackUtm;
  const finalUrl = buildFinalUrlWithUtm(originalUrl, primaryUtm);
  const passwordHint = input.isPasswordProtected
    ? input.passwordHint.trim().slice(0, FIELD_LIMITS.passwordHintMax)
    : '';
  const unlockDocId = input.isPasswordProtected
    ? await deriveUnlockDocId(slug, input.password)
    : '';

  const batch = writeBatch(db);
  const linkRef = doc(db, 'links', slug);
  const publicRef = doc(db, 'publicLinks', slug);

  const expiresAtValue = input.expiresAt ? Timestamp.fromDate(input.expiresAt) : null;

  batch.set(linkRef, {
    slug,
    ownerId,
    title,
    originalUrl,
    finalUrl,
    utmSource: primaryUtm.utmSource,
    utmMedium: primaryUtm.utmMedium,
    utmCampaign: primaryUtm.utmCampaign,
    utmTerm: primaryUtm.utmTerm,
    utmContent: primaryUtm.utmContent,
    utmCount: finalProfiles.length,
    isPinned: input.isPinned,
    isPasswordProtected: input.isPasswordProtected,
    unlockDocId,
    passwordHint,
    expiresAt: expiresAtValue,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(publicRef, {
    slug,
    title,
    targetUrl: input.isPasswordProtected ? '' : finalUrl,
    isPasswordProtected: input.isPasswordProtected,
    passwordHint,
    expiresAt: expiresAtValue,
    updatedAt: serverTimestamp(),
  });

  if (input.isPasswordProtected && unlockDocId) {
    const unlockRef = doc(db, 'passwordUnlocks', unlockDocId);
    batch.set(unlockRef, {
      slug,
      ownerId,
      targetUrl: finalUrl,
      createdAt: serverTimestamp(),
    });
  }

  for (const profile of finalProfiles) {
    const profileFinalUrl = buildFinalUrlWithUtm(originalUrl, profile);
    batch.set(doc(db, 'links', slug, 'utms', profile.id), {
      id: profile.id,
      slug,
      label: profile.label,
      utmSource: profile.utmSource,
      utmMedium: profile.utmMedium,
      utmCampaign: profile.utmCampaign,
      utmTerm: profile.utmTerm,
      utmContent: profile.utmContent,
      finalUrl: profileFinalUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicLinks', slug, 'utms', profile.id), {
      id: profile.id,
      slug,
      targetUrl: input.isPasswordProtected ? '' : profileFinalUrl,
      utmSource: profile.utmSource,
      utmMedium: profile.utmMedium,
      utmCampaign: profile.utmCampaign,
      utmTerm: profile.utmTerm,
      utmContent: profile.utmContent,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return finalProfiles;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `links/${slug}`);
  }
}

export async function saveLinkUtms(
  link: ShortLink,
  profiles: UtmProfileInput[]
): Promise<UtmProfileInput[]> {
  const slug = link.slug;
  const cleanProfiles = normalizeUtmProfiles(profiles);
  const existingUtms = await fetchLinkUtms(slug);
  const existingMap = new Map(existingUtms.map((u) => [u.id, u]));
  const nextIds = new Set(cleanProfiles.map((p) => p.id));

  const batch = writeBatch(db);

  for (const prev of existingUtms) {
    if (!nextIds.has(prev.id)) {
      batch.delete(doc(db, 'links', slug, 'utms', prev.id));
      batch.delete(doc(db, 'publicLinks', slug, 'utms', prev.id));
    }
  }

  for (const profile of cleanProfiles) {
    const profileFinalUrl = buildFinalUrlWithUtm(link.originalUrl, profile);
    const prev = existingMap.get(profile.id);
    const privateRef = doc(db, 'links', slug, 'utms', profile.id);
    const publicRef = doc(db, 'publicLinks', slug, 'utms', profile.id);
    const publicTarget = link.isPasswordProtected ? '' : profileFinalUrl;

    if (prev) {
      batch.update(privateRef, {
        label: profile.label,
        utmSource: profile.utmSource,
        utmMedium: profile.utmMedium,
        utmCampaign: profile.utmCampaign,
        utmTerm: profile.utmTerm,
        utmContent: profile.utmContent,
        finalUrl: profileFinalUrl,
        updatedAt: serverTimestamp(),
      });
      batch.set(publicRef, {
        id: profile.id,
        slug,
        targetUrl: publicTarget,
        utmSource: profile.utmSource,
        utmMedium: profile.utmMedium,
        utmCampaign: profile.utmCampaign,
        utmTerm: profile.utmTerm,
        utmContent: profile.utmContent,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(privateRef, {
        id: profile.id,
        slug,
        label: profile.label,
        utmSource: profile.utmSource,
        utmMedium: profile.utmMedium,
        utmCampaign: profile.utmCampaign,
        utmTerm: profile.utmTerm,
        utmContent: profile.utmContent,
        finalUrl: profileFinalUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(publicRef, {
        id: profile.id,
        slug,
        targetUrl: publicTarget,
        utmSource: profile.utmSource,
        utmMedium: profile.utmMedium,
        utmCampaign: profile.utmCampaign,
        utmTerm: profile.utmTerm,
        utmContent: profile.utmContent,
        updatedAt: serverTimestamp(),
      });
    }
  }

  const primary = cleanProfiles[0] ?? {
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
    utmTerm: '',
    utmContent: '',
  };
  const nextFinalUrl = buildFinalUrlWithUtm(link.originalUrl, primary);

  batch.update(doc(db, 'links', slug), {
    utmCount: cleanProfiles.length,
    utmSource: primary.utmSource,
    utmMedium: primary.utmMedium,
    utmCampaign: primary.utmCampaign,
    utmTerm: primary.utmTerm,
    utmContent: primary.utmContent,
    finalUrl: nextFinalUrl,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return cleanProfiles;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `links/${slug}/utms`);
  }
}

export async function updateShortLink(
  existing: ShortLink,
  input: Omit<LinkFormInput, 'slug'>
): Promise<void> {
  const slug = existing.slug;
  const title = input.title.trim().slice(0, FIELD_LIMITS.titleMax);
  const originalUrl = input.originalUrl.trim().slice(0, FIELD_LIMITS.originalUrlMax);

  const existingUtms = await fetchLinkUtms(slug);
  const hasProfilesParam = input.utmProfiles !== undefined;
  const cleanProfiles = hasProfilesParam
    ? normalizeUtmProfiles(input.utmProfiles)
    : existingUtms.map((u) => ({
        id: u.id,
        label: u.label,
        utmSource: u.utmSource,
        utmMedium: u.utmMedium,
        utmCampaign: u.utmCampaign,
        utmTerm: u.utmTerm,
        utmContent: u.utmContent,
      }));

  const fallbackUtm = {
    utmSource: input.utmSource.trim().slice(0, FIELD_LIMITS.utmSourceMax),
    utmMedium: input.utmMedium.trim().slice(0, FIELD_LIMITS.utmMediumMax),
    utmCampaign: input.utmCampaign.trim().slice(0, FIELD_LIMITS.utmCampaignMax),
    utmTerm: input.utmTerm.trim().slice(0, FIELD_LIMITS.utmTermMax),
    utmContent: input.utmContent.trim().slice(0, FIELD_LIMITS.utmContentMax),
  };

  const primaryUtm = cleanProfiles[0] ?? fallbackUtm;
  const finalUrl = buildFinalUrlWithUtm(originalUrl, primaryUtm);

  const passwordHint = input.isPasswordProtected
    ? input.passwordHint.trim().slice(0, FIELD_LIMITS.passwordHintMax)
    : '';

  const hasNewPassword = Boolean(input.password);
  let nextUnlockDocId = existing.unlockDocId;

  const batch = writeBatch(db);
  const linkRef = doc(db, 'links', slug);
  const publicRef = doc(db, 'publicLinks', slug);

  if (input.isPasswordProtected) {
    if (hasNewPassword) {
      nextUnlockDocId = await deriveUnlockDocId(slug, input.password);
      if (existing.unlockDocId && existing.unlockDocId !== nextUnlockDocId) {
        batch.delete(doc(db, 'passwordUnlocks', existing.unlockDocId));
      }
      batch.set(doc(db, 'passwordUnlocks', nextUnlockDocId), {
        slug,
        ownerId: existing.ownerId,
        targetUrl: finalUrl,
        createdAt: serverTimestamp(),
      });
    }
  } else {
    nextUnlockDocId = '';
    if (existing.unlockDocId) {
      batch.delete(doc(db, 'passwordUnlocks', existing.unlockDocId));
    }
  }

  // Sync UTM subcollection docs when edited OR when originalUrl/lock state changes
  const existingMap = new Map(existingUtms.map((u) => [u.id, u]));
  const nextIds = new Set(cleanProfiles.map((p) => sanitizeUtmId(p.id)));
  const urlOrLockChanged =
    originalUrl !== existing.originalUrl ||
    input.isPasswordProtected !== existing.isPasswordProtected;

  if (hasProfilesParam) {
    for (const prev of existingUtms) {
      if (!nextIds.has(prev.id)) {
        batch.delete(doc(db, 'links', slug, 'utms', prev.id));
        batch.delete(doc(db, 'publicLinks', slug, 'utms', prev.id));
      }
    }
  }

  if (hasProfilesParam || urlOrLockChanged) {
    for (const profile of cleanProfiles) {
      const profileFinalUrl = buildFinalUrlWithUtm(originalUrl, profile);
      const prev = existingMap.get(profile.id);
      const privateRef = doc(db, 'links', slug, 'utms', profile.id);
      const publicUtmRef = doc(db, 'publicLinks', slug, 'utms', profile.id);
      const publicTarget = input.isPasswordProtected ? '' : profileFinalUrl;

      if (prev) {
        batch.update(privateRef, {
          label: profile.label,
          utmSource: profile.utmSource,
          utmMedium: profile.utmMedium,
          utmCampaign: profile.utmCampaign,
          utmTerm: profile.utmTerm,
          utmContent: profile.utmContent,
          finalUrl: profileFinalUrl,
          updatedAt: serverTimestamp(),
        });
        batch.set(publicUtmRef, {
          id: profile.id,
          slug,
          targetUrl: publicTarget,
          utmSource: profile.utmSource,
          utmMedium: profile.utmMedium,
          utmCampaign: profile.utmCampaign,
          utmTerm: profile.utmTerm,
          utmContent: profile.utmContent,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(privateRef, {
          id: profile.id,
          slug,
          label: profile.label,
          utmSource: profile.utmSource,
          utmMedium: profile.utmMedium,
          utmCampaign: profile.utmCampaign,
          utmTerm: profile.utmTerm,
          utmContent: profile.utmContent,
          finalUrl: profileFinalUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(publicUtmRef, {
          id: profile.id,
          slug,
          targetUrl: publicTarget,
          utmSource: profile.utmSource,
          utmMedium: profile.utmMedium,
          utmCampaign: profile.utmCampaign,
          utmTerm: profile.utmTerm,
          utmContent: profile.utmContent,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  const expiresAtValue = input.expiresAt ? Timestamp.fromDate(input.expiresAt) : null;

  batch.update(linkRef, {
    title,
    originalUrl,
    finalUrl,
    utmSource: primaryUtm.utmSource,
    utmMedium: primaryUtm.utmMedium,
    utmCampaign: primaryUtm.utmCampaign,
    utmTerm: primaryUtm.utmTerm,
    utmContent: primaryUtm.utmContent,
    utmCount: cleanProfiles.length,
    isPinned: input.isPinned,
    isPasswordProtected: input.isPasswordProtected,
    unlockDocId: nextUnlockDocId,
    passwordHint,
    expiresAt: expiresAtValue,
    updatedAt: serverTimestamp(),
  });

  batch.update(publicRef, {
    title,
    targetUrl: input.isPasswordProtected ? '' : finalUrl,
    isPasswordProtected: input.isPasswordProtected,
    passwordHint,
    expiresAt: expiresAtValue,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `links/${slug}`);
  }
}

export async function togglePinLink(slug: string, isPinned: boolean): Promise<void> {
  const path = `links/${slug}`;
  try {
    await updateDoc(doc(db, 'links', slug), {
      isPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteShortLink(link: ShortLink): Promise<void> {
  const batch = writeBatch(db);
  try {
    const utms = await fetchLinkUtms(link.slug);
    for (const u of utms) {
      batch.delete(doc(db, 'links', link.slug, 'utms', u.id));
      batch.delete(doc(db, 'publicLinks', link.slug, 'utms', u.id));
    }
  } catch {
    // Proceed deleting parent link even if subcollection read fails
  }

  batch.delete(doc(db, 'links', link.slug));
  batch.delete(doc(db, 'publicLinks', link.slug));
  if (link.unlockDocId) {
    batch.delete(doc(db, 'passwordUnlocks', link.unlockDocId));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `links/${link.slug}`);
  }
}

export async function fetchPublicLink(slug: string): Promise<PublicLink | null> {
  if (!SLUG_REGEX.test(slug)) return null;
  const path = `publicLinks/${slug}`;
  try {
    const snap = await getDoc(doc(db, 'publicLinks', slug));
    if (!snap.exists()) return null;
    return snap.data() as PublicLink;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function unlockProtectedLink(slug: string, password: string): Promise<string | null> {
  if (!SLUG_REGEX.test(slug) || !password) return null;
  const unlockDocId = await deriveUnlockDocId(slug, password);
  const path = `passwordUnlocks/${unlockDocId}`;
  try {
    const snap = await getDoc(doc(db, 'passwordUnlocks', unlockDocId));
    if (!snap.exists()) return null;
    const data = snap.data() as { slug: string; targetUrl: string };
    return data.slug === slug ? data.targetUrl : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function recordClickEvent(
  slug: string,
  options?: {
    targetUrl?: string;
    isTest?: boolean;
    overrideDevice?: 'mobile' | 'desktop' | 'tablet';
    overrideReferrer?: string;
  }
): Promise<void> {
  if (!SLUG_REGEX.test(slug)) return;
  const env = parseClientEnvironment(options?.targetUrl);
  const path = `links/${slug}/clicks`;
  try {
    await addDoc(collection(db, 'links', slug, 'clicks'), {
      slug,
      device: options?.overrideDevice ?? env.device,
      browser: env.browser,
      os: env.os,
      referrer: (options?.overrideReferrer ?? env.referrer).slice(0, FIELD_LIMITS.referrerMax),
      utmSource: env.utmSource,
      utmMedium: env.utmMedium,
      utmCampaign: env.utmCampaign,
      dayKey: env.dayKey,
      isTest: Boolean(options?.isTest),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function upsertUserProfile(user: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
  emailVerified?: boolean;
}): Promise<void> {
  if (!user.uid || !user.emailVerified) return;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || '').trim().slice(0, FIELD_LIMITS.displayNameMax);
  const rawPhoto = (user.photoURL || '').trim().slice(0, FIELD_LIMITS.photoURLMax);
  const photoURL = /^https?:\/\/\S+$/.test(rawPhoto) ? rawPhoto : '';
  const email = (user.email || '').trim().slice(0, FIELD_LIMITS.emailMax);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const batch = writeBatch(db);
      batch.set(ref, {
        uid: user.uid,
        email,
        displayName,
        photoURL,
        role: 'user',
        isBlocked: false,
        createdAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(ref, {
        displayName,
        photoURL,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking profile sync — never break sign-in or dashboard load
  }
}

export async function fetchAllUsersAdmin(maxRows = 100): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllLinksAdmin(maxRows = 100): Promise<ShortLink[]> {
  const path = 'links';
  try {
    const q = query(collection(db, path), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as ShortLink), slug: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function setUserBlockedAdmin(uid: string, isBlocked: boolean): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isBlocked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function expireLinkAdmin(slug: string): Promise<Timestamp> {
  const expiredTs = Timestamp.fromMillis(Date.now() - 1000);
  const batch = writeBatch(db);
  batch.update(doc(db, 'links', slug), {
    expiresAt: expiredTs,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicLinks', slug), {
    expiresAt: expiredTs,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    return expiredTs;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `links/${slug}`);
  }
}
