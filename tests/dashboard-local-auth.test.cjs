const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const authService = require('../server/supabaseAuthService');
const { handleRequest } = require('../server/index');

test('dashboard cookie login protects data routes, restores sessions, and logs out', async () => {
  const previousUser = process.env.PLOTBY_DASHBOARD_USER_ID;
  const previousPassword = process.env.PLOTBY_DASHBOARD_PASSWORD;
  const originalProperties = authService.getDashboardProperties;
  const originalManage = authService.manageDashboardProperty;
  const originalSubscribe = authService.subscribeDashboardPropertyInserts;
  let emitSubmission;
  let streamUnsubscribed = false;
  authService.subscribeDashboardPropertyInserts = listener => { emitSubmission = listener; return () => { streamUnsubscribed = true; }; };
  const managementCalls = [];
  process.env.PLOTBY_DASHBOARD_USER_ID = 'local-manager';
  process.env.PLOTBY_DASHBOARD_PASSWORD = 'test-only-password';
  authService.getDashboardProperties = async () => ({ properties: [{ id: 'db-property-1' }], errors: [] });
  authService.manageDashboardProperty = async input => {
    managementCalls.push(input);
    return { action: input.action, id: input.id, source_table: input.sourceTable };
  };
  const server = http.createServer(handleRequest);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const origin = 'http://127.0.0.1:5173';
  const headers = { Origin: origin, 'Content-Type': 'application/json' };

  try {
    const preflight = await fetch(`${url}/api/dashboard/login`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');

    const denied = await fetch(`${url}/api/dashboard/properties`, { headers });
    assert.equal(denied.status, 401);
    const deniedAction = await fetch(`${url}/api/dashboard/properties/agri-1/actions`, {
      method: 'POST', headers, body: JSON.stringify({ sourceTable: 'agricultural_properties', action: 'verify' }),
    });
    assert.equal(deniedAction.status, 401);
    const deniedNotifications = await fetch(`${url}/api/dashboard/notifications`, { headers });
    assert.equal(deniedNotifications.status, 401);

    const badLogin = await fetch(`${url}/api/dashboard/login`, { method: 'POST', headers, body: JSON.stringify({ userId: 'local-manager', password: 'wrong' }) });
    assert.equal(badLogin.status, 401);

    const outsideOrigin = await fetch(`${url}/api/dashboard/login`, {
      method: 'POST', headers: { ...headers, Origin: 'https://example.com' },
      body: JSON.stringify({ userId: 'local-manager', password: 'test-only-password' }),
    });
    assert.equal(outsideOrigin.status, 403);

    const response = await fetch(`${url}/api/dashboard/login`, { method: 'POST', headers, body: JSON.stringify({ userId: 'local-manager', password: 'test-only-password' }) });
    assert.equal(response.status, 200);
    const session = await response.json();
    assert.equal(session.authenticated, true);
    assert.equal(session.userId, 'local-manager');
    assert.equal('role' in session, false, 'dashboard access no longer depends on a role');
    assert.equal('token' in session, false);
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\/api\/dashboard/i);
    const cookiePair = cookie.split(';')[0];

    const abortNotifications = new AbortController();
    const notificationResponse = await fetch(`${url}/api/dashboard/notifications`, { headers: { ...headers, Cookie: cookiePair }, signal: abortNotifications.signal });
    assert.equal(notificationResponse.status, 200);
    assert.match(notificationResponse.headers.get('content-type'), /text\/event-stream/);
    const notificationReader = notificationResponse.body.getReader();
    await notificationReader.read(); // ready frame
    emitSubmission({ id: 'new-property', source_table: 'properties', address: 'New Street' });
    const notificationFrame = new TextDecoder().decode((await notificationReader.read()).value);
    assert.match(notificationFrame, /event: property-submitted/);
    assert.match(notificationFrame, /New Street/);
    abortNotifications.abort();
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(streamUnsubscribed, true);

    const supportedActions = [
      ['agricultural_properties', 'verify', { checklist: [true, true, true, true, true], verifiedBy: 'Inspector' }],
      ['agricultural_properties', 'reject', { rejectionReason: 'Details do not match' }],
      ['properties', 'verify', { checklist: [true, true, true, true, true], verifiedBy: 'Inspector' }],
      ['properties', 'reject', { rejectionReason: 'Ownership mismatch' }],
      ['properties', 'unverify', {}], ['properties', 'activate', {}],
      ['properties', 'sold', {}], ['properties', 'archive', {}],
      ['properties', 'delete', {}], ['agricultural_properties', 'delete', {}],
    ];
    for (const [sourceTable, action, details] of supportedActions) {
      const response = await fetch(`${url}/api/dashboard/properties/property-123/actions`, {
        method: 'POST', headers: { ...headers, Cookie: cookiePair },
        body: JSON.stringify({ sourceTable, action, ...details }),
      });
      assert.equal(response.status, 200, `${sourceTable}/${action} should reach the management route`);
      const result = await response.json();
      assert.equal(result.success, true);
      assert.equal(result.action, action);
      assert.equal(result.source_table, sourceTable);
    }
    assert.equal(managementCalls.length, supportedActions.length);
    assert.equal(managementCalls[0].id, 'property-123');
    assert.equal(managementCalls[0].verifiedBy, 'Inspector');

    const authenticatedUserAction = await fetch(`${url}/api/dashboard/properties/property-123/actions`, {
      method: 'POST', headers: { ...headers, Cookie: cookiePair }, body: JSON.stringify({ sourceTable: 'properties', action: 'sold' }),
    });
    assert.equal(authenticatedUserAction.status, 200, 'a valid session can manage properties without a Boss/Admin role');

    const restored = await fetch(`${url}/api/dashboard/session`, { headers: { Origin: origin, Cookie: cookiePair } });
    assert.equal((await restored.json()).authenticated, true);

    const properties = await fetch(`${url}/api/dashboard/properties`, { headers: { Origin: origin, Cookie: cookiePair } });
    assert.deepEqual(await properties.json(), { properties: [{ id: 'db-property-1' }], errors: [] });

    const logout = await fetch(`${url}/api/dashboard/logout`, { method: 'POST', headers: { ...headers, Cookie: cookiePair }, body: '{}' });
    assert.equal((await logout.json()).authenticated, false);
    assert.match(logout.headers.get('set-cookie'), /Max-Age=0/i);
    const expired = await fetch(`${url}/api/dashboard/session`, { headers: { Origin: origin, Cookie: cookiePair } });
    assert.equal(expired.status, 401);
  } finally {
    authService.getDashboardProperties = originalProperties;
    authService.manageDashboardProperty = originalManage;
    authService.subscribeDashboardPropertyInserts = originalSubscribe;
    if (previousUser === undefined) delete process.env.PLOTBY_DASHBOARD_USER_ID;
    else process.env.PLOTBY_DASHBOARD_USER_ID = previousUser;
    if (previousPassword === undefined) delete process.env.PLOTBY_DASHBOARD_PASSWORD;
    else process.env.PLOTBY_DASHBOARD_PASSWORD = previousPassword;
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});
