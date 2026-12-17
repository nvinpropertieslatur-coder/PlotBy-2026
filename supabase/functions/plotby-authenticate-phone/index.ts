import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const AUTH_FLOW_VERSION = 'auth-session-diagnostics-v2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizePhone(value: string) {
  return `+${value.replace(/\D/g, '')}`;
}

function safeErrorMessage(value: unknown) {
  const message = value instanceof Error ? value.message : String(value || 'Unknown error');

  return message
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted token]')
    .replace(/\b(?:sb_secret|service_role|sk_live|sk_test)_[A-Za-z0-9_-]{12,}\b/gi, '[redacted key]')
    .replace(/\+?\d[\d\s()-]{7,}\d/g, '[redacted number]')
    .replace(/\b\d{6,}\b/g, '[redacted]')
    .slice(0, 240);
}

function userFacingAuthError(step: string, error: unknown) {
  const detail = safeErrorMessage(error);

  if (
    step === 'supabase-session-creation' &&
    /phone.{0,40}(disabled|not enabled)|provider.{0,40}disabled/i.test(detail)
  ) {
    return 'Supabase Phone authentication is disabled. Enable the Phone provider in Authentication settings, then request a fresh WhatsApp OTP.';
  }

  return `Authentication failed during ${step}: ${detail}`;
}

async function findUserByPhone(
  admin: ReturnType<typeof createClient>,
  phone: string,
) {
  const { data: profile, error: profileError } = await admin
    .from('users')
    .select('id')
    .eq('phone', phone)
    .maybeSingle();

  if (!profileError && profile?.id) {
    const { data, error } = await admin.auth.admin.getUserById(profile.id);

    if (
      !error &&
      data.user?.phone &&
      normalizePhone(data.user.phone) === phone
    ) {
      return data.user;
    }
  }

  const pageSize = 1000;

  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: pageSize,
    });

    if (error) throw error;

    const match = data.users.find(
      (user) => user.phone && normalizePhone(user.phone) === phone,
    );

    if (match) return match;

    if (data.users.length < pageSize) return null;
  }
}

