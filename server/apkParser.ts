import fs from 'node:fs';
import zlib from 'node:zlib';

export interface ApkMetadata {
  package_name: string | null;
  version_name: string | null;
  version_code: number | null;
  min_sdk: number | null;
  target_sdk: number | null;
  compile_sdk: number | null;
  permissions: string[];
  abis: string[];
  signed: boolean;
  has_dex: boolean;
  file_count: number;
}

export interface ArchiveMetadata {
  file_count: number;
  top_entries: string[];
  is_apk: boolean;
}

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

/**
 * Fast, zero-dependency ZIP central directory reader.
 * Reads only the tail of the file to inspect entries without loading large APKs into RAM.
 */
function readZipDirectory(filePath: string): { entries: ZipEntry[]; fd: number } | null {
  let fd: number | null = null;
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 22) return null;

    fd = fs.openSync(filePath, 'r');
    const tailSize = Math.min(stat.size, 65557);
    const tailBuf = Buffer.allocUnsafe(tailSize);
    fs.readSync(fd, tailBuf, 0, tailSize, stat.size - tailSize);

    let eocdPos = -1;
    for (let i = tailSize - 22; i >= 0; i--) {
      if (tailBuf.readUInt32LE(i) === EOCD_SIG) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos === -1) {
      fs.closeSync(fd);
      return null;
    }

    const totalEntries = tailBuf.readUInt16LE(eocdPos + 10);
    const cdSize = tailBuf.readUInt32LE(eocdPos + 12);
    const cdOffset = tailBuf.readUInt32LE(eocdPos + 16);

    if (cdOffset + cdSize > stat.size || cdSize > 25 * 1024 * 1024) {
      fs.closeSync(fd);
      return null;
    }

    const cdBuf = Buffer.allocUnsafe(cdSize);
    fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

    const entries: ZipEntry[] = [];
    let offset = 0;
    const maxEntries = Math.min(totalEntries, 25000);

    for (let i = 0; i < maxEntries && offset + 46 <= cdBuf.length; i++) {
      if (cdBuf.readUInt32LE(offset) !== CD_SIG) break;
      const compressionMethod = cdBuf.readUInt16LE(offset + 10);
      const compressedSize = cdBuf.readUInt32LE(offset + 20);
      const uncompressedSize = cdBuf.readUInt32LE(offset + 24);
      const nameLen = cdBuf.readUInt16LE(offset + 28);
      const extraLen = cdBuf.readUInt16LE(offset + 30);
      const commentLen = cdBuf.readUInt16LE(offset + 32);
      const localHeaderOffset = cdBuf.readUInt32LE(offset + 42);

      if (offset + 46 + nameLen > cdBuf.length) break;
      const name = cdBuf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');

      entries.push({
        name,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });

      offset += 46 + nameLen + extraLen + commentLen;
    }

    return { entries, fd };
  } catch {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore
      }
    }
    return null;
  }
}

function extractZipEntry(fd: number, entry: ZipEntry, maxBytes = 4 * 1024 * 1024): Buffer | null {
  if (entry.compressedSize > maxBytes || entry.uncompressedSize > maxBytes) {
    return null;
  }
  const lfh = Buffer.allocUnsafe(30);
  fs.readSync(fd, lfh, 0, 30, entry.localHeaderOffset);
  if (lfh.readUInt32LE(0) !== LFH_SIG) return null;

  const nameLen = lfh.readUInt16LE(26);
  const extraLen = lfh.readUInt16LE(28);
  const dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen;

  const raw = Buffer.allocUnsafe(entry.compressedSize);
  fs.readSync(fd, raw, 0, entry.compressedSize, dataOffset);

  if (entry.compressionMethod === 0) {
    return raw;
  }
  if (entry.compressionMethod === 8) {
    return zlib.inflateRawSync(raw, { maxOutputLength: maxBytes });
  }
  return null;
}

/**
 * Pure TypeScript Android Binary XML (AXML) parser for AndroidManifest.xml.
 * Decodes UTF-8 and UTF-16LE string pools + StartElement attribute chunks in milliseconds.
 */
