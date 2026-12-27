import test from 'node:test';
import assert from 'node:assert/strict';
import { collection_tool_action_schemas } from 'obsidian-smart-env/src/utils/collection_tool_action_schemas.js';
import { connections_tool_action_schemas } from './utils/connections_tool_schemas.js';
import {
  connections_list_get_results,
  input_schema,
  output_schema,
  project_connections_list_request,
  project_connections_list_result,
  tool,
} from './actions/connections-list/get_results.js';
import { ConnectionsLists } from './collections/connections_lists.js';
import { ConnectionsList } from './items/connections_list.js';
import {
  migrate_hidden_connections,
  migrate_hidden_connections_collection,
} from '../migrations/migrate_hidden_connections.js';

function create_connections_lists_fixture() {
  class TestConnectionsList {
    constructor(env, data) {
      this.env = env;
      this.data = data;
    }

    get key() {
      return `${this.data.collection_key}:${this.data.item_key}`;
    }

    get item() {
      return this.env[this.data.collection_key].items[this.data.item_key];
    }
  }

  const source = {
    key: 'Notes/Alpha.md',
    collection_key: 'smart_sources',
  };
  const env = {
    smart_sources: {
      items: {
        [source.key]: source,
      },
      get(key) {
        return this.items[key];
      },
    },
  };
  const connections_lists = Object.create(ConnectionsLists.prototype);
  connections_lists.env = env;
  connections_lists.items = {};
  connections_lists._item_type = TestConnectionsList;
  env.connections_lists = connections_lists;

  return {
    connections_lists,
    env,
    source,
  };
}

test('connections_list_get_results preserves the native list result', async () => {
  const expected_results = [
    {
      item: {
        key: 'Notes/Beta.md',
        collection_key: 'smart_sources',
      },
      score: 0.75,
      feedback: { state: 'default' },
    },
  ];
  const params = {};
  const connections_list = {
    async get_results(next_params) {
      assert.equal(next_params, params);
      return expected_results;
    },
  };

  const results = await connections_list_get_results.call(
    connections_list,
    params,
  );

  assert.equal(results, expected_results);
});

test('Connections retrieval does not migrate source data', async () => {
  const source = {
    key: 'Notes/Alpha.md',
    data: {
      hidden_connections: {
        'Notes/Beta.md': 1700000000000,
      },
    },
  };
  const connections_list = Object.create(ConnectionsList.prototype);
  connections_list.env = {
    smart_sources: {
      items: {
        [source.key]: source,
      },
    },
    config: {
      actions: {},
    },
    settings: {},
  };
  connections_list.data = {
    collection_key: 'smart_sources',
    item_key: source.key,
  };
  connections_list._actions = {};

  connections_list._result_params = new WeakMap();
  connections_list.filter_and_score = () => [];
  connections_list.emit_event = () => {};

  assert.deepEqual(await connections_list.get_results(), []);

  assert.equal(Object.hasOwn(source.data, 'hidden_connections'), true);
  assert.equal(Object.hasOwn(source.data, 'connections'), false);
});

test('Connections migration removes equivalent legacy data', () => {
  const source = {
    data: {
      connections: {
        'smart_sources:Notes/Beta.md': {
          hidden: 1700000000000,
        },
      },
      hidden_connections: {
        'Notes/Beta.md': 1700000000000,
      },
    },
  };

  assert.equal(migrate_hidden_connections(source), true);
  assert.equal(Object.hasOwn(source.data, 'hidden_connections'), false);
});

test('Connections load migration queues only migrated sources', () => {
  let queued_count = 0;
  const migrated_source = {
    data: {
      hidden_connections: {
        'Notes/Beta.md': 1700000000000,
      },
    },
    queue_save() {
      queued_count += 1;
    },
  };
  const unchanged_source = {
    data: {},
    queue_save() {
      assert.fail('Unchanged sources must not be queued for save.');
    },
  };

  assert.equal(
    migrate_hidden_connections_collection({
      items: {
        migrated_source,
        unchanged_source,
      },
    }),
    1,
  );
  assert.equal(queued_count, 1);
});

test('project_connections_list_request creates a fresh unregistered scope', () => {
  const {
    connections_lists,
    env,
    source,
  } = create_connections_lists_fixture();

  const filter = {
    exclude_keys: ['Notes/Ignored.md'],
    key_starts_with: 'Notes/',
  };
  const first = project_connections_list_request(
    {
      key: `  ${source.key}  `,
      limit: 8,
      results_collection_key: 'smart_blocks',
      filter,
      include_content: true,
    },
    { env },
  );
  const second = project_connections_list_request(
    {
      key: source.key,
    },
    { env },
  );

  assert.equal(first.scope.item, source);
  assert.deepEqual(first.params, {
    limit: 8,
    results_collection_key: 'smart_blocks',
    filter,
  });
  assert.notEqual(first.scope, second.scope);
  assert.deepEqual(connections_lists.items, {});
  assert.equal(Object.hasOwn(source, 'connections'), false);

  const registered = connections_lists.new_item(source);
  const registered_items = { ...connections_lists.items };
  const third = project_connections_list_request(
    {
      key: source.key,
    },
    { env },
  );

  assert.notEqual(third.scope, registered);
  assert.deepEqual(connections_lists.items, registered_items);
  assert.equal(source.connections, registered);
});

