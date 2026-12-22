const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const service = require('../server/supabaseAuthService');

test('frontend management request uses the backend route, POST method, and expected body', () => {
  const apiSource = fs.readFileSync(path.join(__dirname, '../admin-dashboard/src/services/api.js'), 'utf8');
  const serverSource = fs.readFileSync(path.join(__dirname, '../server/index.js'), 'utf8');
  assert.match(apiSource, /request\(`\/api\/dashboard\/properties\/\$\{safeId\}\/actions`,\s*\{\s*method: 'POST',\s*body: \{ sourceTable, action, \.\.\.details \}/);
  const routePosition = serverSource.indexOf("const actionMatch = /^\\/api\\/dashboard\\/properties\\/([^/]+)\\/actions$/");
  const fallbackPosition = serverSource.indexOf("return sendDashboardJson(req, res, 404, { error: 'Dashboard route not found.' })");
  assert.ok(routePosition >= 0, 'backend action pathname pattern must exist');
  assert.ok(fallbackPosition > routePosition, 'valid action route must be registered before dashboard 404 fallback');
});

test('dashboard sidebar destinations map to independent pages without nested route matching', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '../admin-dashboard/src/App.jsx'), 'utf8');
  const destinations = ['/', '/notifications', '/properties', '/unverified', '/verified', '/rejected', '/active', '/sold', '/archived', '/settings'];
  for (const destination of destinations) {
    assert.ok(appSource.includes(`to: '${destination}'`), `sidebar destination ${destination} must exist`);
  }
  for (const pagePath of destinations.slice(1)) {
    assert.ok(appSource.includes(`normalizedPath === '${pagePath}'`), `page ${pagePath} must render from the current URL`);
  }
  assert.match(appSource, /normalizedPath === '\/'\) currentPage = <Overview/);
  assert.doesNotMatch(appSource, /<Routes>[\s\S]*<Route index/);
  assert.match(appSource, /function NotificationsPage\(/);
  assert.match(appSource, /plotby\.dashboard\.notifications\.v1/);
});

test('dashboard reads both current tables through the admin client, including newly inserted rows', async () => {
  const originalInit = service.initClients;
  const originalAdmin = service.adminClient;
  const originalPublic = service.publicClient;
  const calls = [];
  const tables = {
    properties: [{ id: 'new-regular', created_at: '2026-12-14T10:00:00Z' }],
    agricultural_properties: [{ id: 'new-agri', created_at: '2026-12-14T11:00:00Z' }],
  };
  service.initClients = () => {};
  service.publicClient = { from() { throw new Error('public client must not be used for dashboard reads'); } };
  service.adminClient = { from(table) {
    const query = {
      select(columns) { calls.push({ table, columns }); return query; },
      order() { return query; },
      range(start, end) { query.start = start; query.end = end; return query; },
      then(resolve, reject) { return Promise.resolve({ data: tables[table], error: null }).then(resolve, reject); },
    };
    return query;
  } };
  try {
    const result = await service.getDashboardProperties();
    assert.deepEqual(calls, [
      { table: 'properties', columns: '*' },
      { table: 'agricultural_properties', columns: '*' },
    ]);
    assert.deepEqual(result.properties.map(row => row.id), ['new-agri', 'new-regular']);
    assert.deepEqual(result.properties.map(row => row.source_table), ['agricultural_properties', 'properties']);
    assert.deepEqual(result.errors, []);
  } finally {
    service.initClients = originalInit;
    service.adminClient = originalAdmin;
    service.publicClient = originalPublic;
  }
});

class MemoryQuery {
  constructor(records, table) {
    this.records = records;
    this.table = table;
    this.mode = 'read';
  }
  select(columns) { this.columns = columns; return this; }
  eq(_column, id) { this.id = String(id); return this; }
  update(payload) { this.mode = 'update'; this.payload = payload; return this; }
  delete() { this.mode = 'delete'; return this; }
  async maybeSingle() {
    const rows = this.records[this.table];
    const index = rows.findIndex(row => String(row.id) === this.id);
    if (index < 0) return { data: null, error: null };
    if (this.mode === 'update') Object.assign(rows[index], this.payload);
    if (this.mode === 'delete') return { data: rows.splice(index, 1).map(row => ({ id: row.id }))[0] || null, error: null };
    if (this.mode === 'read' && this.columns !== '*') {
      const selected = Object.fromEntries(String(this.columns).split(',').map(key => key.trim()).filter(key => key in rows[index]).map(key => [key, rows[index][key]]));
      return { data: selected, error: null };
    }
    return { data: { ...rows[index] }, error: null };
  }
}