function parseBinaryAndroidManifest(buf: Buffer): {
  packageName: string | null;
  versionName: string | null;
  versionCode: number | null;
  minSdk: number | null;
  targetSdk: number | null;
  compileSdk: number | null;
  permissions: string[];
} {
  const result = {
    packageName: null as string | null,
    versionName: null as string | null,
    versionCode: null as number | null,
    minSdk: null as number | null,
    targetSdk: null as number | null,
    compileSdk: null as number | null,
    permissions: [] as string[],
  };

  if (buf.length < 16 || buf.readUInt16LE(0) !== 0x0003) {
    return result;
  }

  let strings: string[] = [];
  let resourceIds: number[] = [];
  let offset = buf.readUInt16LE(2); // Header size (usually 8)

  const readUtf8Len = (b: Buffer, pos: number): [number, number] => {
    const first = b[pos];
    if ((first & 0x80) !== 0) {
      return [((first & 0x7f) << 8) | b[pos + 1], pos + 2];
    }
    return [first, pos + 1];
  };

  const readUtf16Len = (b: Buffer, pos: number): [number, number] => {
    const first = b.readUInt16LE(pos);
    if ((first & 0x8000) !== 0) {
      return [((first & 0x7fff) << 16) | b.readUInt16LE(pos + 2), pos + 4];
    }
    return [first, pos + 2];
  };

  while (offset + 8 <= buf.length) {
    const chunkType = buf.readUInt16LE(offset);
    const headerSize = buf.readUInt16LE(offset + 2);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkSize < 8 || offset + chunkSize > buf.length) break;

    if (chunkType === 0x0001) {
      // RES_STRING_POOL_TYPE
      const stringCount = buf.readUInt32LE(offset + 8);
      const flags = buf.readUInt32LE(offset + 16);
      const stringsStart = buf.readUInt32LE(offset + 20);
      const isUtf8 = (flags & (1 << 8)) !== 0;

      strings = new Array<string>(stringCount);
      const offsetsBase = offset + headerSize;
      const poolDataBase = offset + stringsStart;

      for (let i = 0; i < stringCount; i++) {
        const strOffPos = offsetsBase + i * 4;
        if (strOffPos + 4 > offset + chunkSize) break;
        const relOff = buf.readUInt32LE(strOffPos);
        let p = poolDataBase + relOff;
        if (p >= offset + chunkSize) {
          strings[i] = '';
          continue;
        }
        if (isUtf8) {
          const [, p1] = readUtf8Len(buf, p); // char count
          const [byteLen, p2] = readUtf8Len(buf, p1);
          strings[i] = buf.subarray(p2, Math.min(offset + chunkSize, p2 + byteLen)).toString('utf8');
        } else {
          const [charLen, p1] = readUtf16Len(buf, p);
          const byteLen = charLen * 2;
          strings[i] = buf
            .subarray(p1, Math.min(offset + chunkSize, p1 + byteLen))
            .toString('utf16le');
        }
      }
    } else if (chunkType === 0x0180) {
      // RES_XML_RESOURCE_MAP_TYPE
      const count = Math.floor((chunkSize - headerSize) / 4);
      resourceIds = new Array<number>(count);
      for (let i = 0; i < count; i++) {
        resourceIds[i] = buf.readUInt32LE(offset + headerSize + i * 4);
      }
    } else if (chunkType === 0x0102) {
      // RES_XML_START_ELEMENT_TYPE
      const nameIdx = buf.readInt32LE(offset + 20);
      const attrStart = buf.readUInt16LE(offset + 24);
      const attrSize = buf.readUInt16LE(offset + 26);
      const attrCount = buf.readUInt16LE(offset + 28);
      const tagName = nameIdx >= 0 && nameIdx < strings.length ? strings[nameIdx] : '';

      const attrsBase = offset + headerSize + attrStart;
      const attrs: Record<string, string | number> = {};

      for (let i = 0; i < attrCount; i++) {
        const aOff = attrsBase + i * attrSize;
        if (aOff + 20 > offset + chunkSize) break;
        const attrNameIdx = buf.readInt32LE(aOff + 4);
        const rawValueIdx = buf.readInt32LE(aOff + 8);
        const valueType = buf[aOff + 15];
        const valueData = buf.readInt32LE(aOff + 16);

        let attrName = attrNameIdx >= 0 && attrNameIdx < strings.length ? strings[attrNameIdx] : '';
        if (!attrName && attrNameIdx >= 0 && attrNameIdx < resourceIds.length) {
          const resId = resourceIds[attrNameIdx];
          if (resId === 0x0101021b) attrName = 'versionCode';
          else if (resId === 0x0101021c) attrName = 'versionName';
          else if (resId === 0x0101020c) attrName = 'minSdkVersion';
          else if (resId === 0x01010270) attrName = 'targetSdkVersion';
          else if (resId === 0x01010003) attrName = 'name';
          else if (resId === 0x01010572) attrName = 'compileSdkVersion';
        }

        let val: string | number = '';
        if (rawValueIdx >= 0 && rawValueIdx < strings.length) {
          val = strings[rawValueIdx];
        } else if (valueType === 0x03 && valueData >= 0 && valueData < strings.length) {
          val = strings[valueData];
        } else if (valueType === 0x10 || valueType === 0x11 || valueType === 0x12) {
          val = valueData;
        }

        if (attrName) {
          attrs[attrName] = val;
        }
      }

      if (tagName === 'manifest') {
        if (typeof attrs.package === 'string' && attrs.package) {
          result.packageName = attrs.package;
        }
        if (attrs.versionName !== undefined && attrs.versionName !== '') {
          result.versionName = String(attrs.versionName);
        }
        if (attrs.versionCode !== undefined && Number.isFinite(Number(attrs.versionCode))) {
          result.versionCode = Number(attrs.versionCode);
        }
        if (attrs.compileSdkVersion !== undefined && Number.isFinite(Number(attrs.compileSdkVersion))) {
          result.compileSdk = Number(attrs.compileSdkVersion);
        }
      } else if (tagName === 'uses-sdk') {
        if (attrs.minSdkVersion !== undefined && Number.isFinite(Number(attrs.minSdkVersion))) {
          result.minSdk = Number(attrs.minSdkVersion);
        }
        if (attrs.targetSdkVersion !== undefined && Number.isFinite(Number(attrs.targetSdkVersion))) {
          result.targetSdk = Number(attrs.targetSdkVersion);
        }
      } else if (tagName === 'uses-permission' || tagName === 'uses-permission-sdk-23') {
        if (typeof attrs.name === 'string' && attrs.name && result.permissions.length < 40) {
          if (!result.permissions.includes(attrs.name)) {
            result.permissions.push(attrs.name);
          }
        }
      }
    }

    offset += chunkSize;
  }

  return result;
}

