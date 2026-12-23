declare global {
  interface Uint8Array<TArrayBuffer extends ArrayBufferLike> {
    toBase64(): string
  }
  interface Uint8ArrayConstructor {
    fromBase64(base64: string): Uint8Array<ArrayBuffer>
  }
}

export function encodeBase64(bytes: Uint8Array): string {
  return bytes.toBase64()
}

export function decodeBase64(base64: string): Uint8Array {
  return Uint8Array.fromBase64(base64)
}
