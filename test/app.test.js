import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import yaml from 'yaml'

import { createApp } from '../lib/app.js'

const logger = { error() {}, warn() {} }

const withServer = async (app, callback) => {
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()

  try {
    await callback(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
}

const baseSetting = {
  baseUrl: 'https://your-domain.example/generar',
  nodeMode: 'subscription',
  nodes: [{ name: 'custom-node', type: 'vmess', server: '127.0.0.1', port: 443 }],
  servers: [
    {
      id: 'cc-yaml',
      name: 'CordCloud',
      format: 'yaml',
      url: 'https://subscription.test/cc.yaml',
      fileName: 'Node.yaml',
    },
    {
      id: 'cc-raw',
      name: 'CordCloud',
      format: 'raw',
      url: 'https://subscription.test/cc.txt',
      fileName: 'Node.txt',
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

test('nodeMode=custom skips the subscription request and returns custom nodes', async () => {
  let requests = 0
  const setting = { ...baseSetting, nodeMode: 'custom' }
  const app = createApp({
    settingLoader: async () => setting,
    httpClient: {
      get: async () => {
        requests += 1
        throw new Error('subscription should not be requested')
      },
    },
    logger,
  })

  await withServer(app, async (origin) => {
    const response = await fetch(`${origin}/server/cc-yaml`)
    assert.equal(response.status, 200)
    assert.equal(requests, 0)

    const payload = yaml.parse(await response.text())
    assert.deepEqual(
      payload.proxies.map((node) => node.name),
      ['custom-node'],
    )
  })
})

test('nodeMode=merge combines custom and subscription nodes before cleaning', async () => {
  const setting = { ...baseSetting, nodeMode: 'merge' }
  const app = createApp({
    settingLoader: async () => setting,
    httpClient: {
      get: async () => ({
        data: yaml.stringify({ proxies: [{ name: '[Sub] remote-node', type: 'ss' }] }),
      }),
    },
    logger,
  })

  await withServer(app, async (origin) => {
    const response = await fetch(`${origin}/server/cc-yaml?cleanNames=true`)
    assert.equal(response.status, 200)

    const payload = yaml.parse(await response.text())
    assert.deepEqual(
      payload.proxies.map((node) => node.name),
      ['custom-node', ' remote-node'],
    )
  })
})

test('nodeMode=subscription ignores custom nodes', async () => {
  const app = createApp({
    settingLoader: async () => baseSetting,
    httpClient: {
      get: async () => ({
        data: yaml.stringify({ proxies: [{ name: 'remote-node', type: 'ss' }] }),
      }),
    },
    logger,
  })

  await withServer(app, async (origin) => {
    const response = await fetch(`${origin}/server/cc-yaml`)
    assert.equal(response.status, 200)

    const payload = yaml.parse(await response.text())
    assert.deepEqual(
      payload.proxies.map((node) => node.name),
      ['remote-node'],
    )
  })
})

test('raw servers pass through upstream content', async () => {
  const app = createApp({
    settingLoader: async () => baseSetting,
    httpClient: {
      get: async () => ({
        data: 'raw subscription',
        headers: { 'content-type': 'text/plain' },
      }),
    },
    logger,
  })

  await withServer(app, async (origin) => {
    const response = await fetch(`${origin}/server/cc-raw`)
    assert.equal(response.status, 200)
    assert.equal(await response.text(), 'raw subscription')
    assert.equal(response.headers.get('content-type'), 'text/plain')
  })
})

test('filter uses the provided regular expression without hyphen rewriting', async () => {
  const setting = {
    ...baseSetting,
    nodeMode: 'custom',
    nodes: [{ name: 'foo' }, { name: 'foo-bar' }, { name: 'bar' }],
  }
  const app = createApp({
    settingLoader: async () => setting,
    httpClient: { get: async () => ({ data: {} }) },
    logger,
  })

  await withServer(app, async (origin) => {
    const response = await fetch(`${origin}/server/cc-yaml?filter=foo-bar`)
    assert.equal(response.status, 200)

    const payload = yaml.parse(await response.text())
    assert.deepEqual(
      payload.proxies.map((node) => node.name),
      ['foo-bar'],
    )
  })
})

test('config templates use semantic placeholders with single-pass replacement', async () => {
  const template = [
    'server={{SERVER_URL}}',
    'path={{SERVER_PATH}}',
    'base={{BASE_URL}}',
    'id={{SERVER_ID}}',
    'query={{QUERY_STRING}}',
    'unknown={{UNKNOWN}}',
  ].join('\n')
  const app = createApp({
    settingLoader: async () => baseSetting,
    httpClient: { get: async () => ({ data: template }) },
    logger,
  })

  await withServer(app, async (origin) => {
    const response = await fetch(
      `${origin}/config/quantumultx?cleanNames=true&filter=a-b&name=%7B%7BBASE_URL%7D%7D`,
    )
    assert.equal(response.status, 200)

    const text = await response.text()
    const query = 'cleanNames=true&filter=a-b&name=%7B%7BBASE_URL%7D%7D'
    assert.ok(text.includes(`server=https://your-domain.example/generar/server/cc-yaml?${query}\n`))
    assert.ok(text.includes(`path=/server/cc-yaml?${query}\n`))
    assert.ok(text.includes('base=https://your-domain.example/generar\n'))
    assert.ok(text.includes('id=cc-yaml\n'))
    assert.ok(text.includes(`query=${query}\n`))
    assert.ok(text.includes('unknown={{UNKNOWN}}'))
  })
})

test('page exposes nodeMode, servers and configs', async () => {
  const app = createApp({
    settingLoader: async () => baseSetting,
    httpClient: { get: async () => ({ data: {} }) },
    logger,
  })

  await withServer(app, async (origin) => {
    const response = await fetch(`${origin}/page`)
    assert.equal(response.status, 200)

    const payload = await response.json()
    assert.equal(payload.nodeMode, 'subscription')
    assert.equal(payload.servers[0].endpoint, 'https://your-domain.example/generar/server/cc-yaml')
    assert.equal(
      payload.configs[0].endpoint,
      'https://your-domain.example/generar/config/quantumultx',
    )
  })
})

test('unknown ids return 404 instead of an empty response', async () => {
  const app = createApp({
    settingLoader: async () => baseSetting,
    httpClient: { get: async () => ({ data: {} }) },
    logger,
  })

  await withServer(app, async (origin) => {
    const serverResponse = await fetch(`${origin}/server/missing`)
    assert.equal(serverResponse.status, 404)
    assert.deepEqual(await serverResponse.json(), { message: '未找到 server: missing' })

    const configResponse = await fetch(`${origin}/config/missing`)
    assert.equal(configResponse.status, 404)
    assert.deepEqual(await configResponse.json(), { message: '未找到 config: missing' })
  })
})