/**
 * Inspects a ZIP or APK file on disk and returns rich Android APK metadata or archive metadata.
 */
export function inspectZipOrApkFile(filePath: string): {
  apk?: ApkMetadata;
  archive: ArchiveMetadata;
} | null {
  const opened = readZipDirectory(filePath);
  if (!opened) return null;

  const { entries, fd } = opened;
  try {
    const manifestEntry = entries.find((e) => e.name === 'AndroidManifest.xml');
    const isApk = Boolean(manifestEntry);

    const archive: ArchiveMetadata = {
      file_count: entries.length,
      top_entries: entries.slice(0, 12).map((e) => e.name),
      is_apk: isApk,
    };

    if (!manifestEntry) {
      return { archive };
    }

    const abiSet = new Set<string>();
    let signed = false;
    let hasDex = false;

    for (const e of entries) {
      if (e.name.startsWith('lib/')) {
        const parts = e.name.split('/');
        if (parts.length >= 3 && parts[1]) {
          abiSet.add(parts[1]);
        }
      }
      if (/^META-INF\/.+\.(RSA|DSA|EC)$/i.test(e.name)) {
        signed = true;
      }
      if (/^classes\d*\.dex$/i.test(e.name)) {
        hasDex = true;
      }
    }

    let parsed = {
      packageName: null as string | null,
      versionName: null as string | null,
      versionCode: null as number | null,
      minSdk: null as number | null,
      targetSdk: null as number | null,
      compileSdk: null as number | null,
      permissions: [] as string[],
    };

    const manifestBuf = extractZipEntry(fd, manifestEntry);
    if (manifestBuf) {
      parsed = parseBinaryAndroidManifest(manifestBuf);
    }

    return {
      archive,
      apk: {
        package_name: parsed.packageName,
        version_name: parsed.versionName,
        version_code: parsed.versionCode,
        min_sdk: parsed.minSdk,
        target_sdk: parsed.targetSdk,
        compile_sdk: parsed.compileSdk,
        permissions: parsed.permissions,
        abis: Array.from(abiSet),
        signed,
        has_dex: hasDex,
        file_count: entries.length,
      },
    };
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // Ignore
    }
  }
}

