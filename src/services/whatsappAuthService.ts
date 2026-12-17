import { supabase } from '../lib/supabase';

export type SendWhatsAppOtpResult = {
  success: boolean;
  message?: string;
  cooldownSeconds?: number;
  error?: string;
  code?: string;
};

export type VerifyWhatsAppOtpResult = {
  success: boolean;
  message?: string;
  user?: { id: string; phone?: string };
  session?: { access_token: string; refresh_token: string };
  isNewUser?: boolean;
  error?: string;
  code?: string;
  step?: string;
  authFlowVersion?: string;
};

type FunctionPayload = {
  success?: boolean;
  message?: string;
  error?: string;
  code?: string;
  cooldownSeconds?: number;
  user?: VerifyWhatsAppOtpResult['user'];
  session?: VerifyWhatsAppOtpResult['session'];
  isNewUser?: boolean;
  step?: string;
  authFlowVersion?: string;
};

function redactSensitiveValues(message: string): string {
  return message
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted token]')
    .replace(/\b(?:sb_secret|service_role|sk_live|sk_test)_[A-Za-z0-9_-]{12,}\b/gi, '[redacted key]')
    .replace(/\+?\d[\d\s()-]{7,}\d/g, '[redacted number]')
    .replace(/\b\d{6,}\b/g, '[redacted]');
}

function getHttpStatus(error: unknown): number | null {
  return (error as { context?: Response } | null)?.context?.status ?? null;
}

async function getErrorPayload(error: unknown): Promise<FunctionPayload | null> {
  const context = (error as { context?: Response } | null)?.context;
  if (context && typeof context.json === 'function') {
    try {
      return await context.json();
    } catch {
      return null;
    }
  }
  return null;
}

async function functionErrorMessage(error: unknown, fallback: string, payload?: FunctionPayload | null): Promise<{ message: string; code?: string }> {
  const responsePayload = payload ?? await getErrorPayload(error);
  if (responsePayload?.error || responsePayload?.message) return { message: redactSensitiveValues(responsePayload.error || responsePayload.message || fallback), code: responsePayload.code };
  if (error instanceof Error) return { message: redactSensitiveValues(error.message) };
  if (typeof error === 'string') return { message: redactSensitiveValues(error) };
  return { message: fallback };
}

function normalizeIndianPhone(phone: string): { phone: string; valid: boolean } {
  const digits = phone.replace(/\D/g, '');
  const nationalNumber = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  const valid = /^[6-9]\d{9}$/.test(nationalNumber);
  // Fast2SMS Edge Functions use the national 10-digit phone value. The UI
  // can continue displaying +91; both send and verify share this payload.
  return { phone: valid ? nationalNumber : digits, valid };
}

function logFunctionResult(functionName: string, payload: FunctionPayload | null, otpLength: number, error?: unknown) {
  const rawMessage = payload?.error || payload?.message || (error instanceof Error ? error.message : '');
  const accessToken = payload?.session?.access_token;
  const refreshToken = payload?.session?.refresh_token;
  const log = error || payload?.success === false ? console.warn : console.info;
  log('[WhatsApp OTP] Edge Function response', {
    functionName,
    httpStatus: getHttpStatus(error),
    responseSuccess: payload?.success === true,
    errorMessage: rawMessage ? redactSensitiveValues(rawMessage) : null,
    step: payload?.step || (error ? 'edge-function-invocation' : 'edge-function-response'),
    authFlowVersion: payload?.authFlowVersion || null,
    otpLength,
    hasUser: Boolean(payload?.user?.id),
    accessTokenPresent: typeof accessToken === 'string' && accessToken.length > 0,
    accessTokenFormatValid: typeof accessToken === 'string' && accessToken.split('.').length === 3,
    refreshTokenPresent: typeof refreshToken === 'string' && refreshToken.length > 0,
  });
}

function hasValidSessionShape(payload: FunctionPayload | null | undefined): boolean {
  const accessToken = payload?.session?.access_token;
  const refreshToken = payload?.session?.refresh_token;
  return typeof accessToken === 'string' && accessToken.split('.').length === 3 &&
    typeof refreshToken === 'string' && refreshToken.length > 0;
}

