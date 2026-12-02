/**
 * src/lib/webcontainer/packageCache.ts
 *
 * Persistent browser cache (IndexedDB) for WebContainer `node_modules` binary
 * snapshots, so subsequent project builds and reloads restore dependencies in
 * seconds without re-downloading ~144 packages from npm.
 */

const DB_NAME = "thunder-package-cache";
const DB_VERSION = 1;
const STORE_NAME = "snapshots";
const MAX_CACHED_SNAPSHOTS = 5;

export interface DependencyMap {
  deps: Record<string, string>;
  devDeps: Record<string, string>;
}

export interface CachedPackageSnapshot {
  fingerprint: string;
  deps: Record<string, string>;
  devDeps: Record<string, string>;
  snapshot: Uint8Array;
  packageLockJson?: string;
  savedAt: number;
}

export type SnapshotMatch =
  | { kind: "exact"; entry: CachedPackageSnapshot }
  | { kind: "base"; entry: CachedPackageSnapshot };

function toStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

export function parseDependencyMap(packageJsonContent: string): DependencyMap {
  try {
    const parsed = JSON.parse(packageJsonContent) as {
      dependencies?: unknown;
      devDependencies?: unknown;
    };
    return {
      deps: toStringRecord(parsed.dependencies),
      devDeps: toStringRecord(parsed.devDependencies),
    };
  } catch {
    return { deps: {}, devDeps: {} };
  }
}

function countPackages(map: DependencyMap): number {
  return Object.keys(map.deps).length + Object.keys(map.devDeps).length;
}

/**
 * Returns true if every dependency in `base` exists in `target` with the exact
 * same version specifier — meaning `base`'s `node_modules` can seed `target`
 * so `npm install` only fetches the delta.
 */
export function isSubsetDependencies(base: DependencyMap, target: DependencyMap): boolean {
  if (countPackages(base) === 0) return false;
  for (const [name, version] of Object.entries(base.deps)) {
    if (target.deps[name] !== version) return false;
  }
  for (const [name, version] of Object.entries(base.devDeps)) {
    if (target.devDeps[name] !== version) return false;
  }
  return true;
}

export function findBestCachedSnapshot(
  entries: CachedPackageSnapshot[],
  targetFingerprint: string,
  targetDeps: DependencyMap
): SnapshotMatch | null {
  const exact = entries.find(
    (entry) => entry.fingerprint === targetFingerprint && entry.snapshot.byteLength > 0
  );
  if (exact) {
    return { kind: "exact", entry: exact };
  }

  let bestBase: CachedPackageSnapshot | null = null;
  let bestCount = 0;

  for (const entry of entries) {
    if (entry.snapshot.byteLength === 0) continue;
    const baseMap: DependencyMap = { deps: entry.deps, devDeps: entry.devDeps };
    if (!isSubsetDependencies(baseMap, targetDeps)) continue;
    const pkgCount = countPackages(baseMap);
    if (pkgCount > bestCount) {
      bestCount = pkgCount;
      bestBase = entry;
    }
  }

  return bestBase ? { kind: "base", entry: bestBase } : null;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "fingerprint" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readAllEntries(db: IDBDatabase): Promise<CachedPackageSnapshot[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as CachedPackageSnapshot[]) : [];
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function loadCachedPackageSnapshot(
  fingerprint: string,
  packageJsonContent: string
): Promise<SnapshotMatch | null> {
  const db = await openCacheDb();
  if (!db) return null;

  try {
    const entries = await readAllEntries(db);
    const targetDeps = parseDependencyMap(packageJsonContent);
    return findBestCachedSnapshot(entries, fingerprint, targetDeps);
  } finally {
    db.close();
  }
}

export async function saveCachedPackageSnapshot(
  fingerprint: string,
  packageJsonContent: string,
  snapshot: Uint8Array,
  packageLockJson?: string
): Promise<void> {
  if (!fingerprint || snapshot.byteLength === 0) return;
  const db = await openCacheDb();
  if (!db) return;

  try {
    const { deps, devDeps } = parseDependencyMap(packageJsonContent);
    const existing = await readAllEntries(db);
    const entry: CachedPackageSnapshot = {
      fingerprint,
      deps,
      devDeps,
      snapshot,
      ...(packageLockJson ? { packageLockJson } : {}),
      savedAt: Date.now(),
    };

    const others = existing
      .filter((item) => item.fingerprint !== fingerprint)
      .sort((a, b) => a.savedAt - b.savedAt);

    // Keep the smallest-package-count entry (usually the starter base) when evicting,
    // since it accelerates delta installs across all projects.
    const toEvict: string[] = [];
    let remaining = others.length + 1;
    for (const candidate of others) {
      if (remaining <= MAX_CACHED_SNAPSHOTS) break;
      const isStarterCandidate =
        others.every(
          (other) =>
            Object.keys(candidate.deps).length + Object.keys(candidate.devDeps).length <=
            Object.keys(other.deps).length + Object.keys(other.devDeps).length
        );
      if (isStarterCandidate && others.length > 1) continue;
      toEvict.push(candidate.fingerprint);
      remaining -= 1;
    }

    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const key of toEvict) {
        store.delete(key);
      }
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } finally {
    db.close();
  }
}

export async function deleteCachedPackageSnapshot(fingerprint: string): Promise<void> {
  if (!fingerprint) return;
  const db = await openCacheDb();
  if (!db) return;

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(fingerprint);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } finally {
    db.close();
  }
}
