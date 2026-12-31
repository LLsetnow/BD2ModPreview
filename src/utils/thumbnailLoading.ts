const CDN = 'https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/'
const RAW = 'https://raw.githubusercontent.com/LLsetnow/Brown-Dust-2-Asset/refs/heads/master/'

export function thumbnailFallback(source: string): string | undefined {
  return source.startsWith(CDN) ? RAW + source.slice(CDN.length) : undefined
}

export function thumbnailRetryUrl(source: string, attempt: number): string {
  if (!attempt || !/^https?:\/\//.test(source)) return source
  const url = new URL(source)
  url.searchParams.set('bd2_thumb_retry', String(attempt))
  return url.href
}
