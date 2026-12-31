import type { SpineSource, SpineUrlPart } from "../types/spine";

export interface BD2ModGroup {
  id: string;
  name: string;
  partIndex: number;
  partCount: number;
  partLabel: string;
}

export interface ManagerModLike {
  name: string;
  path: string;
  enabled: boolean;
  errors: string[];
  modType?: string | null;
  modGroup?: BD2ModGroup | null;
}

export interface FolderAssetsSummary {
  modType?: string | null;
  modId?: string | null;
  skeletonFilename: string;
  atlasFilename?: string;
}

export interface GroupedPreviewEntry {
  title: string;
  paths: string[];
  source: Extract<SpineSource, { type: "folder" }>;
}

export interface DatingSkeletonInfo {
  datingKey: string;
  partNumber: number;
  stem: string;
}

const DATING_SKELETON_RE = /^(illust_dating\d+)_(\d+)$/i;

export function normalizeModPath(value: string): string {
  const replaced = value.trim().replace(/[\\/]+/g, "/");
  if (!replaced) return "";
  if (replaced === "/" || /^[A-Za-z]:\/$/.test(replaced)) {
    return replaced.toLowerCase();
  }
  return replaced.replace(/\/+$/, "").toLowerCase();
}

export function getFolderBasename(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() || path;
}

function getParentDirNormalized(path: string): string {
  const norm = normalizeModPath(path);
  const slash = norm.lastIndexOf("/");
  return slash > 0 ? norm.slice(0, slash) : "";
}

export function dedupeFolderPaths(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of paths) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const norm = normalizeModPath(trimmed);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push(trimmed);
  }
  return result;
}

export function getSourceFolderPaths(
  source: Pick<Extract<SpineSource, { type: "folder" }>, "path" | "paths">,
): string[] {
  const rawList = source.paths?.length ? source.paths : [source.path];
  return dedupeFolderPaths(rawList);
}

export function findModsForSourcePaths<T extends ManagerModLike>(
  paths: readonly string[],
  mods: readonly T[],
): T[] {
  const targetNorms = dedupeFolderPaths(paths).map(normalizeModPath);
  if (targetNorms.length === 0 || mods.length === 0) return [];
  const modByNormPath = new Map<string, T>();
  for (const mod of mods) {
    const norm = normalizeModPath(mod.path);
    if (norm && !modByNormPath.has(norm)) {
      modByNormPath.set(norm, mod);
    }
  }
  const matched: T[] = [];
  for (const norm of targetNorms) {
    const found = modByNormPath.get(norm);
    if (found) matched.push(found);
  }
  return matched;
}

export function parseDatingSkeletonStem(filenameOrPath: string): DatingSkeletonInfo | null {
  const base = filenameOrPath.split(/[\\/]/).pop() ?? filenameOrPath;
  const stem = base.replace(/\.(skel|json)$/i, "");
  const match = stem.match(DATING_SKELETON_RE);
  if (!match) return null;
  const partNumber = Number(match[2]);
  if (!Number.isInteger(partNumber) || partNumber <= 0) return null;
  return {
    datingKey: match[1].toLowerCase(),
    partNumber,
    stem,
  };
}

export function stripStandaloneDatingPartSuffix(folderPath: string): {
  rawTitle: string;
  normalizedTitle: string;
} {
  const basename = getFolderBasename(folderPath).trim();
  const stripped = basename
    .replace(
      /(?:[\s._\-()\[\]【】]+|(?<=[^\x00-\x7F]))(?:part[\s._\-]*(?:[a-d]|[1-9])|第一部分|第二部分|第三部分|前篇|后篇|上篇|下篇|[(\[【]?(?:[a-d]|[1-9]|上|下)[)\]】]?)\s*$/iu,
      "",
    )
    .replace(/[\s._\-()\[\]【】]+$/g, "")
    .trim();
  return {
    rawTitle: stripped || basename,
    normalizedTitle: stripped.toLowerCase(),
  };
}

interface IndexedFolderItem {
  index: number;
  path: string;
  normPath: string;
  mod?: ManagerModLike;
  assets?: FolderAssetsSummary | null;
  datingInfo?: DatingSkeletonInfo | null;
}

function buildFolderSource(paths: string[]): Extract<SpineSource, { type: "folder" }> {
  if (paths.length <= 1) {
    return { type: "folder", path: paths[0] };
  }
  return { type: "folder", path: paths[0], paths };
}

