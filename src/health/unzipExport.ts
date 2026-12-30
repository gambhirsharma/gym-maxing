/** Read `export.xml` from an Apple Health zip without uploading it. */

const SIG_LOCAL = 0x04034b50
const SIG_CENTRAL = 0x02014b50
const SIG_EOCD = 0x06054b50

function u16(view: DataView, offset: number) {
  return view.getUint16(offset, true)
}
function u32(view: DataView, offset: number) {
  return view.getUint32(offset, true)
}

function findEocd(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const min = Math.max(0, bytes.length - 22 - 65535)
  for (let i = bytes.length - 22; i >= min; i--) {
    if (u32(view, i) === SIG_EOCD) return i
  }
  return -1
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot unzip the Health export. Upload export.xml instead.')
  }
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function isExportXml(name: string) {
  const n = name.replace(/\\/g, '/').toLowerCase()
  return n === 'export.xml' || n.endsWith('/export.xml')
}

/** Pull export.xml out of a zip. Prefers the Apple Health export path. */
export async function xmlFromHealthZip(bytes: Uint8Array): Promise<string> {
  const eocd = findEocd(bytes)
  if (eocd < 0) throw new Error('That zip could not be read. Unzip it and upload export.xml.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = u16(view, eocd + 10)
  let offset = u32(view, eocd + 16)
  let found: { name: string; method: number; comp: number; local: number } | null = null

  for (let i = 0; i < count; i++) {
    if (offset + 46 > bytes.length || u32(view, offset) !== SIG_CENTRAL) {
      throw new Error('That zip could not be read. Unzip it and upload export.xml.')
    }
    const method = u16(view, offset + 10)
    const comp = u32(view, offset + 20)
    const nameLen = u16(view, offset + 28)
    const extraLen = u16(view, offset + 30)
    const commentLen = u16(view, offset + 32)
    const local = u32(view, offset + 42)
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLen))
    if (isExportXml(name)) found = { name, method, comp, local }
    offset += 46 + nameLen + extraLen + commentLen
  }

  if (!found) throw new Error('That zip has no export.xml. Unzip the Health export and try again.')
  if (found.local + 30 > bytes.length || u32(view, found.local) !== SIG_LOCAL) {
    throw new Error('That zip could not be read. Unzip it and upload export.xml.')
  }
  const nameLen = u16(view, found.local + 26)
  const extraLen = u16(view, found.local + 28)
  const start = found.local + 30 + nameLen + extraLen
  const packed = bytes.subarray(start, start + found.comp)
  const raw = found.method === 0 ? packed : found.method === 8 ? await inflateRaw(packed) : null
  if (!raw) throw new Error('That zip uses a compression method this app cannot open. Upload export.xml instead.')
  return new TextDecoder().decode(raw)
}

export function looksLikeZip(file: File) {
  const name = file.name.toLowerCase()
  return name.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed'
}

const MAX_HEALTH_FILE = 250_000_000

export async function xmlFromHealthFile(file: File): Promise<string> {
  if (file.size > MAX_HEALTH_FILE) {
    throw new Error('That Health export is too large to open on this device. Unzip it and upload export.xml if you can.')
  }
  if (looksLikeZip(file)) return xmlFromHealthZip(new Uint8Array(await file.arrayBuffer()))
  return file.text()
}
