import { describe, expect, it } from "vitest";
import {
  findBestCachedSnapshot,
  isSubsetDependencies,
  parseDependencyMap,
  type CachedPackageSnapshot,
} from "./packageCache";

describe("packageCache", () => {
  const starterPkg = JSON.stringify({
    dependencies: {
      react: "19.2.0",
      "react-dom": "19.2.0",
      "lucide-react": "0.473.0",
    },
    devDependencies: {
      vite: "6.0.7",
    },
  });

  const extendedPkg = JSON.stringify({
    dependencies: {
      react: "19.2.0",
      "react-dom": "19.2.0",
      "lucide-react": "0.473.0",
      zod: "3.24.2",
    },
    devDependencies: {
      vite: "6.0.7",
    },
  });

  const starterEntry: CachedPackageSnapshot = {
    fingerprint: "starter-fp",
    ...parseDependencyMap(starterPkg),
    snapshot: new Uint8Array([1, 2, 3]),
    savedAt: 1000,
  };

  it("identifies subset dependency manifests accurately", () => {
    const base = parseDependencyMap(starterPkg);
    const target = parseDependencyMap(extendedPkg);
    expect(isSubsetDependencies(base, target)).toBe(true);
    expect(isSubsetDependencies(target, base)).toBe(false);
  });

  it("prefers an exact fingerprint match over a base subset match", () => {
    const extendedEntry: CachedPackageSnapshot = {
      fingerprint: "extended-fp",
      ...parseDependencyMap(extendedPkg),
      snapshot: new Uint8Array([4, 5, 6]),
      savedAt: 2000,
    };

    const match = findBestCachedSnapshot(
      [starterEntry, extendedEntry],
      "extended-fp",
      parseDependencyMap(extendedPkg)
    );
    expect(match?.kind).toBe("exact");
    expect(match?.entry.fingerprint).toBe("extended-fp");
  });

  it("falls back to the starter base snapshot when extra packages are added", () => {
    const match = findBestCachedSnapshot(
      [starterEntry],
      "extended-fp",
      parseDependencyMap(extendedPkg)
    );
    expect(match?.kind).toBe("base");
    expect(match?.entry.fingerprint).toBe("starter-fp");
  });

  it("returns null when cached snapshot has an incompatible version", () => {
    const mismatchedPkg = JSON.stringify({
      dependencies: { react: "18.3.1", "react-dom": "18.3.1" },
      devDependencies: { vite: "6.0.7" },
    });
    const match = findBestCachedSnapshot(
      [starterEntry],
      "mismatched-fp",
      parseDependencyMap(mismatchedPkg)
    );
    expect(match).toBeNull();
  });
});
