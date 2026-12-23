import type { FsBytes, FsStat, HookStream, HttpInit, HttpResponse, HttpStreamChunk } from 'claude-code'

export type ByteRange = { offset: number; length: number }

export type Host = {
  home: () => Promise<string | undefined>
  stat: (path: string) => Promise<FsStat>
  readBytes: (path: string, range: ByteRange) => Promise<FsBytes>
  download: (url: string, init: HttpInit) => HookStream<HttpStreamChunk, HttpResponse>
  compileDecoder: () => Promise<WebAssembly.Module>
  debug: (text: string) => void
}
