import { supabase, supabaseRuntime } from '../lib/supabase';
import { PropertyAccessError } from './propertyAccess';

export const propertyOwnerColumn = 'user_id';
export const REGULAR_TABLE = 'properties';
export const AGRICULTURE_TABLE = 'agricultural_properties';
// Enable only after 20261211_server_pagination_rpc.sql has been applied and verified.
export const SERVER_PAGINATION_RPC_ENABLED = true;

const isAgricultureType = value => String(value || '').replace(/[\s_-]/g, '').toLowerCase() === 'agriculturalland';
const tableFor = ({ propertyType, sourceTable } = {}) => sourceTable === AGRICULTURE_TABLE || isAgricultureType(propertyType) ? AGRICULTURE_TABLE : REGULAR_TABLE;
const ownerColumnFor = table => table === AGRICULTURE_TABLE ? 'created_by' : propertyOwnerColumn;
const getListingStatus = (property, table = property?.source_table) => String(
  (table === AGRICULTURE_TABLE ? property?.listing_status : property?.status) || '',
).trim().toLowerCase();
export const isPubliclyEligibleProperty = (property, table = property?.source_table) => {
  const verification = String(property?.verification_status || '').trim().toLowerCase();
  const listingStatus = getListingStatus(property, table);
  const verified = verification === 'verified' || verification === 'approved';
  const unavailable = ['sold', 'sold_out', 'unavailable', 'archived', 'deleted', 'inactive', 'draft'].includes(listingStatus);
  if (table === AGRICULTURE_TABLE) return verified && listingStatus === 'active';
  return verified && !unavailable && property?.archived !== true && property?.is_archived !== true;
};
const MAX_READ_RETRIES = 2;
const RETRY_DELAY_MS = 500;
const isNetworkError = error => /fetch failed|network request failed|unknownhost|unable to resolve host|enotfound|timed out|timeout|failed to fetch/i.test(String(error?.message || error));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const withSource = (rows, table) => (rows || []).map(row => ({
  ...row,
  source_table: table,
  property_type: table === AGRICULTURE_TABLE ? 'agriculturalLand' : (row.property_type || 'plot'),
}));

export function normalizePropertyRecord(row, table) {
  return withSource(row ? [row] : [], table)[0] || null;
}

export function applyPropertyChange(rows, event, ownerId = null, includeArchived = false) {
  if (!event || event.kind !== 'change') return rows;
  const table = event.table;
  const id = String((event.eventType === 'DELETE' ? event.oldRecord?.id : event.record?.id) ?? '');
  if (!id) return rows;
  const isOwner = property => !ownerId || property?.[table === AGRICULTURE_TABLE ? 'created_by' : 'user_id'] === ownerId;
  if (event.eventType === 'DELETE') return rows.filter(property => !(property.source_table === table && String(property.id) === id));
  const property = normalizePropertyRecord(event.record, table);
  const listingStatus = getListingStatus(property, table);
  const hiddenListing = ['archived', 'sold', 'sold_out', 'deleted', 'inactive', 'draft'].includes(listingStatus);
  const inactiveAgriculture = table === AGRICULTURE_TABLE && listingStatus !== 'active';
  const visible = isOwner(property) && (includeArchived || (property.archived !== true && property.is_archived !== true && !hiddenListing && !inactiveAgriculture));
  const next = rows.filter(item => !(item.source_table === table && String(item.id) === id));
  return visible ? [property, ...next] : next;
}

function throwDatabaseError(error, table) {
  if (error?.code === '42P01') throw new Error(`The ${table} table is missing. Run database/migrations/20261105_shared_properties_and_agriculture.sql in Supabase.`);
  if (error?.code === '42501') throw new Error(`Supabase denied access to ${table}. Apply the shared authenticated RLS policies and sign in again.`);
  if (error?.code === 'PGRST204') {
    const schemaMessage = [error.message, error.details, error.hint].filter(Boolean).join(' ');
    if (/contact_role|na_layout|sanctioned_under/i.test(schemaMessage)) {
      throw new Error(`${error.message}. Run database/migrations/20261223_add_property_submission_fields.sql in Supabase SQL Editor, then retry.`);
    }
    if (/facing_details|road_details|fir_extension/i.test(schemaMessage)) {
      throw new Error(`${error.message}. Run database/migrations/20261218_add_plot_facing_road_fir_details.sql in Supabase SQL Editor, then retry.`);
    }
    throw new Error(`${error.message}. Run database/migrations/20261105_sync_property_form_schemas.sql in Supabase SQL Editor, then retry.`);
  }
  throw error;
}

