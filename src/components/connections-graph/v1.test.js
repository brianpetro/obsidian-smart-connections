import test from 'node:test';
import assert from 'node:assert/strict';
import { create_graph_fixture } from '../../../test/fixtures/connections_graph.js';
import { connections_list_item_toggle_pinned } from '../../actions/connections-list-item/toggle_pinned.js';
import { connections_list_item_hide } from '../../actions/connections-list-item/hide.js';
import { connections_list_unhide_all } from '../../actions/connections-list/unhide_all.js';
import { connections_list_unpin_all } from '../../actions/connections-list/unpin_all.js';

const component_url = new URL('./v1.js', import.meta.url);

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('Base graph metadata names the 2D visualization without advertising note links', () => {
  const { graph } = create_graph_fixture(component_url);
  assert.match(graph.display_name, /2D similarity map/);
  assert.equal(graph.description.includes('2D'), true);
  assert.equal(graph.description.includes('arrows'), false);
});

test('graph render returns its shell before D3 completes and cancels initialization after removal', async () => {
  const pending = deferred();
  const fixture = create_graph_fixture(component_url, { activeWindow: { d3: pending.promise } });
  const results = await fixture.list.get_results({});
  const root = await fixture.graph.render.call(fixture.view, fixture.list, { results });
  assert.equal(root, fixture.container);
  assert.equal(fixture.simulations.length, 0);
  fixture.dispose();
  pending.resolve(fixture.d3);
  await settle();
  assert.equal(fixture.simulations.length, 0);
  assert.equal(fixture.observers.length, 0);
  assert.deepEqual(fixture.errors, []);
});

test('removal during result preparation does not create graph resources later', async () => {
  const pending = deferred();
  const fixture = create_graph_fixture(component_url, { get_graph_connections_results: () => pending.promise });
  const work = fixture.graph.post_process.call(fixture.view, fixture.list, fixture.container, { results: [] });
  fixture.dispose();
  pending.resolve([]);
  await work;
  assert.equal(fixture.simulations.length, 0);
  assert.equal(fixture.observers.length, 0);
});

test('a detached shell initializes normally and disposes observers, simulation and subscriptions', async () => {
  const fixture = create_graph_fixture(component_url);
  await fixture.mount();
  assert.equal(fixture.simulations.length, 1);
  assert.equal(fixture.observers.length, 1);
  assert.equal(fixture.listeners.get('connections:feedback_changed').size, 1);
  const simulation = fixture.simulations[0];
  const observer = fixture.observers[0];
  fixture.dispose();
  assert.equal(simulation.stopped, 1);
  assert.equal(observer.disconnected, 1);
  assert.equal(fixture.listeners.get('connections:feedback_changed').size, 0);
  observer.callback();
  assert.equal(simulation.restarted, 0);
  assert.deepEqual(fixture.errors, []);
});

test('live feedback changes node state without replacing the ranked snapshot or restarting layout', async () => {
  const fixture = create_graph_fixture(component_url);
  const results = await fixture.mount();
  const result = results.find(row => row.item === fixture.first);
  const feedback = result.feedback;
  const queries = fixture.queries.length;
  const node = fixture.node(fixture.first.key);
  node.classList.add('sc-graph-node-hover');
  assert.equal(connections_list_item_toggle_pinned.call(fixture.list, { target_item: fixture.first }), true);
  assert.equal(node.classList.contains('sc-result-pinned'), true);
  assert.equal(node.getAttribute('data-pinned'), 'true');
  assert.equal(node.datum.isPinned, true);
  assert.equal(connections_list_item_toggle_pinned.call(fixture.list, { target_item: fixture.first }), true);
  assert.equal(node.classList.contains('sc-result-pinned'), false);
  assert.equal(node.getAttribute('data-pinned'), null);
  assert.equal(connections_list_item_hide.call(fixture.list, { target_item: fixture.first }), true);
  assert.equal(node.classList.contains('sc-result-hidden'), true);
  assert.equal(node.datum.isHidden, true);
  assert.equal(connections_list_unhide_all.call(fixture.list), true);
  assert.equal(node.classList.contains('sc-result-hidden'), false);
  assert.equal(connections_list_item_toggle_pinned.call(fixture.list, { target_item: fixture.first }), true);
  assert.equal(connections_list_unpin_all.call(fixture.list), true);
  assert.equal(node.classList.contains('sc-result-pinned'), false);
  assert.equal(node.classList.contains('sc-graph-node-hover'), true);
  assert.equal(result.feedback, feedback);
  assert.equal(feedback.state, 'default');
  assert.equal(fixture.list.results, results);
  assert.equal(fixture.queries.length, queries);
  assert.equal(fixture.simulations.length, 1);
  assert.equal(fixture.simulations[0].restarted, 0);
  fixture.dispose();
});

test('feedback notifications are scoped to the graph center and pin retains precedence over hide', async () => {
  const fixture = create_graph_fixture(component_url);
  await fixture.mount();
  const node = fixture.node(fixture.first.key);
  fixture.target.data.connections['smart_sources:First.md'] = { pinned: 1, hidden: 2 };
  fixture.env.events.emit('connections:feedback_changed', { collection_key: 'smart_sources', item_key: 'Other.md' });
  assert.equal(node.classList.contains('sc-result-pinned'), false);
  fixture.target.emit_event('connections:feedback_changed');
  assert.equal(node.classList.contains('sc-result-pinned'), true);
  assert.equal(node.classList.contains('sc-result-hidden'), false);
  connections_list_item_toggle_pinned.call(fixture.list, { target_item: fixture.first });
  assert.equal(node.classList.contains('sc-result-pinned'), false);
  assert.equal(node.classList.contains('sc-result-hidden'), true);
  fixture.observers[0].callback();
  assert.equal(fixture.node(fixture.first.key).classList.contains('sc-result-hidden'), true);
  fixture.dispose();
});
