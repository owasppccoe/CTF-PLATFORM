import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { supabase } from '../lib/supabase';
import {
  sha256,
  timingSafeEqual,
  generateToken,
  hashPassword,
  verifyPassword,
} from '../lib/crypto';
import { authenticator } from 'otplib';
import qrcode from 'qrcode';
import { adminLoginLimiter } from '../middleware/rateLimiter';
import { requireAdminAuth, AdminRequest, logAdminAction } from '../middleware/adminAuth';

const router = Router();

const ADMIN_SESSION_TTL_HOURS = Math.max(Number(process.env.ADMIN_SESSION_TTL_HOURS) || 4, 1);
const APP_NAME = process.env.APP_NAME || 'Mini CTF Platform';

// ── Schemas ──────────────────────────────────────────────────────────────────

const loginSchema = z.object({
  email: z.string().trim().min(1),
  password: z.string().min(1),
  totp_code: z.string().optional(),
});

const createAdminSchema = z.object({
  email: z.string().trim().min(1),
  password: z.string().min(12),
});

// ── Helper ───────────────────────────────────────────────────────────────────

function adminSessionExpiresAt(): string {
  const d = new Date();
  d.setHours(d.getHours() + ADMIN_SESSION_TTL_HOURS);
  return d.toISOString();
}

// ── Routes ───────────────────────────────────────────────────────────────────

/**
 * POST /api/admin/auth/login
 *
 * Email + argon2id password verification.
 * Rate limit: 5 / 15 min per IP (strictest in the system).
 */
router.post(
  '/login',
  adminLoginLimiter,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parseResult = loginSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({ error: 'Invalid request body' });
        return;
      }

      const { email, password, totp_code } = parseResult.data;
      const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
      const GENERIC_ERROR = 'Invalid credentials';

      const { data: admin, error } = await supabase
        .from('admins')
        .select('id, password_hash, totp_secret, totp_enabled')
        .eq('email', email.toLowerCase())
        .maybeSingle();

      if (error || !admin) {
        // Still run a dummy comparison to prevent timing oracle
        await hashPassword('dummy-comparison-password');
        res.status(401).json({ error: GENERIC_ERROR });
        return;
      }

      const passwordOk = await verifyPassword(admin.password_hash, password);
      if (!passwordOk) {
        res.status(401).json({ error: GENERIC_ERROR });
        return;
      }

      // SEC-003: 2FA / TOTP check if enabled
      if (admin.totp_enabled) {
        if (!totp_code) {
          res.status(200).json({ totp_required: true, message: 'TOTP authentication code required' });
          return;
        }

        const validTotp = authenticator.check(totp_code.trim(), admin.totp_secret || '');
        if (!validTotp) {
          res.status(401).json({ error: 'Invalid 2FA authentication code' });
          return;
        }
      }

      // Issue admin session
      const token = generateToken();
      const tokenHash = sha256(token);
      const expiresAt = adminSessionExpiresAt();

      const { error: sessionError } = await supabase.from('admin_sessions').insert({
        admin_id: admin.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
        ip,
        user_agent: req.headers['user-agent'] ?? '',
      });

      if (sessionError) {
        res.status(500).json({ error: 'Failed to create admin session' });
        return;
      }

      await logAdminAction(admin.id, 'admin.login', ip);

      res.status(200).json({ token, expires_at: expiresAt, totp_enabled: !!admin.totp_enabled });
    } catch (err: any) {
      console.error('[Admin Login Error]', err);
      res.status(500).json({ error: 'Authentication service temporarily unavailable' });
    }
  }
);

/**
 * POST /api/admin/auth/setup-totp
 * Generate a new TOTP secret & QR code for the authenticated admin
 */
router.post('/setup-totp', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { data: admin } = await supabase
      .from('admins')
      .select('id, email, totp_enabled')
      .eq('id', req.adminId!)
      .single();

    if (!admin) {
      res.status(404).json({ error: 'Admin not found' });
      return;
    }

    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(admin.email, APP_NAME, secret);
    const qrCodeUrl = await qrcode.toDataURL(otpauthUrl);

    // Save secret temporarily (not enabled yet until verified)
    await supabase.from('admins').update({ totp_secret: secret }).eq('id', admin.id);

    res.json({ secret, qrCodeUrl });
  } catch (err: any) {
    console.error('[Setup TOTP Error]', err);
    res.status(500).json({ error: 'Failed to generate 2FA setup' });
  }
});

/**
 * POST /api/admin/auth/verify-totp
 * Verify submitted TOTP token and enable 2FA
 */
router.post('/verify-totp', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const { code } = req.body;
    if (!code || typeof code !== 'string') {
      res.status(400).json({ error: 'Verification code required' });
      return;
    }

    const { data: admin } = await supabase
      .from('admins')
      .select('id, totp_secret')
      .eq('id', req.adminId!)
      .single();

    if (!admin?.totp_secret) {
      res.status(400).json({ error: 'No 2FA secret found. Run setup first.' });
      return;
    }

    const isValid = authenticator.check(code.trim(), admin.totp_secret);
    if (!isValid) {
      res.status(400).json({ error: 'Invalid 2FA code. Please try again.' });
      return;
    }

    await supabase.from('admins').update({ totp_enabled: true }).eq('id', admin.id);
    await logAdminAction(admin.id, 'admin.totp_enabled', req.ip ?? '');

    res.json({ message: '2FA enabled successfully', totp_enabled: true });
  } catch (err: any) {
    console.error('[Verify TOTP Error]', err);
    res.status(500).json({ error: 'Failed to verify 2FA code' });
  }
});

