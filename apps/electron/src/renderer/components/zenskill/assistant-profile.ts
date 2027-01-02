/**
 * 助手域（设定）P0 的数据契约与展示辅助。
 *
 * 真源：后端 MCP `assistant_profile`（落盘 ~/.zenskill/profiles/<profile>/assistant.md）。
 * 助手设定页经这里归一化，避免页面自行猜字段或把缺失值当成真实档案。
 */

export interface AssistantProfileFields {
  display_name: string
  role: string
  avatar: string
  values: string[]
  communication_style: string[]
  boundaries: string[]
  relationship: string[]
}

export interface AssistantProfilePayload {
  success?: boolean
  exists?: boolean
  profile?: Partial<AssistantProfileFields> | null
  updated_at?: string | null
  path?: string
  sha256?: string | null
  error?: string
}

export const EMPTY_ASSISTANT_PROFILE: AssistantProfileFields = {
  display_name: '',
  role: '',
  avatar: '',
  values: [],
  communication_style: [],
  boundaries: [],
  relationship: [],
}

export function normalizeAssistantProfile(
  raw?: Partial<AssistantProfileFields> | null,
): AssistantProfileFields {
  const pickString = (key: 'display_name' | 'role' | 'avatar'): string => {
    const value = raw?.[key]
    return typeof value === 'string' ? value : ''
  }
  const pickList = (
    key: 'values' | 'communication_style' | 'boundaries' | 'relationship',
  ): string[] => {
    const value = raw?.[key] as unknown
    if (!Array.isArray(value)) return []
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return {
    display_name: pickString('display_name'),
    role: pickString('role'),
    avatar: pickString('avatar'),
    values: pickList('values'),
    communication_style: pickList('communication_style'),
    boundaries: pickList('boundaries'),
    relationship: pickList('relationship'),
  }
}

/** 编辑表单：每行一条（去空行、去首尾空白）。 */
export function splitProfileLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

export function joinProfileLines(items: string[]): string {
  return items.join('\n')
}
