import { inflateRawSync } from 'node:zlib';
import { SaxesParser } from 'saxes';
import { Cell, safeCell } from './csv';

/*
 * Minimal, dependency-free XLSX support.
 *
 * Writing: stored (uncompressed) ZIP entries and inline-string cells, so every value is
 * literal text — no formulas are ever written.
 * Reading: bounded entry count and inflated size (zip-bomb protection), encrypted
 * entries rejected, DOCTYPE rejected (no XML entities), formulas ignored in favour of
 * their cached value, which is treated as plain text. Nothing is extracted to disk.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer) {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(files: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt32LE(0, 10); // time/date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, file.data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(0, 10);
    entry.writeUInt32LE(0, 12);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(file.data.length, 20);
    entry.writeUInt32LE(file.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);
    offset += 30 + name.length + file.data.length;
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}

const xml = (text: string) =>
  text
    // Remove characters that are not allowed in XML 1.0.
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function column(index: number) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

export type Sheet = { name: string; header: string[]; rows: Cell[][] };

export function toXlsx(sheets: Sheet[]): Buffer {
  const sheetXml = (sheet: Sheet) => {
    const lines = [sheet.header, ...sheet.rows].map((cells, r) => {
      const body = cells
        .map((value, c) => {
          const ref = column(c) + (r + 1);
          if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(safeCell(value))}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${body}</row>`;
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${lines.join('')}</sheetData></worksheet>`;
  };
  const names = sheets.map((s, i) => xml(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet' + (i + 1)));
  const files = [
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: 'xl/styles.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="1"><xf/></cellXfs></styleSheet>`,
    },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ];
  return zip(files.map(f => ({ name: f.name, data: Buffer.from(f.data, 'utf8') })));
}

const LIMITS = { entries: 200, entryBytes: 8 * 1024 * 1024, totalBytes: 16 * 1024 * 1024 };

function unzip(buffer: Buffer, wanted: (name: string) => boolean): Map<string, Buffer> {
  const minEnd = Math.max(0, buffer.length - 65557);
  let end = -1;
  for (let i = buffer.length - 22; i >= minEnd; i--)
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new Error('Not a ZIP archive.');
  const count = buffer.readUInt16LE(end + 10);
  if (count > LIMITS.entries) throw new Error('Too many archive entries.');
  let pointer = buffer.readUInt32LE(end + 16);
  const out = new Map<string, Buffer>();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (pointer + 46 > buffer.length || buffer.readUInt32LE(pointer) !== 0x02014b50) throw new Error('Corrupt archive directory.');
    const flags = buffer.readUInt16LE(pointer + 8);
    const method = buffer.readUInt16LE(pointer + 10);
    const compressed = buffer.readUInt32LE(pointer + 20);
    const size = buffer.readUInt32LE(pointer + 24);
    const nameLength = buffer.readUInt16LE(pointer + 28);
    const extra = buffer.readUInt16LE(pointer + 30);
    const comment = buffer.readUInt16LE(pointer + 32);
    const local = buffer.readUInt32LE(pointer + 42);
    const name = buffer.toString('utf8', pointer + 46, pointer + 46 + nameLength);
    pointer += 46 + nameLength + extra + comment;
    if (!wanted(name)) continue;
    if (flags & 1) throw new Error('Encrypted workbooks are not supported.');
    if (size > LIMITS.entryBytes || (total += size) > LIMITS.totalBytes) throw new Error('Workbook content exceeds the size limit.');
    if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== 0x04034b50) throw new Error('Corrupt archive entry.');
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(start, start + compressed);
    if (raw.length !== compressed) throw new Error('Truncated archive entry.');
    let data: Buffer;
    if (method === 0) data = raw;
    else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: LIMITS.entryBytes });
    else throw new Error('Unsupported compression method.');
    if (data.length !== size) throw new Error('Archive entry size mismatch.');
    out.set(name, data);
  }
  return out;
}

function parseXml(data: Buffer, on: (p: SaxesParser) => void) {
  const parser = new SaxesParser();
  parser.on('doctype', () => {
    throw new Error('DOCTYPE is not allowed.');
  });
  on(parser);
  parser.write(data.toString('utf8')).close();
}

function columnIndex(ref: string) {
  const letters = /^[A-Z]+/.exec(ref)?.[0] || 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Read the first worksheet as rows of plain strings. */
export function readXlsx(buffer: Buffer, maxRows: number): string[][] {
  const parts = unzip(buffer, n => ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml'].includes(n) || n.startsWith('xl/worksheets/'));
  const workbook = parts.get('xl/workbook.xml');
  const rels = parts.get('xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new Error('Workbook structure missing.');
  let firstRel = '';
  parseXml(workbook, p =>
    p.on('opentag', t => {
      if (t.name === 'sheet' && !firstRel) firstRel = String(t.attributes['r:id'] || '');
    }),
  );
  let target = '';
  parseXml(rels, p =>
    p.on('opentag', t => {
      if (t.name === 'Relationship' && t.attributes.Id === firstRel) target = String(t.attributes.Target || '');
    }),
  );
  const path = 'xl/' + target.replace(/^\/?xl\//, '').replace(/^\//, '');
  const sheet = parts.get(path);
  if (!sheet) throw new Error('First worksheet missing.');
  const shared: string[] = [];
  const strings = parts.get('xl/sharedStrings.xml');
  if (strings) {
    let current: string | null = null;
    let inText = false;
    parseXml(strings, p => {
      p.on('opentag', t => {
        if (t.name === 'si') current = '';
        if (t.name === 't') inText = true;
      });
      p.on('text', text => {
        if (inText && current !== null) current += text;
      });
      p.on('closetag', t => {
        if (t.name === 't') inText = false;
        if (t.name === 'si') {
          shared.push(current || '');
          current = null;
        }
      });
    });
  }
  const rows: string[][] = [];
  let row: string[] | null = null;
  let cell: { col: number; type: string; value: string } | null = null;
  let capture = false;
  parseXml(sheet, p => {
    p.on('opentag', t => {
      if (t.name === 'row') {
        row = [];
        if (rows.length > maxRows + 1) throw new Error('Too many rows.');
      } else if (t.name === 'c') cell = { col: columnIndex(String(t.attributes.r || '')), type: String(t.attributes.t || 'n'), value: '' };
      else if ((t.name === 'v' || t.name === 't') && cell) capture = true;
    });
    p.on('text', text => {
      if (capture && cell) cell.value += text;
    });
    p.on('closetag', t => {
      if (t.name === 'v' || t.name === 't') capture = false;
      else if (t.name === 'c' && cell && row) {
        const value = cell.type === 's' ? (shared[Number(cell.value)] ?? '') : cell.value;
        if (cell.col > 200) throw new Error('Too many columns.');
        while (row.length < cell.col) row.push('');
        row[cell.col] = value;
        cell = null;
      } else if (t.name === 'row' && row) {
        if (row.some(v => v !== '')) rows.push(row);
        row = null;
      }
    });
  });
  return rows;
}