export async function getCurrentPropertySession() {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    console.error('[Auth] Unable to restore Supabase session:', { code: sessionError.code, message: sessionError.message });
    throw sessionError;
  }
  console.info('[Auth] Supabase session availability:', { available: !!session, userId: session?.user?.id || null });
  return session || null;
}

export async function getCurrentPropertyUser() {
  const session = await getCurrentPropertySession();
  return session?.user || null;
}

export async function requirePropertyUser() {
  const user = await getCurrentPropertyUser();
  if (!user) throw new PropertyAccessError('AUTH_REQUIRED');
  return user;
}

export async function checkPropertyOwnership() {
  await requirePropertyUser();
  await Promise.all([REGULAR_TABLE, AGRICULTURE_TABLE].map(async table => {
    const { error } = await supabase.from(table).select(ownerColumnFor(table)).limit(0);
    if (error) throwDatabaseError(error, table);
  }));
}

async function checkSameAccount(user) {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (session?.user?.id !== user.id) throw new Error('The active account changed. Please retry in the current workspace.');
}

async function selectRows(table, configure = query => query) {
  let data;
  let error;
  for (let attempt = 0; attempt <= MAX_READ_RETRIES; attempt += 1) {
    ({ data, error } = await configure(supabase.from(table).select('*')));
    if (!error || !isNetworkError(error) || attempt === MAX_READ_RETRIES) break;
    await wait(RETRY_DELAY_MS * (attempt + 1));
  }
  if (error) {
    console.error(`[Properties] Supabase SELECT failed for ${table}:`, { code: error.code, message: error.message });
    if (isNetworkError(error)) throw new Error(`Unable to connect to Supabase while loading ${table}. Check your network or Supabase project URL, then tap Retry.`);
    throwDatabaseError(error, table);
  }
  console.info(`[Properties] Supabase returned ${(data || []).length} record(s) from ${table}.`);
  return withSource(data, table);
}

export async function getProperties() {
  const [regularResult, agricultureResult] = await Promise.allSettled([
    selectRows(REGULAR_TABLE),
    selectRows(AGRICULTURE_TABLE),
  ]);
  if (regularResult.status === 'rejected' && agricultureResult.status === 'rejected') {
    throw regularResult.reason || agricultureResult.reason;
  }
  const regular = regularResult.status === 'fulfilled' ? regularResult.value : [];
  const agriculture = agricultureResult.status === 'fulfilled' ? agricultureResult.value : [];
  if (regularResult.status === 'rejected') {
    console.error('[Properties] Regular listings are unavailable; agriculture listings will still be shown:', regularResult.reason?.message || regularResult.reason);
  }
  if (agricultureResult.status === 'rejected') {
    console.error('[Properties] Agriculture listings are unavailable; regular listings will still be shown:', agricultureResult.reason?.message || agricultureResult.reason);
  }
  console.info(`[Properties] Combined shared results: ${regular.length} regular, ${agriculture.length} agriculture.`);
  return [...regular, ...agriculture].filter(row => isPubliclyEligibleProperty(row, row.source_table));
}

function normalizeRpcPage(data) {
  const row = Array.isArray(data) ? data[0] : data;
  const rows = Array.isArray(row?.data) ? row.data : [];
  return { rows, totalCount: Number.isFinite(Number(row?.total_count)) ? Number(row.total_count) : 0 };
}

function normalizeRpcMarkers(data, table) {
  return (Array.isArray(data) ? data : []).filter(marker => marker?.id != null).map(marker => ({
    ...marker,
    id: String(marker.id),
    source_table: table,
    property_type: table === AGRICULTURE_TABLE ? 'agriculturalLand' : 'plot',
  }));
}

export async function getPropertiesPage({ filters = {}, page = 0, pageSize = 10, sort = 'recommended' } = {}) {
  const { data, error } = await supabase.rpc('plotby_properties_page', {
    p_filters: filters, p_page: page, p_page_size: pageSize, p_sort: sort,
  });
  if (error) throwDatabaseError(error, REGULAR_TABLE);
  return normalizeRpcPage(data);
}

export async function getAgriculturePropertiesPage({ filters = {}, page = 0, pageSize = 10, sort = 'recommended' } = {}) {
  const { data, error } = await supabase.rpc('plotby_agricultural_properties_page', {
    p_filters: filters, p_page: page, p_page_size: pageSize, p_sort: sort,
  });
  if (error) throwDatabaseError(error, AGRICULTURE_TABLE);
  return normalizeRpcPage(data);
}