/**
 * POST /api/admin/auth/disable-totp
 * Disable 2FA with password verification
 */
router.post('/disable-totp', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password required to disable 2FA' });
      return;
    }

    const { data: admin } = await supabase
      .from('admins')
      .select('id, password_hash')
      .eq('id', req.adminId!)
      .single();

    if (!admin) {
      res.status(404).json({ error: 'Admin not found' });
      return;
    }

    const passwordOk = await verifyPassword(admin.password_hash, password);
    if (!passwordOk) {
      res.status(401).json({ error: 'Invalid password' });
      return;
    }

    await supabase.from('admins').update({ totp_enabled: false, totp_secret: null }).eq('id', admin.id);
    await logAdminAction(admin.id, 'admin.totp_disabled', req.ip ?? '');

    res.json({ message: '2FA disabled successfully', totp_enabled: false });
  } catch (err: any) {
    console.error('[Disable TOTP Error]', err);
    res.status(500).json({ error: 'Failed to disable 2FA' });
  }
});

/**
 * POST /api/admin/auth/logout
 */
router.post('/logout', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(400).json({ error: 'Missing authorization header' });
      return;
    }
    const token = authHeader.slice(7);
    const tokenHash = sha256(token);

    await supabase
      .from('admin_sessions')
      .update({ revoked: true, revoked_reason: 'logout' })
      .eq('token_hash', tokenHash);

    res.status(200).json({ message: 'Admin logged out' });
  } catch (err: any) {
    console.error('[Admin Logout Error]', err);
    res.status(500).json({ error: 'Failed to log out' });
  }
});

/**
 * POST /api/admin/auth/create
 *
 * Initial bootstrap admin account creation.
 * Strict security:
 * - Blocked unconditionally if any admin already exists in the database.
 * - If ADMIN_BOOTSTRAP_SECRET is configured, requires secret match.
 * - Rate limited.
 */
router.post('/create', adminLoginLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    // Fail closed immediately in production when ADMIN_BOOTSTRAP_SECRET is unset
    const bootstrapSecret = process.env.ADMIN_BOOTSTRAP_SECRET;
    if (process.env.NODE_ENV === 'production' && !bootstrapSecret) {
      res.status(403).json({
        error: 'Bootstrap endpoint is disabled in production without ADMIN_BOOTSTRAP_SECRET. Use the CLI script instead.',
      });
      return;
    }
    if (bootstrapSecret) {
      const rawProvided = req.headers['x-admin-bootstrap-secret'] ?? (req.body as any)?.bootstrap_secret;
      const providedSecret = typeof rawProvided === 'string' ? rawProvided : '';
      if (!providedSecret || !timingSafeEqual(providedSecret, bootstrapSecret)) {
        res.status(403).json({ error: 'Invalid or missing bootstrap secret' });
        return;
      }
    }

    const { count, error: countError } = await supabase
      .from('admins')
      .select('*', { count: 'exact', head: true });

    if (countError) {
      res.status(500).json({ error: 'Database check failed' });
      return;
    }

    const adminCount = count ?? 0;
    if (adminCount > 0) {
      res.status(403).json({
        error: 'Admin account already exists. Please use the CLI script or login as an existing admin to manage accounts.',
      });
      return;
    }

    const parseResult = createAdminSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Password must be at least 12 characters' });
      return;
    }

    const { email, password } = parseResult.data;
    const passwordHash = await hashPassword(password);

    const { data: admin, error } = await supabase
      .from('admins')
      .insert({ email: email.toLowerCase(), password_hash: passwordHash })
      .select('id, email')
      .single();

    if (error) {
      res.status(500).json({ error: 'Failed to create admin' });
      return;
    }

    res.status(201).json({
      admin,
      message: 'Primary admin account initialized successfully.',
    });
  } catch (err: any) {
    console.error('[Admin Create Error]', err);
    res.status(500).json({ error: 'Failed to create admin account' });
  }
});

/**
 * POST /api/admin/auth/invite
 * Authenticated admins can create additional admin accounts.
 */
router.post('/invite', requireAdminAuth, async (req: AdminRequest, res: Response): Promise<void> => {
  try {
    const parseResult = createAdminSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Valid email and password (minimum 12 chars) required' });
      return;
    }

    const { email, password } = parseResult.data;
    const passwordHash = await hashPassword(password);

    const { data: admin, error } = await supabase
      .from('admins')
      .insert({ email: email.toLowerCase(), password_hash: passwordHash })
      .select('id, email')
      .single();

    if (error) {
      if ((error as any).code === '23505') {
        res.status(409).json({ error: 'An admin account with that email already exists' });
        return;
      }
      console.error('[Admin Invite DB Error]', error.message);
      res.status(500).json({ error: 'Failed to create admin' });
      return;
    }

    await logAdminAction(req.adminId!, 'admin.create', req.ip ?? '', {
      targetTable: 'admins',
      targetId: admin.id,
      metadata: { email: admin.email },
    });

    res.status(201).json({ admin, message: 'Admin account created successfully' });
  } catch (err: any) {
    console.error('[Admin Invite Error]', err);
    res.status(500).json({ error: 'Failed to create admin' });
  }
});

export default router;
