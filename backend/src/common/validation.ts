import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
export const title = z.string().trim().min(1).max(160);
export const note = z.string().trim().min(1).max(4000);
export const uuid = z.uuid();
export const password = z.string().min(12).max(128);
export const email = z.email().trim().toLowerCase().max(254);
export function parse<T>(schema:z.ZodType<T>, raw:unknown):T {
  const result=schema.safeParse(raw);
  if (!result.success) throw new BadRequestException({
    message:result.error.issues.map(i=>i.path.join('.')+' '+i.message).join(', '),
    fieldErrors:result.error.issues.map(i=>({field:i.path.join('.'),message:i.message}))
  });
  return result.data;
}

