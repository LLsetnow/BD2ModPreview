// Catalog versions are numeric, independent of the game/application version.
// Number comparison avoids treating 0.0.100 as older than 0.0.99.
export interface CharacterCatalog<T> {
  version: string
  characters: T[]
  dating: Record<string, string>
}

function versionParts(version: string): number[] | null {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return null
  const parts = version.split('.').map(Number)
  return parts.every(Number.isSafeInteger) ? parts : null
}

export function isCharacterCatalog<T>(value: unknown): value is CharacterCatalog<T> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const data = value as Partial<CharacterCatalog<T>>
  return typeof data.version === 'string' && versionParts(data.version) !== null &&
    Array.isArray(data.characters) && !!data.dating && typeof data.dating === 'object' &&
    !Array.isArray(data.dating)
}

export function compareCatalogVersions(a: string, b: string): number {
  const ap = versionParts(a), bp = versionParts(b)
  if (!ap || !bp) throw new Error('Invalid character catalog version')
  for (let i = 0; i < 3; i++) if (ap[i] !== bp[i]) return ap[i] > bp[i] ? 1 : -1
  return 0
}

// Resolve both sources independently, showing the bundled fallback as soon as
// available. An older shared/CDN catalog may never overwrite a newer bundle.
// On equal versions the earlier source (verified shared/remote) wins.
export async function loadLatestCharacterCatalog<T>(
  sources: readonly string[],
  read: (url: string) => Promise<unknown>,
  publish: (catalog: CharacterCatalog<T>) => void,
  onError: (url: string, error: unknown) => void,
): Promise<void> {
  let best: { catalog: CharacterCatalog<T>, priority: number } | undefined
  await Promise.all(sources.map(async (url, priority) => {
    try {
      const value = await read(url)
      if (!isCharacterCatalog<T>(value)) throw new Error('Invalid characters.json catalog')
      const cmp = best ? compareCatalogVersions(value.version, best.catalog.version) : 1
      if (!best || cmp > 0 || (cmp === 0 && priority < best.priority)) {
        best = { catalog: value, priority }
        publish(value)
      }
    } catch (error) {
      onError(url, error)
    }
  }))
}
