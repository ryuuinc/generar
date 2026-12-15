import { AppError } from './errors.js'
import { appendQuery, joinUrl } from './utils/index.js'

export const resolveConfigServer = (setting, serverId) => {
  const server = setting.servers.find((entry) => entry.id === serverId)
  if (!server) {
    throw new AppError(`未找到 config 引用的 server: ${serverId}`, {
      status: 500,
      expose: true,
    })
  }
  return server
}

export const renderTemplate = ({ content, setting, config, query = {} }) => {
  const server = resolveConfigServer(setting, config.serverId)
  const queryString = new URLSearchParams(query).toString()
  const encodedId = encodeURIComponent(server.id)
  const serverPath = `/server/${encodedId}`

  const values = {
    BASE_URL: setting.baseUrl,
    QUERY_STRING: queryString,
    SERVER_ID: encodedId,
    SERVER_PATH: appendQuery(serverPath, queryString),
    SERVER_URL: appendQuery(joinUrl(setting.baseUrl, 'server', encodedId), queryString),
  }

  return content.replace(
    /\{\{(BASE_URL|QUERY_STRING|SERVER_ID|SERVER_PATH|SERVER_URL)\}\}/g,
    (match, placeholderName) => values[placeholderName],
  )
}
