import { describe, it, expect } from 'vitest';
import { escapeHtml, sanitizeHttpUrl } from './emailService';

describe('emailService sanitization', () => {
  describe('escapeHtml', () => {
    it('escapes HTML special characters', () => {
      expect(escapeHtml('<script>alert("xss")</script>')).toBe(
        '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
      );
      expect(escapeHtml("Bob & Alice's Team")).toBe('Bob &amp; Alice&#39;s Team');
    });

    it('leaves safe text unchanged', () => {
      expect(escapeHtml('Team Alpha 2026')).toBe('Team Alpha 2026');
    });
  });

  describe('sanitizeHttpUrl', () => {
    it('allows http and https URLs', () => {
      expect(sanitizeHttpUrl('https://ctf.example.com/login')).toBe('https://ctf.example.com/login');
      expect(sanitizeHttpUrl('http://localhost:5173/login')).toBe('http://localhost:5173/login');
    });

    it('rejects javascript, data, and malformed URLs', () => {
      expect(sanitizeHttpUrl('javascript:alert(1)')).toBe('#');
      expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe('#');
      expect(sanitizeHttpUrl('not-a-url')).toBe('#');
    });
  });
});
