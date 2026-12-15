import { AppError } from './errors.js'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const NODE_MODES = new Set(['subscription', 'custom', 'merge'])
const SERVER_FORMATS = new Set(['raw', 'yaml'])
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const schemaError = (message) => new AppError(message, { status: 500, expose: true })

const assertNonEmptyString = (value, path) => {
  if (typeof value !== 'string' || value.length === 0) {
    throw schemaError(`${path} 必须是非空字符串`)
  }
  return value
}

const assertId = (value, path) => {
  assertNonEmptyString(value, path)
  if (!ID_PATTERN.test(value)) {
    throw schemaError(`${path} 只能包含字母、数字、点、下划线和短横线，且必须以字母或数字开头`)
  }
  return value
}

const assertHttpUrl = (value, path) => {
  assertNonEmptyString(value, path)

  let url
  try {
    url = new URL(value)
  } catch {
    throw schemaError(`${path} 必须是有效的 HTTP(S) URL`)
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw schemaError(`${path} 必须是有效的 HTTP(S) URL`)
  }

  return value
}

export const extractFileContent = (payload, fileName) => {
  if (typeof payload === 'string') {
    return payload
  }

  if (!isObject(payload) || !payload.files) {
    return null
  }

  if (Array.isArray(payload.files)) {
    return payload.files.find((file) => file?.filename === fileName)?.content ?? null
  }

  const file = payload.files[fileName]
  return typeof file?.content === 'string' ? file.content : null
}

const normalizeServers = (servers) => {
  if (!Array.isArray(servers)) {
    throw schemaError('servers 必须是数组')
  }

  const ids = new Set()
  return servers.map((server, index) => {
    const path = `servers[${index}]`
    if (!isObject(server)) {
      throw schemaError(`${path} 必须是对象`)
    }

    const id = assertId(server.id, `${path}.id`)
    if (ids.has(id)) {
      throw schemaError(`servers 中存在重复 id: ${id}`)
    }
    ids.add(id)

    const format = assertNonEmptyString(server.format, `${path}.format`)
    if (!SERVER_FORMATS.has(format)) {
      throw schemaError(`${path}.format 只支持 raw 或 yaml`)
    }

    if (server.name !== undefined && typeof server.name !== 'string') {
      throw schemaError(`${path}.name 必须是字符串`)
    }

    return {
      ...server,
      id,
      format,
      url: assertHttpUrl(server.url, `${path}.url`),
      fileName: assertNonEmptyString(server.fileName, `${path}.fileName`),
    }
  })
}

const normalizeConfigs = (configs, serverIds) => {
  if (!Array.isArray(configs)) {
    throw schemaError('configs 必须是数组')
  }

  const ids = new Set()
  return configs.map((config, index) => {
    const path = `configs[${index}]`
    if (!isObject(config)) {
      throw schemaError(`${path} 必须是对象`)
    }

    const id = assertId(config.id, `${path}.id`)
    if (ids.has(id)) {
      throw schemaError(`configs 中存在重复 id: ${id}`)
    }
    ids.add(id)

    if (config.name !== undefined && typeof config.name !== 'string') {
      throw schemaError(`${path}.name 必须是字符串`)
    }

    const serverId = assertId(config.serverId, `${path}.serverId`)
    if (!serverIds.has(serverId)) {
      throw schemaError(`${path}.serverId 未匹配到 server: ${serverId}`)
    }

    return {
      ...config,
      id,
      url: assertHttpUrl(config.url, `${path}.url`),
      fileName: assertNonEmptyString(config.fileName, `${path}.fileName`),
      serverId,
    }
  })
}

export const normalizeSetting = (setting) => {
  if (!isObject(setting)) {
    throw schemaError('配置文件内容必须是 JSON 对象')
  }

  assertHttpUrl(setting.baseUrl, 'baseUrl')
  const parsedBaseUrl = new URL(setting.baseUrl)
  if (parsedBaseUrl.search || parsedBaseUrl.hash) {
    throw schemaError('baseUrl 不能包含 query 或 hash')
  }

  if (!NODE_MODES.has(setting.nodeMode)) {
    throw schemaError('nodeMode 只支持 subscription、custom 或 merge')
  }

  if (setting.nodes !== undefined && !Array.isArray(setting.nodes)) {
    throw schemaError('nodes 必须是数组')
  }
  const nodes = setting.nodes ?? []

  if (setting.nodeMode !== 'subscription' && nodes.length === 0) {
    throw schemaError(`nodeMode 为 ${setting.nodeMode} 时，nodes 至少需要一个节点`)
  }

  const servers = normalizeServers(setting.servers)
  const serverIds = new Set(servers.map((server) => server.id))
  const configs = normalizeConfigs(setting.configs, serverIds)

  return {
    baseUrl: setting.baseUrl.replace(/\/+$/, ''),
    nodeMode: setting.nodeMode,
    nodes,
    servers,
    configs,
  }
}

export const parseSettingPayload = (payload, settingName) => {
  let content = extractFileContent(payload, settingName)

  if (content === null && isObject(payload) && payload.files) {
    throw new AppError(`未找到配置文件: ${settingName}`, { status: 404, expose: true })
  }

  if (content === null) {
    content = payload
  }

  if (typeof content === 'string') {
    try {
      content = JSON.parse(content)
    } catch (error) {
      throw new AppError(`配置文件不是有效 JSON: ${settingName}`, {
        status: 502,
        expose: true,
        cause: error,
      })
    }
  }

  return normalizeSetting(content)
}

export const createSettingLoader = ({
  client,
  url,
  settingName,
  cacheTtlMs = 60_000,
  logger = console,
}) => {
  if (!client || typeof client.get !== 'function') {
    throw new Error('createSettingLoader 需要提供 HTTP client')
  }
  if (!url) {
    throw new Error('缺少 SETTING_URL')
  }
  if (!settingName) {
    throw new Error('缺少 SETTING_NAME')
  }

  let cached
  let cachedAt = 0
  let pending

  const fetchSetting = async () => {
    let response
    try {
      response = await client.get(url)
    } catch (cause) {
      throw new AppError('读取远端配置失败', { status: 502, expose: true, cause })
    }

    return parseSettingPayload(response.data, settingName)
  }

  return async ({ force = false } = {}) => {
    const now = Date.now()
    if (!force && cached && cacheTtlMs > 0 && now - cachedAt < cacheTtlMs) {
      return cached
    }

    if (pending) {
      return pending
    }

    pending = (async () => {
      try {
        const setting = await fetchSetting()
        cached = setting
        cachedAt = Date.now()
        return setting
      } catch (error) {
        if (cached) {
          logger.warn(`刷新配置失败，继续使用缓存: ${error.message}`)
          return cached
        }
        throw error
      }
    })()

    try {
      return await pending
    } finally {
      pending = undefined
    }
  }
}