function tryGroupStandaloneCandidates(
  items: IndexedFolderItem[],
  assigned: Set<number>,
): Array<{ orderIndex: number; entry: GroupedPreviewEntry }> {
  const results: Array<{ orderIndex: number; entry: GroupedPreviewEntry }> = [];
  const datingItems = items.filter(item => !assigned.has(item.index) && item.datingInfo);
  if (datingItems.length < 2) return results;

  // Pass 1: pair items sharing the same (datingKey, parentDir, normalizedTitle) when normalizedTitle is non-empty,
  // or same (datingKey, parentDir) when items strip down to empty title (e.g. parent/Part A + parent/Part B).
  const byDisambiguatedKey = new Map<string, IndexedFolderItem[]>();
  for (const item of datingItems) {
    const info = item.datingInfo!;
    const { normalizedTitle } = stripStandaloneDatingPartSuffix(item.path);
    const parentDir = getParentDirNormalized(item.path);
    const key = normalizedTitle
      ? `${info.datingKey}::${parentDir}::${normalizedTitle}`
      : parentDir
        ? `${info.datingKey}::${parentDir}::`
        : "";
    if (!key) continue;
    const list = byDisambiguatedKey.get(key) ?? [];
    list.push(item);
    byDisambiguatedKey.set(key, list);
  }

  for (const bucket of byDisambiguatedKey.values()) {
    if (bucket.length < 2) continue;
    const partNumbers = new Set(bucket.map(item => item.datingInfo!.partNumber));
    if (partNumbers.size !== bucket.length) continue;

    const sorted = [...bucket].sort(
      (a, b) => a.datingInfo!.partNumber - b.datingInfo!.partNumber || a.index - b.index,
    );
    const orderIndex = Math.min(...sorted.map(item => item.index));
    const orderedPaths = sorted.map(item => item.path);
    const title = stripStandaloneDatingPartSuffix(sorted[0].path).rawTitle;
    sorted.forEach(item => assigned.add(item.index));
    results.push({
      orderIndex,
      entry: {
        title,
        paths: orderedPaths,
        source: buildFolderSource(orderedPaths),
      },
    });
  }

  // Pass 2: for any remaining unassigned dating items of the same datingKey, pair only if every
  // remaining item for that datingKey has a distinct partNumber (unambiguous single set in this batch).
  const byDatingKey = new Map<string, IndexedFolderItem[]>();
  for (const item of datingItems) {
    if (assigned.has(item.index)) continue;
    const key = item.datingInfo!.datingKey;
    const list = byDatingKey.get(key) ?? [];
    list.push(item);
    byDatingKey.set(key, list);
  }

  for (const bucket of byDatingKey.values()) {
    if (bucket.length < 2) continue;
    const partNumbers = new Set(bucket.map(item => item.datingInfo!.partNumber));
    if (partNumbers.size !== bucket.length) continue;

    const sorted = [...bucket].sort(
      (a, b) => a.datingInfo!.partNumber - b.datingInfo!.partNumber || a.index - b.index,
    );
    const orderIndex = Math.min(...sorted.map(item => item.index));
    const orderedPaths = sorted.map(item => item.path);
    const title = stripStandaloneDatingPartSuffix(sorted[0].path).rawTitle;
    sorted.forEach(item => assigned.add(item.index));
    results.push({
      orderIndex,
      entry: {
        title,
        paths: orderedPaths,
        source: buildFolderSource(orderedPaths),
      },
    });
  }

  return results;
}

export async function groupFolderPathsForPreview(
  paths: readonly string[],
  managerMods: readonly ManagerModLike[],
  inspectFolder?: (path: string) => Promise<FolderAssetsSummary | null>,
): Promise<GroupedPreviewEntry[]> {
  const uniquePaths = dedupeFolderPaths(paths);
  if (uniquePaths.length === 0) return [];

  const modByNormPath = new Map<string, ManagerModLike>();
  for (const mod of managerMods) {
    const norm = normalizeModPath(mod.path);
    if (norm && !modByNormPath.has(norm)) {
      modByNormPath.set(norm, mod);
    }
  }

  const items: IndexedFolderItem[] = uniquePaths.map((path, index) => {
    const normPath = normalizeModPath(path);
    return {
      index,
      path,
      normPath,
      mod: modByNormPath.get(normPath),
    };
  });

  const assigned = new Set<number>();
  const output: Array<{ orderIndex: number; entry: GroupedPreviewEntry }> = [];

  // 1. Pair using BD2MM modGroup metadata when multiple paths share the same group id.
  const managerGroups = new Map<string, IndexedFolderItem[]>();
  for (const item of items) {
    const groupId = item.mod?.modGroup?.id?.trim();
    if (!groupId) continue;
    const list = managerGroups.get(groupId) ?? [];
    list.push(item);
    managerGroups.set(groupId, list);
  }

  for (const bucket of managerGroups.values()) {
    if (bucket.length < 2) continue;
    const sorted = [...bucket].sort(
      (a, b) =>
        (a.mod!.modGroup!.partIndex ?? Number.MAX_SAFE_INTEGER) -
          (b.mod!.modGroup!.partIndex ?? Number.MAX_SAFE_INTEGER) || a.index - b.index,
    );
    const orderIndex = Math.min(...sorted.map(item => item.index));
    const orderedPaths = sorted.map(item => item.path);
    const title = sorted[0].mod?.modGroup?.name?.trim() || getFolderBasename(orderedPaths[0]);
    sorted.forEach(item => assigned.add(item.index));
    output.push({
      orderIndex,
      entry: {
        title,
        paths: orderedPaths,
        source: buildFolderSource(orderedPaths),
      },
    });
  }

  // 2. Standalone fallback via Spine skeleton inspection when batch still has >= 2 unassigned folders.
  const unassigned = items.filter(item => !assigned.has(item.index));
  if (unassigned.length >= 2 && inspectFolder) {
    await Promise.all(
      unassigned.map(async item => {
        try {
          const assets = await inspectFolder(item.path);
          item.assets = assets;
          item.datingInfo = assets ? parseDatingSkeletonStem(assets.skeletonFilename) : null;
        } catch {
          item.assets = null;
          item.datingInfo = null;
        }
      }),
    );
    output.push(...tryGroupStandaloneCandidates(items, assigned));
  }

  // 3. Emit remaining unassigned single folders in original order.
  for (const item of items) {
    if (assigned.has(item.index)) continue;
    output.push({
      orderIndex: item.index,
      entry: {
        title: getFolderBasename(item.path),
        paths: [item.path],
        source: buildFolderSource([item.path]),
      },
    });
  }

  output.sort((a, b) => a.orderIndex - b.orderIndex);
  return output.map(row => row.entry);
}

