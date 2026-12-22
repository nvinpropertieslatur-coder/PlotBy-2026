// @ts-nocheck
const fs = require('fs');
const path = require('path');

// Auto-load .env file if present
const envFilePath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envFilePath)) {
  const envContent = fs.readFileSync(envFilePath, 'utf8');
  for (const line of envContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

const http = require('http');
const crypto = require('crypto');
const { parse } = require('url');
const { normalizePhone } = require('./otpStore');
const whatsappService = require('./whatsappService');
const supabaseAuthService = require('./supabaseAuthService');

const PORT = parseInt(process.env.PORT, 10) || 3001;
const HOST = process.env.HOST || '0.0.0.0';
const DASHBOARD_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const dashboardSessions = new Map();
const dashboardLoginAttempts = new Map();
//rate-limit map
const otpSendAttempts = new Map();
const OTP_RESEND_COOLDOWN_MS = 30000;
const OTP_MAX_HOURLY_REQUESTS = 6;
const OTP_MAX_VERIFY_ATTEMPTS = 5;
const OTP_EXPIRY_MS = 5 * 60 * 1000;
const otpVerifyAttempts = new Map();

function checkRateLimit(phone) {
  const now = Date.now();
  const record = otpSendAttempts.get(phone);
  if (!record) return { allowed: true, recent: [] };
  const recent = record.requests.filter(timestamp => now - timestamp < 60 * 60 * 1000);
  const waitMs = OTP_RESEND_COOLDOWN_MS - (now - record.lastSentAt);
  if (waitMs > 0) {
    const secondsRemaining = Math.ceil(waitMs / 1000);
    return { allowed: false, code: 'COOLDOWN_ACTIVE', secondsRemaining, message: `Please wait ${secondsRemaining} seconds before requesting another OTP.` };
  }
  if (recent.length >= OTP_MAX_HOURLY_REQUESTS) {
    return { allowed: false, code: 'HOURLY_LIMIT_EXCEEDED', message: 'Too many OTP requests for this number. Please try again after an hour.' };
  }
  return { allowed: true, recent };
}

function recordOtpSend(phone, recent) {
  const now = Date.now();
  otpSendAttempts.set(phone, { lastSentAt: now, requests: [...recent, now] });
  otpVerifyAttempts.set(phone, { startedAt: now, attempts: 0 });
}

function allowOtpVerification(phone) {
  const now = Date.now();
  let record = otpVerifyAttempts.get(phone);
  if (!record || now - record.startedAt > OTP_EXPIRY_MS) {
    record = { startedAt: now, attempts: 0 };
    otpVerifyAttempts.set(phone, record);
  }
  if (record.attempts >= OTP_MAX_VERIFY_ATTEMPTS) return false;
  record.attempts += 1;
  return true;
}

function isLocalDashboardRequest(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const { protocol, hostname } = new URL(origin);
    const localHost = ['localhost', '127.0.0.1', '::1'].includes(hostname);
    const remote = req.socket.remoteAddress || '';
    const localPeer = remote === '::1' || remote.startsWith('127.') || remote.startsWith('::ffff:127.');
    return protocol === 'http:' && localHost && localPeer;
  } catch {
    return false;
  }
}

function sendDashboardJson(req, res, statusCode, data) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': req.headers.origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function readDashboardCookie(req) {
  const cookies = String(req.headers.cookie || '').split(';');
  const value = cookies.map(part => part.trim()).find(part => part.startsWith('plotby_dashboard_session='));
  const token = value?.slice('plotby_dashboard_session='.length);
  return token && /^[a-f0-9]{64}$/i.test(token) ? token : null;
}

function getDashboardSession(req) {
  const token = readDashboardCookie(req);
  if (!token) return null;
  const session = dashboardSessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    dashboardSessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function dashboardCookie(token, maxAge = 8 * 60 * 60) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `plotby_dashboard_session=${token}; HttpOnly; SameSite=Lax; Path=/api/dashboard; Max-Age=${maxAge}${secure}`;
}

