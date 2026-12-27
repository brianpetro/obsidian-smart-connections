import { get_visible_connections_results } from './get_visible_connections_results.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CollectionItem } from 'smart-collections';
import { connections_list_item_toggle_pinned } from '../actions/connections-list-item/toggle_pinned.js';
import { create_feedback_fixture, result_keys } from '../../test/fixtures/connections_feedback.js';
import { resolve_connection_feedback } from './connections_list_item_state.js';
import { get_graph_connections_results } from './get_graph_connections_results.js';
import { get_random_connection } from './get_random_connection.js';
import { filter_hidden_results } from './filter_hidden_results.js';

for (const [record, state] of [
  [{}, 'default'], [{ pinned: 1 }, 'pinned'], [{ hidden: 1 }, 'hidden'],
  [{ pinned: 1, hidden: 2 }, 'pinned'], [{ pinned: null, hidden: 2 }, 'hidden'],
  [{ pinned: 0, hidden: 2 }, 'pinned'], [{ hidden: 0 }, 'hidden'],
]) {
  test(`feedback resolves ${JSON.stringify(record)} as ${state} without mutation`, () => {
    const { target, pinned } = create_feedback_fixture();
    target.data.connections['smart_sources:Pinned.md'] = Object.freeze(record);
    Object.freeze(target.data.connections);
    assert.deepEqual(resolve_connection_feedback(target, pinned), { state });
    assert.equal(target.data.connections['smart_sources:Pinned.md'], record);
  });
}

test('feedback identity includes collection and preserves colons in item keys', () => {
  const { target, add_item } = create_feedback_fixture();
  const source = add_item('Project:One.md', 0.8);
  const block = add_item('Project:One.md', 0.8, 'smart_blocks');
  target.data.connections['smart_sources:Project:One.md'] = { pinned: 1 };
  assert.equal(resolve_connection_feedback(target, source).state, 'pinned');
  assert.equal(resolve_connection_feedback(target, block).state, 'default');
});

test('hidden result filtering uses the target item feedback directly', () => {
  const { target, hidden, pinned, first } = create_feedback_fixture();
  target.data.connections['smart_sources:Pinned.md'].hidden = 99;
  const visible = filter_hidden_results([
    { item: hidden },
    { item: pinned },
    { item: first },
  ], target);
  assert.deepEqual(result_keys(visible), ['Pinned.md', 'First.md']);
});

test('raw retrieval ranks hidden evidence, does not append pins, and preserves target data', async () => {
  const { list, target } = create_feedback_fixture();
  const before = structuredClone(target.data);
  const params = { limit: 2 };
  const results = await list.get_results(params);
  assert.deepEqual(result_keys(results), ['Hidden.md', 'First.md']);
  assert.deepEqual(results.map(r => r.feedback.state), ['hidden', 'default']);
  assert.deepEqual(params.filter.exclude_keys, ['Target.md']);
  assert.equal('eligibility_filter' in params, false);
  assert.equal('ranked_result_count' in params, false);
  assert.deepEqual(target.data, before);
  assert.equal(results.every(r => r.connections_list === list), true);
});

test('hard filters exclude pinned and hidden candidates in both raw and visible results', async () => {
  const { list } = create_feedback_fixture();
  const params = { limit: 1, filter: { exclude_keys: ['Pinned.md', 'Hidden.md'] } };
  assert.deepEqual(result_keys(await list.get_results(params)), ['First.md']);
  assert.deepEqual(result_keys(await get_visible_connections_results(list, params)), ['First.md']);
});

test('feedback supplementation uses prepared hard eligibility without scoring', async () => {
  const { list, pinned, hidden, first, target } = create_feedback_fixture();
  const params = { filter: { exclude_keys: ['Pinned.md'] } };
  await list.actions.connections_list_pre_process(params);
  assert.equal(list.is_candidate_eligible(pinned, params), false);
  assert.equal(list.is_candidate_eligible(hidden, params), true);
  assert.equal(list.is_candidate_eligible(first, params), true);
  assert.equal(list.is_candidate_eligible(target, params), false);
  assert.deepEqual(list.get_feedback_items(params, { states: ['pinned'] }), []);
  assert.deepEqual(list.get_feedback_items(params, { states: ['hidden'] }), [{ item: hidden, feedback: { state: 'hidden' } }]);
  assert.equal(hidden.score_calls, 0);
});

