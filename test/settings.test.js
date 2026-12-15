import assert from 'node:assert/strict'
import test from 'node:test'

import { createSettingLoader, normalizeSetting, parseSettingPayload } from '../lib/settings.js'

const setting = {
  baseUrl: 'https://your-domain.example/generar/',
  nodeMode: 'subscription',
  nodes: [],
  servers: [
    {
      id: 'cc-yaml',
      name: 'CordCloud',
      format: 'yaml',
      url: 'https://subscription.test/cc.yaml',
      fileName: 'Node.yaml',
    },
  ],
  configs: [
    {
      id: 'quantumultx',
      name: 'Quantumult X',
      url: 'https://gist.test/config',
      fileName: 'QuantumultX.conf',
      serverId: 'cc-yaml',
    },
  ],
}

test('parses Gist files returned as an array', () => {
  const parsed = parseSettingPayload(
    { files: [{ filename: 'generar.json', content: JSON.stringify(setting) }] },
    'generar.json',
  )

  assert.equal(parsed.baseUrl, 'https://your-domain.example/generar')
  assert.equal(parsed.servers[0].id, 'cc-yaml')
  assert.equal(parsed.configs[0].serverId, 'cc-yaml')
})

test('parses Gist files returned as an object', () => {
  const parsed = parseSettingPayload(
    { files: { 'generar.json': { content: JSON.stringify(setting) } } },
    'generar.json',
  )

  assert.equal(parsed.configs.length, 1)
})

test('accepts a direct setting object and validates the schema', () => {
  assert.equal(
    parseSettingPayload(setting, 'generar.json').baseUrl,
    'https://your-domain.example/generar',
  )

  assert.throws(() => normalizeSetting({ ...setting, nodeMode: 'legacy' }), /nodeMode 只支持/)
  assert.throws(
    () => normalizeSetting({ ...setting, nodeMode: 'custom', nodes: [] }),
    /nodes 至少需要一个节点/,
  )
  assert.throws(
    () =>
      normalizeSetting({
        ...setting,
        configs: [{ ...setting.configs[0], serverId: 'missing' }],
      }),
    /serverId 未匹配到 server/,
  )
  assert.throws(
    () =>
      normalizeSetting({
        ...setting,
        servers: [{ ...setting.servers[0], id: 'bad/id' }],
      }),
    /只能包含字母、数字、点、下划线和短横线/,
  )
})

test('setting loader caches successful responses', async () => {
  let requests = 0
  const loader = createSettingLoader({
    client: {
      get: async () => {
        requests += 1
        return { data: setting }
      },
    },
    url: 'https://gist.example.test/config',
    settingName: 'generar.json',
    cacheTtlMs: 60_000,
    logger: { warn() {} },
  })

  await loader()
  await loader()
  assert.equal(requests, 1)
})