function sendDashboardPreflight(req, res) {
  if (!isLocalDashboardRequest(req) || process.env.NODE_ENV === 'production') {
    res.writeHead(403, { 'Content-Length': '0' });
    return res.end();
  }
  res.writeHead(204, {
    'Access-Control-Allow-Origin': req.headers.origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin',
  });
  res.end();
}

function safeCredentialMatch(provided, expected) {
  const left = Buffer.from(String(provided || ''));
  const right = Buffer.from(String(expected || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Helper to parse JSON request bodies
**/
function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
      if (body.length > 1e6) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Helper to send JSON responses
 */
function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

/**
 * Main request router
 */
async function handleRequest(req, res) {
  if (req.url?.startsWith('/api/dashboard/')) {
    if (req.method === 'OPTIONS') return sendDashboardPreflight(req, res);
    if (!isLocalDashboardRequest(req) || process.env.NODE_ENV === 'production') {
      return sendJson(res, 403, { error: 'The V1 dashboard is available only from a local development browser.' });
    }
  }
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  const parsedUrl = parse(req.url, true);
  const pathname = parsedUrl.pathname;

  try {
    // ===================================================
    // GET /api/health
    // ===================================================
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'ok',
        service: 'plotby-whatsapp-auth',
        fast2smsConfigured: whatsappService.isConfigured(),
        supabaseConfigured: Boolean(supabaseAuthService.publicClient),
        supabaseAdminConfigured: Boolean(supabaseAuthService.adminClient),
        timestamp: new Date().toISOString()
      });
    }
    // Local-only dashboard access for V1. Credentials stay on the server and
    // the browser receives only an HTTP-only session cookie.
    if (pathname.startsWith('/api/dashboard/')) {
      if (req.method === 'POST' && pathname === '/api/dashboard/login') {
        const configuredUser = process.env.PLOTBY_DASHBOARD_USER_ID || '';
        const configuredPassword = process.env.PLOTBY_DASHBOARD_PASSWORD || '';
        if (!configuredUser || !configuredPassword) {
          return sendDashboardJson(req, res, 503, { error: 'Set PLOTBY_DASHBOARD_USER_ID and PLOTBY_DASHBOARD_PASSWORD in the root .env for local development.' });
        }
        const ip = req.socket.remoteAddress || 'local';
        const attempt = dashboardLoginAttempts.get(ip) || { count: 0, expiresAt: 0 };
        if (attempt.expiresAt > Date.now() && attempt.count >= 8) {
          return sendDashboardJson(req, res, 429, { error: 'Too many login attempts. Wait one minute and try again.' });
        }
        const body = await parseJsonBody(req);
        const userMatches = safeCredentialMatch(body.userId, configuredUser);
        const passwordMatches = safeCredentialMatch(body.password, configuredPassword);
        const valid = userMatches && passwordMatches;
        if (!valid) {
          const next = attempt.expiresAt > Date.now() ? attempt : { count: 0, expiresAt: Date.now() + 60_000 };
          next.count += 1;
          dashboardLoginAttempts.set(ip, next);
          return sendDashboardJson(req, res, 401, { error: 'Invalid User ID or password.' });
        }
        dashboardLoginAttempts.delete(ip);
        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = Date.now() + DASHBOARD_SESSION_TTL_MS;
        dashboardSessions.set(token, { userId: configuredUser, expiresAt });
        res.setHeader('Set-Cookie', dashboardCookie(token));
        return sendDashboardJson(req, res, 200, { authenticated: true, userId: configuredUser, expiresAt });
      }

      if (req.method === 'GET' && pathname === '/api/dashboard/session') {
        const session = getDashboardSession(req);
        if (!session) return sendDashboardJson(req, res, 401, { authenticated: false, error: 'Dashboard session expired. Sign in again.' });
        return sendDashboardJson(req, res, 200, { authenticated: true, userId: session.userId, expiresAt: session.expiresAt });
      }

      if (req.method === 'GET' && pathname === '/api/dashboard/notifications') {
        if (!getDashboardSession(req)) return sendDashboardJson(req, res, 401, { error: 'Dashboard session expired. Sign in again.' });
        let unsubscribe;
        try {
          unsubscribe = supabaseAuthService.subscribeDashboardPropertyInserts(property => {
            if (!res.writableEnded) res.write(`event: property-submitted\ndata: ${JSON.stringify(property)}\n\n`);
          });
        } catch (streamError) {
          return sendDashboardJson(req, res, 503, { error: streamError.message || 'Property notifications are unavailable.' });
        }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, no-transform',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
          'Access-Control-Allow-Origin': req.headers.origin,
          'Access-Control-Allow-Credentials': 'true',
          'Vary': 'Origin',
        });
        res.write('event: ready\ndata: {}\n\n');
        const heartbeat = setInterval(() => { if (!res.writableEnded) res.write(': keep-alive\n\n'); }, 25000);
        res.on('close', () => { clearInterval(heartbeat); unsubscribe?.(); });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/dashboard/logout') {
        const session = getDashboardSession(req);
        if (session) dashboardSessions.delete(session.token);
        res.setHeader('Set-Cookie', dashboardCookie('', 0));
        return sendDashboardJson(req, res, 200, { authenticated: false });
      }

      if (req.method === 'GET' && pathname === '/api/dashboard/properties') {
        if (!getDashboardSession(req)) return sendDashboardJson(req, res, 401, { error: 'Dashboard session expired. Sign in again.' });
        try {
          const result = await supabaseAuthService.getDashboardProperties();
          return sendDashboardJson(req, res, 200, result);
        } catch (databaseError) {
          return sendDashboardJson(req, res, 502, { error: databaseError.message || 'Supabase property query failed.' });
        }
      }

      const actionMatch = /^\/api\/dashboard\/properties\/([^/]+)\/actions$/.exec(pathname);
      if (actionMatch) {
        const session = getDashboardSession(req);
        if (!session) return sendDashboardJson(req, res, 401, { error: 'Dashboard session expired. Sign in again.' });
        if (req.method !== 'POST') return sendDashboardJson(req, res, 405, { error: 'Use POST for property management actions.' });
        let propertyId;
        try { propertyId = decodeURIComponent(actionMatch[1]); }
        catch { return sendDashboardJson(req, res, 400, { error: 'Invalid property ID.' }); }
        let body;
        try { body = await parseJsonBody(req); }
        catch (error) { return sendDashboardJson(req, res, 400, { error: error.message || 'Invalid request body.' }); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return sendDashboardJson(req, res, 400, { error: 'A JSON object is required.' });
        }
        try {
          const result = await supabaseAuthService.manageDashboardProperty({
            id: propertyId,
            sourceTable: body.sourceTable,
            action: body.action,
            checklist: body.checklist,
            verifiedBy: body.verifiedBy,
            rejectionReason: body.rejectionReason,
            updates: body.updates,
          });
          return sendDashboardJson(req, res, 200, { success: true, ...result });
        } catch (managementError) {
          return sendDashboardJson(req, res, managementError.status || 502, { error: managementError.message || 'Property action failed.' });
        }
      }

      return sendDashboardJson(req, res, 404, { error: 'Dashboard route not found.' });
    }

    // ===================================================
    // POST /api/auth/whatsapp/send-otp
    // ===================================================
    if (req.method === 'POST' && pathname === '/api/auth/whatsapp/send-otp') {
      const body = await parseJsonBody(req);
      const { phone } = body;

      if (!phone || typeof phone !== 'string') {
        return sendJson(res, 400, {
          success: false,
          error: 'Phone number is required.',
        });
      }

      const digits = normalizePhone(phone);
      if (digits.length < 10 || digits.length > 15) {
        return sendJson(res, 400, {
          success: false,
          error: 'Please enter a valid mobile number with country code (e.g. +91 9876543210).',
        });
      }

      // 1. Rate limiting check
      const rateLimit = checkRateLimit(digits);
      if (!rateLimit.allowed) {
        return sendJson(res, 429, {
          success: false,
          code: rateLimit.code,
          error: rateLimit.message,
          secondsRemaining: rateLimit.secondsRemaining,
        });
      }

      try {
        const sendResult = await whatsappService.sendOtp(phone);
        recordOtpSend(digits, rateLimit.recent || []);
        return sendJson(res, 200, {
          success: true,
          message: 'WhatsApp OTP submitted through Fast2SMS.',
          requestId: sendResult.messageId,
          cooldownSeconds: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000),
          expiresAt: new Date(Date.now() + OTP_EXPIRY_MS).toISOString(),
        });
      } catch (sendError) {
        return sendJson(res, sendError.status || 502, {
          success: false,
          error: sendError.message || 'Failed to deliver OTP through Fast2SMS.',
        });
      }
    }

    // ===================================================
    // POST /api/auth/whatsapp/verify-otp
    // ===================================================
    if (req.method === 'POST' && pathname === '/api/auth/whatsapp/verify-otp') {
      const body = await parseJsonBody(req);
      const { phone, otp } = body;

      if (!phone || !otp) {
        return sendJson(res, 400, {
          success: false,
          error: 'Both phone number and OTP are required.',
        });
      }

      const digits = normalizePhone(phone);
      const cleanedOtp = String(otp).trim();

      if (!/^\d{6}$/.test(cleanedOtp)) {
        return sendJson(res, 400, {
          success: false,
          error: 'OTP must be a 6-digit numeric code.',
        });
      }

      if (!allowOtpVerification(digits)) {
        return sendJson(res, 429, {
          success: false,
          code: 'MAX_ATTEMPTS_EXCEEDED',
          error: 'Too many incorrect OTP attempts. Request a new code and try again.',
        });
      }

      let verification;
      try {
        verification = await whatsappService.verifyOtp(phone, cleanedOtp);
      } catch (verifyError) {
        return sendJson(res, verifyError.status || 502, {
          success: false,
          error: verifyError.message || 'Fast2SMS could not verify this OTP.',
        });
      }

      if (!verification.success) {
        return sendJson(res, 400, {
          success: false,
          code: 'INVALID_OR_EXPIRED_OTP',
          error: verification.message,
          attemptsRemaining: Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - (otpVerifyAttempts.get(digits)?.attempts || 0)),
        });
      }
      otpVerifyAttempts.delete(digits);

      // 2. Authenticate or create user in Supabase
      try {
        const authResult = await supabaseAuthService.authenticateUserByPhone(phone);

        return sendJson(res, 200, {
          success: true,
          message: 'Verification successful.',
          user: authResult.user,
          session: authResult.session,
          isNewUser: authResult.isNewUser,
          notice: authResult.notice,
        });
      } catch (authError) {
        console.error('[verify-otp] Supabase auth error:', authError.message);
        return sendJson(res, 500, {
          success: false,
          error: 'OTP verified, but authentication session could not be established. Please try again.',
        });
      }
    }

    // 404 for unknown endpoints
    return sendJson(res, 404, {
      success: false,
      error: 'Not Found',
    });
  } catch (err) {
    console.error('[server error]', err);
    return sendJson(res, 500, {
      success: false,
      error: 'Internal server error',
    });
  }
}

const server = http.createServer(handleRequest);

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`PlotBy authentication server listening on http://${HOST}:${PORT}`);
    console.log(`- Health check (Local): http://127.0.0.1:${PORT}/api/health`);
    console.log(`- Health check (Wi-Fi LAN / Phone): http://192.168.29.205:${PORT}/api/health`);
    console.log(`- Fast2SMS WhatsApp OTP configured: ${whatsappService.isConfigured() ? 'YES' : 'NO (Smart OTP ID and explicit WhatsApp channel configuration are required)'}`);
  });
}

module.exports = {
  server,
  handleRequest,
};