test('feedback supplementation enforces collection, source exclusions, and vector capability', async () => {
  const { list, target, pinned, add_item } = create_feedback_fixture({ target_key: 'Target.md#Section' });
  const same_source = add_item('Target.md#Other', 0.8, 'smart_blocks');
  const wrong_collection = add_item('Other.md#Part', 0.8, 'smart_blocks');
  target.data.connections[`smart_blocks:${same_source.key}`] = { pinned: 1 };
  target.data.connections[`smart_blocks:${wrong_collection.key}`] = { pinned: 1 };
  const params = { results_collection_key: 'smart_sources', filter: {
    exclude_keys: ['Target.md'], exclude_key_starts_with_any: ['Target.md#'],
  } };
  await list.actions.connections_list_pre_process(params);
  assert.deepEqual(result_keys(list.get_feedback_items(params, { states: ['pinned'] })), ['Pinned.md']);
  pinned.vec = [];
  assert.deepEqual(list.get_feedback_items(params, { states: ['pinned'] }), []);
});

test('preprocessing owns mutable nested filters and leaves frozen caller state untouched', async () => {
  const { list } = create_feedback_fixture();
  const filter = Object.freeze({
    exclude_keys: Object.freeze(['Never.md']),
    exclude_key_ends_with_any: Object.freeze(['secret']),
    frontmatter: Object.freeze({ include: Object.freeze([{ key: 'status', value: 'open' }]) }),
  });
  const params = { results_collection_key: 'smart_blocks', filter };
  await list.actions.connections_list_pre_process(params);
  assert.notEqual(params.filter, filter);
  assert.notEqual(params.filter.frontmatter, filter.frontmatter);
  assert.deepEqual(filter.exclude_key_ends_with_any, ['secret']);
  assert.deepEqual(params.filter.exclude_key_ends_with_any, ['secret', '---frontmatter---']);
  await list.actions.connections_list_pre_process(params);
  assert.deepEqual(params.filter.exclude_key_ends_with_any, ['secret', '---frontmatter---']);
});

test('default presentation uses one retrieval/rerank, preserves scores, and never backfills', async () => {
  const { list, env, collection, pinned, queries } = create_feedback_fixture();
  let rank_calls = 0;
  env.config.actions.rank_fixture = { action(results) { rank_calls++; return [...results].reverse(); } };
  collection.settings.connections_post_process = 'rank_fixture';
  const results = await get_visible_connections_results(list, { limit: 2 });
  assert.deepEqual(result_keys(results), ['Pinned.md', 'First.md']);
  assert.deepEqual(results.map(r => r.score), [0.2, 0.9]);
  assert.equal(rank_calls, 1);
  assert.equal(queries.length, 1);
  assert.equal(pinned.score_calls, 1);
});

test('visible projection preserves a frozen native snapshot and reuses a ranked pin', async () => {
  const { list, pinned } = create_feedback_fixture();
  const params = { limit: 5 };
  const raw = await list.get_results(params);
  raw.forEach(Object.freeze);
  Object.freeze(raw);
  const visible = await get_visible_connections_results(list, params, raw);
  assert.deepEqual(result_keys(raw), ['Hidden.md', 'First.md', 'Second.md', 'Third.md', 'Pinned.md']);
  assert.deepEqual(result_keys(visible), ['Pinned.md', 'First.md', 'Second.md', 'Third.md']);
  assert.equal(visible[0], raw.at(-1));
  assert.equal(pinned.score_calls, 0);
});

test('an all-hidden ranked window is not refilled; eligible pins remain additional', async () => {
  const { list, queries } = create_feedback_fixture();
  assert.deepEqual(result_keys(await get_visible_connections_results(list, { limit: 1 })), ['Pinned.md']);
  assert.deepEqual(result_keys(list.results), ['Hidden.md']);
  assert.equal(queries.length, 1);
});

