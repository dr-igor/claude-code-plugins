import { shareBudget } from './budget'
import type { Host } from './host'
import { readPicture } from './picture'
import type { Picture } from './picture'
import { locate } from './sources'
import type { Location } from './sources'

const MAX_TREE_IMAGE_BYTES = 2 * 1024 * 1024
const MAX_KEPT_PICTURES = 24
const MAX_LOGGED_SOURCE = 200

type LoadedPicture = Promise<Picture | undefined>

export type Gallery = {
  load: (host: Host, sources: readonly string[]) => Promise<ReadonlyMap<string, Picture>>
}

export function createGallery(options: { webImageHosts: readonly string[] }): Gallery {
  const kept = new Map<string, LoadedPicture>()
  let decoder: Promise<WebAssembly.Module> | undefined

  return {
    async load(host, sources) {
      const located = await Promise.all(
        sources.map(source => attempt(host, source, () => locate(host, source, options))),
      )
      const found = located.flatMap((location, index) => {
        const source = sources[index]
        return location === undefined || source === undefined ? [] : [{ source, location }]
      })
      const budgets = shareBudget(
        MAX_TREE_IMAGE_BYTES,
        found.map(({ location }) => location.pngBytes ?? Infinity),
      )
      const loaded = await Promise.all(
        found.map(async ({ source, location }, index) => {
          const picture = await attempt(host, source, () =>
            loadOne(host, location, budgets[index] ?? 0),
          )
          return picture === undefined ? [] : [[source, picture] as const]
        }),
      )
      return new Map(loaded.flat())
    },
  }

  async function attempt<T>(
    host: Host,
    source: string,
    work: () => Promise<T | undefined>,
  ): Promise<T | undefined> {
    try {
      return await work()
    } catch (error) {
      host.debug(`${source.slice(0, MAX_LOGGED_SOURCE)} is not drawn: ${String(error)}`)
      return undefined
    }
  }

  async function loadOne(host: Host, location: Location, byteBudget: number): LoadedPicture {
    return keep(`${byteBudget} ${location.identity}`, async () => {
      const [bytes, module] = await Promise.all([location.read(), decoderFrom(host)])
      return bytes === undefined ? undefined : readPicture(module, bytes, byteBudget)
    })
  }

  async function keep(key: string, load: () => LoadedPicture): LoadedPicture {
    const picture = kept.get(key) ?? load()
    kept.delete(key)
    kept.set(key, picture)
    const [oldest] = kept.keys()
    if (kept.size > MAX_KEPT_PICTURES && oldest !== undefined) kept.delete(oldest)
    try {
      return await picture
    } catch (error) {
      kept.delete(key)
      throw error
    }
  }

  async function decoderFrom(host: Host): Promise<WebAssembly.Module> {
    decoder ??= host.compileDecoder()
    try {
      return await decoder
    } catch (error) {
      decoder = undefined
      throw error
    }
  }
}
