import type { PluginOptions, Register } from 'claude-code'

import { fitToCells } from './cells'
import type { CellSize } from './cells'
import { createGallery } from './gallery'
import type { Host } from './host'
import { noteToClaude } from './note-to-claude'
import { findImages, layOut } from './passages'
import type { ImageReference, Passage } from './passages'

const GUTTER_COLUMNS = 2
const PROMPT_AREA_ROWS = 8
const DEFAULT_VIEWPORT = { columns: 80, rows: 32 }
const DEFAULT_CELL: CellSize = { width: 8, height: 16 }

export const register: Register = (on, options) => {
  const hosts = webImageHosts(options)
  const note = noteToClaude(hosts)
  const gallery = createGallery({ webImageHosts: hosts })
  const maxRows = typeof options.maxRows === 'number' ? options.maxRows : undefined

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    if (e.surface === 'terminal') {
      await Promise.all([
        $.session.append(userRow(note)),
        $.env.set('INLINE_IMAGES_NOTE', note),
      ])
    }
    return started
  })

  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    const isFreshOrResumed = e.messages === undefined || e.messages.length === 0
    if (isFreshOrResumed && loaded.id !== undefined) await $.session.append(userRow(note))
    return loaded
  })

  on('ui.render', { component: 'AssistantMessage', surface: 'terminal' }, async ($, e, next) => {
    const images = findImages(e.props.text)
    if (images.length === 0) return next(e)

    const host: Host = {
      home: () => $.env.get('HOME'),
      stat: path => $.fs.stat(path),
      readBytes: (path, range) => $.fs.read(path, { as: 'bytes', ...range }),
      download: (url, init) => $.http.stream(url, init, { as: 'bytes' }),
      compileDecoder: () => $.wasm.compile('./decoder.wasm'),
      debug: text => $.ui.log(text, { to: 'debug' }),
    }
    const pictures = await gallery.load(host, images.map(image => image.source))
    if (pictures.size === 0) return next(e)

    const { value: cell = DEFAULT_CELL } = await $.state.get({ plugin: 'engine', key: 'cellPixels' })
    const viewport = e.viewport ?? DEFAULT_VIEWPORT
    const limits = {
      columns: viewport.columns - 2 * GUTTER_COLUMNS,
      rows: maxRows ?? viewport.rows - PROMPT_AREA_ROWS,
    }
    const { Box, Image } = $.ui.resolve(e)
    const passages = openWithText(layOut(e.props.text, source => pictures.has(source)))

    return (
      <Box flexDirection="column">
        {await Promise.all(passages.map(drawPassage))}
      </Box>
    )

    async function drawPassage(passage: Passage, index: number) {
      if (passage.kind === 'text') {
        const isOpening = index === 0
        const drawn = await next({
          ...e,
          props: {
            ...e.props,
            text: passage.text,
            isFirstOfReply: e.props.isFirstOfReply && isOpening,
          },
        })
        return isOpening ? drawn : <Box paddingLeft={GUTTER_COLUMNS}>{drawn}</Box>
      }
      const picture = pictures.get(passage.image.source)
      if (picture === undefined) return null
      return (
        <Box paddingLeft={GUTTER_COLUMNS} marginTop={1}>
          <Image
            source={picture.source}
            {...fitToCells(picture.size, cell, limits)}
            alt={describe(passage.image)}
          />
        </Box>
      )
    }
  }).catch((_$, e, next) => next(e))
}

function userRow(text: string) {
  return { message: { type: 'user' as const, content: [{ type: 'text' as const, text }] } }
}

function webImageHosts(options: PluginOptions): readonly string[] {
  return Array.isArray(options.webImageHosts) ? options.webImageHosts : []
}

function openWithText(passages: readonly Passage[]): readonly Passage[] {
  const [first] = passages
  return first?.kind === 'image'
    ? [{ kind: 'text', text: first.image.alt.trim() || 'Image' }, ...passages]
    : passages
}

function describe({ alt, source }: ImageReference): string {
  const label = alt.trim() || 'image'
  return source.startsWith('data:') ? label : `${label} (${source})`
}
