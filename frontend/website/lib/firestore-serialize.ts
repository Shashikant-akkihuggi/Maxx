/**
 * Safely strips `undefined` values recursively from plain objects and arrays
 * before writing to Cloud Firestore, without using `JSON.stringify` so Firestore
 * sentinels (such as `serverTimestamp()`, `Timestamp`, `FieldValue`) as well as
 * `false`, `0`, `""`, `null`, empty arrays, and empty objects are preserved.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    const cleaned = value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item));
    return cleaned as unknown as T;
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      out[key] = stripUndefinedDeep(entry);
    }
    return out as T;
  }

  // Preserves primitives (including false, 0, "", null) and class instances (e.g. FieldValue/Timestamp)
  return value;
}

