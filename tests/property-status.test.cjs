/* global __dirname */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/services/propertyStatus.js'), 'utf8')
  .replaceAll('export function', 'function');
const moduleForStatus = { exports: {} };
new Function('module', 'exports', `${source}\nmodule.exports = { getVerificationStatus, getListingStatus, listingStatusLabel, verificationStatusLabel, getDisplayPropertyStatus };`)(moduleForStatus, moduleForStatus.exports);
const { getVerificationStatus, getListingStatus, listingStatusLabel, verificationStatusLabel, getDisplayPropertyStatus } = moduleForStatus.exports;

test('verification display reads only verification_status', () => {
  assert.equal(getVerificationStatus({ status: 'active', verification_status: 'rejected' }), 'rejected');
  assert.equal(getVerificationStatus({ status: 'verified', verification_status: 'unverified' }), 'unverified');
  assert.equal(getVerificationStatus({ verification_status: 'verified' }), 'verified');
  assert.equal(getDisplayPropertyStatus({ source_table: 'properties', verification_status: 'unverified', status: 'active' }), 'unverified');
  assert.equal(getDisplayPropertyStatus({ source_table: 'properties', verification_status: 'rejected', status: 'active' }), 'rejected');
  assert.equal(getDisplayPropertyStatus({ source_table: 'properties', verification_status: 'verified', status: 'active' }), 'active');
  assert.equal(getDisplayPropertyStatus({ source_table: 'properties', verification_status: 'verified', status: 'sold_out' }), 'sold_out');
  assert.equal(getDisplayPropertyStatus({ source_table: 'agricultural_properties', verification_status: 'verified', listing_status: 'archived' }), 'archived');
  assert.equal(getDisplayPropertyStatus({ source_table: 'agricultural_properties', verification_status: 'verified', listing_status: 'sold' }), 'sold_out');
  assert.equal(getDisplayPropertyStatus({ source_table: 'agricultural_properties', verification_status: 'pending', listing_status: 'sold' }), 'unverified');
});

test('listing status remains separate and agricultural verification is not treated as listing state', () => {
  assert.equal(getListingStatus({ source_table: 'properties', status: 'sold' }), 'sold_out');
  assert.equal(listingStatusLabel('sold_out'), 'Sold Out');
  assert.equal(getListingStatus({ source_table: 'agricultural_properties', listing_status: 'active', verification_status: 'rejected' }), 'active');
  assert.equal(getListingStatus({ source_table: 'agricultural_properties', status: 'sold', verification_status: 'rejected' }), '', 'farm verification_status and regular status must not stand in for listing_status');
  assert.equal(verificationStatusLabel('rejected'), 'Rejected');
});

test('farm Sold and Archived realtime updates leave the active mobile feed and can reappear as Active', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/services/propertyService.js'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const serviceModule = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(serviceModule, serviceModule.exports, name => {
    if (name === '../lib/supabase') return { supabase: {}, supabaseRuntime: {} };
    if (name === './propertyAccess') return {};
    return require(name);
  });
  const property = { id: 'farm-1', source_table: 'agricultural_properties', created_by: 'owner-1', verification_status: 'verified', listing_status: 'active' };
  const soldRows = serviceModule.exports.applyPropertyChange([property], {
    kind: 'change', table: 'agricultural_properties', eventType: 'UPDATE',
    record: { ...property, listing_status: 'sold' },
  }, 'owner-1');
  assert.deepEqual(soldRows, []);
  const activeRows = serviceModule.exports.applyPropertyChange([], {
    kind: 'change', table: 'agricultural_properties', eventType: 'UPDATE',
    record: { ...property, listing_status: 'active' },
  }, 'owner-1');
  assert.equal(activeRows[0].listing_status, 'active');
  assert.equal(activeRows[0].verification_status, 'verified');
});

test('farm listing feed migration filters using listing_status and preserves verification field', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../database/migrations/20261217_agricultural_listing_status_feed.sql'), 'utf8');
  assert.match(sql, /lower\(coalesce\(b\.listing_status, ''\)\) = 'active'/);
  assert.match(sql, /lower\(coalesce\(a\.listing_status, ''\)\) = 'active'/);
  assert.doesNotMatch(sql, /coalesce\([ab]\.verification_status, 'active'\) not in/);
  assert.doesNotMatch(sql, /alter table|create table|policy/i);
});

test('property Realtime uses one shared channel for both tables and cleans up after the final listener', () => {
  const channels = [];
  let removed = 0;
  const fakeSupabase = {
    channel(name) {
      const channel = {
        name, handlers: [], on(type, filter, callback) { this.handlers.push({ type, filter, callback }); return this; },
        subscribe(callback) { this.setStatus = callback; callback('SUBSCRIBED'); return this; },
      };
      channels.push(channel);
      return channel;
    },
    removeChannel() { removed += 1; },
  };
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/services/propertyRealtimeService.js'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const serviceModule = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(serviceModule, serviceModule.exports, name => {
    if (name === 'react-native') return { AppState: { addEventListener: () => ({ remove() {} }) } };
    if (name === '../lib/supabase') return { supabase: fakeSupabase };
    return require(name);
  });
  const receivedA = [], receivedB = [];
  const unsubscribeA = serviceModule.exports.subscribeToPropertyChanges(event => receivedA.push(event));
  const unsubscribeB = serviceModule.exports.subscribeToPropertyChanges(event => receivedB.push(event));
  assert.equal(channels.length, 1);
  assert.deepEqual(channels[0].handlers.map(item => item.filter.table), ['properties', 'agricultural_properties']);
  for (const handler of channels[0].handlers) handler.callback({ eventType: 'UPDATE', new: { id: 'property-1' }, old: {} });
  assert.equal(receivedA.length, 2);
  assert.equal(receivedB.length, 2);
  unsubscribeA();
  assert.equal(removed, 0);
  unsubscribeB();
  assert.equal(removed, 1);
});
