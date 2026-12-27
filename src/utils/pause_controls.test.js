import test from 'node:test';
import assert from 'node:assert/strict';

import { apply_pause_state, toggle_pause_state } from './pause_controls.js';

test('apply_pause_state coerces value to boolean', () => {
  const context = { paused: false, pause_controls: { update: () => {} } };
  const result = apply_pause_state(context, 'yes');
  assert.equal(result, true);
  assert.equal(context.paused, true);
});

test('apply_pause_state notifies controls when available', () => {
  let updated_value = null;
  const context = {
    paused: false,
    pause_controls: { update: value => { updated_value = value; } }
  };
  apply_pause_state(context, false);
  assert.equal(updated_value, false);
});

test('toggle_pause_state flips state and notifies controls', () => {
  let last_value = null;
  const context = {
    paused: false,
    pause_controls: { update: value => { last_value = value; } }
  };
  const first = toggle_pause_state(context);
  assert.equal(first, true);
  assert.equal(context.paused, true);
  assert.equal(last_value, true);
  const second = toggle_pause_state(context);
  assert.equal(second, false);
  assert.equal(context.paused, false);
  assert.equal(last_value, false);
});
