import test from 'node:test';
import assert from 'node:assert/strict';
import { create_fixture, flush } from './helpers/connections_view_fixture.mjs';

test('revealing hidden Connections catches up to the active note after skipped source events', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  view.container.visible = false;
  fixture.workspace.active_path = 'B.md';
  fixture.env.events.emit('sources:opened', { item_key: 'B.md' });
  view.onResize();
  assert.equal(view.current, fixture.items['A.md']);
  view.container.visible = true;
  view.onResize();
  await flush();
  assert.equal(view.current, fixture.items['B.md']);
  assert.equal(view.container.children[0].target, 'B.md');
  assert.equal(view.paused, false);
  const render_count = fixture.renders.length;
  view.onResize();
  view.onResize();
  await flush();
  assert.equal(fixture.renders.length, render_count);
});

test('visibility catch-up keeps an explicitly paused target and Resume still follows active note', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  await view.select_target(fixture.items['C.md']);
  view.container.visible = false;
  fixture.workspace.active_path = 'B.md';
  fixture.env.events.emit('sources:opened', { item_key: 'B.md' });
  view.container.visible = true;
  view.onResize();
  await flush();
  assert.equal(view.current, fixture.items['C.md']);
  assert.equal(view.paused, true);
  await view.toggle_paused();
  assert.equal(view.current, fixture.items['B.md']);
  assert.equal(view.paused, false);
});

test('visibility hooks do not replace loading UI or bypass initialization', async () => {
  const fixture = create_fixture({ loaded: false });
  const view = await fixture.create_view();
  fixture.workspace.active_path = 'B.md';
  view.onResize();
  assert.equal(fixture.renders.length, 0);
  assert.equal(view.container.loading, true);
  await fixture.finish_load();
  assert.equal(view.current, fixture.items['B.md']);
  fixture.env.state = 'loading';
  fixture.workspace.active_path = 'C.md';
  view.onResize();
  await flush();
  assert.equal(view.current, fixture.items['B.md']);
});

test('visibility ignores disconnected, absent, unindexed, and disabled-media sources', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  const original_count = fixture.renders.length;
  fixture.workspace.active_path = 'B.md';
  view.container.isConnected = false;
  view.onResize();
  view.container.isConnected = true;
  for (const active_path of [null, 'missing.md', 'B.md']) {
    fixture.workspace.active_path = active_path;
    fixture.items['B.md'].is_media = true;
    fixture.items['B.md'].should_embed = false;
    view.onResize();
  }
  await flush();
  assert.equal(view.current, fixture.items['A.md']);
  assert.equal(fixture.renders.length, original_count);
});

test('an older pending source debounce cannot undo visibility catch-up', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  fixture.workspace.active_path = 'B.md';
  fixture.env.events.emit('sources:opened', { item_key: 'B.md' });
  view.container.visible = false;
  fixture.workspace.active_path = 'C.md';
  view.container.visible = true;
  view.onResize();
  await fixture.run_timers(250);
  assert.equal(view.current, fixture.items['C.md']);
});

test('returning to the already rendered source cancels an older follow debounce', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  fixture.workspace.active_path = 'B.md';
  fixture.env.events.emit('sources:opened', { item_key: 'B.md' });
  fixture.workspace.active_path = 'A.md';
  fixture.env.events.emit('sources:opened', { item_key: 'A.md' });
  await fixture.run_timers(250);
  assert.equal(view.current, fixture.items['A.md']);
});

test('settings and embeddings can still refresh a paused explicit target', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  await view.select_target(fixture.items['C.md']);
  const original_count = fixture.renders.length;
  fixture.env.events.emit('settings:changed', {
    path: ['connections_lists', 'connections_view_location'], path_string: 'connections_lists.connections_view_location',
  });
  await flush();
  assert.equal(fixture.renders.length, original_count);
  fixture.env.events.emit('settings:changed', { path: ['connections_lists', 'results_limit'] });
  await flush();
  fixture.env.events.emit('items:embedded', { collection_key: 'smart_sources', keys: ['C.md'] });
  await flush();
  assert.equal(fixture.renders.length, original_count + 2);
  assert.equal(view.current, fixture.items['C.md']);
  assert.equal(view.paused, true);
});