test('visible helper does not mutate request or re-preprocess a supplied snapshot', async () => {
  const { list } = create_feedback_fixture();
  const request = { limit: 2, filter: { exclude_keys: [] } };
  const before = structuredClone(request);
  await get_visible_connections_results(list, request);
  assert.deepEqual(request, before);
  const params = { limit: 2 };
  const raw = await list.get_results(params);
  list.actions.connections_list_pre_process = () => { throw new Error('unexpected preprocessing'); };
  assert.deepEqual(result_keys(await get_visible_connections_results(list, params, raw)), ['Pinned.md', 'First.md']);
  assert.deepEqual(result_keys(await get_graph_connections_results(list, params, raw)), ['Hidden.md', 'First.md', 'Pinned.md']);
});

test('empty presentation is valid and does not manufacture ordinary candidates', async () => {
  const { list, target, env } = create_feedback_fixture();
  target.data.connections = {};
  env.smart_sources.items = { [target.key]: target };
  assert.deepEqual(await get_visible_connections_results(list), []);
});

test('graph retains hidden ranked rows and adds feedback nodes without scoring or duplicates', async () => {
  const { list, hidden, pinned } = create_feedback_fixture();
  const params = { limit: 2 };
  const raw = await list.get_results(params);
  const graph = await get_graph_connections_results(list, params, raw);
  assert.deepEqual(result_keys(graph), ['Hidden.md', 'First.md', 'Pinned.md']);
  assert.equal(graph[0], raw[0]);
  assert.equal(graph[0].feedback.state, 'hidden');
  assert.equal('score' in graph.at(-1), false);
  assert.equal('connections_list' in graph.at(-1), false);
  assert.equal(hidden.score_calls + pinned.score_calls, 0);
  assert.equal(new Set(result_keys(graph)).size, graph.length);
});

test('graph never restores feedback excluded by explicit filters', async () => {
  const { list } = create_feedback_fixture();
  const params = { filter: { exclude_keys: ['Pinned.md', 'Hidden.md'] } };
  const raw = await list.get_results(params);
  const graph = get_graph_connections_results(list, params, raw);
  assert.deepEqual(result_keys(graph), ['First.md', 'Second.md']);
});

test('pin plus hide is attributed as pinned in both list and graph', async () => {
  const { list, target, pinned } = create_feedback_fixture();
  target.data.connections['smart_sources:Pinned.md'].hidden = 99;
  const visible = await get_visible_connections_results(list);
  const params = {};
  const raw = await list.get_results(params);
  const graph = get_graph_connections_results(list, params, raw);
  assert.equal(visible[0].feedback.state, 'pinned');
  assert.equal(graph.find(result => result.item === pinned).feedback.state, 'pinned');
});

test('subsequent retrieval resolves current feedback after unpin and unhide', async () => {
  const { list, target } = create_feedback_fixture();
  await get_visible_connections_results(list);
  delete target.data.connections['smart_sources:Pinned.md'].pinned;
  delete target.data.connections['smart_sources:Hidden.md'].hidden;
  const visible = await get_visible_connections_results(list);
  assert.deepEqual(result_keys(visible), ['Hidden.md', 'First.md']);
  assert.equal(visible.every(r => r.feedback.state === 'default'), true);
});

test('random connection selects from visible rows and still includes eligible pins', async () => {
  const { env, target, hidden } = create_feedback_fixture();
  assert.equal((await get_random_connection(env, target.key, { rng: () => 0 })).item.key, 'Pinned.md');
  for (const value of [0.2, 0.5, 0.99]) {
    assert.notEqual((await get_random_connection(env, target.key, { rng: () => value })).item, hidden);
  }
});

test('ranking cannot widen hard eligibility or the final raw limit', async () => {
  const { list, env, collection, target, third, pinned } = create_feedback_fixture();
  collection.settings.connections_post_process = 'rank_fixture';
  env.config.actions.rank_fixture = { action(results) {
    return [{ item: target }, { item: pinned }, ...results, { item: third }];
  } };
  const results = await list.get_results({ limit: 1, filter: { exclude_keys: ['Pinned.md'] } });
  assert.deepEqual(result_keys(results), ['Hidden.md']);
});



test('post_process uses invocation-local ranking selection', async () => {
  const { list, env, collection, first, second } = create_feedback_fixture();
  collection.settings.connections_post_process = 'none';
  env.config.actions.local_rank = {
    action(results) {
      return [...results].reverse();
    },
  };
  const results = [
    { item: first, score: 0.9 },
    { item: second, score: 0.8 },
  ];
  const ranked = await list.post_process(results, {
    connections_post_process: 'local_rank',
  });
  assert.deepEqual(result_keys(ranked), ['Second.md', 'First.md']);
});

