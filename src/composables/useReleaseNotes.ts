import DOMPurify from 'dompurify'
import { shallowRef, watch } from 'vue'
import bundledReleases from '../data/release-notes.json'

const repository = 'LLsetnow/BD2ModPreview'
const versionCollator = new Intl.Collator('en', { numeric: true })

interface ReleaseNotes {
  version: string
  url: string
  html: string
}

interface ReleaseDocument {
  tag_name: string
  body_html: string
}

function releaseVersion(tag: string) {
  return /^v?(\d+\.\d+\.\d+(?:-[\da-z.-]+)?)(?:\+[\da-z.-]+)?$/i.exec(tag)?.[1]
}

function compareVersions(first: string, second: string) {
  const [firstCore, firstPrerelease] = first.split(/-(.*)/s)
  const [secondCore, secondPrerelease] = second.split(/-(.*)/s)
  return versionCollator.compare(firstCore, secondCore)
    || Number(!firstPrerelease) - Number(!secondPrerelease)
    || versionCollator.compare(firstPrerelease ?? '', secondPrerelease ?? '')
}

function resolveHttps(value: string, base: string) {
  try {
    const url = new URL(value, base)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function sanitizeNotes(html: string, releaseUrl: string) {
  if (!DOMPurify.isSupported) return null

  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['a', 'blockquote', 'br', 'code', 'del', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'hr', 'img', 'li', 'ol', 'p', 'pre', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul'],
    ALLOWED_ATTR: ['alt', 'href', 'src', 'start', 'title'],
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  })
  if (!fragment) return null

  for (const element of fragment.querySelectorAll('a[href], img[src]')) {
    const attribute = element.tagName === 'A' ? 'href' : 'src'
    const url = resolveHttps(element.getAttribute(attribute) ?? '', releaseUrl)
    if (url) element.setAttribute(attribute, url)
    else element.removeAttribute(attribute)
  }

  const container = document.createElement('div')
  container.append(fragment)
  const hasContent = container.textContent?.trim() || container.querySelector('img[src]')
  return hasContent ? container.innerHTML : null
}

function toNotes(documents: readonly ReleaseDocument[], installedVersion?: string) {
  const byVersion = new Map<string, ReleaseDocument>()
  for (const release of documents) {
    const version = releaseVersion(release.tag_name)
    if (version && (!installedVersion || compareVersions(version, installedVersion) <= 0)) {
      byVersion.set(version, release)
    }
  }

  const notes: ReleaseNotes[] = []
  for (const [version, release] of byVersion) {
    if (!release.body_html.trim()) continue
    const url = `https://github.com/${repository}/releases/tag/${encodeURIComponent(release.tag_name)}`
    const html = sanitizeNotes(release.body_html, url)
    if (html) notes.push({ version, url, html })
  }
  return notes.sort((first, second) => compareVersions(second.version, first.version))
}

async function fetchHistory(signal: AbortSignal): Promise<ReleaseDocument[]> {
  const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=100`, {
    headers: { Accept: 'application/vnd.github.html+json' },
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (!response.ok) return []
  const releases: unknown = await response.json()
  if (!Array.isArray(releases)) return []
  return releases.filter((release): release is ReleaseDocument =>
    release?.draft === false && typeof release.tag_name === 'string' && typeof release.body_html === 'string')
}

export function useReleaseNotes(show: () => boolean, getVersion: () => Promise<string>) {
  const notes = shallowRef<ReleaseNotes[]>([])
  watch(show, async (visible, _, onCleanup) => {
    if (!visible) return
    const request = new AbortController()
    onCleanup(() => request.abort())

    const installedVersion = releaseVersion(await getVersion().catch(() => ''))
    if (request.signal.aborted) return
    if (!notes.value.length) notes.value = toNotes(bundledReleases, installedVersion)

    try {
      const history = await fetchHistory(request.signal)
      if (!request.signal.aborted && history.length) {
        notes.value = toNotes([...bundledReleases, ...history], installedVersion)
      }
    } catch {
      // Keep the bundled history or the last successful response when offline.
    }
  }, { immediate: true })
  return notes
}

export function openReleaseLink(event: MouseEvent, openUrl: (url: string) => Promise<void>) {
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null
  if (!(link instanceof HTMLAnchorElement)) return
  event.preventDefault()
  if (link.protocol === 'https:') void openUrl(link.href).catch(() => {})
}
