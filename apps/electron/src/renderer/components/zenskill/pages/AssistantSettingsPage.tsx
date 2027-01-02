/**
 * AssistantSettingsPage — 助手 · 设定（D4.2 设计页 `assistant`，5 件）
 *
 * 交互形态照手写高保真（`docs/design/source/zenskill-hifi-prototype-v4_2.html` 的「设定」页）：
 *   身份卡 → 人格档案 → 资产四格 → MBTI（对你）→ 工具箱 + 关系 → 来源与版本
 * 助手设定真源：`assistant_profile`（~/.zenskill/profiles/<profile>/assistant.md），
 * 读取 action=get、写入 action=update（后端 RPC 识别为写调用 → 广播刷新）。
 * 其余读数接既有实现：dashboard_summary（已装技能 / 会话 / 陪伴）、
 * growth_dashboard（境界与运行态技能，不用于「已装技能」计数）、
 * memory_layers_stats（记忆条数）、habit_automation(list)（自动化条数）、
 * persona_mode（口吻，可写）、progression_mode（主动度，可写）。
 *
 * 空态不造假数据：未填写称呼/定位/人格时明确显示未设置占位；文件不存在时给「编辑设定」入口。
 * 隔离配置（ZENSKILL_CONFIG_DIR）下会话/陪伴只读该配置目录，不泄漏宿主 home；
 * 记忆/自动化是当前 profile 的真实读数，空 profile 即为 0。
 * 与设计稿的**已知差异**（属于能力缺口，不假装已实现）：
 *   1. MBTI 推断：未落库 ⇒ 空态 + 跳画像页（设计本义也是「去画像页改」）。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  Sparkles, Boxes, Brain, Store, Repeat, ChevronRight, MessageSquare, Gauge,
  Pencil, Check, X,
} from 'lucide-react'
import { PageHeader } from '../ui/PageHeader'
import { DomainTabs } from '../ui/DomainTabs'
import { EmptyState } from '../ui/EmptyState'
import { ZS } from '../panels/tokens'
import { navigate, routes, type Route } from '@/lib/navigate'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'
import {
  EMPTY_ASSISTANT_PROFILE,
  joinProfileLines,
  normalizeAssistantProfile,
  splitProfileLines,
  type AssistantProfileFields,
  type AssistantProfilePayload,
} from '../assistant-profile'
import { avatarInitial, avatarText, isImageAvatar } from '../user-profile'
import { selectAssistantCounts } from '../assistant-counts'

interface SkillRow { skill_id?: string; level?: string }
interface GrowthData { count?: number; skills?: SkillRow[] }
interface SummaryData {
  sessions_total?: number
  today_sessions?: number
  companion_days?: number
  companion_since?: string | null
  /** 已安装技能数（全局 ~/.agents/skills，与侧栏/总览同口径） */
  installed_skills?: number
  /** 运行态技能数（growth states 口径，仅作老引擎回退） */
  active_skills?: number
}
interface MemoryStats {
  working?: { count?: number }
  episodic?: { count?: number }
  semantic?: Record<string, unknown>
}
interface MemoryData {
  stats?: MemoryStats
  /** 今日新增（本地零点切分）；L3 语义无写入时间 ⇒ null */
  added_today?: { working?: number; episodic?: number; semantic?: number | null }
}
interface AutomData { ok?: boolean; items?: Array<{ automation?: Record<string, unknown> }>; message?: string }
interface PersonaMode { id?: string; name?: string; pronoun?: string; voice?: string }
interface PersonaData { mode?: string; mode_name?: string; modes?: PersonaMode[] }
interface ProgData { mode?: string }

interface Props { workspaceId?: string }

/** 主动度三档（引擎枚举）：active / quiet / ritual_only */
const PROG_LABELS: Record<string, string> = {
  active: '主动',
  quiet: '安静',
  ritual_only: '仅仪式',
}

interface ProfileFormState {
  display_name: string
  role: string
  avatar: string
  values: string
  communication_style: string
  boundaries: string
  relationship: string
}

