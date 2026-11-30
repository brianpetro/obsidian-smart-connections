import test from 'node:test';
import assert from 'node:assert/strict';
import { create_fixture, create_component_fixture, deferred, flush } from './helpers/connections_view_fixture.mjs';

test('cold View connections retains B through deferred leaf creation and initialization with A active', async () => {
  const fixture = create_fixture({ delayed_open: true, loaded: false });
  await fixture.source_view_connections.call(fixture.items['B.md']);
  fixture.open_gate.resolve();
  await flush();
  await fixture.run_timers(100);
  assert.equal(fixture.renders.length, 0);
  assert.equal(fixture.leaf.view.container.loading, true);
  await fixture.finish_load();
  const view = fixture.leaf.view;
  assert.equal(view.current, fixture.items['B.md']);
  assert.equal(view.paused, true);
  assert.equal(view.container.children[0].target, 'B.md');
  await view.toggle_paused();
  assert.equal(view.paused, false);
  assert.equal(view.current, fixture.items['A.md']);
});

test('a discoverable view queues explicit selection until the environment is ready', async () => {
  const fixture = create_fixture({ loaded: false });
  const view = await fixture.create_view();
  await fixture.source_view_connections.call(fixture.items['B.md']);
  assert.equal(fixture.renders.length, 0);
  assert.equal(view.container.loading, true);
  await fixture.finish_load();
  assert.equal(view.current, fixture.items['B.md']);
  assert.equal(view.paused, true);
});

test('a delayed default open render keeps an explicitly selected target', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  await view.select_target(fixture.items['B.md']);
  await view.render_view_when_ready({ active: true });
  assert.equal(view.current, fixture.items['B.md']);
  assert.equal(view.container.children[0].target, 'B.md');
  assert.equal(view.paused, true);
});

test('a newer selection wins over a late cold-open callback', async () => {
  const fixture = create_fixture({ delayed_open: true });
  await fixture.source_view_connections.call(fixture.items['B.md']);
  fixture.open_gate.resolve();
  await flush();
  const view = fixture.leaf.view;
  await view.select_target(fixture.items['C.md']);
  await fixture.run_timers(100);
  assert.equal(view.current, fixture.items['C.md']);
  assert.equal(view.paused, true);
});

test('a slow earlier reveal cannot replace the later explicit target', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  const old_reveal = deferred();
  let reveal_count = 0;
  fixture.workspace.revealLeaf = () => ++reveal_count === 1 ? old_reveal.promise : Promise.resolve();
  const first = fixture.source_view_connections.call(fixture.items['B.md']);
  await fixture.source_view_connections.call(fixture.items['C.md']);
  old_reveal.resolve();
  await first;
  assert.equal(view.current, fixture.items['C.md']);
});

test('a revealed deferred leaf uses the live view without replaying an older selection', async () => {
  const fixture = create_fixture();
  const opening = deferred();
  const revealing = deferred();
  fixture.leaf.setViewState = () => {
    fixture.leaf.view = { deferred: true };
    return opening.promise;
  };
  fixture.workspace.revealLeaf = () => revealing.promise;
  const first = fixture.source_view_connections.call(fixture.items['B.md']);
  await flush();
  const view = await fixture.create_view();
  await view.select_target(fixture.items['C.md']);
  revealing.resolve();
  await first;
  assert.equal(view.current, fixture.items['C.md']);
  opening.resolve();
  await flush();
  await fixture.run_timers(100);
  assert.equal(view.current, fixture.items['C.md']);
});

test('Resume cancels an older explicit open callback and follows the active note', async () => {
  const fixture = create_fixture({ delayed_open: true });
  await fixture.source_view_connections.call(fixture.items['B.md']);
  fixture.open_gate.resolve();
  await flush();
  const view = fixture.leaf.view;
  await view.select_target(fixture.items['C.md']);
  await view.toggle_paused();
  await fixture.run_timers(100);
  assert.equal(view.current, fixture.items['A.md']);
  assert.equal(view.paused, false);
});

test('an earlier asynchronous fragment cannot replace a newer selected fragment', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  const first_fragment = deferred();
  fixture.env.smart_components.render_component = async (key, scope, params) => {
    if (params.connections_item.key === 'B.md') await first_fragment.promise;
    return { target: params.connections_item.key };
  };
  const first = view.select_target(fixture.items['B.md']);
  await view.select_target(fixture.items['C.md']);
  first_fragment.resolve();
  await first;
  assert.equal(view.current, fixture.items['C.md']);
  assert.equal(view.container.children[0].target, 'C.md');
});

test('an older component result cannot rebind pause controls after a newer render', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  const first_results = deferred();
  const old = create_component_fixture();
  const latest = create_component_fixture();
  const target = fixture.items['B.md'];
  target.connections = { item: target };
  fixture.env.smart_components.render_component = () => first_results.promise;
  const old_work = old.post_process.call(old.presenter, view, old.container, { connections_item: target, render_id: view.render_id });
  view.render_id = (view.render_id || 0) + 1;
  fixture.env.smart_components.render_component = async () => ({});
  await latest.post_process.call(latest.presenter, view, latest.container, { connections_item: target, render_id: view.render_id });
  const latest_controls = view.pause_controls;
  first_results.resolve({});
  await old_work;
  assert.equal(view.pause_controls, latest_controls);
  view.set_paused(true);
  assert.equal(latest.container.selectors['[data-action="toggle-pause"]'].getAttribute('aria-pressed'), 'true');
});

test('a pending source-follow debounce cannot replace an explicit paused selection', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  fixture.env.events.emit('sources:opened', { item_key: 'B.md' });
  await view.select_target(fixture.items['C.md']);
  await fixture.run_timers(250);
  assert.equal(view.current, fixture.items['C.md']);
  assert.equal(view.paused, true);
});

test('a pending source-follow debounce cannot replace the active note after Resume', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  fixture.env.events.emit('sources:opened', { item_key: 'B.md' });
  await view.select_target(fixture.items['C.md']);
  await view.toggle_paused();
  await fixture.run_timers(250);
  assert.equal(view.current, fixture.items['A.md']);
  assert.equal(view.paused, false);
});

test('source following still updates a visible unpaused view without duplicate listeners', async () => {
  const fixture = create_fixture();
  const view = await fixture.create_view();
  fixture.workspace.active_path = 'B.md';
  fixture.env.events.emit('sources:opened', { item_key: 'B.md' });
  await fixture.run_timers(250);
  assert.equal(view.current, fixture.items['B.md']);
  assert.equal(view.paused, false);
  assert.equal(fixture.listeners.get('sources:opened').size, 1);
  assert.doesNotThrow(() => fixture.env.events.emit('sources:opened', { item_key: 'missing.md' }));
});
