export type ImageReference = { alt: string; source: string }

export type Passage = { kind: 'text'; text: string } | { kind: 'image'; image: ImageReference }

type Token = ImageReference & { markup: string }

type Line = { text: string; isFenced: boolean; isDefinition: boolean; images: readonly Token[] }

const DESTINATION = String.raw`<(?<bracketed>[^<>\n]*)>|(?<bare>(?:\\.|[^\s()\\]|\([^\s()]*\))+)`
const TITLE = String.raw`(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?`
const CODE_SPAN = String.raw`(?<!${'`'})(?<ticks>${'`'}+)(?!${'`'}).*?(?<!${'`'})\k<ticks>(?!${'`'})`
const IMAGE = String.raw`(?<!\\)!\[(?<alt>(?:\\.|[^\[\]\\]|\[[^\[\]]*\])*)\](?:\(\s*(?:${DESTINATION})${TITLE}\s*\)|\[(?<label>[^\[\]]*)\])?`
const CODE_SPAN_OR_IMAGE = new RegExp(`${CODE_SPAN}|${IMAGE}`, 'g')
const DEFINITION = new RegExp(String.raw`^ {0,3}\[(?<label>[^\[\]]+)\]:\s*(?:${DESTINATION})${TITLE}\s*$`)
const FENCE = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)?(?<marker>`{3,}(?=[^`]*$)|~{3,})(?<info>.*)$/
const EMPTY_LINKS = /^\s*(?:\[\s*\](?:\([^)]*\)|\[[^\]]*\])\s*)*$/
const CODE_INDENT = 4

export function findImages(markdown: string): readonly ImageReference[] {
  return markdown.includes('![') ? readLines(markdown).flatMap(line => line.images) : []
}

export function layOut(
  markdown: string,
  isDrawable: (source: string) => boolean,
): readonly Passage[] {
  const lines = readLines(markdown)
  const definitions = lines.filter(line => line.isDefinition).map(line => line.text)
  const passages: Passage[] = []
  let prose: string[] = []
  let waiting: ImageReference[] = []

  lines.forEach((line, index) => {
    const drawn = line.images.filter(image => isDrawable(image.source))
    const isStandalone = drawn.length > 0 && holdsNothingBut(line, drawn)
    if (!isStandalone && !line.isDefinition) prose.push(line.text)
    waiting.push(...drawn)
    const isParagraphEnd = !line.isFenced && line.text.trim() === ''
    if (waiting.length > 0 && (isStandalone || isParagraphEnd) && canSplitAfter(lines, index)) flush()
  })
  flush()
  return passages

  function flush() {
    const text = prose.join('\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd()
    if (text !== '') passages.push({ kind: 'text', text: [text, ...definitionBlock()].join('\n\n') })
    passages.push(...waiting.map(({ alt, source }) => ({ kind: 'image' as const, image: { alt, source } })))
    prose = []
    waiting = []
  }

  function definitionBlock(): readonly string[] {
    return definitions.length === 0 ? [] : [definitions.join('\n')]
  }
}

function holdsNothingBut(line: Line, drawn: readonly Token[]): boolean {
  return EMPTY_LINKS.test(drawn.reduce((rest, { markup }) => rest.replace(markup, () => ''), line.text))
}

function canSplitAfter(lines: readonly Line[], index: number): boolean {
  const following = lines.slice(index + 1).find(line => line.text.trim() !== '')
  return following === undefined || indentOf(following.text) < CODE_INDENT
}

function indentOf(text: string): number {
  const indent = /^\s*/.exec(text)?.[0] ?? ''
  return indent.replaceAll('\t', ' '.repeat(CODE_INDENT)).length
}

function readLines(markdown: string): readonly Line[] {
  const lines = markFences(markdown.split(/\r?\n/))
  const targets = new Map(
    lines.flatMap(line => {
      const groups = line.isFenced ? undefined : DEFINITION.exec(line.text)?.groups
      return groups?.label === undefined
        ? []
        : [[normalizeLabel(groups.label), destinationOf(groups)] as const]
    }),
  )
  return lines.map(({ text, isFenced }) => ({
    text,
    isFenced,
    isDefinition: !isFenced && DEFINITION.test(text),
    images: isFenced ? [] : readImages(text, targets),
  }))
}

function markFences(texts: readonly string[]): readonly Pick<Line, 'text' | 'isFenced'>[] {
  let openMarker: string | undefined
  return texts.map(text => {
    const { marker, info = '' } = FENCE.exec(text)?.groups ?? {}
    if (openMarker === undefined) {
      openMarker = marker
      return { text, isFenced: marker !== undefined }
    }
    if (marker?.startsWith(openMarker) && info.trim() === '') openMarker = undefined
    return { text, isFenced: true }
  })
}

function readImages(text: string, targets: ReadonlyMap<string, string>): readonly Token[] {
  return [...text.matchAll(CODE_SPAN_OR_IMAGE)].flatMap(({ 0: markup, groups }) => {
    if (groups?.alt === undefined) return []
    const source =
      destinationOf(groups) || targets.get(normalizeLabel(groups.label || groups.alt))
    return source ? [{ alt: unescape(groups.alt), source, markup }] : []
  })
}

function destinationOf(groups: Record<string, string | undefined>): string {
  return unescape(groups.bracketed ?? groups.bare ?? '')
}

function unescape(text: string): string {
  return text.replace(/\\([!-/:-@[-`{-~])/g, '$1')
}

function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase()
}
