import { AppError } from '../errors.js'

export const cleanTags = (proxies) =>
  proxies.map((node) => {
    if (typeof node?.name !== 'string') {
      return { ...node }
    }

    return {
      ...node,
      name: node.name.replace(/\[.*?\]/g, ''),
    }
  })

export const filterNodes = (proxies, filter) => {
  filter.lastIndex = 0
  return proxies.filter((node) => filter.test(String(node?.name ?? '')))
}

export const createNodeFilter = (value) => {
  const pattern = String(value)
  if (pattern.length > 256) {
    throw new AppError('filter 过长', { status: 400 })
  }

  try {
    return new RegExp(pattern)
  } catch (cause) {
    throw new AppError('filter 不是有效的正则表达式', { status: 400, cause })
  }
}

export const isTrue = (value) => String(value).toLowerCase() === 'true'

export const appendQuery = (url, query) => {
  if (!query) {
    return url
  }

  return `${url}${url.includes('?') ? '&' : '?'}${query}`
}

export const joinUrl = (base, ...parts) => `${base.replace(/\/+$/, '')}/${parts.join('/')}`

export const contentDisposition = (fileName) => {
  const value = String(fileName ?? 'download')
  const fallback = value.replace(/[^\x20-\x7e]/g, '_').replace(/["\\\r\n]/g, '_')
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(value)}`
}
