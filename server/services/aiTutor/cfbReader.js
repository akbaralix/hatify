/**
 * Compound File Binary (OLE2, [MS-CFB]) o'quvchisi — eski PowerPoint (.ppt) va parol bilan
 * himoyalangan Office fayllari shu konteynerda saqlanadi. Faqat o'qish; barcha zanjirlar
 * chegaralar va sikl himoyasi bilan yuriladi (buzilgan fayl serverni osib qo'ymasin).
 */

export class CfbError extends Error {}

const SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;
const MAX_STREAM_BYTES = 128 * 1024 * 1024;

export function isCfb(buffer) {
  return buffer.length >= 512 && buffer.subarray(0, 8).equals(SIGNATURE);
}

export function readCfb(buffer) {
  if (!isCfb(buffer)) throw new CfbError("Fayl OLE (Compound File) formatida emas");

  const sectorShift = buffer.readUInt16LE(0x1e);
  const miniSectorShift = buffer.readUInt16LE(0x20);
  if ((sectorShift !== 9 && sectorShift !== 12) || miniSectorShift !== 6) {
    throw new CfbError("Fayl sarlavhasi buzilgan");
  }
  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  const numFatSectors = buffer.readUInt32LE(0x2c);
  const firstDirSector = buffer.readUInt32LE(0x30);
  const miniStreamCutoff = buffer.readUInt32LE(0x38);
  const firstMiniFatSector = buffer.readUInt32LE(0x3c);
  const numMiniFatSectors = buffer.readUInt32LE(0x40);
  let difatSector = buffer.readUInt32LE(0x44);
  const numDifatSectors = buffer.readUInt32LE(0x48);
  const totalSectors = Math.floor((buffer.length - sectorSize) / sectorSize) + 1;

  if (numFatSectors > totalSectors + 1) throw new CfbError("Fayl jadvali buzilgan");

  const sectorOffset = (n) => (n + 1) * sectorSize;
  const sectorValid = (n) => n < totalSectors && sectorOffset(n) + sectorSize <= buffer.length + sectorSize;

  // DIFAT: FAT sektorlari ro'yxati (sarlavhadagi 109 ta + zanjir)
  const fatSectors = [];
  for (let i = 0; i < 109 && fatSectors.length < numFatSectors; i++) {
    const s = buffer.readUInt32LE(0x4c + i * 4);
    if (s !== FREESECT) fatSectors.push(s);
  }
  const seenDifat = new Set();
  for (let d = 0; d < numDifatSectors && difatSector !== ENDOFCHAIN && difatSector !== FREESECT; d++) {
    if (seenDifat.has(difatSector) || !sectorValid(difatSector)) {
      throw new CfbError("Fayl jadvali buzilgan (DIFAT)");
    }
    seenDifat.add(difatSector);
    const base = sectorOffset(difatSector);
    const perSector = sectorSize / 4 - 1;
    for (let i = 0; i < perSector && fatSectors.length < numFatSectors; i++) {
      const s = buffer.readUInt32LE(base + i * 4);
      if (s !== FREESECT) fatSectors.push(s);
    }
    difatSector = buffer.readUInt32LE(base + perSector * 4);
  }

  const fat = [];
  for (const s of fatSectors) {
    if (!sectorValid(s)) throw new CfbError("Fayl jadvali buzilgan (FAT)");
    const base = sectorOffset(s);
    for (let i = 0; i < sectorSize / 4; i++) {
      if (base + i * 4 + 4 > buffer.length) break;
      fat.push(buffer.readUInt32LE(base + i * 4));
    }
  }

  function chain(start, table, limit) {
    const out = [];
    const seen = new Set();
    let cur = start;
    while (cur !== ENDOFCHAIN && cur !== FREESECT) {
      if (cur >= table.length || seen.has(cur) || out.length > limit) {
        throw new CfbError("Fayl zanjiri buzilgan");
      }
      seen.add(cur);
      out.push(cur);
      cur = table[cur];
    }
    return out;
  }

  function readRegular(start, size) {
    const sectors = chain(start, fat, totalSectors);
    const out = Buffer.alloc(Math.min(size, sectors.length * sectorSize));
    let written = 0;
    for (const s of sectors) {
      if (written >= out.length) break;
      const from = sectorOffset(s);
      const n = Math.min(sectorSize, out.length - written, Math.max(0, buffer.length - from));
      buffer.copy(out, written, from, from + n);
      written += n;
    }
    return out.subarray(0, written);
  }

  // Katalog yozuvlari (har biri 128 bayt)
  const dirBuf = readRegular(firstDirSector, totalSectors * sectorSize);
  const entries = [];
  for (let off = 0; off + 128 <= dirBuf.length; off += 128) {
    const nameLen = dirBuf.readUInt16LE(off + 0x40);
    const type = dirBuf[off + 0x42];
    if (type === 0) {
      entries.push(null);
      continue;
    }
    const name = dirBuf
      .subarray(off, off + Math.max(0, Math.min(64, nameLen) - 2))
      .toString("utf16le");
    entries.push({
      name,
      type, // 1 — storage, 2 — stream, 5 — root
      start: dirBuf.readUInt32LE(off + 0x74),
      size: dirBuf.readUInt32LE(off + 0x78),
    });
  }
  const root = entries[0];
  if (!root || root.type !== 5) throw new CfbError("Fayl katalogi buzilgan");

  let miniFat = null;
  let miniStream = null;
  function ensureMini() {
    if (miniFat) return;
    miniFat = [];
    if (numMiniFatSectors > 0 && firstMiniFatSector !== ENDOFCHAIN) {
      const raw = readRegular(firstMiniFatSector, numMiniFatSectors * sectorSize);
      for (let i = 0; i + 4 <= raw.length; i += 4) miniFat.push(raw.readUInt32LE(i));
    }
    miniStream = root.start === ENDOFCHAIN ? Buffer.alloc(0) : readRegular(root.start, root.size);
  }

  function readMini(start, size) {
    ensureMini();
    const sectors = chain(start, miniFat, miniFat.length);
    const out = Buffer.alloc(Math.min(size, sectors.length * miniSectorSize));
    let written = 0;
    for (const s of sectors) {
      if (written >= out.length) break;
      const from = s * miniSectorSize;
      const n = Math.min(miniSectorSize, out.length - written, Math.max(0, miniStream.length - from));
      miniStream.copy(out, written, from, from + n);
      written += n;
    }
    return out.subarray(0, written);
  }

  const streams = entries.filter((e) => e && e.type === 2);

  return {
    names: streams.map((e) => e.name),
    has(name) {
      const lower = name.toLowerCase();
      return streams.some((e) => e.name.toLowerCase() === lower);
    },
    /** Oqimni nomi bo'yicha o'qiydi (katta-kichik harf farqsiz). Topilmasa null. */
    getStream(name) {
      const lower = name.toLowerCase();
      const entry = streams.find((e) => e.name.toLowerCase() === lower);
      if (!entry) return null;
      if (entry.size > MAX_STREAM_BYTES) throw new CfbError("Fayl ichidagi ma'lumot juda katta");
      if (entry.size === 0) return Buffer.alloc(0);
      return entry.size < miniStreamCutoff
        ? readMini(entry.start, entry.size)
        : readRegular(entry.start, entry.size);
    },
  };
}
