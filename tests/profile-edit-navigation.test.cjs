const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function read(relative) {
  return fs.readFileSync(path.join(path.resolve('.'), relative), 'utf8');
}

test('profile save confirms before resetting navigation to My Properties', () => {
  const screen = read('src/screens/property/ProfileScreen.tsx');
  const navigator = read('src/navigation/appnavigator.jsx');

  assert.match(screen, /if \(busy\.current\) return/);
  assert.match(screen, /await supabase\.auth\.updateUser\(\{ data: profileWithPhoto \}\)/);
  assert.match(screen, /onPress=\{closeSuccess\}/);
  assert.match(screen, /onSaveComplete\?\.\(\)/);
  assert.match(screen, /onPress=\{\(\) => navigation\.goBack\(\)\}/);
  assert.match(screen, /Ionicons name="arrow-back"/);
  assert.match(screen, /styles\.iconButton/);
  assert.match(navigator, /navigation\.reset\(\{ index: 0, routes: \[\{ name: 'MainTabs', params: \{ screen: 'Profile' \} \}\] \}\)/);
});

test('address field scrolls into view while keyboard avoidance remains platform-aware', () => {
  const screen = read('src/screens/property/ProfileScreen.tsx');

  assert.match(screen, /behavior=\{Platform\.OS === 'ios' \? 'padding' : 'height'\}/);
  assert.match(screen, /keyboardVerticalOffset=\{0\}/);
  assert.match(screen, /keyboardShouldPersistTaps="handled"/);
  assert.match(screen, /scrollRef\.current\?\.scrollToEnd\(\{ animated: true \}\)/);
  assert.match(screen, /onFocus=\{onFocus\}/);
  assert.match(screen, /onFocus=\{revealAddressAboveKeyboard\}/);
});

test('profile screen loads and upserts the authenticated public profile before success', () => {
  const screen = read('src/screens/property/ProfileScreen.tsx');

  assert.match(screen, /\.from\('profiles'\)\s*\.select\(PROFILE_COLUMNS\)\s*\.eq\('id', user\.id\)\s*\.maybeSingle\(\)/);
  assert.match(screen, /\.from\('profiles'\)\s*\.upsert\(profileRow, \{ onConflict: 'id' \}\)/);
  assert.match(screen, /id: user\.id/);
  assert.match(screen, /phone: user\.phone \|\| null/);
  assert.match(screen, /email: user\.email \|\| null/);
  assert.match(screen, /await supabase\.auth\.updateUser\(\{ data: profileWithPhoto \}\)/);
  assert.match(screen, /setShowSuccess\(true\)/);
  assert.match(screen, /useFocusEffect\(useCallback/);
});