export async function getPropertyMarkers({ agriculture = false, filters = {}, sort = 'recommended' } = {}) {
  const functionName = agriculture ? 'plotby_agricultural_properties_markers' : 'plotby_properties_markers';
  const args = agriculture ? { p_filters: filters } : { p_filters: filters, p_sort: sort };
  const { data, error } = await supabase.rpc(functionName, args);
  if (error) throwDatabaseError(error, agriculture ? AGRICULTURE_TABLE : REGULAR_TABLE);
  const table = agriculture ? AGRICULTURE_TABLE : REGULAR_TABLE;
  const markers = normalizeRpcMarkers(data, table);
  if (!markers.length) return markers;

  // Marker RPCs intentionally return lightweight rows. Validate every returned
  // marker ID against the table's real eligibility columns before exposing it
  // to Map View. This prevents missing or stale status metadata from rendering
  // an unverified marker while avoiding a full-table download.
  const { data: eligibilityRows, error: eligibilityError } = await supabase
    .from(table)
    // Hydrate only the marker IDs, rather than downloading the whole table.
    // This preserves the lightweight marker RPC while supplying the card with
    // the same fields used by the normal property mapping path.
    .select('*')
    .in('id', markers.map(marker => marker.id));
  if (eligibilityError) throwDatabaseError(eligibilityError, table);

  const eligibleById = new Map(
    (eligibilityRows || [])
      .map(row => [String(row.id), row])
      .filter(([, row]) => isPubliclyEligibleProperty(row, table)),
  );
  return markers
    .filter(marker => eligibleById.has(String(marker.id)))
    .map(marker => ({ ...marker, ...eligibleById.get(String(marker.id)) }));
}

export async function getPropertyWorkspace() {
  const user = await getCurrentPropertyUser();
  if (!user) {
    const [regular, agriculture] = await Promise.all([selectRows(REGULAR_TABLE), selectRows(AGRICULTURE_TABLE)]);
    return { mode: 'anonymous-database', userId: null, properties: [...regular, ...agriculture] };
  }
  const [regular, agriculture] = await Promise.all([
    selectRows(REGULAR_TABLE, query => query.eq(propertyOwnerColumn, user.id)),
    selectRows(AGRICULTURE_TABLE, query => query.eq('created_by', user.id)),
  ]);
  return { mode: 'authenticated', userId: user.id, properties: [...regular, ...agriculture] };
}

export async function getMyProperties() { return (await getPropertyWorkspace()).properties; }

function writableData(data, table) {
  const result = { ...data };
  // Category is routing metadata, not part of either write payload. The
  // selected table is passed separately to saveProperty.
  for (const key of ['id', 'created_at', 'updated_at', 'source_table', 'storage_mode', 'property_type', 'user_id', 'owner_id', 'verified', 'approved', 'verification_status', 'status', 'listing_status']) delete result[key];
  return result;
}

function newPropertyId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const random = Math.random() * 16 | 0;
    const value = character === 'x' ? random : (random & 0x3 | 0x8);
    return value.toString(16);
  });
}

function normalizeFacingForTable(value, table) {
  const values = Array.isArray(value)
    ? value
    : value == null || value === ''
      ? []
      : String(value).split(',');
  const cleaned = values
    .map(entry => String(entry ?? '').trim())
    .filter(Boolean);
  return table === AGRICULTURE_TABLE ? (cleaned.join(', ') || null) : cleaned;
}

function samePersistedValue(left, right) {
  if (Array.isArray(left) || Array.isArray(right)) return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
  if (left == null || right == null) return left == null && right == null;
  return String(left) === String(right);
}

