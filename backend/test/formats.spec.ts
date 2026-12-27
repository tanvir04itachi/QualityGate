import { deflateRawSync } from 'node:zlib';
import { parseCsv, safeCell, toCsv } from '../src/common/csv';
import { readXlsx, toXlsx } from '../src/common/xlsx';
import { base32, code, verify } from '../src/common/totp';

describe('RFC 6238 TOTP', () => {
  // RFC 6238 Appendix B, SHA-1 seed "12345678901234567890"; 6-digit codes are the last 6 of the 8-digit vectors.
  const secret = base32(Buffer.from('12345678901234567890', 'ascii'));
  it('encodes the RFC seed in base32', () => expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'));
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ])('T=%i → %s', (seconds, expected) => expect(code(secret, Math.floor(seconds / 30))).toBe(expected));
  it('accepts ±1 step of drift and returns the matched step', () => {
    const now = 59_000;
    expect(verify(secret, code(secret, 1), now)).toBe(1);
    expect(verify(secret, code(secret, 0), now)).toBe(0);
    expect(verify(secret, code(secret, 2), now)).toBe(2);
    expect(verify(secret, code(secret, 3), now)).toBeNull();
    expect(verify(secret, 'abcdef', now)).toBeNull();
  });
});

describe('CSV exports neutralize formulas', () => {
  it.each(['=1+1', '+SUM(A1)', '-2', '@cmd', '\tx', '\rx'])('prefixes %j', value => expect(safeCell(value)).toBe("'" + value));
  it('leaves ordinary text alone and quotes every cell', () => {
    const csv = toCsv(['A', 'B'], [['plain', 'say "hi"'], [null, 3]]);
    expect(csv).toBe('\uFEFF"A","B"\r\n"plain","say ""hi"""\r\n"","3"\r\n');
  });
  it('round-trips through the bounded parser', () => {
    const csv = toCsv(['Title', 'Notes'], [['line\nbreak', 'comma, here']]);
    expect(parseCsv(csv, 10)).toEqual([
      ['Title', 'Notes'],
      ['line\nbreak', 'comma, here'],
    ]);
  });
  it('rejects too many rows and unterminated quotes', () => {
    expect(() => parseCsv('a\nb\nc\nd\n', 1)).toThrow();
    expect(() => parseCsv('"open', 5)).toThrow();
  });
});

/** Build a ZIP by hand to exercise the reader's limits. */
type Entry = { name: string; data: Buffer; declaredSize?: number; method?: number; flags?: number };
function zipOf(entries: Entry[]) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const method = e.method ?? 8;
    const flags = e.flags ?? 0;
    const size = e.declaredSize ?? e.data.length;
    const body = method === 8 ? deflateRawSync(e.data) : e.data;
    const n = Buffer.from(e.name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, n, body);
    centrals.push(central, n);
    offset += local.length + n.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
const zipWith = (name: string, data: Buffer, declaredSize: number, method = 8, flags = 0) => zipOf([{ name, data, declaredSize, method, flags }]);

describe('XLSX', () => {
  it('round-trips text, numbers and formula-looking text as literal values', () => {
    const book = toXlsx([{ name: 'Cases', header: ['Title', 'Count'], rows: [['=cmd|calc', 3], ['Ünïcode & <tags>', null]] }]);
    expect(book.subarray(0, 2).toString()).toBe('PK');
    expect(readXlsx(book, 10)).toEqual([
      ['Title', 'Count'],
      ["'=cmd|calc", '3'],
      ['Ünïcode & <tags>', ''],
    ]);
  });
  it('refuses a declared entry above the size limit (zip bomb)', () => {
    expect(() => readXlsx(zipWith('xl/workbook.xml', Buffer.from('x'), 9 * 1024 * 1024), 10)).toThrow(/size limit/);
  });
  it('stops inflating at the limit when the declared size lies', () => {
    expect(() => readXlsx(zipWith('xl/workbook.xml', Buffer.alloc(9 * 1024 * 1024), 100), 10)).toThrow();
  });
  it('refuses encrypted entries and non-archives', () => {
    expect(() => readXlsx(zipWith('xl/workbook.xml', Buffer.from('x'), 1, 0, 1), 10)).toThrow(/Encrypted/);
    expect(() => readXlsx(Buffer.from('not a zip at all, just some text padding to 22 bytes'), 10)).toThrow(/ZIP/);
  });
  it('refuses DOCTYPE (no XML entity expansion)', () => {
    const xml = Buffer.from('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><workbook>&a;</workbook>');
    const rels = Buffer.from('<Relationships/>');
    expect(() => readXlsx(zipOf([{ name: 'xl/workbook.xml', data: xml }, { name: 'xl/_rels/workbook.xml.rels', data: rels }]), 10)).toThrow(/DOCTYPE/);
  });
});
