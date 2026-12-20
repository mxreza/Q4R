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
  buildFinalUrlWithUtm,
  deriveUnlockDocId,
  parseClientEnvironment,
  type ClickEvent,
  type LinkFormInput,
  type PublicLink,
  type ShortLink,
} from './link-utils';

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

export async function createShortLink(ownerId: string, input: LinkFormInput): Promise<void> {
  if (!ownerId) {
    throw new Error('Authentication required');
  }
  const slug = input.slug.trim();
  const title = input.title.trim().slice(0, FIELD_LIMITS.titleMax);
  const originalUrl = input.originalUrl.trim().slice(0, FIELD_LIMITS.originalUrlMax);
  const utmSource = input.utmSource.trim().slice(0, FIELD_LIMITS.utmSourceMax);
  const utmMedium = input.utmMedium.trim().slice(0, FIELD_LIMITS.utmMediumMax);
  const utmCampaign = input.utmCampaign.trim().slice(0, FIELD_LIMITS.utmCampaignMax);
  const utmTerm = input.utmTerm.trim().slice(0, FIELD_LIMITS.utmTermMax);
  const utmContent = input.utmContent.trim().slice(0, FIELD_LIMITS.utmContentMax);
  const finalUrl = buildFinalUrlWithUtm(originalUrl, {
    utmSource,
    utmMedium,
    utmCampaign,
    utmTerm,
    utmContent,
  });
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
    utmSource,
    utmMedium,
    utmCampaign,
    utmTerm,
    utmContent,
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

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `links/${slug}`);
  }
}

export async function updateShortLink(
  existing: ShortLink,
  input: Omit<LinkFormInput, 'slug'>
): Promise<void> {
  const slug = existing.slug;
  const title = input.title.trim().slice(0, FIELD_LIMITS.titleMax);
  const originalUrl = input.originalUrl.trim().slice(0, FIELD_LIMITS.originalUrlMax);
  const utmSource = input.utmSource.trim().slice(0, FIELD_LIMITS.utmSourceMax);
  const utmMedium = input.utmMedium.trim().slice(0, FIELD_LIMITS.utmMediumMax);
  const utmCampaign = input.utmCampaign.trim().slice(0, FIELD_LIMITS.utmCampaignMax);
  const utmTerm = input.utmTerm.trim().slice(0, FIELD_LIMITS.utmTermMax);
  const utmContent = input.utmContent.trim().slice(0, FIELD_LIMITS.utmContentMax);
  const finalUrl = buildFinalUrlWithUtm(originalUrl, {
    utmSource,
    utmMedium,
    utmCampaign,
    utmTerm,
    utmContent,
  });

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

  const expiresAtValue = input.expiresAt ? Timestamp.fromDate(input.expiresAt) : null;

  batch.update(linkRef, {
    title,
    originalUrl,
    finalUrl,
    utmSource,
    utmMedium,
    utmCampaign,
    utmTerm,
    utmContent,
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
