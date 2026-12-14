/** CRC-16/MODBUS (poly 0xA001 reflected, init 0xFFFF) — verified against the Micro (docs/Protocol.md §2). */
export function crc16Modbus(data: ArrayLike<number>): number {
  let crc = 0xffff
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i] & 0xff
    for (let b = 0; b < 8; b++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1
    }
  }
  return crc & 0xffff
}
