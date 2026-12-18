/**
 * 用 declarativeNetRequest 移除发往 Inkstone MCP 端点的 Origin 请求头。
 * 服务端对带 Origin 且不在白名单的请求返回 403；扩展请求带的是
 * chrome-extension:// Origin，必然被拒。移除后请求无 Origin，可正常鉴权。
 */
import type { QcConfig } from '@qc/shared'

const RULE_ID = 1

function hostOf(serverUrl: string): string | null {
  try {
    return new URL(serverUrl).hostname
  } catch {
    return null
  }
}

/** 根据当前配置更新 DNR 规则；配置未就绪时清空规则。 */
export async function syncOriginRule(config: QcConfig | null): Promise<void> {
  const host = config?.serverUrl ? hostOf(config.serverUrl) : null
  const rules: chrome.declarativeNetRequest.Rule[] = host
    ? [
        {
          id: RULE_ID,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [{
              operation: 'remove' as chrome.declarativeNetRequest.HeaderOperation,
              header: 'origin',
            }],
          },
          condition: {
            requestDomains: [host],
            resourceTypes: ['xmlhttprequest' as chrome.declarativeNetRequest.ResourceType],
          },
        },
      ]
    : []
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [RULE_ID],
    addRules: rules,
  })
}
