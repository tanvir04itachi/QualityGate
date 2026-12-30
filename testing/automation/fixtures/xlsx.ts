import { inflateRawSync } from 'node:zlib';

const plain = (text: string) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** The sheets of a workbook this application exported, as rows of text. */
export function sheets(file: Buffer): Record<string, string[][]> {
  const parts: Record<string, string> = {};
  let at = file.readUInt32LE(file.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')) + 16);
  while (file.readUInt32LE(at) === 0x02014b50) {
    const [method, size, name, extra, comment, start] = [file.readUInt16LE(at + 10), file.readUInt32LE(at + 20), file.readUInt16LE(at + 28), file.readUInt16LE(at + 30), file.readUInt16LE(at + 32), file.readUInt32LE(at + 42)];
    const from = start + 30 + file.readUInt16LE(start + 26) + file.readUInt16LE(start + 28);
    const body = file.subarray(from, from + size);
    parts[file.toString('utf8', at + 46, at + 46 + name)] = (method ? inflateRawSync(body) : body).toString('utf8');
    at += 46 + name + extra + comment;
  }
  const names = [...parts['xl/workbook.xml'].matchAll(/<sheet [^>]*name="([^"]*)"/g)].map(m => plain(m[1]));
  return Object.fromEntries(names.map((name, i) => [name, [...parts[`xl/worksheets/sheet${i + 1}.xml`].matchAll(/<row[^>]*>(.*?)<\/row>/gs)].map(row =>
    [...row[1].matchAll(/<c\b[^>]*?(?:\/>|>(.*?)<\/c>)/gs)].map(cell => plain((cell[1] ?? '').replace(/<[^>]*>/g, ''))))]));
}