test('management service updates only supported table fields and fails closed without admin client', async () => {
  const originalInit = service.initClients;
  const originalAdmin = service.adminClient;
  const records = {
    properties: [{ id: 'plot-1', status: 'active', verification_status: 'unverified', total_amount: 100, agent_full_name: 'Agent One', agent_contact_number: '9876543210', address: 'Old address' }],
    agricultural_properties: [
      { id: 'agri-1', verification_status: 'pending', listing_status: 'active', total_amount: 200, contact_name: 'Farm Owner', contact_number: '9988776655' },
      { id: 'agri-2', verification_status: 'pending', listing_status: 'active', total_amount: 300 },
    ],
  };
  service.initClients = () => {};
  service.adminClient = { from: table => new MemoryQuery(records, table) };
  try {
    const checked = [true, true, true, true, true];
    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'edit', updates: { agent_full_name: 'Updated Agent', agent_contact_number: '9123456789', address: 'New address' } });
    assert.equal(records.properties[0].agent_contact_number, '9123456789');
    assert.equal(records.properties[0].address, 'New address');
    await assert.rejects(service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'edit', updates: { agent_contact_number: '123456789' } }), { status: 400 });
    await assert.rejects(service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'edit', updates: { user_id: 'forged-owner' } }), { status: 400 });
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'edit', updates: { contact_number: '9123456789', contact_name: 'Updated Farm Owner' } });
    assert.equal(records.agricultural_properties[0].contact_number, '9123456789');
    assert.equal(records.agricultural_properties[0].verification_status, 'pending');
    await assert.rejects(service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'sold' }), { status: 409 });
    await assert.rejects(service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'sold' }), { status: 409 });
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'verify', checklist: checked, verifiedBy: 'Agent Example' });
    assert.equal(records.agricultural_properties[0].verification_status, 'verified');
    assert.equal(records.agricultural_properties[0].listing_status, 'active');
    assert.equal(records.agricultural_properties[0].total_amount, 200);
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'sold' });
    assert.equal(records.agricultural_properties[0].listing_status, 'sold');
    assert.equal(records.agricultural_properties[0].verification_status, 'verified');
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'activate' });
    assert.equal(records.agricultural_properties[0].listing_status, 'active');
    assert.equal(records.agricultural_properties[0].verification_status, 'verified');
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'sold' });
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'archive' });
    assert.equal(records.agricultural_properties[0].listing_status, 'archived');
    assert.equal(records.agricultural_properties[0].verification_status, 'verified');
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'activate' });
    assert.equal(records.agricultural_properties[0].listing_status, 'active');
    assert.equal(records.agricultural_properties[0].verification_status, 'verified');

    await service.manageDashboardProperty({ id: 'agri-2', sourceTable: 'agricultural_properties', action: 'reject', rejectionReason: 'Incorrect location' });
    assert.equal(records.agricultural_properties[1].verification_status, 'rejected');
    await assert.rejects(service.manageDashboardProperty({ id: 'agri-2', sourceTable: 'agricultural_properties', action: 'sold' }), { status: 409 });
    await service.manageDashboardProperty({ id: 'agri-2', sourceTable: 'agricultural_properties', action: 'archive' });
    assert.equal(records.agricultural_properties[1].listing_status, 'archived');
    assert.equal(records.agricultural_properties[1].verification_status, 'rejected');
    await service.manageDashboardProperty({ id: 'agri-2', sourceTable: 'agricultural_properties', action: 'activate' });
    assert.equal(records.agricultural_properties[1].listing_status, 'active');
    assert.equal(records.agricultural_properties[1].verification_status, 'rejected');
    await service.manageDashboardProperty({ id: 'agri-2', sourceTable: 'agricultural_properties', action: 'verify', checklist: checked, verifiedBy: 'Agent Example' });
    assert.equal(records.agricultural_properties[1].verification_status, 'verified');
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'reject', rejectionReason: 'Review correction' });
    assert.equal(records.agricultural_properties[0].verification_status, 'rejected');
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'unverify' });
    assert.equal(records.agricultural_properties[0].verification_status, 'pending');

    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'verify', checklist: checked, verifiedBy: 'Actual Inspector' });
    assert.equal(records.properties[0].verification_status, 'verified');
    assert.equal(records.properties[0].status, 'active');
    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'reject', rejectionReason: 'Wrong ownership' });
    assert.equal(records.properties[0].verification_status, 'rejected');
    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'unverify' });
    assert.equal(records.properties[0].verification_status, 'unverified');
    await assert.rejects(service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'sold' }), { status: 409 });
    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'verify', checklist: checked, verifiedBy: 'Actual Inspector' });
    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'sold' });
    assert.equal(records.properties[0].status, 'sold');
    assert.equal(records.properties[0].total_amount, 100);

    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'archive' });
    assert.equal(records.properties[0].status, 'archived');
    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'activate' });
    assert.equal(records.properties[0].status, 'active');

    await assert.rejects(service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'verify', checklist: [true], verifiedBy: '' }), { status: 400 });
    await assert.rejects(service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'untrusted_table', action: 'delete' }), { status: 400 });

    await service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'delete' });
    assert.equal(records.properties.length, 0);
    await service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'delete' });
    assert.equal(records.agricultural_properties.some(row => row.id === 'agri-1'), false);

    service.adminClient = null;
    await assert.rejects(service.manageDashboardProperty({ id: 'agri-1', sourceTable: 'agricultural_properties', action: 'verify', checklist: checked, verifiedBy: 'Agent' }), { status: 503 });
  } finally {
    service.initClients = originalInit;
    service.adminClient = originalAdmin;
  }
});

test('dashboard deletion reports database errors and does not claim deletion', async () => {
  const originalInit = service.initClients;
  const originalAdmin = service.adminClient;
  service.initClients = () => {};
  service.adminClient = {
    from() {
      const query = {
        delete() { return query; },
        eq() { return query; },
        select() { return query; },
        async maybeSingle() { return { data: null, error: { message: 'simulated delete failure' } }; },
      };
      return query;
    },
  };
  try {
    await assert.rejects(
      service.manageDashboardProperty({ id: 'plot-1', sourceTable: 'properties', action: 'delete' }),
      error => error.status === 502 && /simulated delete failure/.test(error.message),
    );
  } finally {
    service.initClients = originalInit;
    service.adminClient = originalAdmin;
  }
});
