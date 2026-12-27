/**
 * CSV helpers for exports and imports.
 *
 * Exports neutralize spreadsheet formula injection (OWASP CSV injection): any cell
 * whose first character is =, +, -, @, tab or carriage return is prefixed with a single
 * quote so spreadsheet software treats it as literal text. Every cell is quoted.
 */
export type Cell = string | number | boolean | null | undefined | Date;

export function safeCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  const line = (cells: Cell[]) => cells.map(c => '"' + safeCell(c).replace(/"/g, '""') + '"').join(',');
  // A UTF-8 BOM lets spreadsheet software detect the encoding of non-ASCII text.
  return '\uFEFF' + [line(header), ...rows.map(line)].join('\r\n') + '\r\n';
}

/** RFC 4180 parser with bounded size; returns rows of raw strings. */
export function parseCsv(text: string, maxRows: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
      if (rows.length > maxRows + 1) throw new Error('Too many rows.');
    } else cell += ch;
  }
  if (quoted) throw new Error('Unterminated quoted cell.');
  row.push(cell);
  if (row.some(c => c !== '')) rows.push(row);
  if (rows.length > maxRows + 1) throw new Error('Too many rows.');
  return rows;
}
