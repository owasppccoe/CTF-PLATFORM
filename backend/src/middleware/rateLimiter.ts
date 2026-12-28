import rateLimit from 'express-rate-limit';
import { Request, Response, NextFunction } from 'express';

const isRateLimitDisabled = process.env.DISABLE_RATE_LIMIT === 'true';

const dummyMiddleware = (_req: Request, _res: Response, next: NextFunction) => {
  next();
};

const standardResponse = (_req: Request, res: Response) => {
  res.status(429).json({
    error: 'Too many requests. Please try again later.',
  });
};

const getSafeIp = (req: Request): string => {
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
};

const getSafeEmail = (req: Request): string => {
  const email = req.body?.email;
  if (typeof email === 'string') {
    return email.trim().toLowerCase();
  }
  return 'unknown';
};

/**
 * Global IP backstop — coarse rate limit applied to ALL routes.
 * 300 requests per minute per IP.
 */
export const globalLimiter = isRateLimitDisabled
  ? dummyMiddleware
  : rateLimit({
      windowMs: 60_000,
      max: Number(process.env.GLOBAL_RATE_LIMIT_MAX) || 300,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => getSafeIp(req),
      handler: standardResponse,
    });

/**
 * Player login + force-login endpoint.
 * Accommodates campus networks / shared NAT IPs.
 */
export const loginIpLimiter = isRateLimitDisabled
  ? dummyMiddleware
  : rateLimit({
      windowMs: 5 * 60_000,
      max: Number(process.env.LOGIN_IP_RATE_LIMIT_MAX) || 120,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => getSafeIp(req),
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({
          error: 'Too many login attempts from this network. Please try again in a few minutes.',
        });
      },
    });

/**
 * Player login — per email address.
 * Generous retries for access codes/typos, does not count successful logins.
 */
export const loginEmailLimiter = isRateLimitDisabled
  ? dummyMiddleware
  : rateLimit({
      windowMs: 5 * 60_000,
      max: Number(process.env.LOGIN_EMAIL_RATE_LIMIT_MAX) || 30,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => getSafeEmail(req),
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({
          error: 'Too many login attempts for this email. Please try again in a few minutes.',
        });
      },
    });

/**
 * Admin login — 30 attempts per 10 minutes per IP.
 */
export const adminLoginLimiter = isRateLimitDisabled
  ? dummyMiddleware
  : rateLimit({
      windowMs: 10 * 60_000,
      max: Number(process.env.ADMIN_LOGIN_RATE_LIMIT_MAX) || 30,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => getSafeIp(req),
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({
          error: 'Too many admin login attempts. Please try again in 10 minutes.',
        });
      },
    });

/**
 * Flag submission — per player+challenge: 1 per 5 seconds.
 */
export const submissionPerChallengeLimiter = isRateLimitDisabled
  ? dummyMiddleware
  : rateLimit({
      windowMs: 5_000,
      max: 1,
      keyGenerator: (req) => {
        const playerId = typeof (req as any).playerId === 'string' ? (req as any).playerId : getSafeIp(req);
        const challengeId = typeof req.body?.challenge_id === 'string' ? req.body.challenge_id : 'unknown';
        return `${playerId}:${challengeId}`;
      },
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({
          error: 'Please wait before submitting another flag for this challenge.',
        });
      },
    });

/**
 * Flag submission — global per player: 20 per 10 minutes.
 */
export const submissionGlobalLimiter = isRateLimitDisabled
  ? dummyMiddleware
  : rateLimit({
      windowMs: 10 * 60_000,
      max: 20,
      keyGenerator: (req) => (typeof (req as any).playerId === 'string' ? (req as any).playerId : getSafeIp(req)),
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({
          error: 'Global submission limit reached. Please wait before trying again.',
        });
      },
    });

/**
 * Support ticket creation: 5 per hour per player.
 */
export const ticketCreationLimiter = isRateLimitDisabled
  ? dummyMiddleware
  : rateLimit({
      windowMs: 60 * 60_000,
      max: 5,
      keyGenerator: (req) => (typeof (req as any).playerId === 'string' ? (req as any).playerId : getSafeIp(req)),
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({
          error: 'Ticket limit reached. Please wait before creating another support ticket.',
        });
      },
    });
