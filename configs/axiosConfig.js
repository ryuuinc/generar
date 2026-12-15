import { SocksProxyAgent } from 'socks-proxy-agent'
import axios from 'axios'

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/107.0.0.0 Safari/537.36'
const DEFAULT_TIMEOUT_MS = 10_000
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024

const buildAxiosOptions = ({ production, socksProxy, timeout }) => {
  const options = {
    timeout,
    maxBodyLength: MAX_RESPONSE_BYTES,
    maxContentLength: MAX_RESPONSE_BYTES,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json, application/yaml, text/yaml, text/plain, */*',
    },
  }

  if (!production) {
    if (!socksProxy) {
      throw new Error('本地模式必须配置 SOCKS_PROXY，或将 PRODUCTION/NODE_ENV 设置为生产环境')
    }

    const agent = new SocksProxyAgent(socksProxy)
    options.proxy = false
    options.httpAgent = agent
    options.httpsAgent = agent
  }

  return options
}

export const createHttpClient = ({
  production = true,
  socksProxy,
  timeout = DEFAULT_TIMEOUT_MS,
} = {}) => axios.create(buildAxiosOptions({ production, socksProxy, timeout }))

export { DEFAULT_TIMEOUT_MS }