/** Calls the deployed Fast2SMS-backed Supabase Edge Function. */
export async function sendWhatsAppOtp(phone: string): Promise<SendWhatsAppOtpResult> {
  const normalized = normalizeIndianPhone(phone);
  console.info('[WhatsApp OTP] Send request', { functionName: 'plotby-send-otp', otpLength: 0 });
  if (!normalized.valid) return { success: false, error: 'Enter a valid Indian mobile number.', code: 'INVALID_PHONE' };

  const { data, error } = await supabase.functions.invoke('plotby-send-otp', {
    body: { phone: normalized.phone },
  });

  if (error) {
    const errorPayload = await getErrorPayload(error);
    logFunctionResult('plotby-send-otp', errorPayload, 0, error);
    if (errorPayload?.success === true) {
      return { success: true, message: errorPayload.message || 'WhatsApp OTP sent successfully.', cooldownSeconds: errorPayload.cooldownSeconds || 60 };
    }
    const details = await functionErrorMessage(error, 'Unable to send OTP.', errorPayload);
    if (!errorPayload?.step && (getHttpStatus(error) === 404 || errorPayload?.code === 'NOT_FOUND')) {
      return {
        success: false,
        error: 'Supabase could not find plotby-send-otp. Confirm that this Edge Function is deployed in the project configured for this app.',
        code: 'NOT_FOUND',
      };
    }
    return { success: false, ...details, code: details.code || 'SEND_FAILED' };
  }
  logFunctionResult('plotby-send-otp', data, 0);
  if (!data?.success) {
    return {
      success: false,
      error: data?.error || data?.message || 'Unable to send OTP. Please try again.',
      code: data?.code,
    };
  }

  return {
    success: true,
    message: data.message || 'WhatsApp OTP sent successfully.',
    cooldownSeconds: 60,
  };
}

/**
 * This server function calls plotby-verify-otp, then creates/signs in the
 * Supabase Auth user and returns the resulting real Auth session.
 */
export async function verifyWhatsAppOtp(phone: string, otp: string): Promise<VerifyWhatsAppOtpResult> {
  const normalized = normalizeIndianPhone(phone);
  console.info('[WhatsApp OTP] Verify request', { functionName: 'plotby-authenticate-phone', otpLength: otp.length });
  if (!normalized.valid) return { success: false, error: 'Enter a valid Indian mobile number.', code: 'INVALID_PHONE' };

  const { data, error } = await supabase.functions.invoke('plotby-authenticate-phone', {
    body: { phone: normalized.phone, otp },
  });

  let errorPayload: FunctionPayload | null = null;
  if (error) {
    errorPayload = await getErrorPayload(error);
    logFunctionResult('plotby-authenticate-phone', errorPayload, otp.length, error);
    if (errorPayload?.success !== true && !errorPayload?.step && (getHttpStatus(error) === 404 || errorPayload?.code === 'NOT_FOUND')) {
      return {
        success: false,
        error: 'Supabase could not find plotby-authenticate-phone. This server function is required to verify the OTP and issue a real Supabase session. Deploy it to the project configured for this app.',
        code: 'NOT_FOUND',
        step: 'edge-function-invocation',
      };
    }
    if (errorPayload?.success !== true) {
      const details = await functionErrorMessage(error, 'Unable to verify OTP.', errorPayload);
      return {
        success: false,
        ...details,
        code: details.code || 'VERIFY_FAILED',
        step: errorPayload?.step || 'edge-function-invocation',
        authFlowVersion: errorPayload?.authFlowVersion,
      };
    }
  }

  const payload = errorPayload?.success === true ? errorPayload : data;
  logFunctionResult('plotby-authenticate-phone', payload, otp.length, error || undefined);
  if (payload?.success !== true) {
    return {
      success: false,
      error: payload?.error || payload?.message || (payload?.code === 'AUTH_SESSION_FAILED' && !payload.step
        ? 'The deployed authentication function returned AUTH_SESSION_FAILED without a failure step. Check the deployed function version and its Edge Function logs.'
        : 'Invalid or expired OTP. Please try again.'),
      code: payload?.code,
      step: payload?.step,
      authFlowVersion: payload?.authFlowVersion,
    };
  }

  if (!hasValidSessionShape(payload)) {
    return {
      success: false,
      error: 'The authentication function confirmed the OTP but did not return a valid Supabase session payload.',
      code: 'INVALID_SESSION_RESPONSE',
      step: 'session-response-validation',
      authFlowVersion: payload.authFlowVersion,
    };
  }

  return {
    success: true,
    message: payload.message || 'OTP verified successfully.',
    user: payload.user,
    session: payload.session,
    isNewUser: payload.isNewUser,
    step: payload.step,
    authFlowVersion: payload.authFlowVersion,
  };
}
