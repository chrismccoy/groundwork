import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SOURCE = fs.readFileSync(new URL('../../public/js/save-bar.js', import.meta.url), 'utf8');

function fakeElement(children = {}) {
  const listeners = [];
  return {
    listeners,
    hidden: false,
    textContent: '',
    getAttribute: () => 'settings-form',
    querySelector: (selector) => children[selector] ?? null,
    addEventListener: (type, _fn, capture = false) => listeners.push([type, capture]),
  };
}

function runWith({ go, stay }) {
  const bar = fakeElement({ '[data-save-bar-count]': fakeElement(), '[data-save-bar-discard]': fakeElement() });
  const dialog = fakeElement({
    '[data-leave-dialog-text]': fakeElement(),
    '[data-leave-go]': go ? fakeElement() : null,
    '[data-leave-stay]': stay ? fakeElement() : null,
  });
  const form = { ...fakeElement(), elements: [] };
  const document = {
    ...fakeElement({ '[data-save-bar]': bar, '[data-leave-dialog]': dialog }),
    getElementById: () => form,
  };
  const window = fakeElement();
  vm.runInNewContext(SOURCE, { document, window, console: { warn: () => {} }, location: {}, Element: class {}, URL });
  return document.listeners;
}

test('with both dialog buttons the script guards link clicks and form submits', () => {
  const listeners = runWith({ go: true, stay: true });
  assert.ok(listeners.some(([type, capture]) => type === 'click' && capture));
  assert.ok(listeners.some(([type, capture]) => type === 'submit' && capture));
});

test('a dialog missing its Leave or Stay button leaves links and submits alone and does not throw', () => {
  for (const buttons of [
    { go: false, stay: true },
    { go: true, stay: false },
  ]) {
    const listeners = runWith(buttons);
    assert.deepEqual(
      listeners.filter(([, capture]) => capture),
      [],
      JSON.stringify(buttons),
    );
  }
});
