// @ts-nocheck
const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');
const { normalizePhone } = require('./otpStore');

const dashboardEditablePropertyFields = {
  properties: [
    'agent_full_name', 'agent_contact_number', 'address', 'city', 'pincode', 'latitude', 'longitude',
    'total_area', 'length', 'width', 'rate_per_sqft', 'discount', 'total_amount', 'facing',
    'social_media_link', 'maha_rera_registered',
  ],
  agricultural_properties: [
    'title', 'contact_name', 'contact_number', 'contact_role', 'address', 'city', 'pincode',
    'latitude', 'longitude', 'total_area', 'area_unit', 'length', 'width', 'rate_per_unit',
    'discount_percent', 'total_amount', 'facing', 'land_type', 'road_access', 'water_sources',
    'agriculture_details', 'social_media_link', 'maha_rera_registered',
  ],
};
const dashboardNumericPropertyFields = new Set([
  'latitude', 'longitude', 'total_area', 'length', 'width', 'rate_per_sqft', 'rate_per_unit',
  'discount', 'discount_percent', 'total_amount',
]);

class SupabaseAuthService {
  constructor() {
    this.dashboardPropertyListeners = new Set();
    this.dashboardPropertyChannel = null;
    this.dashboardPropertyChannelClient = null;
    this.initClients();
  }

