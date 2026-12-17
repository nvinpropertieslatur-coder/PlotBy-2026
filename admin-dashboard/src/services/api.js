const API_BASE = (import.meta.env.VITE_PLOTBY_API_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');

async function request(path, { body, method } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: method || (body ? 'POST' : 'GET'),
      headers: body ? { 'Content-Type': 'application/json' } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    throw new Error(`Could not reach the PlotBy backend at ${API_BASE}. Start it with npm run server and use the local dashboard URL.`);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

export function clearToken() {
  // Retained for existing App callers; the HTTP-only cookie cannot be read by JavaScript.
}

export async function login(userId, password) {
  return request('/api/dashboard/login', { body: { userId, password } });
}

export async function validateSession() {
  try {
    return await request('/api/dashboard/session');
  } catch (error) {
    if (/session expired/i.test(error.message)) return null;
    throw error;
  }
}

export async function logout() {
  return request('/api/dashboard/logout', { body: {} });
}

export async function fetchProperties() {
  const result = await request('/api/dashboard/properties');
  return { properties: result.properties || [], errors: result.errors || [] };
}

export async function manageProperty(id, sourceTable, action, details = {}) {
  const safeId = encodeURIComponent(String(id));
  return request(`/api/dashboard/properties/${safeId}/actions`, {
    method: 'POST',
    body: { sourceTable, action, ...details },
  });
}

export { API_BASE };
