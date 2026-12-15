import { AppError } from './errors.js'

export const needsSubscriptionNodes = (setting) => setting.nodeMode !== 'custom'

export const resolveServerNodes = ({ setting, subscriptionNodes = [] }) => {
  if (!Array.isArray(subscriptionNodes)) {
    throw new AppError('订阅节点必须是数组', { status: 502, expose: true })
  }

  if (setting.nodeMode === 'custom') {
    return setting.nodes
  }

  if (setting.nodeMode === 'subscription') {
    return subscriptionNodes
  }

  if (setting.nodeMode === 'merge') {
    return setting.nodes.concat(subscriptionNodes)
  }

  throw new AppError(`不支持的 nodeMode: ${setting.nodeMode}`, { status: 500, expose: true })
}