test('legacy null filter still means no caller filter', async () => {
  const { list } = create_feedback_fixture();
  assert.deepEqual(result_keys(await list.get_results({ filter: null })), ['Hidden.md', 'First.md']);
});

test('concurrent same-list retrievals reuse the active request', async () => {
  const { list } = create_feedback_fixture();
  const retrieve = list._get_results.bind(list);
  let calls = 0;
  list._get_results = async params => {
    calls++;
    await Promise.resolve();
    return retrieve(params);
  };
  const [first, second] = await Promise.all([
    list.get_results({ limit: 2 }),
    list.get_results({ limit: 1 }),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(result_keys(first), result_keys(second));
});

test('a rejected retrieval clears the active request for the next call', async () => {
  const { list } = create_feedback_fixture();
  const retrieve = list._get_results.bind(list);
  let calls = 0;
  list._get_results = async params => {
    if (++calls === 1) throw new Error('first retrieval failed');
    return retrieve(params);
  };
  await assert.rejects(() => list.get_results(), { message: 'first retrieval failed' });
  assert.deepEqual(result_keys(await list.get_results({ limit: 1 })), ['Hidden.md']);
  assert.equal(calls, 2);
  assert.equal(list._results_promise, null);
});

test('block descendants are not excluded by feedback on an ancestor', async () => {
  const { list, target, add_item } = create_feedback_fixture({ limit: 4, results_collection_key: 'smart_blocks' });
  const hidden = add_item('H.md#Parent', 0.99, 'smart_blocks');
  const hidden_child = add_item('H.md#Parent#Child', 0.95, 'smart_blocks');
  const pinned = add_item('P.md#Parent', 0.9, 'smart_blocks');
  const pinned_child = add_item('P.md#Parent#Child', 0.85, 'smart_blocks');
  target.data.connections = {
    [`smart_blocks:${hidden.key}`]: { hidden: 1 },
    [`smart_blocks:${pinned.key}`]: { pinned: 1 },
  };
  const params = { limit: 4 };
  const raw = await list.get_results(params);
  assert.deepEqual(result_keys(raw), [hidden.key, hidden_child.key, pinned.key, pinned_child.key]);
  assert.deepEqual(raw.map(result => result.feedback.state), ['hidden', 'default', 'pinned', 'default']);
  assert.deepEqual(params.filter.exclude_key_starts_with_any, [target.key]);
});

test('scoring exemplars use the same zero-timestamp and pinned-over-hidden interpretation', async () => {
  const { list, target, pinned, hidden } = create_feedback_fixture();
  target.data.connections['smart_sources:Pinned.md'] = { pinned: 0, hidden: 3 };
  target.data.connections['smart_sources:Hidden.md'] = { hidden: 0 };
  const params = {};
  await list.actions.connections_list_pre_process(params);
  assert.deepEqual(params.pinned, [pinned]);
  assert.deepEqual(params.hidden, [hidden]);
  assert.deepEqual(params.filter.exclude_keys, [target.key]);
});


test('coalesced visible callers use one prepared scoring context', async () => {
  const { list, pinned, queries } = create_feedback_fixture();
  pinned.actions = { similarity() { return { score: 0.2 }; } };
  pinned.score = CollectionItem.prototype.score;
  let preparations = 0;
  const pre_process = list.actions.connections_list_pre_process;
  list.actions.connections_list_pre_process = async params => { preparations++; await pre_process(params); };
  const first_request = { limit: 2 };
  const second_request = { limit: 2 };
  const [first, second] = await Promise.all([
    get_visible_connections_results(list, first_request),
    get_visible_connections_results(list, second_request),
  ]);
  assert.deepEqual(result_keys(first), ['Pinned.md', 'First.md']);
  assert.deepEqual(result_keys(second), result_keys(first));
  assert.equal(first[0].score, 0.2);
  assert.equal(second[0].score, 0.2);
  assert.equal(preparations, 1);
  assert.equal(queries.length, 1);
  assert.deepEqual(first_request, { limit: 2 });
  assert.deepEqual(second_request, { limit: 2 });
});

test('coalesced projections retain the active hard filter rather than the joining request', async () => {
  const { list, queries } = create_feedback_fixture();
  const first_params = { limit: 2, filter: { exclude_keys: ['Pinned.md', 'Hidden.md'] } };
  const second_params = { limit: 1, filter: { exclude_keys: [] } };
  const [first, second] = await Promise.all([
    list.get_results(first_params),
    list.get_results(second_params),
  ]);
  assert.equal(first, second);
  const visible = await get_visible_connections_results(list, second_params, second);
  const graph = get_graph_connections_results(list, second_params, second);
  assert.deepEqual(result_keys(visible), ['First.md', 'Second.md']);
  assert.deepEqual(result_keys(graph), ['First.md', 'Second.md']);
  assert.deepEqual(second_params, { limit: 1, filter: { exclude_keys: [] } });
  assert.equal(queries.length, 1);
});

test('older snapshots retain hard filters when caller params and the list cache are reused', async () => {
  const { list, queries } = create_feedback_fixture();
  const params = { limit: 2, filter: { exclude_keys: ['Pinned.md', 'Hidden.md'] } };
  const raw = await list.get_results(params);
  raw.forEach(Object.freeze);
  Object.freeze(raw);
  params.filter.exclude_keys.length = 0;
  params.limit = 1;
  await list.get_results(params);
  const visible = await get_visible_connections_results(list, params, raw);
  const graph = get_graph_connections_results(list, params, raw);
  assert.deepEqual(result_keys(visible), ['First.md', 'Second.md']);
  assert.deepEqual(result_keys(graph), ['First.md', 'Second.md']);
  assert.deepEqual(result_keys(list.results), ['Hidden.md']);
  assert.equal(queries.length, 2);
});

test('supplemental pins use the score policy of their ranked snapshot', async () => {
  const { list, pinned, queries } = create_feedback_fixture();
  pinned.actions = {
    earlier() { return { score: 0.25 }; },
    later() { return { score: 0.35 }; },
  };
  pinned.score = CollectionItem.prototype.score;
  const params = { limit: 2, score_algo_key: 'earlier' };
  const earlier = await list.get_results(params);
  params.score_algo_key = 'later';
  const later = await list.get_results(params);
  const earlier_visible = await get_visible_connections_results(list, params, earlier);
  const later_visible = await get_visible_connections_results(list, params, later);
  assert.equal(earlier_visible[0].score, 0.25);
  assert.equal(later_visible[0].score, 0.35);
  assert.equal(queries.length, 2);
});

test('coalesced presentation failures reject together and the next retrieval recovers', async () => {
  const { list, pinned, queries } = create_feedback_fixture();
  pinned.actions = { similarity() { return { score: 0.2 }; } };
  pinned.score = CollectionItem.prototype.score;
  const pre_process = list.actions.connections_list_pre_process;
  const failure = new Error('retrieval failed');
  let preparations = 0;
  list.actions.connections_list_pre_process = async params => {
    if (++preparations === 1) throw failure;
    await pre_process(params);
  };
  const outcomes = await Promise.allSettled([
    get_visible_connections_results(list),
    get_visible_connections_results(list),
  ]);
  assert.equal(outcomes.every(outcome => outcome.status === 'rejected' && outcome.reason === failure), true);
  assert.equal(preparations, 1);
  assert.equal(list._results_promise, null);
  assert.deepEqual(result_keys(await get_visible_connections_results(list)), ['Pinned.md', 'First.md']);
  assert.equal(preparations, 2);
  assert.equal(queries.length, 1);
});

for (const [label, before, after, expected_keys, expected_state] of [
  ['pin', {}, { pinned: 1 }, ['Pinned.md', 'First.md'], 'pinned'],
  ['hide', {}, { hidden: 1 }, ['Pinned.md'], undefined],
  ['unpin', { pinned: 1 }, {}, ['Pinned.md', 'First.md'], 'default'],
  ['unhide', { hidden: 1 }, {}, ['Pinned.md', 'First.md'], 'default'],
  ['unpin while hidden', { pinned: 1, hidden: 2 }, { hidden: 2 }, ['Pinned.md'], undefined],
  ['pin while hidden', { hidden: 1 }, { pinned: 2, hidden: 1 }, ['Pinned.md', 'First.md'], 'pinned'],
  ['hide while pinned', { pinned: 1 }, { pinned: 1, hidden: 2 }, ['Pinned.md', 'First.md'], 'pinned'],
]) {
  test(`visible ${label} uses coherent live feedback without mutating the ranked snapshot`, async () => {
    const { list, target, first, queries } = create_feedback_fixture();
    const key = `smart_sources:${first.key}`;
    target.data.connections[key] = before;
    const params = { limit: 2 };
    const raw = await list.get_results(params);
    const raw_feedback = raw.map(result => result.feedback.state);
    const raw_scores = raw.map(result => result.score);
    raw.forEach(result => { Object.freeze(result.feedback); Object.freeze(result); });
    Object.freeze(raw);
    target.data.connections[key] = after;
    const visible = await get_visible_connections_results(list, params, raw);
    assert.deepEqual(result_keys(visible), expected_keys);
    assert.equal(visible.find(result => result.item === first)?.feedback.state, expected_state);
    assert.equal(new Set(visible.map(result => `${result.item.collection_key}:${result.item.key}`)).size, visible.length);
    assert.deepEqual(raw.map(result => result.feedback.state), raw_feedback);
    assert.deepEqual(raw.map(result => result.score), raw_scores);
    assert.equal(visible.find(result => result.item === first)?.score, expected_state ? first.test_score : undefined);
    assert.equal(first.score_calls, 0);
    assert.equal(queries.length, 1);
  });
}

test('the pin action between retrieval and projection promotes a row exactly once', async () => {
  const { list, first } = create_feedback_fixture();
  const params = { limit: 2 };
  const raw = await list.get_results(params);
  connections_list_item_toggle_pinned.call(list, { target_item: first });
  const visible = await get_visible_connections_results(list, params, raw);
  assert.equal(visible.filter(result => result.item === first).length, 1);
  assert.equal(visible.find(result => result.item === first).feedback.state, 'pinned');
  assert.equal(raw.find(result => result.item === first).feedback.state, 'default');
});

test('visible live feedback cannot reintroduce an excluded pin or backfill a hidden row', async () => {
  const { list, target, first, third, queries } = create_feedback_fixture();
  const params = { limit: 2, filter: { exclude_keys: ['Third.md'] } };
  const raw = await list.get_results(params);
  target.data.connections[`smart_sources:${first.key}`] = { hidden: 1 };
  target.data.connections[`smart_sources:${third.key}`] = { pinned: 1 };
  assert.deepEqual(result_keys(await get_visible_connections_results(list, params, raw)), ['Pinned.md']);
  assert.deepEqual(result_keys(raw), ['Hidden.md', 'First.md']);
  assert.equal(queries.length, 1);
});

test('retrieval awaits the registered preparation with list scope and the original params', async () => {
  const { list, env, target, queries } = create_feedback_fixture();
  const prepare = env.config.actions.connections_list_pre_process.action;
  const params = { limit: 2 };
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  let preparations = 0;
  env.config.actions.connections_list_pre_process.action = async function(next_params) {
    assert.equal(this, list);
    assert.equal(next_params, params);
    preparations++;
    await ready;
    prepare.call(this, next_params);
  };

  const pending = list.get_results(params);
  assert.equal(preparations, 1);
  assert.equal(queries.length, 0);
  assert.equal(params.to_item, undefined);
  release();
  const results = await pending;

  assert.deepEqual(result_keys(results), ['Hidden.md', 'First.md']);
  assert.equal(params.to_item, target);
  assert.equal(list._result_params.get(results).to_item, target);
  assert.equal(preparations, 1);
  assert.equal('pre_process' in list, false);
});

test('retrieval no longer invokes a selected score action pre_process hook', async () => {
  const { list, env, collection } = create_feedback_fixture();
  collection.score_algo_key = 'custom';
  env.config.actions.custom = {
    action() { return { score: 0.9 }; },
    pre_process() { throw new Error('score-specific preparation must not run'); },
  };

  assert.deepEqual(result_keys(await list.get_results()), ['Hidden.md', 'First.md']);
});
