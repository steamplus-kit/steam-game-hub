import { getDB } from '../db/database';
import type { AITranslationCacheRecord } from '../db/types';

/** TTL in milliseconds (7 days) */
export const TTL = 7 * 24 * 60 * 60 * 1000;

/** Maximum number of cached translation items */
export const MAX_ITEMS = 1800;

/**
 * Compute SHA-256 hash of a string using crypto.subtle.
 */
export async function sha256(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Retrieve a cached translation by its ID.
 */
export async function getCachedTranslation(
  id: string,
): Promise<AITranslationCacheRecord | undefined> {
  const db = getDB();
  return db.ai_translation_cache.get(id);
}

/**
 * Save a translation to the cache.
 * The ID is derived from sourceText + targetLang.
 */
export async function setCachedTranslation(
  record: Omit<AITranslationCacheRecord, 'id'>,
): Promise<void> {
  const db = getDB();
  const id = await sha256(record.sourceText + record.targetLang);
  await db.ai_translation_cache.put({ ...record, id });
}

/**
 * Get a cached translation or create one by invoking the translator.
 */
export async function getOrCreateTranslation(
  sourceText: string,
  targetLang: string,
  modelName: string,
  translator: () => Promise<string>,
): Promise<string> {
  const id = await sha256(sourceText + targetLang);
  const cached = await getCachedTranslation(id);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.translatedText;
  }

  const translatedText = await translator();
  const now = Date.now();

  await setCachedTranslation({
    sourceText,
    translatedText,
    targetLang,
    modelName,
    createdAt: now,
    expiresAt: now + TTL,
  });

  return translatedText;
}

/**
 * Remove expired cache entries and trim to MAX_ITEMS.
 * @returns Number of expired entries removed.
 */
export async function sweepExpiredCache(): Promise<number> {
  const db = getDB();
  const now = Date.now();

  // Remove expired entries
  const expired = await db.ai_translation_cache
    .where('expiresAt')
    .belowOrEqual(now)
    .toArray();

  if (expired.length > 0) {
    await db.ai_translation_cache.bulkDelete(expired.map((r) => r.id));
  }

  // Trim to MAX_ITEMS by removing oldest entries
  const count = await db.ai_translation_cache.count();
  if (count > MAX_ITEMS) {
    const all = await db.ai_translation_cache.toArray();
    const toDelete = all
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, count - MAX_ITEMS);

    if (toDelete.length > 0) {
      await db.ai_translation_cache.bulkDelete(toDelete.map((r) => r.id));
    }
  }

  return expired.length;
}
