const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(relative, overrides = {}) {
  const source = fs.readFileSync(path.join(path.resolve('.'), relative), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(module, module.exports, name =>
    Object.hasOwn(overrides, name) ? overrides[name] : require(name));
  return module.exports;
}

function propertyClient(rowsByTable) {
  const selects = [];
  return {
    selects,
    from(table) {
      const query = {
        select(columns) { selects.push({ table, columns }); return query; },
        then(resolve, reject) {
          return Promise.resolve({ data: rowsByTable[table] || [], error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

test('regular plot keeps checkbox road inputs without FIR Extension in Contact Details', () => {
  const root = path.resolve('.');
  const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
  const form = read('src/screens/forms/AddPropertyScreen.jsx');
  const propertyStep = read('src/screens/forms/propertyDetails.tsx');
  const contactStep = read('src/screens/forms/contactDetails.tsx');
  const details = read('src/browse/PropertyDetailsScreen.jsx');
  const location = read('src/screens/forms/LocationDetails.tsx');
  const roadValidation = read('src/screens/forms/facingRoadValidation.ts');
  const migration = read('database/migrations/20261218_add_plot_facing_road_fir_details.sql');
  const facingValidation = read('database/migrations/20261218_enforce_plot_facing_road_widths.sql');

  assert.doesNotMatch(propertyStep, /Enter Facing Details/);
  assert.match(propertyStep, /Facing\*/);
  assert.equal((propertyStep.match(/placeholder="Enter road detail"/g) || []).length, 1);
  assert.match(propertyStep, /keyboardType="number-pad"/);
  assert.match(propertyStep, /text !== "" && !\/\^\\d\+\$\/.test\(text\)/);
  assert.match(propertyStep, /styles\.facingUnit\}>ft<\/Text>/);
  assert.match(propertyStep, /key=\{item\.direction\}/);
  assert.doesNotMatch(propertyStep, /Enter Road Details|Enter road width, type, or access details/);
  assert.doesNotMatch(contactStep, /FIR Extension|firExtension/);
  assert.doesNotMatch(form, /firExtension|fir_extension:\s*contact\./);
  assert.doesNotMatch(form, /property\.facingDetails|property\.roadDetails/);
  assert.match(roadValidation, /Road details are required for \$\{item\.direction\}/);
  assert.match(roadValidation, /Please enter a valid positive integer road width for \$\{item\.direction\}/);
  assert.match(form, /return `\$\{item\.direction\}: \$\{item\.value\}`/);
  assert.match(details, /label="Facing details"/);
  assert.match(details, /label="Road details"/);
  assert.match(details, /label="FIR Extension"/);
  assert.match(migration, /add column if not exists facing_details text/i);
  assert.match(migration, /add column if not exists road_details text/i);
  assert.match(migration, /add column if not exists fir_extension text/i);
  assert.match(facingValidation, /properties_validate_facing_road_widths/i);
  assert.match(facingValidation, /\[1-9\]\[0-9\]\*/);
  assert.doesNotMatch(location, /placeholder="Latitude"|placeholder="Longitude"/);
  assert.match(location, /data\.isConfirmed && data\.latitude != null && data\.longitude != null/);
  assert.match(location, /Latitude: \{Number\(data\.latitude\)\.toFixed\(4\)\}/);
  assert.match(location, /Longitude: \{Number\(data\.longitude\)\.toFixed\(4\)\}/);
  assert.match(location, /latitude:\s*location\?\.latitude/);
  assert.match(location, /longitude:\s*location\?\.longitude/);
});

test('regular property facing writes are protected by a database width-validation trigger', () => {
  const migration = fs.readFileSync(path.join(path.resolve('.'), 'database/migrations/20261218_enforce_plot_facing_road_widths.sql'), 'utf8');
  assert.match(migration, /before insert or update of facing on public\.properties/i);
  assert.match(migration, /\[1-9\]\[0-9\]\*/);
  assert.match(migration, /positive whole-number road width in feet/i);
});

test('fetches each existing property table without naming columns absent from either schema', async () => {
  const regular = {
    id: 12, user_id: 'owner-1', status: 'verified', address: 'Main Road', city: 'Latur', pincode: '413512',
    latitude: 18.4, longitude: 76.5, total_area: 1200, rate_per_sqft: 150, total_amount: 180000,
    agent_full_name: 'Agent One', agent_contact_number: '9000000000', qr_code_image_url: 'https://example.test/plot.png',
  };
  const agriculture = {
    id: 34, created_by: 'owner-2', verification_status: 'verified', listing_status: 'active', address: 'Farm Road', city: 'Pune', pincode: '411001',
    latitude: 19.07, longitude: 72.87, total_area: 2, area_unit: 'acre', rate_per_unit: 500000, total_amount: 1000000,
    contact_name: 'Agent Two', contact_number: '9111111111', qr_code_image_url: 'https://example.test/farm.png',
  };
  const client = propertyClient({ properties: [regular], agricultural_properties: [agriculture] });
  const service = load('src/services/propertyService.js', {
    '../lib/supabase': { supabase: client, supabaseRuntime: {} },
    './propertyAccess': {},
  });

  const rows = await service.getProperties();
  assert.deepEqual(client.selects, [
    { table: 'properties', columns: '*' },
    { table: 'agricultural_properties', columns: '*' },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { ...regular, source_table: 'properties', property_type: 'plot', status: 'verified' });
  assert.deepEqual(rows[1], { ...agriculture, source_table: 'agricultural_properties', property_type: 'agriculturalLand' });
});

test('mobile public listings exclude farm sold and archived records using listing_status', async () => {
  const rows = {
    properties: [{ id: 'plot-active', status: 'active' }],
    agricultural_properties: [
      { id: 'farm-active', listing_status: 'active', verification_status: 'verified' },
      { id: 'farm-sold', listing_status: 'sold', verification_status: 'verified' },
      { id: 'farm-archived', listing_status: 'archived', verification_status: 'rejected' },
      { id: 'farm-status-missing', verification_status: 'verified' },
    ],
  };
  const client = propertyClient(rows);
  const service = load('src/services/propertyService.js', {
    '../lib/supabase': { supabase: client, supabaseRuntime: {} },
    './propertyAccess': {},
  });
  const result = await service.getProperties();
  assert.deepEqual(result.map(row => row.id), ['plot-active', 'farm-active']);
});

test('dashboard defaults regular and pending agricultural records to Unverified without treating listing status as verification', () => {
  const service = load('admin-dashboard/src/services/propertyService.js');
  const regularActive = { id: 'regular-active', source_table: 'properties', status: 'active' };
  const regularLegacyVerified = { id: 'regular-legacy', source_table: 'properties', status: 'verified' };
  const agriculturePending = { id: 'agri-pending', source_table: 'agricultural_properties', verification_status: 'pending' };
  const agricultureVerified = { id: 'agri-verified', source_table: 'agricultural_properties', verification_status: 'verified' };
  const agricultureRejected = { id: 'agri-rejected', source_table: 'agricultural_properties', verification_status: 'rejected' };

  assert.equal(service.verificationStatus(regularActive), 'unverified');
  assert.equal(service.verificationStatus(regularLegacyVerified), 'unverified');
  assert.equal(service.verificationStatus(agriculturePending), 'unverified');
  assert.equal(service.verificationStatus(agricultureVerified), 'verified');
  assert.equal(service.verificationStatus(agricultureRejected), 'rejected');
  assert.equal(service.friendlyStatus('rejected'), 'Rejected');
});

test('dashboard category filters and overview counts separate verification from listing lifecycle', () => {
  const service = load('admin-dashboard/src/services/propertyService.js');
  const records = [
    { id: 'plot-1', source_table: 'properties', status: 'active' },
    { id: 'plot-2', source_table: 'properties', status: 'sold' },
    { id: 'plot-3', source_table: 'properties', status: 'archived' },
    { id: 'agri-1', source_table: 'agricultural_properties', verification_status: 'pending', listing_status: 'active' },
    { id: 'agri-2', source_table: 'agricultural_properties', verification_status: 'verified', listing_status: 'sold' },
    { id: 'agri-3', source_table: 'agricultural_properties', verification_status: 'rejected', listing_status: 'archived' },
  ];
  const stats = service.getDashboardStatistics(records);
  assert.deepEqual(stats, { total: 6, plots: 3, agricultural: 3, unverified: 4, verified: 1, rejected: 1, active: 2, sold: 2, archived: 2 });
  assert.deepEqual(records.filter(row => service.matchesPropertyCategory(row, 'unverified')).map(row => row.id), ['plot-1', 'plot-2', 'plot-3', 'agri-1']);
  assert.deepEqual(records.filter(row => service.matchesPropertyCategory(row, 'verified')).map(row => row.id), ['agri-2']);
  assert.deepEqual(records.filter(row => service.matchesPropertyCategory(row, 'rejected')).map(row => row.id), ['agri-3']);
  assert.deepEqual(records.filter(row => service.matchesPropertyCategory(row, 'active')).map(row => row.id), ['plot-1', 'agri-1']);
  assert.deepEqual(records.filter(row => service.matchesPropertyCategory(row, 'sold')).map(row => row.id), ['plot-2', 'agri-2']);
  assert.deepEqual(records.filter(row => service.matchesPropertyCategory(row, 'archived')).map(row => row.id), ['plot-3', 'agri-3']);
});

test('property actions expose repeatable verification and listing corrections where schemas support them', () => {
  const service = load('admin-dashboard/src/services/propertyService.js');
  const expected = ['verify', 'reject', 'sold', 'archive', 'delete'];
  const regular = service.getManagementActionOptions({ source_table: 'properties', status: 'active', verification_status: 'verified' });
  const agriculture = service.getManagementActionOptions({ source_table: 'agricultural_properties', verification_status: 'pending', listing_status: 'active' });
  const verifiedAgriculture = service.getManagementActionOptions({ source_table: 'agricultural_properties', verification_status: 'verified', listing_status: 'active' });
  assert.deepEqual(regular.map(item => item.id), expected);
  assert.deepEqual(agriculture.map(item => item.id), expected);
  assert.deepEqual(regular.map(item => item.supported), [true, true, true, true, true]);
  assert.deepEqual(agriculture.map(item => item.supported), [true, true, false, true, true]);
  assert.deepEqual(verifiedAgriculture.map(item => item.supported), [true, true, true, true, true]);
  const soldAgriculture = service.getManagementActionOptions({ source_table: 'agricultural_properties', verification_status: 'verified', listing_status: 'sold' });
  assert.deepEqual(soldAgriculture.map(item => item.id), ['verify', 'reject', 'sold', 'archive', 'activate', 'delete']);
  assert.equal(service.getManagementActionOptions({ source_table: 'properties', status: 'active' })[0].supported, false);
  assert.equal(agriculture[3].supported, true, 'farm archival is supported by listing_status regardless of verification state');
});

test('numeric regular and double precision agricultural coordinates map, while missing coordinates remain list data', () => {
  const { propertyToPlot } = load('src/browse/features/plots/propertyAdapter.ts');
  const { isValidPlot } = load('src/browse/features/map/types.ts');
  const regular = propertyToPlot({ id: 1, city: 'Latur', latitude: 18.4, longitude: 76.5, total_area: 1200, rate_per_sqft: 150 });
  const agriculture = propertyToPlot({ id: 2, source_table: 'agricultural_properties', property_type: 'agriculturalLand', city: 'Pune', latitude: 19.07, longitude: 72.87, total_area: 2, area_unit: 'acre', rate_per_unit: 500000, listing_status: 'sold' });
  const noCoordinates = propertyToPlot({ id: 3, city: 'Latur', latitude: null, longitude: null }, { allowMissingCoordinates: true });

  assert.equal(regular.latitude, 18.4);
  assert.equal(regular.longitude, 76.5);
  assert.equal(agriculture.latitude, 19.07);
  assert.equal(agriculture.longitude, 72.87);
  assert.equal(agriculture.areaSqft, 87120);
  assert.equal(agriculture.status, 'sold');
  assert.ok(noCoordinates, 'property remains available to the list');
  assert.equal(isValidPlot(noCoordinates), false, 'property without coordinates is excluded from map markers');
});

test('search filters locations, types, price and area, and sorts latest and by price', () => {
  const { filterAndSortProperties } = load('src/utils/propertySearch.js');
  const properties = [
    { id: 1, source_table: 'properties', property_type: 'plot', city: 'Latur', total_amount: 3000000, total_area: 1000, created_at: '2026-01-02' },
    { id: 2, source_table: 'agricultural_properties', property_type: 'agriculturalLand', city: 'Pune', total_amount: 2000000, total_area: 1.5, area_unit: 'acre', created_at: '2026-01-03' },
    { id: 3, source_table: 'properties', property_type: 'plot', city: 'Latur', total_amount: 4000000, total_area: 1500, created_at: '2026-01-01' },
  ];
  const base = { query: '', propertyType: 'all', minPrice: '', maxPrice: '', minArea: '', maxArea: '', sort: 'latest' };

  assert.deepEqual(filterAndSortProperties(properties, base).map(item => item.id), [2, 1, 3]);
  assert.deepEqual(filterAndSortProperties(properties, { ...base, sort: 'price-asc' }).map(item => item.id), [2, 1, 3]);
  assert.deepEqual(filterAndSortProperties(properties, { ...base, sort: 'price-desc' }).map(item => item.id), [3, 1, 2]);
  assert.deepEqual(filterAndSortProperties(properties, { ...base, query: 'latur', propertyType: 'regular', minPrice: '2500000', maxPrice: '4500000', minArea: '1200', maxArea: '1600' }).map(item => item.id), [3]);
  assert.deepEqual(filterAndSortProperties(properties, { ...base, propertyType: 'agriculture', minArea: '60000', maxArea: '70000' }).map(item => item.id), [2]);
});

test('bottom tabs are ordered as requested and Saved Properties is not in the profile menu', () => {
  const tabs = fs.readFileSync(path.join(path.resolve('.'), 'src/navigation/MainTabs.jsx'), 'utf8');
  const profile = fs.readFileSync(path.join(path.resolve('.'), 'src/screens/property/MyPropertiesScreen.jsx'), 'utf8');
  assert.deepEqual([...tabs.matchAll(/<Tab\.Screen name="([^"]+)"/g)].map(match => match[1]), [
    'Property', 'Search', 'SavedProperties', 'Offers', 'Profile',
  ]);
  assert.match(tabs, /backBehavior="history"/);
  assert.doesNotMatch(profile, /title="Saved Properties"|title="Favourite"/);
});
