import { formatDistanceToNow, FormatDistanceToNowOptions } from 'date-fns';

export interface SafeFormatDistanceOptions extends FormatDistanceToNowOptions {
  fallback?: string;
}

/**
 * Safely format distance to now without ever throwing RangeError or crashing React.
 * If input is null, undefined, invalid date, or NaN, returns fallback string.
 * Supports passing either an options object ({ addSuffix: true, fallback: '...' })
 * or a fallback string directly.
 */
export function safeFormatDistanceToNow(
  dateInput: string | number | Date | null | undefined,
  optionsOrFallback?: SafeFormatDistanceOptions | string
): string {
  let fallback = '—';
  let options: FormatDistanceToNowOptions = { addSuffix: true };

  if (typeof optionsOrFallback === 'string') {
    fallback = optionsOrFallback;
  } else if (optionsOrFallback && typeof optionsOrFallback === 'object') {
    if (optionsOrFallback.fallback !== undefined) {
      fallback = optionsOrFallback.fallback;
    }
    options = { ...options, ...optionsOrFallback };
  }

  if (!dateInput) return fallback;

  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) {
      return fallback;
    }
    return formatDistanceToNow(d, options);
  } catch {
    return fallback;
  }
}