/**
 * Builds a minimal, genuine, parseable Android APK buffer (valid ZIP + binary AXML AndroidManifest.xml)
 * so developers can test APK Auto-Detect live in 1 click without hunting for an APK file.
 */
export function buildSampleApkBuffer(): Buffer {
  // Build minimal valid AXML binary AndroidManifest.xml
  const strings = [
    'http://schemas.android.com/apk/res/android', // 0
    'versionCode', // 1
    'versionName', // 2
    'minSdkVersion', // 3
    'targetSdkVersion', // 4
    'name', // 5
    'package', // 6
    'manifest', // 7
    'uses-sdk', // 8
    'uses-permission', // 9
    'com.picurl.store.demo', // 10
    '2.4.0', // 11
    'android.permission.INTERNET', // 12
    'android.permission.ACCESS_NETWORK_STATE', // 13
  ];

  // Encode UTF-16LE string pool
  const encodedStrings: Buffer[] = [];
  const stringOffsets: number[] = [];
  let curOff = 0;
  for (const s of strings) {
    stringOffsets.push(curOff);
    const body = Buffer.from(s, 'utf16le');
    const item = Buffer.alloc(2 + body.length + 2);
    item.writeUInt16LE(s.length, 0);
    body.copy(item, 2);
    item.writeUInt16LE(0, 2 + body.length);
    encodedStrings.push(item);
    curOff += item.length;
  }
  const stringsDataRaw = Buffer.concat(encodedStrings);
  const padLen = (4 - (stringsDataRaw.length % 4)) % 4;
  const stringsData = Buffer.concat([stringsDataRaw, Buffer.alloc(padLen)]);

  const spHeaderSize = 28;
  const spOffsetsBuf = Buffer.alloc(strings.length * 4);
  stringOffsets.forEach((o, i) => spOffsetsBuf.writeUInt32LE(o, i * 4));
  const stringsStart = spHeaderSize + spOffsetsBuf.length;
  const spChunkSize = stringsStart + stringsData.length;

  const spChunk = Buffer.alloc(spHeaderSize);
  spChunk.writeUInt16LE(0x0001, 0); // RES_STRING_POOL_TYPE
  spChunk.writeUInt16LE(spHeaderSize, 2);
  spChunk.writeUInt32LE(spChunkSize, 4);
  spChunk.writeUInt32LE(strings.length, 8);
  spChunk.writeUInt32LE(0, 12); // styleCount
  spChunk.writeUInt32LE(0, 16); // UTF-16 flags
  spChunk.writeUInt32LE(stringsStart, 20);
  spChunk.writeUInt32LE(0, 24);
  const fullStringPool = Buffer.concat([spChunk, spOffsetsBuf, stringsData]);

  const makeStartElem = (
    nameIdx: number,
    attrs: { nsIdx: number; nameIdx: number; rawIdx: number; valType: number; valData: number }[],
  ): Buffer => {
    const chunkSize = 36 + attrs.length * 20;
    const b = Buffer.alloc(chunkSize);
    b.writeUInt16LE(0x0102, 0); // RES_XML_START_ELEMENT_TYPE
    b.writeUInt16LE(16, 2); // header size
    b.writeUInt32LE(chunkSize, 4);
    b.writeUInt32LE(1, 8); // lineNumber
    b.writeInt32LE(-1, 12); // comment
    b.writeInt32LE(-1, 16); // ns
    b.writeInt32LE(nameIdx, 20);
    b.writeUInt16LE(20, 24); // attrStart (from header end)
    b.writeUInt16LE(20, 26); // attrSize
    b.writeUInt16LE(attrs.length, 28);
    attrs.forEach((a, i) => {
      const p = 36 + i * 20;
      b.writeInt32LE(a.nsIdx, p);
      b.writeInt32LE(a.nameIdx, p + 4);
      b.writeInt32LE(a.rawIdx, p + 8);
      b.writeUInt16LE(8, p + 12);
      b.writeUInt8(0, p + 14);
      b.writeUInt8(a.valType, p + 15);
      b.writeInt32LE(a.valData, p + 16);
    });
    return b;
  };

  const elemManifest = makeStartElem(7, [
    { nsIdx: -1, nameIdx: 6, rawIdx: 10, valType: 0x03, valData: 10 }, // package="com.picurl.store.demo"
    { nsIdx: 0, nameIdx: 1, rawIdx: -1, valType: 0x10, valData: 20400 }, // versionCode=20400
    { nsIdx: 0, nameIdx: 2, rawIdx: 11, valType: 0x03, valData: 11 }, // versionName="2.4.0"
  ]);
  const elemSdk = makeStartElem(8, [
    { nsIdx: 0, nameIdx: 3, rawIdx: -1, valType: 0x10, valData: 24 }, // minSdkVersion=24
    { nsIdx: 0, nameIdx: 4, rawIdx: -1, valType: 0x10, valData: 35 }, // targetSdkVersion=35
  ]);
  const elemPerm1 = makeStartElem(9, [
    { nsIdx: 0, nameIdx: 5, rawIdx: 12, valType: 0x03, valData: 12 },
  ]);
  const elemPerm2 = makeStartElem(9, [
    { nsIdx: 0, nameIdx: 5, rawIdx: 13, valType: 0x03, valData: 13 },
  ]);

  const xmlBody = Buffer.concat([fullStringPool, elemManifest, elemSdk, elemPerm1, elemPerm2]);
  const xmlHeader = Buffer.alloc(8);
  xmlHeader.writeUInt16LE(0x0003, 0); // RES_XML_TYPE
  xmlHeader.writeUInt16LE(8, 2);
  xmlHeader.writeUInt32LE(8 + xmlBody.length, 4);
  const manifestBuf = Buffer.concat([xmlHeader, xmlBody]);

  // Package into valid Store-compressed ZIP (APK)
  const zipFiles: { name: string; data: Buffer }[] = [
    { name: 'AndroidManifest.xml', data: manifestBuf },
    { name: 'classes.dex', data: Buffer.from('dex\n039\0picurl-sample-dex', 'utf8') },
    { name: 'lib/arm64-v8a/libpicurl.so', data: Buffer.from('ELF-sample-arm64', 'utf8') },
    { name: 'lib/armeabi-v7a/libpicurl.so', data: Buffer.from('ELF-sample-armv7', 'utf8') },
    { name: 'META-INF/CERT.RSA', data: Buffer.from('picurl-sample-signature', 'utf8') },
  ];

  // CRC32 helper
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[i] = c >>> 0;
  }
  const crc32 = (b: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let localOffset = 0;

  for (const f of zipFiles) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const crc = crc32(f.data);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(LFH_SIG, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(0, 8); // store
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(f.data.length, 18);
    lfh.writeUInt32LE(f.data.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    localParts.push(lfh, nameBuf, f.data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(CD_SIG, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(f.data.length, 20);
    cd.writeUInt32LE(f.data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(localOffset, 42);
    cdParts.push(cd, nameBuf);

    localOffset += lfh.length + nameBuf.length + f.data.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(zipFiles.length, 8);
  eocd.writeUInt16LE(zipFiles.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(localOffset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}
