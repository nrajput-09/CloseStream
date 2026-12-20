import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import type { TwoFactorConfig } from '../types';

export function createTwoFactorSetup(accountEmail: string): {
  secret: string;
  otpauthUri: string;
  recoveryCodes: string[];
} {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: 'CloseStream',
    label: accountEmail,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });

  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const recoveryCodes = Array.from({ length: 8 }, () => {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
  });

  return {
    secret: secret.base32,
    otpauthUri: totp.toString(),
    recoveryCodes,
  };
}

export async function generateTwoFactorQrDataUrl(otpauthUri: string): Promise<string> {
  return QRCode.toDataURL(otpauthUri, {
    width: 180,
    margin: 2,
    color: {
      dark: '#14101A',
      light: '#F5EBDD',
    },
  });
}

export function generateCurrentTotpCode(secretBase32: string, accountEmail = 'member@closestream.app'): string {
  const totp = new OTPAuth.TOTP({
    issuer: 'CloseStream',
    label: accountEmail,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
  return totp.generate();
}

export function verifyTwoFactorCode(
  config: Pick<TwoFactorConfig, 'secret' | 'recoveryCodes'>,
  codeOrRecovery: string,
  accountEmail = 'member@closestream.app'
): { valid: boolean; usedRecoveryCode?: string } {
  const cleaned = codeOrRecovery.trim().toUpperCase();
  if (!cleaned) return { valid: false };

  if (config.recoveryCodes.includes(cleaned)) {
    return { valid: true, usedRecoveryCode: cleaned };
  }

  const digits = cleaned.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(digits)) return { valid: false };

  const totp = new OTPAuth.TOTP({
    issuer: 'CloseStream',
    label: accountEmail,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(config.secret),
  });
  const delta = totp.validate({ token: digits, window: 1 });
  return { valid: delta !== null };
}