function logAuthStep(
  step: string,
  otpLength: number,
  responseSuccess: boolean,
  error?: unknown,
  details: Record<string, unknown> = {},
) {
  const entry = {
    functionName: 'plotby-authenticate-phone',
    authFlowVersion: AUTH_FLOW_VERSION,
    step,
    httpStatus: (error as { status?: number } | undefined)?.status ?? null,
    responseSuccess,
    errorMessage: error ? safeErrorMessage(error) : null,
    otpLength,
    ...details,
  };

  (responseSuccess ? console.info : console.error)(
    'WhatsApp auth diagnostic',
    entry,
  );
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return json(405, {
      success: false,
      error: 'Method not allowed.',
    });
  }

  let body: { phone?: unknown; otp?: unknown };

  try {
    body = await request.json();
  } catch {
    return json(400, {
      success: false,
      error: 'Request body must be valid JSON.',
    });
  }

  const phoneInput = typeof body.phone === 'string' ? body.phone : '';
  const digits = phoneInput.replace(/\D/g, '');
  const otp = typeof body.otp === 'string' ? body.otp : '';

  if (!/^[6-9]\d{9}$/.test(digits)) {
    return json(400, {
      success: false,
      code: 'INVALID_PHONE',
      error: 'Enter a valid Indian mobile number.',
    });
  }

  if (!/^\d{6}$/.test(otp)) {
    return json(400, {
      success: false,
      code: 'INVALID_OTP_FORMAT',
      error: 'Enter the 6-digit OTP.',
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    console.error(
      'Missing Supabase URL, service role key, or anon key secret.',
    );

    return json(500, {
      success: false,
      error: 'Authentication is not configured on the server.',
    });
  }

  const verificationPhone = digits;
  const phone = `+91${digits}`;
  // Internal email identity lets Supabase issue a session through email/password
  // when the built-in Phone sign-in provider is disabled. OTP is still verified by Fast2SMS.
  const authEmail = `plotby-${digits}@auth.plotby.app`;

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const publicClient = createClient(supabaseUrl, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  let failureStep = 'otp-verifier-request';
  let authUserFound = false;
  let authUserCreated = false;
  let accessTokenPresent = false;
  let accessTokenFormatValid = false;
  let refreshTokenPresent = false;

  try {
    // Step 1: Verify OTP using Fast2SMS Supabase function.

    const verifyResponse = await fetch(
      `${supabaseUrl}/functions/v1/plotby-verify-otp`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({
          phone: verificationPhone,
          otp,
        }),
      },
    );

    const verification = await verifyResponse.json().catch(() => null);

    console.info('OTP verifier response received', {
      functionName: 'plotby-verify-otp',
      authFlowVersion: AUTH_FLOW_VERSION,
      httpStatus: verifyResponse.status,
      responseSuccess: verification?.success === true,
      errorMessage:
        verification?.success === true
          ? null
          : safeErrorMessage(
              verification?.error ||
                verification?.message ||
                'Verifier returned success=false.',
            ),
      step: 'fast2sms-verification',
      otpLength: otp.length,
    });

    if (verification?.success !== true) {
      return json(
        verifyResponse.status >= 400 && verifyResponse.status < 500
          ? verifyResponse.status
          : 400,
        {
          success: false,
          code: verification?.code || 'INVALID_OR_EXPIRED_OTP',
          error:
            verification?.error ||
            verification?.message ||
            'Invalid or expired OTP.',
          step: 'fast2sms-verification',
        },
      );
    }

    // Step 2: Find existing Supabase Auth user.

    failureStep = 'auth-user-lookup';

    let user = await findUserByPhone(admin, phone);

    authUserFound = Boolean(user);

    logAuthStep(failureStep, otp.length, true, undefined, {
      userFound: Boolean(user),
    });

    let isNewUser = false;

    // FIXED: Temporary password is now 40 characters,
    // below Supabase's 72-character password limit.

    const oneTimePassword = `${crypto.randomUUID()}!aA9`;

    // Step 3: Create user if the user does not exist.

    if (!user) {
      failureStep = 'auth-user-create';

      const { data, error } = await admin.auth.admin.createUser({
        email: authEmail,
        email_confirm: true,
        phone,
        password: oneTimePassword,
        phone_confirm: true,
        user_metadata: {
          phone,
          auth_provider: 'whatsapp',
        },
      });

      if (error) {
        // If another request created this user simultaneously,
        // retrieve the existing user.

        user = await findUserByPhone(admin, phone);

        if (!user) throw error;
      } else {
        user = data.user;
        isNewUser = true;
        authUserCreated = true;
      }

      authUserFound = Boolean(user);

      logAuthStep(
        failureStep,
        otp.length,
        Boolean(user),
        user ? undefined : error,
        {
          userAvailable: Boolean(user),
          created: authUserCreated,
          existingUserRecoveredAfterCreateConflict: Boolean(
            error && user && !isNewUser,
          ),
        },
      );
    } else {
      logAuthStep('auth-user-create', otp.length, true, undefined, {
        created: false,
        reusedExisting: true,
      });
    }

    if (!user) {
      throw new Error('Auth user could not be created or retrieved.');
    }

    // Step 4: Synchronize public.users profile.
    // Profile sync is optional and does not block authentication.

    try {
      const { error: profileError } = await admin
        .from('users')
        .upsert(
          {
            id: user.id,
            phone,
          },
          {
            onConflict: 'id',
          },
        );

      if (profileError) {
        console.warn('WhatsApp profile mirror sync failed', {
          functionName: 'plotby-authenticate-phone',
          errorMessage: safeErrorMessage(profileError.message),
          step: 'optional-profile-sync',
          otpLength: otp.length,
        });
      }
    } catch (profileError) {
      console.warn('WhatsApp profile mirror sync failed', {
        functionName: 'plotby-authenticate-phone',
        errorMessage: safeErrorMessage(profileError),
        step: 'optional-profile-sync',
        otpLength: otp.length,
      });
    }

    // Step 5: Update temporary password.

    failureStep = 'auth-password-update';

    const { error: passwordError } =
      await admin.auth.admin.updateUserById(user.id, {
        email: authEmail,
        email_confirm: true,
        password: oneTimePassword,
        phone_confirm: true,
      });

    if (passwordError) throw passwordError;

    logAuthStep(failureStep, otp.length, true);

    // Step 6: Create Supabase session.

    failureStep = 'supabase-session-creation';

    const {
      data: signInData,
      error: signInError,
    } = await publicClient.auth.signInWithPassword({
      email: authEmail,
      password: oneTimePassword,
    });

    if (signInError || !signInData.session) {
      throw signInError || new Error('Supabase did not issue a session.');
    }

    const accessToken = signInData.session.access_token;
    const refreshToken = signInData.session.refresh_token;

    accessTokenPresent =
      typeof accessToken === 'string' && accessToken.length > 0;

    accessTokenFormatValid =
      typeof accessToken === 'string' &&
      accessToken.split('.').length === 3;

    refreshTokenPresent =
      typeof refreshToken === 'string' && refreshToken.length > 0;

    if (!accessTokenFormatValid || !refreshTokenPresent) {
      throw new Error('Supabase Auth returned an incomplete session.');
    }

    logAuthStep(failureStep, otp.length, true, undefined, {
      accessTokenPresent: true,
      accessTokenFormatValid,
      refreshTokenPresent,
    });

    // Step 7: Return session to Expo app.

    const successBody = {
      success: true,
      authFlowVersion: AUTH_FLOW_VERSION,
      message: 'OTP verified and Supabase sign-in completed.',
      user: {
        id: signInData.user.id,
        phone: signInData.user.phone,
      },
      session: {
        access_token: accessToken,
        refresh_token: refreshToken,
      },
      isNewUser,
    };

    console.info('WhatsApp auth final response', {
      functionName: 'plotby-authenticate-phone',
      authFlowVersion: AUTH_FLOW_VERSION,
      step: 'final-response-to-expo',
      httpStatus: 200,
      responseSuccess: true,
      errorMessage: null,
      otpLength: otp.length,
      hasUser: Boolean(successBody.user.id),
      accessTokenPresent: true,
      accessTokenFormatValid,
      refreshTokenPresent,
    });

    return json(200, successBody);
  } catch (error) {
    const errorMessage = userFacingAuthError(failureStep, error);

    logAuthStep(failureStep, otp.length, false, error);

    const failureBody = {
      success: false,
      authFlowVersion: AUTH_FLOW_VERSION,
      code: 'AUTH_SESSION_FAILED',
      step: failureStep,
      error: errorMessage,
    };

    console.error('WhatsApp auth final response', {
      functionName: 'plotby-authenticate-phone',
      authFlowVersion: AUTH_FLOW_VERSION,
      step: 'final-response-to-expo',
      httpStatus: 500,
      responseSuccess: false,
      errorMessage: safeErrorMessage(errorMessage),
      failureStep,
      otpLength: otp.length,
      hasUser: authUserFound,
      userCreated: authUserCreated,
      accessTokenPresent,
      accessTokenFormatValid,
      refreshTokenPresent,
    });

    return json(500, failureBody);
  }
});