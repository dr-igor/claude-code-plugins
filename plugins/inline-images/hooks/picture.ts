import type { ImageSource } from 'claude-code'

import { encodeBase64 } from './base64'

export type PixelSize = { width: number; height: number }

export type Picture = { size: PixelSize; source: ImageSource }

const RGBA_BYTES = 4
const MAX_RGBA_SIDE = 2048
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export function readPicture(
  module: WebAssembly.Module,
  file: Uint8Array,
  byteBudget: number,
): Picture | undefined {
  const decoder = openDecoder(module, file)
  const size = decoder?.measure()
  if (decoder === undefined || size === undefined) return undefined
  if (isPng(file) && file.length <= byteBudget) return { size, source: { png: encodeBase64(file) } }

  const fitted = shrinkToBudget(size, byteBudget)
  const pixels = decoder.decodeToSize(fitted)
  return pixels === undefined ? undefined : { size, source: { rgba: encodeBase64(pixels), ...fitted } }
}

function openDecoder(module: WebAssembly.Module, file: Uint8Array) {
  const { exports } = new WebAssembly.Instance(module)
  const address = call('allocate', file.length)
  if (address === 0) return undefined
  memoryAt(address, file.length).set(file)

  return {
    measure(): PixelSize | undefined {
      return call('measure', address, file.length) === 0
        ? undefined
        : { width: call('measuredWidth'), height: call('measuredHeight') }
    },
    decodeToSize({ width, height }: PixelSize): Uint8Array | undefined {
      const pixels = call('decodeToSize', address, file.length, width, height)
      return pixels === 0 ? undefined : memoryAt(pixels, width * height * RGBA_BYTES)
    },
  }

  function call(name: string, ...values: readonly number[]): number {
    const run = exports[name]
    if (typeof run !== 'function') throw new Error(`decoder.wasm exports no function ${name}`)
    return Number(run(...values)) >>> 0
  }

  function memoryAt(offset: number, length: number): Uint8Array {
    const { memory } = exports
    if (!(memory instanceof WebAssembly.Memory)) throw new Error('decoder.wasm exports no memory')
    return new Uint8Array(memory.buffer, offset, length)
  }
}

function isPng(file: Uint8Array): boolean {
  return PNG_SIGNATURE.every((byte, index) => file[index] === byte)
}

function shrinkToBudget({ width, height }: PixelSize, byteBudget: number): PixelSize {
  const scale = Math.min(
    1,
    MAX_RGBA_SIDE / width,
    MAX_RGBA_SIDE / height,
    Math.sqrt(byteBudget / RGBA_BYTES / (width * height)),
  )
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  }
}
