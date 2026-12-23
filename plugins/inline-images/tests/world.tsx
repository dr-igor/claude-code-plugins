import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import { decodeBase64, encodeBase64 } from '../hooks/base64'

export type World = {
  files?: Readonly<Record<string, string>>
  pages?: Readonly<Record<string, { status: number; text?: string; location?: string }>>
}

export type Traffic = { reads: string[]; requests: string[]; logs: string[] }

const CELL = { width: 8, height: 16 }

export function buildWorld(on: On, { files = {}, pages = {} }: World): Traffic {
  const traffic: Traffic = { reads: [], requests: [], logs: [] }
  mock.env(on, { HOME: '/home/tester' })
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{(e.props.isFirstOfReply ? '• ' : '') + e.props.text}</Text>
  })
  on('state.get', { plugin: 'engine', key: 'cellPixels' }, () => ({
    value: { value: CELL, version: 1 },
  }))
  on('wasm.compile', (_, e) => ({ value: { base64: e.base64 } }))
  on('fs.stat', (_, e) => {
    const file = fileAt(e.path)
    return file === undefined
      ? { deny: `no such file: ${e.path}` }
      : { value: { kind: 'file', size: decodeBase64(file).length, mtimeMs: 1, isLink: false } }
  })
  on('fs.read', (_, e) => {
    const file = fileAt(e.path)
    if (file === undefined) return { deny: `no such file: ${e.path}` }
    traffic.reads.push(e.path)
    const { offset = 0, length = Infinity } = e
    return { value: { base64: encodeBase64(decodeBase64(file).slice(offset, offset + length)) } }
  })
  on('http.fetch', (_, e) => {
    traffic.requests.push(e.url)
    const { status, text = '', location } = pages[e.url] ?? { status: 404 }
    const headers: Record<string, string> = location === undefined ? {} : { location }
    return { value: { status, ok: status === 200, headers, text } }
  })
  on('ui.log', (_, e) => {
    traffic.logs.push(e.text)
    return { value: undefined }
  })
  return traffic

  function fileAt(path: string): string | undefined {
    const name = Object.keys(files).find(file => path === file || path.endsWith(`/${file}`))
    return name === undefined ? undefined : files[name]
  }
}

export async function draw(
  $: Engine,
  text: string,
  {
    surface = 'terminal',
    columns = 104,
    rows = 50,
  }: { surface?: RenderSurface; columns?: number; rows?: number } = {},
): Promise<{ sequence: readonly string[]; images: readonly Readonly<Record<string, unknown>>[] }> {
  const ui = await $.ui.mount({
    plugin: 'inline-images',
    surface,
    component: 'AssistantMessage',
    viewport: { columns, rows },
    props: { text, isFirstOfReply: true },
  })
  const [images, texts, root] = await Promise.all([
    ui.findAll({ type: 'Image' }),
    ui.findAll({ type: 'Text' }),
    ui.find({ type: 'Box' }),
  ])
  await ui.unmount()
  const words = texts.map(found => found.text)
  const pictures = images.map(found => found.props)
  const remainingWords = words.values()
  const remainingAlts = pictures.map(picture => `IMAGE ${String(picture.alt)}`).values()
  return {
    images: pictures,
    sequence:
      root === undefined
        ? words
        : root.children.map(child => (holdsImage(child) ? remainingAlts : remainingWords).next().value ?? ''),
  }
}

function holdsImage(child: unknown): boolean {
  return JSON.stringify(child).includes('"type":"Image"')
}

export function bitmap(width: number, height: number): string {
  const stride = Math.ceil((width * 3) / 4) * 4
  const bytes = new Uint8Array(54 + stride * height)
  const view = new DataView(bytes.buffer)
  bytes.set([0x42, 0x4d])
  view.setUint32(2, bytes.length, true)
  view.setUint32(10, 54, true)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 24, true)
  return encodeBase64(bytes)
}