test('project_connections_list_request does not resolve an unmatched source key', () => {
  const { env } = create_connections_lists_fixture();

  assert.throws(
    () => project_connections_list_request(
      {
        key: 'Alpha.md',
      },
      { env },
    ),
    { message: 'Smart Source not found: "Alpha.md".' },
  );
});

test('project_connections_list_result returns the stable public payload', async () => {
  const source = {
    key: 'Notes/Alpha.md',
  };
  const scope = {
    item: source,
  };
  const raw_results = [
    {
      item: {
        key: 'Notes/Beta.md',
        collection_key: 'smart_sources',
      },
      score: 0.75,
      feedback: { state: 'default' },
    },
  ];

  assert.deepEqual(
    await project_connections_list_result(raw_results, { scope }),
    {
      ok: true,
      key: source.key,
      total: 1,
      results: [
        {
          key: 'Notes/Beta.md',
          collection_key: 'smart_sources',
          score: 0.75,
        },
      ],
    },
  );
  assert.equal(raw_results[0].item.key, 'Notes/Beta.md');
});

test('project_connections_list_result includes item content when requested', async () => {
  let read_count = 0;
  const scope = {
    item: {
      key: 'Notes/Alpha.md',
    },
  };
  const raw_results = [
    {
      item: {
        key: 'Notes/Beta.md',
        collection_key: 'smart_sources',
        async read() {
          read_count += 1;
          return '# Beta\n\nConnection content.';
        },
      },
      score: 0.75,
      feedback: { state: 'default' },
    },
  ];

  const result = await project_connections_list_result(
    raw_results,
    {
      scope,
      request: {
        include_content: true,
      },
    },
  );

  assert.equal(read_count, 1);
  assert.deepEqual(result.results[0], {
    key: 'Notes/Beta.md',
    collection_key: 'smart_sources',
    score: 0.75,
    content: '# Beta\n\nConnection content.',
  });
});

test('connections tool metadata selects request and result projection', () => {
  const filter_schema = input_schema.properties.filter;

  assert.equal(input_schema.properties, connections_tool_action_schemas);
  assert.equal(filter_schema, connections_tool_action_schemas.filter);
  assert.notEqual(filter_schema, collection_tool_action_schemas.filter);
  for (const key of ['exclude_key', 'exclude_key_starts_with', 'exclude_key_includes', 'exclude_key_ends_with']) {
    assert.equal(key in filter_schema.properties, false);
    assert.equal(key in collection_tool_action_schemas.filter.properties, true);
  }
  assert.equal(tool.input_schema.properties.filter, filter_schema);
  assert.equal(output_schema, null);
  assert.equal(
    input_schema.properties.limit,
    collection_tool_action_schemas.limit,
  );
  assert.equal(
    input_schema.properties.results_collection_key,
    collection_tool_action_schemas.results_collection_key,
  );
  assert.equal(input_schema.properties.limit.type, 'integer');
  assert.equal(input_schema.properties.limit.minimum, 1);
  assert.deepEqual(input_schema.properties.results_collection_key.enum, [
    'smart_sources',
    'smart_blocks',
  ]);
  assert.equal(filter_schema.type, 'object');
  assert.equal(filter_schema.additionalProperties, false);
  assert.deepEqual(Object.keys(filter_schema.properties), [
    'exclude_keys',
    'exclude_key_starts_with_any',
    'exclude_key_includes_any',
    'exclude_key_ends_with_any',
    'key_ends_with',
    'key_starts_with',
    'key_starts_with_any',
    'key_includes',
    'key_includes_any',
    'frontmatter',
  ]);
  assert.equal(filter_schema.properties.exclude_keys.items.type, 'string');
  assert.deepEqual(
    filter_schema.properties.frontmatter.properties.include
      .items.properties.value.type,
    ['string', 'null'],
  );
  assert.equal(tool.project_request, project_connections_list_request);
  assert.equal(tool.project_result, project_connections_list_result);
  assert.deepEqual(tool.input_schema.required, ['key']);
  assert.equal(tool.input_schema.properties.limit, input_schema.properties.limit);
  assert.equal(
    tool.input_schema.properties.results_collection_key,
    input_schema.properties.results_collection_key,
  );
  assert.equal(tool.input_schema.properties.filter, filter_schema);
  assert.equal(tool.input_schema.properties.include_content.type, 'boolean');
  assert.equal(
    tool.output_schema.properties.results.items.properties.content.type,
    'string',
  );
  assert.equal(tool.output_schema.properties.results.items.required.includes('feedback'), false);
  assert.deepEqual(
    tool.output_schema.properties.results.items.properties.feedback.properties.state.enum,
    ['pinned', 'hidden'],
  );
  assert.deepEqual(tool.output_schema.required, [
    'ok',
    'key',
    'total',
    'results',
  ]);
});

test('Connections public routing uses key, with no legacy to schema alias', () => {
  const { env } = create_connections_lists_fixture();
  assert.ok(tool.input_schema.properties.key);
  assert.equal(tool.input_schema.properties.to, undefined);
  assert.ok(tool.output_schema.properties.key);
  assert.equal(tool.output_schema.properties.to, undefined);
  assert.throws(() => project_connections_list_request({ to: 'Notes/Alpha.md' }, { env }), {
    message: 'Missing required argument: key',
  });
});