function toForm(profile: AssistantProfileFields): ProfileFormState {
  return {
    display_name: profile.display_name,
    role: profile.role,
    avatar: profile.avatar,
    values: joinProfileLines(profile.values),
    communication_style: joinProfileLines(profile.communication_style),
    boundaries: joinProfileLines(profile.boundaries),
    relationship: joinProfileLines(profile.relationship),
  }
}

function formatUpdatedAt(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

const SectionCard: React.FC<{ title: React.ReactNode; icon: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode }> = ({
  title, icon, aside, children,
}) => (
  <section className="rounded-[14px] border border-border bg-card p-4">
    <div className="mb-2 flex items-center gap-2">
      {icon}
      <h2 className="text-[13.5px] font-semibold text-foreground">{title}</h2>
      {aside && <span className="text-caption text-neutral">{aside}</span>}
    </div>
    {children}
  </section>
)

export const AssistantSettingsPage: React.FC<Props> = ({ workspaceId }) => {
  const { t } = useTranslation()
  const growth = useMcpTool<GrowthData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'growth_dashboard', {})
  const memory = useMcpTool<MemoryData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'memory_layers_stats', { preview: 0 })
  const autom = useMcpTool<AutomData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'habit_automation', { action: 'list' })
  const persona = useMcpTool<PersonaData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'persona_mode', { action: 'status' })
  const summary = useMcpTool<SummaryData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'dashboard_summary', {})
  const prog = useMcpTool<ProgData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'progression_mode', {})
  const profileQuery = useMcpTool<AssistantProfilePayload>(
    workspaceId,
    ZENSKILL_SOURCE_SLUG,
    'assistant_profile',
    { action: 'get' },
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [showSnapshot, setShowSnapshot] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<ProfileFormState>(() => toForm(EMPTY_ASSISTANT_PROFILE))
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [avatarImageFailed, setAvatarImageFailed] = useState(false)

  // useMcpTool 已把 MCP content 解析成 JSON，直接读字段（不要再套一层 extractMcpJson）
  const growthData = growth.data as GrowthData | null
  const memData = memory.data as MemoryData | null
  const automData = autom.data as AutomData | null
  const summaryData = summary.data as SummaryData | null
  const personaData = persona.data as PersonaData | null
  const progData = prog.data as ProgData | null
  const profilePayload = profileQuery.data
  const profile = useMemo(() => normalizeAssistantProfile(profilePayload?.profile), [profilePayload?.profile])
  const profileExists = Boolean(profilePayload?.exists)
  const profileLoading = profileQuery.loading && !profilePayload
  const profileFailed = profilePayload?.success === false
  const profileLoadError = profileFailed
    ? (profilePayload?.error || profileQuery.error || '读不到助手档案')
    : profileQuery.error
  const updatedLabel = formatUpdatedAt(profilePayload?.updated_at)

  useEffect(() => { setAvatarImageFailed(false) }, [profile.avatar])

  const level = (growthData?.skills ?? [])
    .find((s) => s.skill_id === 'zenskill-core')?.level ?? ''
  const levelLabel = level ? t(`zenskill.skillGraph.level.${level}`, { defaultValue: level }) : ''
  // 资产四格/身份卡计数统一走纯函数选择器：技能=已装（与侧栏/总览同口径），
  // 记忆/自动化为当前 profile 真实读数，会话/陪伴来自配置感知的 dashboard_summary。
  const counts = selectAssistantCounts({
    summary: summaryData,
    growth: growthData,
    memory: memData,
    automation: automData,
  })
  const skillCount = counts.skillCount
  const memoryCount = counts.memoryCount
  // 今日新增 = L1 + L2（L3 无写入时间，不算进来，避免把总数冒充增量）
  const addedToday = counts.addedToday
  const automCount = counts.automCount

  const runTool = useCallback(async (tool: string, args: Record<string, unknown>, okMsg: string) => {
    if (!workspaceId) return false
    setBusy(tool)
    try {
      const result = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, tool, args)
      const data = extractMcpJson(result) as { ok?: boolean; success?: boolean; message?: string } | null
      if (data?.ok === false || data?.success === false) {
        toast.error(t('zenskill.toast.toolFailed'), { description: data.message })
        return false
      }
      toast.success(okMsg)
      return true
    } catch {
      toast.error(t('zenskill.toast.toolFailed'))
      return false
    } finally {
      setBusy(null)
    }
  }, [workspaceId, t])

  const startEdit = useCallback(() => {
    setForm(toForm(profile))
    setFormError(null)
    setEditing(true)
  }, [profile])

  const updateField = (key: keyof ProfileFormState, value: string) => {
    setForm((cur) => ({ ...cur, [key]: value }))
  }

  const submitProfile = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!workspaceId || saving) return
    setFormError(null)
    setSaving(true)
    try {
      const result = await window.electronAPI.callMcpTool(
        workspaceId,
        ZENSKILL_SOURCE_SLUG,
        'assistant_profile',
        {
          action: 'update',
          display_name: form.display_name.trim(),
          role: form.role.trim(),
          avatar: form.avatar.trim(),
          values: splitProfileLines(form.values),
          communication_style: splitProfileLines(form.communication_style),
          boundaries: splitProfileLines(form.boundaries),
          relationship: splitProfileLines(form.relationship),
        },
      )
      const payload = extractMcpJson(result) as AssistantProfilePayload | null
      if (!payload || payload.success !== true) {
        const message = payload?.error || '保存助手设定失败'
        setFormError(message)
        toast.error(message)
        return
      }
      toast.success('助手设定已保存')
      setEditing(false)
      profileQuery.refresh()
    } catch {
      const message = '保存助手设定失败'
      setFormError(message)
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  const go = (route: Route) => navigate(route)

  const sm2 = summaryData

  if (!workspaceId) {
    return <div className="p-6 text-sm text-neutral">未连接 ZenSkill 工作区。</div>
  }

  const slow = growth.loading || memory.loading || persona.loading
  // 技能读数依赖 dashboard_summary.installed_skills；summary 加载中也显示占位，
  // 避免先用 growth 运行态 0 闪一下。
  const skillPending = slow || summary.loading
  const companionDays = counts.companionDays
  const sessionsTotal = counts.sessionsTotal
  const assistantName = profileLoading ? '…' : (profile.display_name || '未设置助手称呼')
  const assistantRole = profileLoading ? '正在读取助手档案…' : (profile.role || '未设置助手定位')
  const subtitle = profile.display_name
    ? `${profile.display_name}的身份、边界与能力范围。这一页决定它怎么和你说话。`
    : '助手的身份、边界与能力范围。这一页决定它怎么和你说话。'
  const profileSections: Array<{
    key: 'values' | 'communication_style' | 'boundaries'
    title: string
    items: string[]
  }> = [
    { key: 'values', title: '价值观', items: profile.values },
    { key: 'communication_style', title: '沟通风格', items: profile.communication_style },
    { key: 'boundaries', title: '能力边界', items: profile.boundaries },
  ]

  return (
    <div className="flex flex-col h-full">
      {/* 页头（B0）：走基元；原 19px 手写 h1 收口，动作移进 actions 槽 */}
      <PageHeader
        title="设定"
        subtitle={subtitle}
        actions={!editing ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={startEdit}
              disabled={profileLoading || Boolean(profileLoadError)}
              className="inline-flex items-center gap-1 rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-white hover:bg-accent/90 disabled:opacity-50"
            >
              <Pencil className="h-3 w-3" />
              编辑设定
            </button>
            <button type="button" onClick={() => setShowSnapshot((v) => !v)}
                    className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted">
              {showSnapshot ? '收起设定快照' : '查看设定快照'}
            </button>
          </div>
        ) : undefined}
        tabs={<DomainTabs inline tabs={[
          { key: 'settings', label: '设定', active: true, route: 'zenskill/assistant' },
          { key: 'memory', label: '记忆', route: 'zenskill/memory' },
          { key: 'automation', label: '自动化', route: 'zenskill/assistant-automation' },
          { key: 'growth', label: '成长', route: 'zenskill/assistant-growth' },
        ]} />}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="flex w-full flex-col gap-4 p-4">
          {profileLoadError && <div className={ZS.errorBanner}>{profileLoadError}</div>}

          {editing ? (
            <form onSubmit={submitProfile} className="space-y-4 rounded-[14px] border border-border bg-card p-4">
              <div className="flex items-center gap-2">
                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                <h2 className="text-sm font-semibold text-foreground">编辑助手设定</h2>
                <span className="ml-auto text-caption text-neutral">写入当前 profile 的 assistant.md</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-caption text-neutral">称呼</span>
                  <input
                    value={form.display_name}
                    onChange={(e) => updateField('display_name', e.target.value)}
                    placeholder="例如：小翼"
                    className={`${ZS.input} w-full`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-caption text-neutral">定位</span>
                  <input
                    value={form.role}
                    onChange={(e) => updateField('role', e.target.value)}
                    placeholder="例如：常驻助手"
                    className={`${ZS.input} w-full`}
                  />
                </label>
                <label className="col-span-2 flex flex-col gap-1">
                  <span className="text-caption text-neutral">虚拟形象</span>
                  <input
                    value={form.avatar}
                    onChange={(e) => updateField('avatar', e.target.value)}
                    placeholder="emoji 或图片 URL"
                    className={`${ZS.input} w-full`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-caption text-neutral">价值观</span>
                  <textarea
                    value={form.values}
                    onChange={(e) => updateField('values', e.target.value)}
                    placeholder={'每行一条，例如：\n先说结论，再给依据与不确定处'}
                    rows={4}
                    className={`${ZS.input} w-full resize-none`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-caption text-neutral">沟通风格</span>
                  <textarea
                    value={form.communication_style}
                    onChange={(e) => updateField('communication_style', e.target.value)}
                    placeholder={'每行一条，例如：\n中文为主，平实，不用黑话'}
                    rows={4}
                    className={`${ZS.input} w-full resize-none`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-caption text-neutral">能力边界</span>
                  <textarea
                    value={form.boundaries}
                    onChange={(e) => updateField('boundaries', e.target.value)}
                    placeholder={'每行一条，例如：\n不可逆操作：先备份或先问'}
                    rows={4}
                    className={`${ZS.input} w-full resize-none`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-caption text-neutral">关系设定</span>
                  <textarea
                    value={form.relationship}
                    onChange={(e) => updateField('relationship', e.target.value)}
                    placeholder={'每行一条，例如：\n称呼：直呼「你」\n主动度：中，有结论才说'}
                    rows={4}
                    className={`${ZS.input} w-full resize-none`}
                  />
                </label>
              </div>

              <div className="text-caption text-neutral">列表字段每行一条，保存后直接写入 assistant.md；身份卡与人格档案立即同步。</div>

              {formError && <div className={ZS.errorBanner}>{formError}</div>}

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent/90 disabled:opacity-50"
                >
                  <Check className="h-3 w-3" />
                  {saving ? '保存中…' : '保存'}
                </button>
                <button
                  type="button"
                  onClick={() => { setEditing(false); setFormError(null) }}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs text-foreground hover:bg-muted disabled:opacity-50"
                >
                  <X className="h-3 w-3" />
                  取消
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* C1 身份卡 */}
              <section className="rounded-[14px] border border-border bg-card p-4"
                       style={{ background: 'linear-gradient(160deg, color-mix(in oklch, var(--accent) 6%, var(--card)), var(--card))' }}>
                <div className="flex items-center gap-4">
                  <div className="flex h-[64px] w-[64px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-white">
                    {isImageAvatar(profile.avatar) && !avatarImageFailed ? (
                      <img
                        src={profile.avatar}
                        alt=""
                        className="h-full w-full object-cover"
                        onError={() => setAvatarImageFailed(true)}
                      />
                    ) : avatarText(profile.avatar) ? (
                      <span className="text-xl leading-none">{avatarText(profile.avatar)}</span>
                    ) : avatarInitial(profile.display_name) ? (
                      <span className="text-xl font-semibold leading-none">{avatarInitial(profile.display_name)}</span>
                    ) : (
                      <Sparkles className="h-6 w-6" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-lg font-semibold text-foreground">{assistantName}</span>
                      {levelLabel && (
                        <span className="rounded-full bg-accent/12 px-2 py-[2px] text-caption text-accent">{levelLabel}</span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-sm text-neutral">{assistantRole}</div>
                    <p className="mt-1 text-[11.5px] text-neutral">
                      本地运行 · 记忆 {slow ? '…' : memoryCount} 条 · 技能 {skillPending ? '…' : skillCount} 个 · 已陪伴 {summary.loading ? '…' : companionDays} 天 · 会话 {summary.loading ? '…' : sessionsTotal} 段
                    </p>
                    <div className="mt-2 flex flex-wrap gap-[6px]">
                      {profileLoading ? (
                        <span className="rounded-full border border-border px-2 py-px text-caption text-neutral">…</span>
                      ) : profile.boundaries.length > 0 ? (
                        <>
                          {profile.boundaries.slice(0, 3).map((b, i) => (
                            <span key={`${b}-${i}`} className="rounded-full border border-border px-2 py-px text-caption text-neutral">{b}</span>
                          ))}
                          {profile.boundaries.length > 3 && (
                            <span className="rounded-full border border-border px-2 py-px text-caption text-neutral">+{profile.boundaries.length - 3}</span>
                          )}
                        </>
                      ) : (
                        <span className="rounded-full border border-border px-2 py-px text-caption text-neutral">未填写能力边界</span>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* 人格档案（来自 assistant.md） */}
              <SectionCard
                title="人格档案"
                icon={<Sparkles className="h-4 w-4 text-accent" />}
                aside={`来源 assistant.md${updatedLabel ? ` · 更新于 ${updatedLabel}` : ''}`}
              >
                {!profileExists && !profileLoading && (
                  <div className="mb-3 text-[11.5px] text-neutral">还没有填写助手档案 —— 点「编辑设定」开始。</div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  {profileSections.map((section) => (
                    <div key={section.key}>
                      <div className="mb-1 text-xs font-medium text-foreground">{section.title}</div>
                      {profileLoading ? (
                        <div className="text-[11.5px] text-neutral">…</div>
                      ) : section.items.length > 0 ? (
                        section.items.map((item, i) => (
                          <div key={`${section.key}-${i}`} className="flex items-start gap-1.5 py-[2px]">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/70" />
                            <span className="text-[11.5px] leading-[1.7] text-neutral">{item}</span>
                          </div>
                        ))
                      ) : (
                        <div className="text-[11.5px] text-neutral">未填写 —— 点「编辑设定」补充</div>
                      )}
                    </div>
                  ))}
                </div>
              </SectionCard>

              {/* C2 交互风格：口吻 / 主动度（就地改即存） */}
              <SectionCard title="交互风格" icon={<Gauge className="h-4 w-4 text-accent" />}
                           aside="口吻与主动度改完即存">
                <div className="mb-3">
                  <div className="mb-1 flex items-baseline gap-2">
                    <span className="text-xs font-medium text-foreground">口吻</span>
                    <span className="text-caption text-neutral">来源 persona.json</span>
                  </div>
                  {(personaData?.modes ?? []).length === 0 && (
                    <EmptyState title="读不到人称模式" hint="persona_mode 未返回模式表；稍后重试或检查引擎是否可用。" />
                  )}
                  <div className="flex flex-wrap gap-2">
                    {(personaData?.modes ?? []).map((m) => {
                      const on = (personaData?.mode ?? '') === (m.id ?? '')
                      return (
                        <button key={m.id} type="button" disabled={busy === 'persona_mode'}
                                onClick={() => void runTool('persona_mode', { action: 'set', mode: m.id }, `口吻已切到「${m.name}」`)}
                                className={`rounded-md border px-2.5 py-1 text-xs disabled:opacity-50 ${
                                  on ? 'border-accent bg-accent/10 text-accent' : 'border-border text-neutral hover:bg-muted'}`}>
                          {m.name}{m.pronoun ? ` · ${m.pronoun}` : ''}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-baseline gap-2">
                    <span className="text-xs font-medium text-foreground">主动度</span>
                    <span className="text-caption text-neutral">建议推送的强度 · progression_mode</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Object.keys(PROG_LABELS).map((m) => {
                      const on = (progData?.mode ?? '') === m
                      return (
                        <button key={m} type="button" disabled={busy === 'progression_mode'}
                                onClick={() => void runTool('progression_mode', { mode: m }, `主动度已切到「${PROG_LABELS[m]}」`)}
                                className={`rounded-md border px-2.5 py-1 text-xs disabled:opacity-50 ${
                                  on ? 'border-accent bg-accent/10 text-accent' : 'border-border text-neutral hover:bg-muted'}`}>
                          {PROG_LABELS[m]}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </SectionCard>

              {/* C3 资产四格 */}
              <SectionCard title="资产" icon={<Boxes className="h-4 w-4 text-accent" />} aside="点数字去看">
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" onClick={() => go('zenskill/memory' as Route)}
                          className="rounded-[10px] border border-border p-3 text-left hover:bg-muted">
                    <div className="flex items-center gap-1 text-caption text-neutral"><Brain className="h-3 w-3" />记忆</div>
                    <div className="text-xl font-semibold text-foreground">
                      {slow ? '…' : memoryCount}
                      <span className="ml-1 text-[10.5px] font-normal text-neutral">
                        {slow ? '' : addedToday > 0 ? `今日 +${addedToday}` : '今日 +0'}
                      </span>
                    </div>
                  </button>
                  <button type="button" onClick={() => go('zenskill/skill-market' as Route)}
                          className="rounded-[10px] border border-border p-3 text-left hover:bg-muted">
                    <div className="flex items-center gap-1 text-caption text-neutral"><Store className="h-3 w-3" />技能</div>
                    <div className="text-xl font-semibold text-foreground">{skillPending ? '…' : skillCount}</div>
                    <div className="text-[10.5px] text-neutral">已安装 · 与侧栏同口径</div>
                  </button>
                  <button type="button" onClick={() => go('zenskill/assistant-automation' as Route)}
                          className="rounded-[10px] border border-border p-3 text-left hover:bg-muted">
                    <div className="flex items-center gap-1 text-caption text-neutral"><Repeat className="h-3 w-3" />自动化</div>
                    <div className="text-xl font-semibold text-foreground">{slow ? '…' : automCount}</div>
                    <div className="text-[10.5px] text-neutral">习惯自动化投影</div>
                  </button>
                  <button type="button" onClick={() => go(routes.view.allSessions())}
                          className="rounded-[10px] border border-border p-3 text-left hover:bg-muted">
                    <div className="flex items-center gap-1 text-caption text-neutral"><MessageSquare className="h-3 w-3" />会话</div>
                    <div className="text-xl font-semibold text-foreground">{summary.loading ? '…' : sessionsTotal}</div>
                    <div className="text-[10.5px] text-neutral">段 · 点进列表查看</div>
                  </button>
                </div>
              </SectionCard>

              {/* C4 MBTI（对你） */}
              <SectionCard title="MBTI 倾向（对你）" icon={<Sparkles className="h-4 w-4 text-accent" />}
                           aside="推断 · 与助手设定分开">
                <EmptyState
                  title="还没有对你的类型推断"
                  hint="这一项要画像推断落库才有读数；现有实现未落库，不编造四分位。可到画像页手动认定。"
                  action={
                    <button type="button" onClick={() => go('zenskill/profile' as Route)}
                            className="rounded-md border border-border px-2 py-[3px] text-[11.5px] text-accent hover:bg-accent/10">
                      去画像页设定 →
                    </button>
                  } />
              </SectionCard>

              {/* C5 工具箱 + 关系 */}
              <SectionCard title="工具箱与关系" icon={<Gauge className="h-4 w-4 text-accent" />} aside="工具按需加载">
                <div className="mb-3">
                  <div className="mb-1 text-[11.5px] text-neutral">工具入口（本页只露 6 个；全量工具经 MCP 按需加载）</div>
                  <div className="flex flex-wrap gap-[6px]">
                    {['行动', '记忆', '循环', '技能', '飞书', '浏览器'].map((tag) => (
                      <span key={tag} className="rounded-full border border-border px-2 py-px text-caption text-neutral">{tag}</span>
                    ))}
                  </div>
                </div>
                <div className="border-t border-border pt-2">
                  <div className="mb-1 flex items-baseline gap-2">
                    <span className="text-xs font-medium text-foreground">关系设定</span>
                    <span className="text-caption text-neutral">来源 assistant.md</span>
                  </div>
                  {[
                    { k: '称呼', v: assistantName, note: '来自助手档案' },
                    { k: '定位', v: assistantRole, note: '来自助手档案' },
                    { k: '主动度', v: PROG_LABELS[progData?.mode ?? ''] ?? '—', note: '在「交互风格」可改' },
                  ].map(({ k, v, note }) => (
                    <div key={k} className="flex items-baseline gap-2 py-[5px]">
                      <span className="w-[44px] shrink-0 text-[11.5px] text-neutral">{k}</span>
                      <span className="text-[12.5px] text-foreground">{v}</span>
                      <span className="text-[10.5px] text-neutral">{note}</span>
                    </div>
                  ))}
                  {profileLoading ? (
                    <div className="pt-1 text-[11.5px] text-neutral">…</div>
                  ) : profile.relationship.length > 0 ? (
                    profile.relationship.map((line, i) => (
                      <div key={`relationship-${i}`} className="flex items-start gap-1.5 py-[3px]">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/70" />
                        <span className="text-[11.5px] leading-[1.7] text-neutral">{line}</span>
                      </div>
                    ))
                  ) : (
                    <div className="pt-1 text-[11.5px] text-neutral">还没有填写关系设定 —— 点「编辑设定」补充。</div>
                  )}
                </div>
              </SectionCard>

              {/* 来源与版本（高保真右下角那张卡） */}
              {showSnapshot && (
                <SectionCard title="设定快照与来源" icon={<ChevronRight className="h-4 w-4 text-accent" />}
                             aside="只读 · 回滚走文件">
                  <pre className="whitespace-pre-wrap rounded-[10px] border border-border bg-muted/40 p-3 text-[11.5px] leading-[1.9] text-neutral">
{[
  `称呼        ${profile.display_name || '未设置'}（来源 assistant.md）`,
  `定位        ${profile.role || '未设置'}（来源 assistant.md）`,
  `助手档案    ${profileExists ? `assistant.md · ${updatedLabel || '已读取'}${profilePayload?.sha256 ? ` · sha ${profilePayload.sha256.slice(0, 8)}` : ''}` : '尚未创建（空态）'}`,
  `人格条目    价值观 ${profile.values.length} · 沟通风格 ${profile.communication_style.length} · 能力边界 ${profile.boundaries.length} · 关系 ${profile.relationship.length}（来源 assistant_profile）`,
  `口吻        ${personaData?.mode_name ?? personaData?.mode ?? '—'}（来源 ~/.zenskill/persona.json）`,
  `主动度      ${PROG_LABELS[progData?.mode ?? ''] ?? '—'}（来源 progression 状态）`,
  `境界        ${levelLabel || '—'}（来源 growth_dashboard · zenskill-core）`,
  `记忆        ${memoryCount} 条（今日 +${addedToday}，来源 memory_layers_stats.added_today）`,
  `技能        ${skillCount} 个（来源 dashboard_summary.installed_skills，与侧栏/总览同口径；growth_dashboard 仅用于境界）`,
  `自动化      ${automCount} 条（来源 habit_automation list）`,
  `陪伴        ${companionDays} 天（自 ${sm2?.companion_since ?? '—'} 首段会话，来源 dashboard_summary.companion_days）`,
  `会话        ${sessionsTotal} 段（今日 ${sm2?.today_sessions ?? 0}，来源 dashboard_summary.sessions_total）`,
  `未接入      MBTI 推断`,
].join('\n')}
                  </pre>
                </SectionCard>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
