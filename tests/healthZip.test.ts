import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { xmlFromHealthZip } from '../src/health/unzipExport'

function crc32(data: Uint8Array) {
  let c = 0xffffffff
  for (const b of data) {
    c ^= b
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  }
  return (c ^ 0xffffffff) >>> 0
}

function zipOf(name: string, text: string, deflate: boolean) {
  const raw = Buffer.from(text)
  const packed = deflate ? deflateRawSync(raw) : raw
  const method = deflate ? 8 : 0
  const nameBuf = Buffer.from(name)
  const crc = crc32(raw)

  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(method, 8)
  local.writeUInt32LE(crc, 14)
  local.writeUInt32LE(packed.length, 18)
  local.writeUInt32LE(raw.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)

  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(20, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt16LE(method, 10)
  central.writeUInt32LE(crc, 16)
  central.writeUInt32LE(packed.length, 20)
  central.writeUInt32LE(raw.length, 24)
  central.writeUInt16LE(nameBuf.length, 28)
  const centralOffset = local.length + nameBuf.length + packed.length

  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(1, 8)
  eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(central.length + nameBuf.length, 12)
  eocd.writeUInt32LE(centralOffset, 16)

  return Buffer.concat([local, nameBuf, packed, central, nameBuf, eocd])
}

describe('health zip', () => {
  it('reads a stored export.xml from an Apple Health zip', async () => {
    const xml = await xmlFromHealthZip(zipOf('apple_health_export/export.xml', '<HealthData></HealthData>', false))
    expect(xml).toContain('HealthData')
  })

  it('reads a deflated export.xml', async () => {
    const xml = await xmlFromHealthZip(zipOf('apple_health_export/export.xml', '<HealthData ok="1"></HealthData>', true))
    expect(xml).toContain('ok="1"')
  })

  it('rejects a zip without export.xml', async () => {
    await expect(xmlFromHealthZip(zipOf('readme.txt', 'nope', false))).rejects.toThrow(/export.xml/)
  })
})
