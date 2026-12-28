import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sha256 } from '../lib/crypto';

const mockFrom = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

import { checkFlag } from './flagChecker';

function makeSubmissionsQuery(rows: Array<{ id: string; is_correct: boolean }>) {
  return {
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ data: rows }),
      }),
    }),
  };
}

function makeChallengeFallbackQuery(row: { max_attempts: number | null; challenge_flags: { flag_hash: string } | null } | null) {
  return {
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: row }),
      }),
    }),
  };
}

describe('checkFlag (mocked Supabase)', () => {
  const validFlag = 'OWASP{test_flag_123}';
  const validHash = sha256(validFlag);

  beforeEach(() => {
    mockFrom.mockReset();
  });

  it('accepts a correct flag and trims surrounding whitespace', async () => {
    mockFrom.mockReturnValueOnce(makeSubmissionsQuery([]));

    const result = await checkFlag('ch-1', 'pl-1', `  ${validFlag}\n`, {
      flagHash: validHash,
      maxAttempts: null,
    });

    expect(result).toEqual({ correct: true, alreadySolved: false, attemptsExhausted: false });
  });

  it('rejects an incorrect flag and enforces case sensitivity', async () => {
    mockFrom.mockReturnValueOnce(makeSubmissionsQuery([]));

    const wrongCase = await checkFlag('ch-1', 'pl-1', validFlag.toLowerCase(), {
      flagHash: validHash,
      maxAttempts: 5,
    });

    expect(wrongCase).toEqual({ correct: false, alreadySolved: false, attemptsExhausted: false });
  });

  it('flags alreadySolved when player already has a correct submission', async () => {
    mockFrom.mockReturnValueOnce(makeSubmissionsQuery([{ id: 's-1', is_correct: true }]));

    const result = await checkFlag('ch-1', 'pl-1', validFlag, {
      flagHash: validHash,
      maxAttempts: 5,
    });

    expect(result).toEqual({ correct: false, alreadySolved: true, attemptsExhausted: false });
  });

  it('blocks submission when max_attempts is reached', async () => {
    mockFrom.mockReturnValueOnce(
      makeSubmissionsQuery([
        { id: 's-1', is_correct: false },
        { id: 's-2', is_correct: false },
      ])
    );

    const result = await checkFlag('ch-1', 'pl-1', validFlag, {
      flagHash: validHash,
      maxAttempts: 2,
    });

    expect(result).toEqual({ correct: false, alreadySolved: false, attemptsExhausted: true });
  });

  it('falls back to querying challenges table when flagHash is omitted', async () => {
    mockFrom
      .mockReturnValueOnce(makeSubmissionsQuery([]))
      .mockReturnValueOnce(
        makeChallengeFallbackQuery({
          max_attempts: 3,
          challenge_flags: { flag_hash: validHash },
        })
      );

    const result = await checkFlag('ch-1', 'pl-1', validFlag);

    expect(result).toEqual({ correct: true, alreadySolved: false, attemptsExhausted: false });
    expect(mockFrom).toHaveBeenCalledTimes(2);
  });

  it('returns incorrect without throwing when challenge flag is missing', async () => {
    mockFrom
      .mockReturnValueOnce(makeSubmissionsQuery([]))
      .mockReturnValueOnce(
        makeChallengeFallbackQuery({
          max_attempts: null,
          challenge_flags: null,
        })
      );

    const result = await checkFlag('ch-1', 'pl-1', validFlag);

    expect(result).toEqual({ correct: false, alreadySolved: false, attemptsExhausted: false });
  });
});
