import assert from 'node:assert/strict';
import test from 'node:test';
import {checkFilter, editFilterStyle, filterRules, previewStyle} from '../shared/lootFilter.ts';

test('filter validation checks block locations, imports and supported style arguments', () => {
  const valid = '# my filter\nImport "base.filter" Optional\nShow\n  BaseType == "Sample #1" # comment\n  PlayAlertSound None\n';
  assert.deepEqual(checkFilter(valid), []);
  const invalid = 'SetFontSize 30\nShow\n  SetFontSize 46\n  SetTextColor 255 256 0\n  BaseType == "bad\nImport "Exile Desk (managed).filter"';
  assert.deepEqual(checkFilter(invalid).map(error => error.line), [1, 3, 4, 5, 6]);
});

test('editing one filter block keeps adjacent blocks, conditions and CRLF', () => {
  const source = '\uFEFFShow\r\n  BaseType == "Divine Orb"\r\n  SetFontSize 20\r\n\r\nShow\r\n  SetFontSize 30\r\n';
  const updated = editFilterStyle(source, 1, 'SetFontSize', ['42']);
  const [first, second] = filterRules(updated);
  assert.equal(previewStyle(first).fontSize, 42);
  assert.equal(previewStyle(second).fontSize, 30);
  assert.ok(first.body.includes('BaseType == "Divine Orb"'));
  assert.equal(first.body.filter(line => line.startsWith('SetFontSize')).length, 1);
  assert.ok(updated.startsWith('\uFEFFShow\r\n'));
  assert.ok(updated.endsWith('\r\n'));
  assert.throws(() => editFilterStyle('Import "base.filter" Optional\n', 1, 'SetFontSize', ['42']));
});
