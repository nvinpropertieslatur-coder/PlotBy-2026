const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function read(relative) {
  return fs.readFileSync(path.join(path.resolve('.'), relative), 'utf8');
}

test('Supabase client persists and refreshes its session through AsyncStorage', () => {
  const client = read('src/lib/supabase.ts');
  assert.match(client, /storage:\s*AsyncStorage/);
  assert.match(client, /persistSession:\s*true/);
  assert.match(client, /autoRefreshToken:\s*true/);
  assert.match(client, /detectSessionInUrl:\s*false/);
});

test('app waits for session restoration and routes signed-in launches to My Properties', () => {
  const app = read('App.tsx');
  const navigator = read('src/navigation/appnavigator.jsx');
  const tabs = read('src/navigation/MainTabs.jsx');
  assert.match(app, /supabase\.auth\.getSession\(\)/);
  assert.match(app, /onAuthStateChange/);
  assert.match(app, /authState\.ready\s*\?/);
  assert.match(navigator, /initialRouteName=\{isAuthenticated \? 'MainTabs' : 'SignIn'\}/);
  assert.match(tabs, /initialTab === 'Profile'/);
  assert.match(app, /navigationRef\.resetRoot\(\{ index: 0, routes: \[\{ name: 'SignIn' \}\] \}\)/);
});

test('normal WhatsApp OTP flow still installs the server-issued Supabase session', () => {
  const otp = read('src/screens/OTP/OTPScreen.tsx');
  assert.match(otp, /supabase\.auth\.setSession\(/);
  assert.match(otp, /supabase\.auth\.getSession\(\)/);
  assert.match(otp, /returnToApp\(\)/);
});
