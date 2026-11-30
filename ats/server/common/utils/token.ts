import { createHash, randomBytes } from 'crypto';

export const randomToken = (bytes = 20) => randomBytes(bytes).toString('hex');

export const sha256 = (input: string | Buffer) => createHash('sha256').update(input).digest('hex');

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

export const formatDateCode = (date = new Date()) =>
  `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;

export const buildApplicationNo = () => `ATS${formatDateCode()}${pad(Math.floor(Math.random() * 1000000), 6)}`;

export const buildOfferNo = () => `OF${formatDateCode()}${pad(Math.floor(Math.random() * 1000000), 6)}`;
