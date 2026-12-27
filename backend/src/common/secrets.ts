import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config/env';

function key() {
  const { DATA_ENCRYPTION_KEY, JWT_SECRET } = config();
  return Buffer.from(hkdfSync('sha256', DATA_ENCRYPTION_KEY || JWT_SECRET, 'qualitygate', 'data-encryption-v1', 32));
}

/** AES-256-GCM; output is iv.tag.ciphertext in base64url. */
export function seal(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(b => b.toString('base64url')).join('.');
}

export function unseal(sealed: string) {
  const [iv, tag, body] = sealed.split('.').map(p => Buffer.from(p, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}

export const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const token = (bytes = 32) => randomBytes(bytes).toString('hex');

export function sameDigest(a: string, b: string) {
  const left = Buffer.from(sha256(a));
  const right = Buffer.from(sha256(b));
  return timingSafeEqual(left, right);
}
