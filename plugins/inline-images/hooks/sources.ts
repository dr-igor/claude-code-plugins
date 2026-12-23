import { decodeBase64 } from './base64'
import type { ByteRange, Host } from './host'

export type Location = {
  identity: string
  pngBytes?: number
  read: () => Promise<Uint8Array | undefined>
}

const MAX_FILE_BYTES = 32 * 1024 * 1024
const MAX_READ_BYTES = 4 * 1024 * 1024
const MAX_REDIRECTS = 5
const DOWNLOAD_TIMEOUT_MS = 8_000
const PNG_NAME = /\.png$/i
const SCHEME = /^(?<scheme>[a-z][a-z0-9+.-]+):/i
const BASE64_IMAGE = /^data:image\/[a-z0-9.+-]+;base64,(?<base64>[a-z0-9+/=]+)$/i

export async function locate(
  host: Host,
  source: string,
  options: { webImageHosts: readonly string[] },
): Promise<Location | undefined> {
  const scheme = SCHEME.exec(source)?.groups?.scheme?.toLowerCase()
  switch (scheme) {
    case undefined:
      return locateFile(host, [source, decodePath(source)])
    case 'file':
      return locateFile(host, [decodePath(new URL(source).pathname)])
    case 'data':
      return locateData(source)
    case 'https':
      return { identity: source, read: () => download(host, source, options.webImageHosts) }
    default:
      return undefined
  }
}

async function locateFile(host: Host, spellings: readonly string[]): Promise<Location | undefined> {
  const paths = await Promise.all([...new Set(spellings)].map(path => expandHome(host, path)))
  const found = await Promise.all(
    paths.map(async path => {
      const stat = await host.stat(path).catch(() => undefined)
      return stat?.kind === 'file' && stat.size > 0 && stat.size <= MAX_FILE_BYTES
        ? [{ path, stat }]
        : []
    }),
  )
  const [file] = found.flat()
  return file === undefined
    ? undefined
    : {
        identity: `${file.path} ${file.stat.mtimeMs} ${file.stat.size}`,
        pngBytes: PNG_NAME.test(file.path) ? file.stat.size : undefined,
        read: () => readFile(host, file.path, file.stat.size),
      }
}

async function expandHome(host: Host, path: string): Promise<string> {
  return path.startsWith('~/') ? `${(await host.home()) ?? '~'}${path.slice(1)}` : path
}

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

async function readFile(host: Host, path: string, size: number): Promise<Uint8Array> {
  const ranges = Array.from(
    { length: Math.ceil(size / MAX_READ_BYTES) },
    (_, index): ByteRange => ({ offset: index * MAX_READ_BYTES, length: MAX_READ_BYTES }),
  )
  const parts = await Promise.all(ranges.map(range => host.readBytes(path, range)))
  return joinBytes(parts.map(part => decodeBase64(part.base64)))
}

function locateData(source: string): Location | undefined {
  const base64 = BASE64_IMAGE.exec(source)?.groups?.base64
  return base64 === undefined
    ? undefined
    : { identity: source, read: async () => decodeBase64(base64) }
}

async function download(
  host: Host,
  url: string,
  allowedHosts: readonly string[],
  redirectsLeft = MAX_REDIRECTS,
): Promise<Uint8Array | undefined> {
  if (!isAllowed(new URL(url), allowedHosts)) return undefined
  const stream = host.download(url, { redirect: 'manual', timeoutMs: DOWNLOAD_TIMEOUT_MS })
  const parts: Uint8Array[] = []
  for await (const { base64 } of stream) {
    if (base64 !== undefined) parts.push(decodeBase64(base64))
  }
  const { ok, status, headers } = await stream.result
  if (ok) return joinBytes(parts)
  const isRedirect = status >= 300 && status < 400 && headers.location !== undefined
  return isRedirect && redirectsLeft > 0
    ? download(host, new URL(headers.location ?? '', url).href, allowedHosts, redirectsLeft - 1)
    : undefined
}

function isAllowed(url: URL, allowedHosts: readonly string[]): boolean {
  const hostname = url.hostname.toLowerCase()
  return (
    url.protocol === 'https:' &&
    allowedHosts
      .map(allowed => allowed.trim().toLowerCase())
      .some(
        allowed =>
          allowed === '*' ||
          allowed === hostname ||
          (allowed.startsWith('*.') && hostname.endsWith(allowed.slice(1))),
      )
  )
}

function joinBytes(parts: readonly Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  parts.reduce((offset, part) => {
    joined.set(part, offset)
    return offset + part.length
  }, 0)
  return joined
}
