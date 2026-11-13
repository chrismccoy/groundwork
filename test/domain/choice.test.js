import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChoice, optionButtons } from '../../domain/choice.js';

const COLOURS = [
  { key: 'red', label: 'Red' },
  { key: 'blue', label: 'Blue' },
];

test('createChoice: is, label and stored, with the default for anything unknown', () => {
  const choice = createChoice({ options: COLOURS, defaultKey: 'red', message: 'Pick a colour.' });
  assert.equal(choice.is('blue'), true);
  assert.equal(choice.is('green'), false);
  assert.equal(choice.is(undefined), false);
  assert.equal(choice.label('blue'), 'Blue');
  assert.equal(choice.label('green'), 'green', 'an unknown key labels as itself');
  assert.equal(choice.stored('blue'), 'blue');
  assert.equal(choice.stored('green'), 'red');
  assert.equal(choice.stored(null), 'red');
  assert.deepEqual([choice.defaultKey, choice.message, choice.options], ['red', 'Pick a colour.', COLOURS]);
  assert.ok(Object.isFrozen(choice));
});

test('optionButtons maps options to the { value, label } the choice-buttons partial takes', () => {
  assert.deepEqual(optionButtons(COLOURS), [
    { value: 'red', label: 'Red' },
    { value: 'blue', label: 'Blue' },
  ]);
});