export function getDatingSkeletonList(
  datingId: string | number | null | undefined,
  catalogDatingAssets?: Record<string, string[]> | null,
  fallbackDatingAssets?: Record<string, string[]> | null,
): string[] {
  if (datingId === null || datingId === undefined || `${datingId}`.trim() === "") {
    return [];
  }
  const name = `illust_dating${datingId}`;
  const rawList = catalogDatingAssets?.[name] ?? fallbackDatingAssets?.[name] ?? [name];
  if (rawList.length <= 1) {
    return [rawList[0] ?? name];
  }

  const parsedParts = rawList
    .map(stem => stem.toLowerCase() === name.toLowerCase()
      ? { datingKey: name.toLowerCase(), partNumber: 1, stem }
      : parseDatingSkeletonStem(stem))
    .filter((info): info is DatingSkeletonInfo => info !== null && info.datingKey === name.toLowerCase());

  const distinctParts = new Set(parsedParts.map(info => info.partNumber));
  if (parsedParts.length >= 2 && distinctParts.size === parsedParts.length) {
    return [...parsedParts]
      .sort((a, b) => a.partNumber - b.partNumber)
      .map(info => info.stem);
  }

  return [rawList[0] ?? name];
}

export function buildDatingUrlParts(
  skeletons: readonly string[],
  endpoint: string,
  primaryBaseUrl: string,
  fallbackBaseUrl: string,
): SpineUrlPart[] {
  return skeletons.map((skeleton, index) => {
    const parsed = parseDatingSkeletonStem(skeleton);
    const filename = `${skeleton}/${skeleton}`;
    return {
      id: skeleton,
      label: parsed ? `Part ${parsed.partNumber}` : `Part ${index + 1}`,
      skeletonFilename: `${skeleton}.skel`,
      skeletonUrl: `${primaryBaseUrl}/${endpoint}/${filename}.skel`,
      atlasUrl: `${primaryBaseUrl}/${endpoint}/${filename}.atlas`,
      skeletonUrlFallback: `${fallbackBaseUrl}/${endpoint}/${filename}.skel`,
      atlasUrlFallback: `${fallbackBaseUrl}/${endpoint}/${filename}.atlas`,
    };
  });
}

export function areSpineSourcesEqual(a: SpineSource, b: SpineSource): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "folder" && b.type === "folder") {
    const pathsA = getSourceFolderPaths(a).map(normalizeModPath);
    const pathsB = getSourceFolderPaths(b).map(normalizeModPath);
    return pathsA.length === pathsB.length && pathsA.every((value, idx) => value === pathsB[idx]);
  }
  if (a.type === "url" && b.type === "url") {
    if (
      a.skeletonUrl !== b.skeletonUrl ||
      a.atlasUrl !== b.atlasUrl ||
      a.initialAnimation !== b.initialAnimation
    ) {
      return false;
    }
    const partsA = a.parts ?? [];
    const partsB = b.parts ?? [];
    return (
      partsA.length === partsB.length &&
      partsA.every(
        (part, idx) =>
          part.skeletonUrl === partsB[idx].skeletonUrl && part.atlasUrl === partsB[idx].atlasUrl,
      )
    );
  }
  return false;
}
