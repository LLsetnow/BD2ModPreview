// Update this revision when deploying a new game asset release. Do not use
// @master for scene/catalog metadata: jsDelivr can serve old branch contents.
export const ONLINE_ASSET_REVISION = '5f8a9e9b5248993c1db4828c48d36b891436e0fd'
const CDN_MASTER = 'https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/'
const RAW_MASTER = 'https://raw.githubusercontent.com/LLsetnow/Brown-Dust-2-Asset/refs/heads/master/'
const RAW_SHORT = 'https://raw.githubusercontent.com/LLsetnow/Brown-Dust-2-Asset/master/'
export const ONLINE_CDN_PREFIX = `https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@${ONLINE_ASSET_REVISION}/`
export const ONLINE_RAW_PREFIX = `https://raw.githubusercontent.com/LLsetnow/Brown-Dust-2-Asset/${ONLINE_ASSET_REVISION}/`

export function onlineAssetUrl(source: string): string {
  const prefix = [CDN_MASTER, RAW_MASTER, RAW_SHORT].find(p => source.startsWith(p))
  if (!prefix) return source
  const relative = source.slice(prefix.length)
  // Keep thumbnail/media cache hits for unchanged assets; pin all scene JSON,
  // catalog metadata and the two revised Nebris pose directories.
  if (!/^(?:characters\.json|modpreview\.json|audio\/dating\/[^/?#]+\.json)(?:[?#]|$)/.test(relative) &&
      !/^spine(?:-4\.2)?\/illust\/illust_dating\/illust_dating1(?:_2)?\//.test(relative)) return source
  return (prefix === CDN_MASTER ? ONLINE_CDN_PREFIX : ONLINE_RAW_PREFIX) + relative
}

export function onlineMetadataCandidates(url: string): string[] {
  if (!url.startsWith(ONLINE_CDN_PREFIX)) return [url]
  return [url, ONLINE_RAW_PREFIX + url.slice(ONLINE_CDN_PREFIX.length)]
}