  initClients() {
    this.supabaseUrl = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '';
    this.serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    this.anonKey = process.env.SUPABASE_ANON_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
    this.jwtSecret = process.env.SUPABASE_JWT_SECRET || '';

    if (this.supabaseUrl && this.serviceRoleKey) {
      this.adminClient = createClient(this.supabaseUrl, this.serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
    } else {
      this.adminClient = null;
    }

    if (this.supabaseUrl && this.anonKey) {
      this.publicClient = createClient(this.supabaseUrl, this.anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
    } else {
      this.publicClient = null;
    }
  }

  async getDashboardProperties() {
    this.initClients();
    if (!this.adminClient) throw new Error('Supabase admin client is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the backend.');
    const read = async (table) => {
      const rows = [];
      const pageSize = 1000;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await this.adminClient.from(table).select('*')
          .order('created_at', { ascending: false }).range(offset, offset + pageSize - 1);
        if (error) throw new Error(`${table}: ${error.message}`);
        rows.push(...(data || []).map(row => ({ ...row, source_table: table })));
        if (!data || data.length < pageSize) break;
      }
      return rows;
    };
    const [regularResult, agricultureResult] = await Promise.allSettled([
      read('properties'),
      read('agricultural_properties'),
    ]);
    if (regularResult.status === 'rejected' && agricultureResult.status === 'rejected') {
      throw new Error(`${regularResult.reason.message}; ${agricultureResult.reason.message}`);
    }
    return {
      properties: [
        ...(regularResult.status === 'fulfilled' ? regularResult.value : []),
        ...(agricultureResult.status === 'fulfilled' ? agricultureResult.value : []),
      ].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))),
      errors: [regularResult, agricultureResult]
        .flatMap((result, index) => result.status === 'rejected'
          ? [index === 0 ? `properties: ${result.reason.message}` : `agricultural_properties: ${result.reason.message}`]
          : []),
    };
  }

  subscribeDashboardPropertyInserts(listener) {
    this.initClients();
    if (!this.adminClient) throw new Error('Supabase admin client is not configured.');
    this.dashboardPropertyListeners.add(listener);
    if (!this.dashboardPropertyChannel) {
      const client = this.adminClient;
      const channel = client.channel('plotby-dashboard-property-notifications')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'properties' }, payload => {
          const event = { ...payload.new, source_table: 'properties' };
          this.dashboardPropertyListeners.forEach(subscriber => subscriber(event));
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'agricultural_properties' }, payload => {
          const event = { ...payload.new, source_table: 'agricultural_properties' };
          this.dashboardPropertyListeners.forEach(subscriber => subscriber(event));
        });
      this.dashboardPropertyChannel = channel;
      this.dashboardPropertyChannelClient = client;
      channel.subscribe(status => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.warn('[Dashboard notifications] Realtime channel status:', status);
        }
      });
    }
    return () => {
      this.dashboardPropertyListeners.delete(listener);
      if (this.dashboardPropertyListeners.size === 0 && this.dashboardPropertyChannel) {
        const channel = this.dashboardPropertyChannel;
        this.dashboardPropertyChannel = null;
        const client = this.dashboardPropertyChannelClient;
        this.dashboardPropertyChannelClient = null;
        void client?.removeChannel(channel);
      }
    };
  }

  async manageDashboardProperty({ id, sourceTable, action, checklist, verifiedBy, rejectionReason, updates }) {
    this.initClients();
    const allowedTables = ['properties', 'agricultural_properties'];
    const allowedActions = ['verify', 'reject', 'unverify', 'activate', 'sold', 'archive', 'delete', 'edit'];
    const fail = (status, message) => Object.assign(new Error(message), { status });
    if (!this.adminClient) throw fail(503, 'Property management is unavailable: configure SUPABASE_SERVICE_ROLE_KEY on the backend.');
    if (!allowedTables.includes(sourceTable)) throw fail(400, 'Unsupported property table.');
    if (!allowedActions.includes(action)) throw fail(400, 'Unsupported property action.');
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw fail(400, 'Invalid property ID.');

    const isAgriculture = sourceTable === 'agricultural_properties';
    const listingStatusColumn = isAgriculture ? 'listing_status' : 'status';
    const isVerification = ['verify', 'reject', 'unverify'].includes(action);
    if (isVerification && action === 'verify') {
      if (!Array.isArray(checklist) || checklist.length !== 5 || checklist.some(value => value !== true)) {
        throw fail(400, 'Complete all five verification checklist items.');
      }
      if (typeof verifiedBy !== 'string' || !verifiedBy.trim()) throw fail(400, 'Verified By agent name is required.');
    }
    if (action === 'reject' && (typeof rejectionReason !== 'string' || !rejectionReason.trim())) {
      throw fail(400, 'A rejection reason is required.');
    }
    const { data: existing, error: readError } = await this.adminClient
      .from(sourceTable)
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (readError) {
      if (isVerification && !isAgriculture && /verification_status|column/i.test(readError.message)) {
        throw fail(409, 'Regular-property verification is not enabled yet. Apply the supplied properties.verification_status migration, then retry.');
      }
      throw fail(502, `${sourceTable}: ${readError.message}`);
    }
    if (!existing) throw fail(404, 'Property was not found.');

    if (action === 'edit') {
      if (!updates || typeof updates !== 'object' || Array.isArray(updates)) throw fail(400, 'Property updates must be provided as an object.');
      const updateKeys = Object.keys(updates);
      if (!updateKeys.length) throw fail(400, 'Enter at least one property detail to update.');
      const allowedFields = dashboardEditablePropertyFields[sourceTable];
      const unsupported = updateKeys.find(field => !allowedFields.includes(field) || !Object.prototype.hasOwnProperty.call(existing, field));
      if (unsupported) throw fail(400, `The ${unsupported} field cannot be edited for this property.`);
      const phoneField = sourceTable === 'properties' ? 'agent_contact_number' : 'contact_number';
      if (Object.prototype.hasOwnProperty.call(updates, phoneField) && !/^\d{10}$/.test(String(updates[phoneField] ?? ''))) {
        throw fail(400, 'Contact phone number must contain exactly 10 digits.');
      }
      for (const field of updateKeys) {
        const value = updates[field];
        if (value !== null && dashboardNumericPropertyFields.has(field) && (String(value).trim() === '' || !Number.isFinite(Number(value)))) {
          throw fail(400, `${field} must be a valid number.`);
        }
        if (field === 'maha_rera_registered' && value !== null && typeof value !== 'boolean') {
          throw fail(400, 'RERA registered must be a boolean value.');
        }
        if (Array.isArray(value) && value.some(item => typeof item !== 'string')) {
          throw fail(400, `${field} must contain text values only.`);
        }
        if (value !== null && !dashboardNumericPropertyFields.has(field) && field !== 'maha_rera_registered' && typeof value !== 'string' && !Array.isArray(value)) {
          throw fail(400, `${field} must be text.`);
        }
      }
      const { data, error } = await this.adminClient
        .from(sourceTable)
        .update(updates)
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) throw fail(502, `${sourceTable}: ${error.message}`);
      if (!data) throw fail(404, 'Property was not updated.');
      return { action, property: { ...data, source_table: sourceTable } };
    }

    const listingAction = ['sold', 'archive', 'activate'].includes(action);
    const storedVerification = String(existing.verification_status || '').trim().toLowerCase();
    const verified = ['verified', 'approved'].includes(storedVerification);
    if (listingAction && !Object.prototype.hasOwnProperty.call(existing, listingStatusColumn)) {
      throw fail(409, `This ${sourceTable} record has no ${listingStatusColumn} field; no database change was made.`);
    }
    if (action === 'sold' && !verified) {
      throw fail(409, 'Only verified properties can be marked as Sold Out. Verification status was not changed.');
    }
    if (!isAgriculture && ['archive', 'activate'].includes(action) && !verified) {
      throw fail(409, 'Only verified properties can be marked active or archived. Verification status was not changed.');
    }

    let update = null;
    if (isVerification) {
      // The existing agricultural column's migration default is `pending`;
      // the dashboard presents that stored value as Unverified.
      const unverifiedValue = isAgriculture ? 'pending' : 'unverified';
      update = { verification_status: action === 'verify' ? 'verified' : action === 'reject' ? 'rejected' : unverifiedValue };
      // Persist verification attribution only when the source table has the
      // corresponding existing columns. Some deployments have these fields
      // on properties but not agricultural_properties.
      if (Object.prototype.hasOwnProperty.call(existing, 'verified_by')) {
        update.verified_by = action === 'verify' ? verifiedBy.trim() : null;
      }
      if (Object.prototype.hasOwnProperty.call(existing, 'verified_at')) {
        update.verified_at = action === 'verify' ? new Date().toISOString() : null;
      }
      if (action === 'reject' && Object.prototype.hasOwnProperty.call(existing, 'rejection_reason')) {
        update.rejection_reason = rejectionReason.trim();
      }
    } else if (action === 'sold' || action === 'archive' || action === 'activate') {
      update = { [listingStatusColumn]: action === 'sold' ? 'sold' : action === 'archive' ? 'archived' : 'active' };
    }

    if (action === 'delete') {
      const { data, error } = await this.adminClient
        .from(sourceTable)
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error) throw fail(502, `${sourceTable}: ${error.message}`);
      if (!data) throw fail(404, 'Property was not deleted because it was not found.');
      return { action, id, source_table: sourceTable };
    }

    const { data, error } = await this.adminClient
      .from(sourceTable)
      .update(update)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) {
      if (isVerification && !isAgriculture && /verification_status|column/i.test(error.message)) {
        throw fail(409, 'Regular-property verification is not enabled yet. Apply the supplied properties.verification_status migration, then retry.');
      }
      throw fail(502, `${sourceTable}: ${error.message}`);
    }
    if (!data) throw fail(404, 'Property was not updated.');
    return { action, property: { ...data, source_table: sourceTable }, verifierDetailsPersisted: isVerification && Object.prototype.hasOwnProperty.call(existing, 'verified_by') && Object.prototype.hasOwnProperty.call(existing, 'verified_at'),
      rejectionReasonPersisted: action === 'reject' && Object.prototype.hasOwnProperty.call(existing, 'rejection_reason'),
      checklistPersisted: false,
      notice: isVerification ? 'Verification status saved. Checklist answers are not stored by the current schema.' : undefined };
  }

  /**
   * Formats a phone number with leading + (e.g. +919876543210)
   */
  formatPhoneWithPlus(phone) {
    const digits = normalizePhone(phone);
    return `+${digits}`;
  }

  /**
   * Generates a deterministic high-entropy secret for this user's password auth
   */
  getDeterministicPassword(userId) {
    const salt = process.env.SUPABASE_AUTH_SALT || 'plotby_wa_auth_salt_v1';
    return crypto.createHmac('sha256', salt).update(`plotby:${userId}`).digest('hex') + 'Aa1!';
  }

  /**
   * Finds or creates a user by verified phone number and returns user + Supabase session
  */
  async authenticateUserByPhone(phone) {
    this.initClients();
    const formattedPhone = this.formatPhoneWithPlus(phone);
    const digits = normalizePhone(phone);

    // If no Supabase URL is available
    if (!this.supabaseUrl) {
      return {
        user: { id: `local-${digits}`, phone: formattedPhone },
        session: null,
        isNewUser: false,
      };
    }

    // If Admin client with service role key is configured:
    if (this.adminClient) {
      let user = null;
      let isNewUser = false;

      // 1. Search for existing user with this phone
      try {
        const { data: { users }, error: listError } = await this.adminClient.auth.admin.listUsers();
        if (!listError && Array.isArray(users)) {
          user = users.find(u => {
            if (!u.phone) return false;
            return normalizePhone(u.phone) === digits;
          }) || null;
        }
      } catch (err) {
        console.warn('[SupabaseAuthService] Error querying existing users:', err.message);
      }

      // 2. If no user found, create new user in Supabase auth
      if (!user) {
        isNewUser = true;
        const tempPassword = crypto.randomBytes(24).toString('hex') + 'Aa1!';
        const { data, error: createError } = await this.adminClient.auth.admin.createUser({
          phone: formattedPhone,
          password: tempPassword,
          phone_confirm: true,
          user_metadata: {
            phone: formattedPhone,
            auth_provider: 'whatsapp',
          },
        });

        if (createError) {
          // If already registered under a slightly different format:
          console.warn('[SupabaseAuthService] createUser error, trying fallback lookup:', createError.message);
        } else {
          user = data.user;
        }
      }

      // 3. Ensure phone is confirmed
      if (user && !user.phone_confirmed_at) {
        try {
          await this.adminClient.auth.admin.updateUserById(user.id, { phone_confirm: true });
        } catch (e) {
          // non-critical
        }
      }

      // 4. Sync public.users table
      if (user) {
        try {
          await this.adminClient.from('users').upsert(
            {
              id: user.id,
              phone: formattedPhone,
            },
            { onConflict: 'id' }
          );
        } catch (err) {
          console.warn('[SupabaseAuthService] Error syncing users table:', err.message);
        }
      }

      // 5. Generate authenticated session
      let session = null;
      if (user && this.publicClient) {
        try {
          // Update password to known deterministic password
          const authPassword = this.getDeterministicPassword(user.id);
          await this.adminClient.auth.admin.updateUserById(user.id, {
            password: authPassword,
            phone_confirm: true,
          });

          // Sign in with public client to obtain valid access_token and refresh_token
          const signInRes = await this.publicClient.auth.signInWithPassword({
            phone: formattedPhone,
            password: authPassword,
          });

          if (signInRes.data?.session) {
            session = signInRes.data.session;
          }
        } catch (sessionErr) {
          console.warn('[SupabaseAuthService] Could not issue session via signInWithPassword:', sessionErr.message);
        }
      }

      return {
        user: user || { id: `wa-${digits}`, phone: formattedPhone },
        session,
        isNewUser,
      };
    }

    // Fallback if SUPABASE_SERVICE_ROLE_KEY is not yet configured:
    console.info('[SupabaseAuthService] SUPABASE_SERVICE_ROLE_KEY not configured. Returning verified user payload.');
    return {
      user: { id: `wa-${digits}`, phone: formattedPhone },
      session: null,
      isNewUser: false,
      notice: 'Configure SUPABASE_SERVICE_ROLE_KEY in .env to enable server-side session issuance.',
    };
  }
}

module.exports = new SupabaseAuthService();
