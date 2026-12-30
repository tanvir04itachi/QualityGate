import { HttpException } from '@nestjs/common';
import { config } from '../config/env';

/** NFR-08: runs a query for at most the report limit and refuses a larger scope instead of cutting the figures. */
export async function bounded<T>(what: string, read: (take: number) => Promise<T[]>): Promise<T[]> {
  const limit = config().REPORT_MAX_RECORDS;
  const rows = await read(limit + 1);
  if (rows.length > limit) throw new HttpException(`This report covers more than ${limit.toLocaleString('en-US')} ${what}. Choose a release, cycle or shorter period.`, 413);
  return rows;
}
