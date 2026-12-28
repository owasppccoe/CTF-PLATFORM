import { describe, it, expect } from 'vitest';
import {
  sha256,
  timingSafeEqual,
  generateToken,
  generateAccessCode,
  hashPassword,
  verifyPassword,
  normalizeFlag,
} from './crypto';

describe('crypto utilities', () => {
  describe('timingSafeEqual', () => {
    it('returns true for identical strings', () => {
      expect(timingSafeEqual('correct-flag-1234', 'correct-flag-1234')).toBe(true);
      expect(timingSafeEqual('', '')).toBe(true);
    });

    it('returns false for mismatched strings of identical length', () => {
      expect(timingSafeEqual('correct-flag-1234', 'correct-flag-1235')).toBe(false);
    });

    it('returns false for strings of differing lengths without throwing', () => {
      expect(timingSafeEqual('short', 'much_longer_string_here')).toBe(false);
      expect(timingSafeEqual('prefix', 'prefix_extra')).toBe(false);
      expect(timingSafeEqual('a', '')).toBe(false);
    });

    it('safely handles strings longer than 64 characters without throwing RangeError', () => {
      const longA = 'A'.repeat(128);
      const longB = 'A'.repeat(128);
      const longC = 'A'.repeat(127) + 'B';
      const longD = 'A'.repeat(256);

      expect(timingSafeEqual(longA, longB)).toBe(true);
      expect(timingSafeEqual(longA, longC)).toBe(false);
      expect(timingSafeEqual(longA, longD)).toBe(false);
    });

    it('safely returns false for non-string inputs without crashing', () => {
      // @ts-expect-error testing invalid runtime types
      expect(timingSafeEqual(null, 'test')).toBe(false);
      // @ts-expect-error testing invalid runtime types
      expect(timingSafeEqual('test', undefined)).toBe(false);
      // @ts-expect-error testing invalid runtime types
      expect(timingSafeEqual(12345, '12345')).toBe(false);
    });
  });

  describe('sha256', () => {
    it('computes expected sha256 hex string', () => {
      const hash = sha256('hello-owasp');
      expect(typeof hash).toBe('string');
      expect(hash).toHaveLength(64);
      // Deterministic check
      expect(hash).toBe(sha256('hello-owasp'));
      expect(hash).not.toBe(sha256('hello-owasp-2'));
    });
  });

  describe('normalizeFlag', () => {
    it('trims leading and trailing whitespace while preserving internal case and characters', () => {
      expect(normalizeFlag('  FLAG{test_123}  ')).toBe('FLAG{test_123}');
      expect(normalizeFlag('FLAG{Test_Case}')).toBe('FLAG{Test_Case}');
      expect(normalizeFlag('\n\tFLAG{spaces_inside}\t\n')).toBe('FLAG{spaces_inside}');
    });
  });

  describe('generateToken and generateAccessCode', () => {
    it('generates 64-char hex token', () => {
      const token1 = generateToken();
      const token2 = generateToken();
      expect(token1).toHaveLength(64);
      expect(token2).toHaveLength(64);
      expect(token1).not.toBe(token2);
    });

    it('generates URL-safe access code of specified length', () => {
      const code1 = generateAccessCode(12);
      const code2 = generateAccessCode(16);
      expect(code1).toHaveLength(12);
      expect(code2).toHaveLength(16);
      expect(code1).not.toBe(code2);
    });
  });

  describe('argon2 password hashing', () => {
    it('hashes and verifies admin password successfully', async () => {
      const password = 'SuperSecretAdminPassword!@#123';
      const hash = await hashPassword(password);

      expect(typeof hash).toBe('string');
      expect(hash).toContain('$argon2id$');

      const isMatch = await verifyPassword(hash, password);
      expect(isMatch).toBe(true);

      const isMismatch = await verifyPassword(hash, 'WrongPassword456');
      expect(isMismatch).toBe(false);
    }, 15_000);

    it('safely returns false for malformed hash without crashing', async () => {
      const result = await verifyPassword('not-a-valid-argon-hash', 'password');
      expect(result).toBe(false);
    });
  });
});
