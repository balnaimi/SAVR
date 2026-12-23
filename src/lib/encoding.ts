import type { Bytes } from './types'

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export function utf8Encode(value: string): Bytes {
  return textEncoder.encode(value)
}

export function utf8Decode(value: Uint8Array): string {
  return textDecoder.decode(value)
}

export function concatBytes(parts: readonly Bytes[]): Bytes {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const output = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

export function toHex(bytes: Bytes): string {
  let output = ''
  for (const byte of bytes) output += byte.toString(16).padStart(2, '0')
  return output
}

export function fromHex(value: string): Bytes {
  if (value.length % 2 !== 0 || /[^0-9a-f]/i.test(value)) {
    throw new TypeError('Invalid hexadecimal value.')
  }
  const output = new Uint8Array(value.length / 2)
  for (let index = 0; index < output.length; index += 1) {
    output[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }
  return output
}

export function toBase64(bytes: Bytes): string {
  let binary = ''
  const block = 0x8000
  for (let offset = 0; offset < bytes.length; offset += block) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + block))
  }
  return btoa(binary)
}

export function fromBase64(value: string): Bytes {
  const binary = atob(value)
  const output = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    output[index] = binary.charCodeAt(index)
  }
  return output
}

export function writeUint32(value: number, target: Bytes, offset: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
    throw new RangeError('Value does not fit in an unsigned 32-bit integer.')
  }
  target[offset] = (value >>> 24) & 0xff
  target[offset + 1] = (value >>> 16) & 0xff
  target[offset + 2] = (value >>> 8) & 0xff
  target[offset + 3] = value & 0xff
}

export function readUint32(source: Bytes, offset: number): number {
  if (offset < 0 || offset + 4 > source.length) {
    throw new RangeError('Cannot read an unsigned 32-bit integer past the end of the buffer.')
  }
  return (
    (source[offset]! * 0x1000000 +
      (source[offset + 1]! << 16) +
      (source[offset + 2]! << 8) +
      source[offset + 3]!) >>>
    0
  )
}

export function isProbablyBase64(value: string): boolean {
  return /^[A-Za-z0-9+/]*={0,2}$/.test(value) && value.length % 4 === 0
}

export function isHexId(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value)
}
