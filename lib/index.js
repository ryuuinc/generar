import 'dotenv/config'

import { createHttpClient, DEFAULT_TIMEOUT_MS } from '../configs/axiosConfig.js'
import { createApp } from './app.js'
import { createSettingLoader } from './settings.js'

const parseNonNegativeInteger = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

const parsePort = (value) => {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65_535 ? parsed : 3000
}

const start = () => {
  const production = process.env.PRODUCTION === 'true' || process.env.NODE_ENV === 'production'
  const timeout = parseNonNegativeInteger(process.env.REQUEST_TIMEOUT_MS, DEFAULT_TIMEOUT_MS)
  const cacheTtlMs = parseNonNegativeInteger(process.env.SETTING_CACHE_TTL_MS, 60_000)
  const port = parsePort(process.env.PORT)

  const httpClient = createHttpClient({
    production,
    socksProxy: process.env.SOCKS_PROXY,
    timeout,
  })

  const settingLoader = createSettingLoader({
    client: httpClient,
    url: process.env.SETTING_URL,
    settingName: process.env.SETTING_NAME || 'generar.json',
    cacheTtlMs,
  })

  const app = createApp({ settingLoader, httpClient })
  const server = app.listen(port, () => {
    console.info(`generar listening on :${port}`)
  })

  let shuttingDown = false
  const shutdown = (signal) => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    console.info(`received ${signal}, shutting down`)

    const forceTimer = setTimeout(() => process.exit(1), 10_000)
    forceTimer.unref()

    server.close((error) => {
      clearTimeout(forceTimer)
      if (error) {
        console.error(error)
        process.exitCode = 1
      }
    })
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

try {
  start()
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
