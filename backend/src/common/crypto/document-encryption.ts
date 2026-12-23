import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getEncryptionKey(): Buffer {
  const envKey = process.env.DOCUMENT_ENCRYPTION_KEY?.trim();
  if (process.env.NODE_ENV === 'production' && (!envKey || envKey.length < 32)) {
    throw new Error('DOCUMENT_ENCRYPTION_KEY (>=32 chars) is required in production.');
  }
  const rawSecret =
    envKey ||
    process.env.JWT_ACCESS_SECRET ||
    'oneworld_dev_document_encryption_fallback_key_32b';
  return createHash('sha256').update(rawSecret).digest();
}

/**
 * Encrypt sensitive passenger document identifiers (e.g., passport numbers) using AES-256-GCM.
 * Format: v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>
 */
export function encryptDocumentNumber(plainText: string): string {
  const normalized = plainText.trim();
  if (!normalized) {
    throw new Error('Document number cannot be empty.');
  }

  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypt AES-256-GCM encrypted passenger document numbers strictly on the backend.
 */
export function decryptDocumentNumber(encryptedPayload: string): string {
  if (!encryptedPayload || !encryptedPayload.startsWith('v1:')) {
    throw new Error('Invalid encrypted document format.');
  }

  const parts = encryptedPayload.split(':');
  if (parts.length !== 4) {
    throw new Error('Malformed encrypted document payload.');
  }

  const [, ivHex, tagHex, dataHex] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const ciphertext = Buffer.from(dataHex, 'hex');

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}
