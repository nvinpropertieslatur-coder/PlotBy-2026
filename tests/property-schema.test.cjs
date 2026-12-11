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

test('fetches each existing property table without naming columns absent from either schema', async () => {
  const regular = {
    id: 12, user_id: 'owner-1', status: 'verified', address: 'Main Road', city: 'Latur', pincode: '413512',
    latitude: 18.4, longitude: 76.5, total_area: 1200, rate_per_sqft: 150, total_amount: 180000,
    agent_full_name: 'Agent One', agent_contact_number: '9000000000', qr_code_image_url: 'https://example.test/plot.png',
  };
  const agriculture = {
    id: 34, created_by: 'owner-2', verification_status: 'verified', address: 'Farm Road', city: 'Pune', pincode: '411001',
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
  assert.deepEqual(rows[1], { ...agriculture, source_table: 'agricultural_properties', property_type: 'agriculturalLand', status: 'verified' });
});

test('numeric regular and double precision agricultural coordinates map, while missing coordinates remain list data', () => {
  const { propertyToPlot } = load('src/browse/features/plots/propertyAdapter.ts');
  const { isValidPlot } = load('src/browse/features/map/types.ts');
  const regular = propertyToPlot({ id: 1, city: 'Latur', latitude: 18.4, longitude: 76.5, total_area: 1200, rate_per_sqft: 150 });
  const agriculture = propertyToPlot({ id: 2, source_table: 'agricultural_properties', property_type: 'agriculturalLand', city: 'Pune', latitude: 19.07, longitude: 72.87, total_area: 2, area_unit: 'acre', rate_per_unit: 500000 });
  const noCoordinates = propertyToPlot({ id: 3, city: 'Latur', latitude: null, longitude: null }, { allowMissingCoordinates: true });

  assert.equal(regular.latitude, 18.4);
  assert.equal(regular.longitude, 76.5);
  assert.equal(agriculture.latitude, 19.07);
  assert.equal(agriculture.longitude, 72.87);
  assert.equal(agriculture.areaSqft, 87120);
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
