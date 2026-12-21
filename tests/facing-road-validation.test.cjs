const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadValidation() {
  const file = path.join(path.resolve('.'), 'src/screens/forms/facingRoadValidation.ts');
  const source = fs.readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const module = { exports: {} };
  new Function('module', 'exports', outputText)(module, module.exports);
  return module.exports;
}

test('selected facing road widths accept positive whole numbers only', () => {
  const { getFacingRoadWidthError } = loadValidation();
  for (const value of ['10', '15', '20', '30', '40']) {
    assert.equal(getFacingRoadWidthError({ direction: 'East', selected: true, value }), '');
  }
  for (const value of ['', '0', '-10', '15.5', 'abc', '10 ft', '10/20']) {
    assert.equal(
      getFacingRoadWidthError({ direction: 'North', selected: true, value }),
      value ? 'Please enter a valid positive integer road width for North.' : 'Road details are required for North.',
    );
  }
});

test('unselected facing widths are optional and multiple selected directions validate independently', () => {
  const { getFacingRoadWidthErrors } = loadValidation();
  assert.deepEqual(getFacingRoadWidthErrors([{ direction: 'South', selected: false, value: '' }]), {});
  assert.deepEqual(getFacingRoadWidthErrors([
    { direction: 'East', selected: true, value: '20' },
    { direction: 'West', selected: true, value: '' },
    { direction: 'North', selected: true, value: '15.5' },
    { direction: 'South', selected: false, value: '' },
  ]), {
    West: 'Road details are required for West.',
    North: 'Please enter a valid positive integer road width for North.',
  });
});
