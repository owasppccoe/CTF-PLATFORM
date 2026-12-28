import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { globalLimiter } from './middleware/rateLimiter';

// Routes
import authRouter from './routes/auth';
import adminAuthRouter from './routes/adminAuth';
import adminRouter from './routes/admin';
import playerRouter from './routes/player';
import submissionsRouter from './routes/submissions';

// ── Process-level Crash Shields ────────────────────────────────────────────────
// Prevents any unhandled exception or async rejection from terminating the Node server
process.on('uncaughtException', (err) => {
  console.error('[CRITICAL] Uncaught Exception trapped:', err?.stack || err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[CRITICAL] Unhandled Promise Rejection trapped at:', promise, 'reason:', reason);
});

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

// ── Trust proxy (MUST be set before middlewares for correct IP extraction) ────
app.set('trust proxy', 1);

// ── Security Headers ──────────────────────────────────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
      },
    },
    hsts: {
      maxAge: 31_536_000,
      includeSubDomains: true,
      preload: true,
    },
  })
);

// ── CORS ──────────────────────────────────────────────────────────────────────
// Locked to origins configured in ALLOWED_ORIGIN (comma-separated) — never *
const allowedOriginEnv = process.env.ALLOWED_ORIGIN || '';
const allowedOrigins = allowedOriginEnv
  .split(',')
  .map(o => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (process.env.NODE_ENV === 'production' && allowedOrigins.length === 0) {
  console.warn(
    '[WARN] ALLOWED_ORIGIN is not set in production. All browser cross-origin requests will be blocked.'
  );
}

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      const isAllowed =
        allowedOrigins.includes(normalized) ||
        (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized));

      if (isAllowed) {
        return callback(null, true);
      }
      return callback(new Error('CORS request blocked'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ── Body Parsing ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── Global Rate Limit ─────────────────────────────────────────────────────────
app.use(globalLimiter);

// ── Health Check ──────────────────────────────────────────────────────────────
const healthHandler = (_req: express.Request, res: express.Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
};
app.get('/health', healthHandler);
app.get('/api/health', healthHandler);

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/auth', authRouter);
app.use('/api/admin/auth', adminAuthRouter);
app.use('/api/admin', adminRouter);
app.use('/api', playerRouter);
app.use('/api/submissions', submissionsRouter);

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ── Global Error Handler ──────────────────────────────────────────────────────
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err?.message === 'CORS request blocked') {
    res.status(403).json({ error: 'Origin not allowed by CORS' });
    return;
  }
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && (err as any)?.status === 400)) {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }
  if (err?.type === 'entity.too.large' || (err as any)?.status === 413) {
    res.status(413).json({ error: 'Request payload too large' });
    return;
  }
  console.error('[Unhandled Error]', err?.stack || err?.message || err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[CTF API] Running on port ${PORT} in ${process.env.NODE_ENV ?? 'development'} mode`);
  console.log(`[CTF API] CORS origin: ${allowedOrigins.length > 0 ? allowedOrigins.join(', ') : 'NONE (restricted)'}`);
});

export default app;
