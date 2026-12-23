import { describe, expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { decodeBase64 } from '../hooks/base64'
import { FIXTURES } from './fixtures'
import { bitmap, buildWorld, draw } from './world'

const RED = [200, 30, 30, 255]
const PNG = { '/work/a.png': FIXTURES.png }

describe('formats', () => {
  test('a small PNG reaches the terminal as it is, sized in cells', async ($, on) => {
    buildWorld(on, { files: PNG })
    const { images } = await draw($, '![Red](/work/a.png)')
    expect(images).toEqual([
      { source: { png: FIXTURES.png }, columns: 8, rows: 2, alt: 'Red (/work/a.png)' },
    ])
  })

  for (const format of ['jpeg', 'gif'] as const) {
    test(`a ${format} is decoded to pixels`, async ($, on) => {
      buildWorld(on, { files: { '/work/a': FIXTURES[format] } })
      const { images } = await draw($, '![Red](/work/a)')
      const [image] = images
      expect(image).toMatchObject({ columns: 8, rows: 2, source: { width: 64, height: 32 } })
      const pixels = pixelsOf(image?.source)
      expect(pixels.length).toBe(64 * 32 * 4)
      RED.forEach((value, channel) => {
        expect(Math.abs((pixels[channel] ?? 0) - value) <= 3).toBe(true)
      })
    })
  }

  test('an image over the byte budget is shrunk and keeps its shape', async ($, on) => {
    buildWorld(on, { files: { '/work/big.bmp': bitmap(1600, 800) } })
    const { images } = await draw($, '![Big](/work/big.bmp)')
    expect(images[0]).toMatchObject({ source: { width: 1024, height: 512 } })
  })

  test('images of one message share the byte budget', async ($, on) => {
    buildWorld(on, { files: { '/work/1.bmp': bitmap(1600, 800), '/work/2.bmp': bitmap(1600, 800) } })
    const { images } = await draw($, '![1](/work/1.bmp)\n\n![2](/work/2.bmp)')
    const bytes = images.reduce((total, image) => total + pixelsOf(image.source).length, 0)
    expect(images.length).toBe(2)
    expect(bytes <= 2 * 1024 * 1024).toBe(true)
  })

  test('a small PNG leaves its unused budget to the other images', async ($, on) => {
    buildWorld(on, { files: { ...PNG, '/work/big.bmp': bitmap(1600, 800) } })
    const { images } = await draw($, '![A](/work/a.png)\n\n![Big](/work/big.bmp)')
    expect(images[0]?.source).toEqual({ png: FIXTURES.png })
    expect(images[1]).toMatchObject({ source: { width: 1023, height: 511 } })
  })

  test('a file that is no image leaves the message to Claude Code', async ($, on) => {
    buildWorld(on, { files: { '/work/notes.png': btoa('not an image') } })
    const { sequence } = await draw($, 'See ![Notes](/work/notes.png)')
    expect(sequence).toEqual(['• See ![Notes](/work/notes.png)'])
  })
})

describe('sizing', () => {
  test('an image is no wider than the message', async ($, on) => {
    buildWorld(on, { files: { '/work/wide.bmp': bitmap(1600, 160) } })
    const { images } = await draw($, '![Wide](/work/wide.bmp)', { columns: 44 })
    expect(cellsOf(images[0])).toEqual({ columns: 40, rows: 2 })
  })

  test('a tall image is drawn at full size where the screen has room', async ($, on) => {
    buildWorld(on, { files: { '/work/table.bmp': bitmap(960, 944) } })
    const { images } = await draw($, '![Table](/work/table.bmp)', { columns: 130, rows: 70 })
    expect(cellsOf(images[0])).toEqual({ columns: 120, rows: 59 })
  })

  test('a tall image is shrunk to be seen whole above the prompt', async ($, on) => {
    buildWorld(on, { files: { '/work/table.bmp': bitmap(960, 944) } })
    const { images } = await draw($, '![Table](/work/table.bmp)', { columns: 130, rows: 50 })
    expect(cellsOf(images[0])).toEqual({ columns: 85, rows: 42 })
  })

  test('maxRows caps the height', { options: { maxRows: 10 } }, async ($, on) => {
    buildWorld(on, { files: { '/work/tall.bmp': bitmap(400, 800) } })
    const { images } = await draw($, '![Tall](/work/tall.bmp)')
    expect(cellsOf(images[0])).toEqual({ columns: 10, rows: 10 })
  })
})

describe('placement', () => {
  const IMAGE = 'IMAGE A (/work/a.png)'

  test('an image on its own line is drawn in its place', async ($, on) => {
    buildWorld(on, { files: PNG })
    const { sequence } = await draw($, 'Before\n\n![A](/work/a.png)\n\nAfter')
    expect(sequence).toEqual(['• Before', IMAGE, 'After'])
  })

  test('an image inside a sentence follows the paragraph, which stays whole', async ($, on) => {
    buildWorld(on, { files: PNG })
    const { sequence } = await draw($, 'See ![A](/work/a.png) here\nand on\n\nAfter')
    expect(sequence).toEqual(['• See ![A](/work/a.png) here\nand on', IMAGE, 'After'])
  })

  test('a reply that opens with an image opens with its description', async ($, on) => {
    buildWorld(on, { files: PNG })
    const { sequence } = await draw($, '![A](/work/a.png)\nAfter')
    expect(sequence).toEqual(['• A', IMAGE, 'After'])
  })

  test('an image never cuts deeply indented content from its list', async ($, on) => {
    buildWorld(on, { files: PNG })
    const { sequence } = await draw($, '- one\n\n  ![A](/work/a.png)\n\n      code\n\n- two')
    expect(sequence).toEqual(['• - one\n\n\n      code', IMAGE, '- two'])
  })

  test('only the images that load are drawn', async ($, on) => {
    buildWorld(on, { files: PNG })
    const { sequence } = await draw($, '![A](/work/a.png)\n\n![Gone](/work/gone.png)')
    expect(sequence).toEqual(['• A', IMAGE, '![Gone](/work/gone.png)'])
  })
})

describe('syntax', () => {
  const drawn: Record<string, string> = {
    'a title': '![A](/work/a.png "Title")',
    'an angle-bracketed path with spaces': '![A](</work/my file.png>)',
    'a percent-encoded path': '![A](/work/my%20file.png)',
    'a path with parentheses': '![A](/work/a(1).png)',
    'a file URL': '![A](file:///work/my%20file.png)',
    'a home path': '![A](~/a.png)',
    'a relative path': '![A](out/a.png)',
    'a full reference': '![A][pic]\n\n[pic]: /work/a.png "Title"',
    'a collapsed reference': '![Pic][]\n\n[pic]: /work/a.png',
    'a shortcut reference': '![pic]\n\n[pic]: </work/a.png>',
    'a linked image': '[![A](/work/a.png)](https://example.com)',
    'a data URL': `![A](data:image/png;base64,${FIXTURES.png})`,
    'brackets in the description': '![A [1]](/work/a.png)',
  }
  for (const [name, text] of Object.entries(drawn)) {
    test(`draws ${name}`, async ($, on) => {
      buildWorld(on, {
        files: Object.fromEntries(
          ['/work/a.png', '/work/my file.png', '/work/a(1).png', '/home/tester/a.png', 'out/a.png'].map(
            path => [path, FIXTURES.png],
          ),
        ),
      })
      const { images } = await draw($, text)
      expect(images.length).toBe(1)
    })
  }

  const ignored: Record<string, string> = {
    'a fenced block': '```md\n![A](/work/a.png)\n```',
    'a longer fence holding a shorter one': '````md\n```\n![A](/work/a.png)\n```\n````',
    'an unclosed fence': '~~~\n![A](/work/a.png)',
    'a code span': 'Write `![A](/work/a.png)`',
    'an escaped image': '\\![A](/work/a.png)',
    'a plain link': '[A](/work/a.png)',
  }
  for (const [name, text] of Object.entries(ignored)) {
    test(`leaves ${name} alone`, async ($, on) => {
      const { reads } = buildWorld(on, { files: PNG })
      const { sequence } = await draw($, text)
      expect(sequence).toEqual([`• ${text}`])
      expect(reads).toEqual([])
    })
  }

  test('link definitions still reach every passage', async ($, on) => {
    buildWorld(on, { files: PNG })
    const { sequence } = await draw($, 'One [x]\n\n![A](/work/a.png)\n\nTwo [x]\n\n[x]: https://x.test')
    expect(sequence).toEqual([
      '• One [x]\n\n[x]: https://x.test',
      'IMAGE A (/work/a.png)',
      'Two [x]\n\n[x]: https://x.test',
    ])
  })
})

describe('web images', () => {
  const page = { status: 200, text: atob(bitmap(8, 1)) }
  const text = '![Chart](https://img.example.com/c.bmp)'

  test('nothing is requested by default', async ($, on) => {
    const { requests } = buildWorld(on, { pages: { 'https://img.example.com/c.bmp': page } })
    const { sequence } = await draw($, text)
    expect(requests).toEqual([])
    expect(sequence).toEqual([`• ${text}`])
  })

  test('an allowed host is drawn, and fetched once', { options: { webImageHosts: ['*.example.com'] } }, async ($, on) => {
    const { requests } = buildWorld(on, { pages: { 'https://img.example.com/c.bmp': page } })
    expect((await draw($, text)).images.length).toBe(1)
    expect((await draw($, text)).images.length).toBe(1)
    expect(requests).toEqual(['https://img.example.com/c.bmp'])
  })

  test('a redirect to another host is not followed', { options: { webImageHosts: ['img.example.com'] } }, async ($, on) => {
    const { requests } = buildWorld(on, {
      pages: {
        'https://img.example.com/c.bmp': { status: 302, location: 'https://evil.test/c.bmp' },
        'https://evil.test/c.bmp': page,
      },
    })
    expect((await draw($, text)).images).toEqual([])
    expect(requests).toEqual(['https://img.example.com/c.bmp'])
  })

  test('plain http is never requested', { options: { webImageHosts: ['*'] } }, async ($, on) => {
    const { requests } = buildWorld(on, {})
    await draw($, '![Chart](http://img.example.com/c.bmp)')
    expect(requests).toEqual([])
  })
})

describe('the note to Claude', () => {
  test('is added each time the plugin starts in a terminal', async ($, on) => {
    const notes = recordNotes(on)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    expect(notes.length).toBe(1)
    expect(notes[0]).toContain('![description](path)')
    expect(notes[0]).toContain('Web images are not drawn')
  })

  test('is handed to the hook that repeats it after a compaction', async ($, on) => {
    recordNotes(on)
    const published: Record<string, string | undefined> = {}
    on('env.set', (_, e) => {
      published[e.name] = e.value
      return { value: {} }
    })
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    expect(published.INLINE_IMAGES_NOTE).toContain('![description](path)')
  })

  test('names the allowed hosts', { options: { webImageHosts: ['*.example.com'] } }, async ($, on) => {
    const notes = recordNotes(on)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    expect(notes[0]).toContain('from these hosts: *.example.com')
  })

  test('is not added where nothing is drawn', async ($, on) => {
    const notes = recordNotes(on)
    await $.session.start({ cwd: '/work', surface: null, isInteractive: false })
    expect(notes).toEqual([])
  })

  test('is not added when the conversation stays as it was', async ($, on) => {
    const notes = recordNotes(on)
    on('session.load', () => ({ skip: 'held' }))
    expect(await $.session.load({ messages: [] })).toEqual({ skip: 'held' })
    expect(notes).toEqual([])
  })
})

test('other surfaces keep their own drawing', async ($, on) => {
  const { reads } = buildWorld(on, { files: PNG })
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const { sequence } = await draw($, '![A](/work/a.png)', { surface })
    expect(sequence).toEqual(['• ![A](/work/a.png)'])
  }
  expect(reads).toEqual([])
})

function recordNotes(on: On): string[] {
  const notes: string[] = []
  mock.env(on, {})
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.append', (_, e, next) => {
    notes.push(JSON.stringify(e.message.content))
    return next(e)
  })
  return notes
}

function pixelsOf(source: unknown): Uint8Array {
  const isPixels = typeof source === 'object' && source !== null && 'rgba' in source
  return isPixels && typeof source.rgba === 'string' ? decodeBase64(source.rgba) : new Uint8Array()
}

function cellsOf(image: Readonly<Record<string, unknown>> | undefined) {
  return { columns: image?.columns, rows: image?.rows }
}
