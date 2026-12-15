import Koa from 'koa'
import Router from '@koa/router'
import yaml from 'yaml'

import { AppError } from './errors.js'
import { needsSubscriptionNodes, resolveServerNodes } from './nodes.js'
import { extractFileContent } from './settings.js'
import { renderTemplate } from './templates.js'
import {
  cleanTags,
  contentDisposition,
  createNodeFilter,
  filterNodes,
  isTrue,
  joinUrl,
} from './utils/index.js'

const request = async (client, url, message) => {
  try {
    return await client.get(url)
  } catch (cause) {
    throw new AppError(message, { status: 502, expose: true, cause })
  }
}

const parseSubscription = (payload) => {
  let document = payload

  if (Buffer.isBuffer(document)) {
    document = document.toString('utf8')
  }

  if (typeof document === 'string') {
    try {
      document = yaml.parse(document)
    } catch (cause) {
      throw new AppError('订阅文件不是有效 YAML', { status: 502, expose: true, cause })
    }
  }

  if (!Array.isArray(document?.proxies)) {
    throw new AppError('订阅文件中缺少 proxies 数组', { status: 502, expose: true })
  }

  return document.proxies
}

const setDownloadHeaders = (ctx, fileName, contentType) => {
  ctx.set({
    'Content-Type': contentType,
    'Content-Disposition': contentDisposition(fileName),
  })
}

const listServers = (setting) =>
  setting.servers.map((server) => ({
    id: server.id,
    name: server.name,
    format: server.format,
    fileName: server.fileName,
    endpoint: joinUrl(setting.baseUrl, 'server', encodeURIComponent(server.id)),
  }))

const listConfigs = (setting) =>
  setting.configs.map((config) => ({
    id: config.id,
    name: config.name,
    fileName: config.fileName,
    serverId: config.serverId,
    endpoint: joinUrl(setting.baseUrl, 'config', encodeURIComponent(config.id)),
  }))

export const createApp = ({ settingLoader, httpClient, logger = console } = {}) => {
  if (typeof settingLoader !== 'function') {
    throw new Error('createApp 需要 settingLoader')
  }
  if (!httpClient) {
    throw new Error('createApp 需要 httpClient')
  }

  const app = new Koa()
  const router = new Router()

  app.use(async (ctx, next) => {
    ctx.set('X-Content-Type-Options', 'nosniff')

    try {
      await next()
      if (ctx.status === 404 && !ctx.body) {
        ctx.body = { message: 'Not Found' }
      }
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 500
      const expose = error.expose === true || status < 500
      ctx.status = status
      ctx.body = { message: expose ? error.message : 'Internal Server Error' }

      if (status >= 500) {
        logger.error?.(error)
      }
    }
  })

  router.get('/healthz', (ctx) => {
    ctx.body = { status: 'ok' }
  })

  router.get('/page', async (ctx) => {
    const setting = await settingLoader()
    ctx.body = {
      nodeMode: setting.nodeMode,
      servers: listServers(setting),
      configs: listConfigs(setting),
    }
  })

  router.get('/server/:id', async (ctx) => {
    const setting = await settingLoader()
    const server = setting.servers.find((entry) => entry.id === ctx.params.id)

    if (!server) {
      throw new AppError(`未找到 server: ${ctx.params.id}`, { status: 404 })
    }

    if (server.format === 'raw') {
      const response = await request(httpClient, server.url, '订阅请求失败')
      setDownloadHeaders(
        ctx,
        server.fileName,
        response.headers?.['content-type'] ?? 'application/octet-stream',
      )
      ctx.body = response.data
      return
    }

    let subscriptionNodes = []
    if (needsSubscriptionNodes(setting)) {
      const response = await request(httpClient, server.url, '订阅请求失败')
      subscriptionNodes = parseSubscription(response.data)
    }

    let proxies = resolveServerNodes({ setting, subscriptionNodes })

    if (isTrue(ctx.query.cleanNames)) {
      proxies = cleanTags(proxies)
    }

    if (ctx.query.filter !== undefined) {
      proxies = filterNodes(proxies, createNodeFilter(ctx.query.filter))
    }

    setDownloadHeaders(ctx, server.fileName, 'application/octet-stream; charset=utf-8')
    ctx.body = yaml.stringify({ proxies })
  })

  router.get('/config/:id', async (ctx) => {
    const setting = await settingLoader()
    const config = setting.configs.find((entry) => entry.id === ctx.params.id)

    if (!config) {
      throw new AppError(`未找到 config: ${ctx.params.id}`, { status: 404 })
    }

    const response = await request(httpClient, config.url, '配置模板请求失败')
    const fileContent = extractFileContent(response.data, config.fileName)

    if (fileContent === null) {
      throw new AppError(`未找到配置文件: ${config.fileName}`, { status: 404 })
    }

    const content = renderTemplate({
      content: String(fileContent),
      setting,
      config,
      query: ctx.query,
    })

    setDownloadHeaders(ctx, config.fileName, 'text/plain; charset=utf-8')
    ctx.body = content
  })

  app.use(router.routes()).use(router.allowedMethods())
  return app
}
