/**
 * Escape a value for safe CSV export.
 * - Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR prefixes)
 * - Quotes values and doubles internal double quotes (RFC 4180)
 */
export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Sanitize a string for safe use in a download filename.
 */
export function sanitizeFilename(name: string, fallback = 'export'): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}
