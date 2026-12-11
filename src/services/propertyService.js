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
const MAX_READ_RETRIES = 2;
const RETRY_DELAY_MS = 500;
const isNetworkError = error => /fetch failed|network request failed|unknownhost|unable to resolve host|enotfound|timed out|timeout|failed to fetch/i.test(String(error?.message || error));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const withSource = (rows, table) => (rows || []).map(row => ({
  ...row,
  source_table: table,
  property_type: table === AGRICULTURE_TABLE ? 'agriculturalLand' : (row.property_type || 'plot'),
  status: table === AGRICULTURE_TABLE ? (row.verification_status || 'pending') : row.status,
}));

function throwDatabaseError(error, table) {
  if (error?.code === '42P01') throw new Error(`The ${table} table is missing. Run database/migrations/20261105_shared_properties_and_agriculture.sql in Supabase.`);
  if (error?.code === '42501') throw new Error(`Supabase denied access to ${table}. Apply the shared authenticated RLS policies and sign in again.`);
  if (error?.code === 'PGRST204') throw new Error(`${error.message}. Run database/migrations/20261105_sync_property_form_schemas.sql in Supabase SQL Editor, then retry.`);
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
  return [...regular, ...agriculture].filter(row => {
    const status = String(row.status || '').toLowerCase();
    return row.archived !== true && row.is_archived !== true && !['archived', 'deleted', 'inactive', 'draft'].includes(status);
  });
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
  return normalizeRpcMarkers(data, agriculture ? AGRICULTURE_TABLE : REGULAR_TABLE);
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
  for (const key of ['id', 'created_at', 'updated_at', 'source_table', 'storage_mode', 'property_type', 'user_id', 'owner_id', 'verified', 'approved']) delete result[key];
  return result;
}

export async function saveProperty(data, { propertyId, propertyType, sourceTable } = {}) {
  const session = await getCurrentPropertySession();
  const user = session?.user;
  const table = tableFor({ propertyType, sourceTable });
  if (propertyId && !user) throw new Error('Guest-created properties can be viewed during testing, but editing requires sign-in.');
  if (user) await checkSameAccount(user);
  const ownerColumn = ownerColumnFor(table);
  const payload = { ...writableData(data, table), ...(user ? { [ownerColumn]: session.user.id } : {}) };
  if (__DEV__) console.info('[Properties] Supabase write target:', {
    project: supabaseRuntime.host,
    schema: supabaseRuntime.schema,
    table,
    operation: propertyId ? 'update' : 'insert',
    columns: Object.keys(payload).sort(),
  });
  const query = propertyId ? supabase.from(table).update(payload).eq('id', propertyId).eq(ownerColumn, user.id) : supabase.from(table).insert(payload);
  const { data: savedRows, error } = await query.select();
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
  const saved = Array.isArray(savedRows) ? savedRows[0] : savedRows;
  if (!saved) throw new Error('Supabase did not return the saved property. No success was recorded.');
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