export async function saveProperty(data, { propertyId, propertyType, sourceTable } = {}) {
  const session = await getCurrentPropertySession();
  const user = session?.user;
  const table = tableFor({ propertyType, sourceTable });
  if (propertyId && !user) throw new Error('Guest-created properties can be viewed during testing, but editing requires sign-in.');
  if (user) await checkSameAccount(user);
  const ownerColumn = ownerColumnFor(table);
  const payload = { ...writableData(data, table), ...(user ? { [ownerColumn]: session.user.id } : {}) };
  if (Object.prototype.hasOwnProperty.call(payload, 'facing')) {
    payload.facing = normalizeFacingForTable(payload.facing, table);
  }
  const insertId = propertyId ? null : newPropertyId();
  if (insertId) payload.id = insertId;
  if (!propertyId) {
    payload.verification_status = table === AGRICULTURE_TABLE ? 'pending' : 'unverified';
    if (table === REGULAR_TABLE) payload.status = 'active';
    if (table === AGRICULTURE_TABLE) payload.listing_status = 'active';
  }
  if (typeof __DEV__ !== 'undefined' && __DEV__) console.info('[Properties] Supabase write target:', {
    project: supabaseRuntime.host,
    schema: supabaseRuntime.schema,
    table,
    operation: propertyId ? 'update' : 'insert',
    columns: Object.keys(payload).sort(),
  });
  if (propertyId) {
    const diagnostic = await supabase.from(table).select('id,user_id,facing').eq('id', propertyId).maybeSingle();
    console.info('[Properties] Pre-update diagnostic:', {
      table,
      propertyId,
      data: diagnostic.data,
      error: diagnostic.error ? {
        message: diagnostic.error.message,
        code: diagnostic.error.code,
        details: diagnostic.error.details,
        hint: diagnostic.error.hint,
      } : null,
    });
    if (diagnostic.error) throwDatabaseError(diagnostic.error, table);
    if (!diagnostic.data) throw new Error(`Cannot update ${table} record ${propertyId}: it is not visible to the authenticated Supabase client.`);
    console.info('[Properties] Ownership diagnostic:', {
      recordUserId: diagnostic.data.user_id,
      authenticatedUserId: user?.id,
      ownerMatches: diagnostic.data.user_id === user?.id,
    });
  }
  // RLS is the authorization boundary for updates. Filtering by the primary
  // key here lets Supabase distinguish an authorized update from a row that
  // is invisible to the current owner policy, without weakening that policy.
  const query = propertyId ? supabase.from(table).update(payload).eq('id', propertyId) : supabase.from(table).insert(payload);
  const { data: savedRows, error } = await query.select('*').maybeSingle();
  console.info('[Properties] Raw update response:', {
    table,
    propertyId,
    data: savedRows,
    returnedRows: savedRows ? 1 : 0,
    error: error ? {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint,
    } : null,
  });
  if (error) {
    console.error(`[Properties] Supabase INSERT/UPDATE failed for ${table}:`, {
      operation: propertyId ? 'UPDATE' : 'INSERT',
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    throwDatabaseError(error, table);
  }
  if (user) await checkSameAccount(user);
  let saved = savedRows;
  if (!saved && propertyId) {
    const persisted = await getPropertyDetails(propertyId, table);
    const persistedProperty = persisted.property;
    const verified = persistedProperty && Object.entries(payload)
      .filter(([key]) => key !== 'id' && key !== 'user_id')
      .every(([key, value]) => samePersistedValue(persistedProperty[key], value));
    console.info('[Properties] Post-update verification:', {
      table,
      propertyId,
      persisted: persistedProperty,
      verified,
    });
    if (verified) saved = persistedProperty;
  }
  if (!saved && insertId) {
    const confirmed = await getPropertyDetails(insertId, table);
    saved = confirmed.property;
  }
  if (!saved) {
    if (propertyId) {
      throw new Error(`The property update was not confirmed for ${table} record ${propertyId}. The record may not belong to the signed-in account or may be blocked by RLS.`);
    }
    throw new Error('Supabase did not return the saved property. No success was recorded.');
  }
  console.info(`[Properties] Supabase confirmed ${propertyId ? 'update' : 'insert'} in ${table}:`, {
    id: saved.id,
    latitude: saved.latitude,
    longitude: saved.longitude,
  });
  return { mode: user ? 'authenticated' : 'guest-database', property: withSource([saved], table)[0] };
}

export async function getPropertyDetails(propertyId, sourceTable = REGULAR_TABLE) {
  const user = await getCurrentPropertyUser();
  const table = tableFor({ sourceTable });
  const { data, error } = await supabase.from(table).select('*').eq('id', propertyId).maybeSingle();
  if (error) throwDatabaseError(error, table);
  const property = data ? withSource([data], table)[0] : null;
  return { property, mode: user ? 'authenticated' : 'anonymous-database', canManage: !!user && property?.[ownerColumnFor(table)] === user.id };
}

export async function deleteProperty(propertyId, sourceTable = REGULAR_TABLE) {
  const user = await requirePropertyUser();
  const table = tableFor({ sourceTable });
  const { data, error } = await supabase.from(table).delete().eq('id', propertyId).eq(ownerColumnFor(table), user.id).select('id');
  if (error) throwDatabaseError(error, table);
  if (!data?.length) throw new Error('This property is unavailable or cannot be deleted by this account.');
  return { mode: 'authenticated' };
}
