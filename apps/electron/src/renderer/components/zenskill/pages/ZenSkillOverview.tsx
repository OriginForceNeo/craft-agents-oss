/**
 * ZenSkillOverview — ZenSkill 侧边栏默认页面
 *
 * 用户点击侧边栏 "ZenSkill" 时立即看到数据概览。
 * 复用 Phase 1 提取的 CompanionCard / EnergyBar / HabitHeatmap 组件。
 */
import React, { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Zap, Share2, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import type { CompanionSummary } from '../panels/CompanionCard'
import { PageToChatBridge } from '../PageToChatBridge'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'
import { PageHeader } from '../ui/PageHeader'
import { EmptyState } from '../ui/EmptyState'
import { navigate, type Route } from '@/lib/navigate'
import { LevelUpCeremony } from './LevelUpCeremony'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { ZS_CAPABILITY_MATRIX, ZS_CAPABILITY_SUMMARY, ZS_CAPABILITY_SOURCE, type ZsCapabilityStatus } from '../capabilityMatrix'

// 能力矩阵（v4.3 C8 第 2 part）：14 项状态来自 dev_status_map_v1.yaml，由生成器出常量，此处只做中文标签映射
const CAP_STATUS_LABEL: Record<ZsCapabilityStatus, string> = { existing: '现有', planned: '规划', todo: '待开发' }
const CAP_STATUS_CLASS: Record<ZsCapabilityStatus, string> = {
  existing: 'bg-muted text-muted-foreground',
  planned: 'bg-accent/10 text-accent',
  todo: 'border border-border bg-muted/60 text-muted-foreground',
}

interface ShareCardPayload {
  image_base64?: string
  mime?: string
  html_path?: string
  png_path?: string
}

interface DashboardData {
  active_skills?: number
  installed_skills?: number
  today_sessions?: number
  /** 全部会话段数（来源 dashboard_summary.sessions_total，原义不变） */
  sessions_total?: number
  /** 未归档会话段数（来源 dashboard_summary.sessions_active） */
  sessions_active?: number
  /** 陪伴天数（来源 dashboard_summary.companion_days） */
  companion_days?: number
}

interface MemLayerStats {
  stats?: {
    working?: { count?: number }
    episodic?: { count?: number }
    semantic?: { count?: number; total_facts?: number; triples?: number }
  }
}

interface NextAction {
  id?: string
  title?: string
  priority?: string
  status?: string
  due_date?: string
  /** 归属项目（action_list 的 project_id；无则表示未挂项目） */
  project_id?: string
  /** 从哪段会话捞出来的（可选字段；没有就不显示，不编造） */
  source_session_id?: string
}

interface ReviewData {
  message?: string
  actions?: { completed?: number }
  inbox?: { pending?: number }
}

interface HabitsData {
  habits?: { name?: string; completed?: Record<string, boolean> }[]
}

interface GrowthSkill {
  skill_id: string
  level?: string
  usage_count?: number
  success_rate?: number
  scores?: Record<string, number>
}

interface GrowthData {
  skills?: GrowthSkill[]
}

interface ZenSkillOverviewProps {
  workspaceId?: string
  initialTab?: string
  onNavigateToChat?: (msg: string) => void
}

export function ZenSkillOverview({ workspaceId, onNavigateToChat }: ZenSkillOverviewProps) {
  const { t } = useTranslation()

  // 核心数据：立即加载
  const companion = useMcpTool<CompanionSummary>(workspaceId, ZENSKILL_SOURCE_SLUG, 'companion_summary', {})
  const review = useMcpTool<ReviewData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'daily_review', {})
  const dashboard = useMcpTool<DashboardData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'dashboard_summary', {})
  const memLayers = useMcpTool<MemLayerStats>(workspaceId, ZENSKILL_SOURCE_SLUG, 'memory_layers_stats', {})
  const nextActions = useMcpTool<{ items?: NextAction[]; actions?: NextAction[] }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'action_list', { status: 'pending', limit: 20 })
  const energy = useMcpTool<{ status?: { level?: string; pct?: number } }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'energy_level', {})

  // 全部并行加载：MCP WS 服务端并发处理，分批门控反而拉长首屏完成时间
  const habits = useMcpTool<HabitsData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'habit_analyze', { days: 7 })
  const growth = useMcpTool<GrowthData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'growth_dashboard', {})
  const achievements = useMcpTool<{
    badges?: { id: string; icon?: string; title?: string; name?: string; progress?: number; detail?: string }[]
    locked?: { id: string; icon?: string; title?: string; name?: string; progress?: number }[]
    completion_rate?: number
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'achievement_list', {})
  const insights = useMcpTool<{
    items?: { type?: string; title?: string; content?: string; level?: string }[]
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'proactive_insight', {})
  const skillBrowse = useMcpTool<{
    total?: number
    categories?: { name: string; count: number; skills?: { skill_id: string; name: string }[] }[]
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'skill_browse', { limit: 5 })
  const sectionStats = useMcpTool<{
    injected_count?: number
    tier_counts?: Record<string, number>
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'skills_section_stats', {})
  const doctorOverview = useMcpTool<{
    overview?: { total?: number; by_state?: Record<string, number>; avg_quality?: number }
  }>(workspaceId, ZENSKILL_SOURCE_SLUG, 'skills_doctor', { section: 'overview' })

  const isLoading = companion.loading || review.loading || habits.loading || dashboard.loading || energy.loading
  const hasError = companion.error || review.error || habits.error || dashboard.error || energy.error

  // MVP-1 PageToChatBridge prompt — energy / todo snapshot as a planning
  // request; companion_summary is the richest source, energy/daily_review
  // are the fallbacks. All reads defensive (contracts pending).
  const buildBridgePrompt = useCallback((data: {
    companion?: CompanionSummary | null
    energy?: { status?: { level?: string; pct?: number } } | null
    review?: { inbox?: { pending?: number }; actions?: { completed?: number } } | null
  }) => {
    const energy = data.companion?.energy ?? data.energy?.status
    const level = typeof energy?.level === 'string' ? energy.level : t('common.unknown')
    const pct = typeof energy?.pct === 'number' ? Math.round(energy.pct * 100) : null
    const pendingActions = data.companion?.pending_actions ?? 0
    const inboxPending = data.companion?.inbox_pending ?? data.review?.inbox?.pending ?? 0
    const doneToday = data.review?.actions?.completed ?? 0

    return `我正在查看 ZenSkill 总览页。当前能量状态：${level}` +
      (pct !== null ? `（${pct}%）` : '') +
      `，待处理行动 ${pendingActions} 个，收件箱待整理 ${inboxPending} 条，今日已完成 ${doneToday} 项。` +
      ` 帮我规划接下来的安排。`
  }, [])

  // Day 1 share button — share_card is a write tool (generates + saves files
  // server-side), so it is called directly on click instead of through
  // useMcpTool (which fetches on mount and refetches on every zenskill:changed
  // broadcast, regenerating the card each time). The payload carries the
  // rendered image as base64 (PNG, falling back to SVG) — open it as a Blob
  // URL preview.
  const [sharing, setSharing] = useState(false)
  const [ceremonyOpen, setCeremonyOpen] = useState(false)
  const [matrixOpen, setMatrixOpen] = useState(false)
  const handleShare = useCallback(async () => {
    if (!workspaceId || sharing) return
    setSharing(true)
    let url: string | null = null
    try {
      const result = await window.electronAPI.callMcpTool(workspaceId, ZENSKILL_SOURCE_SLUG, 'share_card', { format: 'html' })
      const data = extractMcpJson(result) as ShareCardPayload | null
      const base64 = data?.image_base64
      const mime = data?.mime || 'image/svg+xml'
      if (!base64) {
        toast.error(t('zenskill.toast.toolFailed'))
        return
      }
      const bin = atob(base64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      url = URL.createObjectURL(new Blob([bytes], { type: mime }))
      window.open(url, '_blank')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('zenskill.toast.toolFailed'))
    } finally {
      // Reclaim the Blob URL once the preview window has had time to load it
      if (url) setTimeout(() => URL.revokeObjectURL(url as string), 60_000)
      setSharing(false)
    }
  }, [workspaceId, sharing, t])

  const anyData = !!(companion.data || review.data || habits.data || dashboard.data || energy.data)
  const pending = companion.data?.pending_actions ?? nextActions.data?.items?.length ?? 0
  const completed = review.data?.actions?.completed ?? 0
  const energyStatus = energy.data?.status ?? companion.data?.energy
  const habitRows = habits.data?.habits ?? []
  const habitSummary = habitRows.map((h, i) => {
    const vals = Object.values(h.completed ?? {})
    const done = vals.filter(Boolean).length
    return { name: h.name || `习惯 ${i + 1}`, done, total: vals.length }
  })
  const openInsights = insights.data?.items ?? []
  const topActions = (nextActions.data?.items ?? nextActions.data?.actions ?? [])
    .slice()
    .sort((a, b) => String(a.priority ?? 'P9').localeCompare(String(b.priority ?? 'P9')))
  const badges = achievements.data?.badges ?? []
  const skillCategories = skillBrowse.data?.categories ?? []
  const skillTotal = dashboard.data?.installed_skills ?? dashboard.data?.active_skills ?? skillBrowse.data?.total
  const insightTotal = openInsights.length

  return (
    <div data-zs-page="overview" className="flex flex-col h-full">
      <PageHeader
        icon={Zap}
        title={t('zenskill.overview.title', '今日')}
        subtitle={review.data?.message || companion.data?.mood || t('zenskill.overview.subtitle', '今天有什么在等你，态势与执行一屏看完')}
        actions={
          <div className="flex items-center gap-1.5">
            {isLoading && !anyData && (
              <div className="h-1.5 w-16 rounded bg-muted/60 overflow-hidden">
                <div className="h-full w-1/2 bg-accent/50 animate-pulse" />
              </div>
            )}
            <button type="button" className="zsp-btn ghost sm" onClick={() => navigate('zenskill/zenloop' as Route)}>复盘</button>
            <button type="button" className="zsp-btn pri sm" onClick={() => navigate('zenskill/zenloop' as Route)}>开始回路</button>
            <button
              type="button"
              onClick={() => void handleShare()}
              disabled={!workspaceId || sharing}
              title={t('zenskill.overview.share')}
              aria-label={t('zenskill.overview.share')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-accent disabled:opacity-40"
            >
              <Share2 className={`h-3.5 w-3.5 ${sharing ? 'animate-pulse text-accent' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setCeremonyOpen(true)}
              title={t('zenskill.ceremony.viewCeremony', '查看境界仪式')}
              aria-label={t('zenskill.ceremony.viewCeremony', '查看境界仪式')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-accent"
            >
              <Sparkles className="h-3.5 w-3.5 text-energy-low" />
            </button>
            <PageToChatBridge
              pageName="ZenSkill Overview"
              workspaceId={workspaceId}
              contextData={{ companion: companion.data, energy: energy.data, review: review.data }}
              buildPrompt={buildBridgePrompt}
            />
          </div>
        }
      />

      {hasError && !anyData && (
        <div className="mx-4 mt-3 rounded border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {companion.error || review.error || habits.error || dashboard.error || energy.error}
        </div>
      )}

      <div className="zsp-b">
        {isLoading && !anyData ? (
          <div className="zsp-empty">正在读取今日概览…</div>
        ) : (
          <div className="zsp-grid" style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))' }}>
            {/* 4 个 KPI 卡（原型首行） */}
            <div className="zsp-card" style={{ gridColumn: 'span 3' }}>
              <div className="zsp-kpi">
                <span className="l">待办 · 今日</span>
                <span className="v">{pending}<small>件</small></span>
                <span className="s">收件箱 {companion.data?.inbox_pending ?? review.data?.inbox?.pending ?? '—'} 件待澄清</span>
              </div>
            </div>
            <div className="zsp-card" style={{ gridColumn: 'span 3' }}>
              <div className="zsp-kpi">
                <span className="l">已完成</span>
                <span className="v">{completed}<small>件</small></span>
                <span className="s">{companion.data?.due_today != null ? `到期 ${companion.data.due_today} 件` : '来自 daily_review'}</span>
              </div>
            </div>
            <div className="zsp-card" style={{ gridColumn: 'span 3' }}>
              <div className="zsp-kpi">
                <span className="l">技能</span>
                <span className="v">{skillTotal ?? '—'}<small>项</small></span>
                <span className="s">分类 {skillCategories.length} 个</span>
              </div>
            </div>
            <div className="zsp-card" style={{ gridColumn: 'span 3' }}>
              <div className="zsp-kpi">
                <span className="l">能量</span>
                <span className="v">{energyStatus?.level ? String(energyStatus.level) : '—'}</span>
                <span className="s">{typeof energyStatus?.pct === 'number' ? `${Math.round(energyStatus.pct * 100)}%` : '来自 energy_level'}</span>
              </div>
            </div>

            {/* 今日行动 */}
            <div className="zsp-card" style={{ gridColumn: 'span 7' }}>
              <div className="zsp-ch">
                <h3>今日行动</h3>
                <span>
                  <button type="button" className="zsp-link" onClick={() => navigate('zenskill/gtd?tab=actions' as Route)}>
                    全部 {topActions.length} 件 →
                  </button>
                </span>
              </div>
              {topActions.length === 0 ? (
                <EmptyState
                  title="今天还没有安排"
                  hint="去「行动」把待办提上来，或先在收件箱捕获一条"
                  action={<button type="button" className="zsp-btn pri sm" onClick={() => navigate('zenskill/gtd?tab=actions' as Route)}>去行动</button>}
                />
              ) : topActions.slice(0, 6).map((a, i) => (
                <div key={a.id ?? `${a.title}-${i}`} className="zsp-row">
                  <span className={`zsp-tag ${a.priority === 'P0' ? 'o' : a.priority === 'P1' ? 'y' : 'n'}`}>
                    {a.priority || '待定'}
                  </span>
                  <span className="tx" style={{ color: 'var(--zsp-ink)' }}>{a.title || '未命名行动'}</span>
                  {a.project_id ? <span className="zsp-tag n">项目</span> : null}
                  {a.source_session_id ? <span className="zsp-tag p">会话</span> : null}
                  <span className="mi">{a.due_date || ''}</span>
                </div>
              ))}
            </div>

            {/* 今日习惯 */}
            <div className="zsp-card" style={{ gridColumn: 'span 5' }}>
              <div className="zsp-ch">
                <h3>今日习惯</h3>
                <span>{habitSummary.filter((h) => h.total > 0 && h.done === h.total).length} / {habitRows.length} 已完成</span>
              </div>
              {habitRows.length === 0 ? (
                <div className="zsp-empty">还没有习惯记录</div>
              ) : habitSummary.slice(0, 5).map((h, i) => {
                const pct = h.total ? Math.round((h.done / h.total) * 100) : 0
                return (
                  <div key={`${h.name}-${i}`} className="zsp-row" style={{ alignItems: 'flex-start', padding: '6px 0' }}>
                    <span className={`zsp-tag ${pct === 100 ? 'g' : pct > 0 ? 'y' : 'n'}`}>{pct === 100 ? '✓' : pct > 0 ? '进行中' : '待打卡'}</span>
                    <span className="tx" style={{ whiteSpace: 'normal', color: 'var(--zsp-ink)', fontSize: 11.5 }}>{h.name}</span>
                    <span className="mi">{pct}%</span>
                  </div>
                )
              })}
              {habitRows.length > 0 && (
                <div className="zsp-pb" style={{ marginTop: 10 }}>
                  <i style={{ width: `${habitSummary.length ? Math.round(habitSummary.reduce((a, h) => a + (h.total ? h.done / h.total : 0), 0) / habitSummary.length * 100) : 0}%`, background: 'var(--zsp-g)' }} />
                </div>
              )}
            </div>

            {/* 各域一行 */}
            <div className="zsp-card zsp-card--tight" style={{ gridColumn: 'span 4' }}>
              <div className="zsp-ch"><h3>各域一行</h3><span>点行跳转</span></div>
              <button type="button" className="zsp-row" style={{ width: '100%', textAlign: 'left', borderBottom: '1px solid var(--zsp-line2)', background: 'none' }} onClick={() => navigate('zenskill/skill-graph' as Route)}>
                <span className="zsp-dot" style={{ background: 'var(--zsp-p)' }} />
                <span className="tx">技能 <b>{skillTotal ?? '—'}</b> · 分类 {skillCategories.length}</span>
                <span className="mi">→</span>
              </button>
              <button type="button" className="zsp-row" style={{ width: '100%', textAlign: 'left', borderBottom: '1px solid var(--zsp-line2)', background: 'none' }} onClick={() => navigate('zenskill/skill-market' as Route)}>
                <span className="zsp-dot" style={{ background: 'var(--zsp-b)' }} />
                <span className="tx">会话 <b>{dashboard.data?.today_sessions ?? '—'}</b> · 今日</span>
                <span className="mi">→</span>
              </button>
              <button type="button" className="zsp-row" style={{ width: '100%', textAlign: 'left', borderBottom: '1px solid var(--zsp-line2)', background: 'none' }} onClick={() => navigate('zenskill/profile' as Route)}>
                <span className="zsp-dot" style={{ background: 'var(--zsp-g)' }} />
                <span className="tx">陪伴 <b>{dashboard.data?.companion_days ?? '—'}</b> 天</span>
                <span className="mi">→</span>
              </button>
              <button type="button" className="zsp-row" style={{ width: '100%', textAlign: 'left', borderBottom: 'none', background: 'none' }} onClick={() => setMatrixOpen(true)}>
                <span className="zsp-dot" style={{ background: 'var(--zsp-y)' }} />
                <span className="tx">能力矩阵 <b>{ZS_CAPABILITY_SUMMARY.total}</b> 项 · 现有 {ZS_CAPABILITY_SUMMARY.existing}</span>
                <span className="mi">查看</span>
              </button>
            </div>

            {/* 洞察摘要 */}
            <div className="zsp-card zsp-card--tight" style={{ gridColumn: 'span 8' }}>
              <div className="zsp-ch">
                <h3>洞察摘要</h3>
                <span>
                  <button type="button" className="zsp-link" onClick={() => navigate('zenskill/insights' as Route)}>
                    {insightTotal} 条待处理 →
                  </button>
                </span>
              </div>
              {openInsights.length === 0 ? (
                <div className="zsp-empty">洞察都处理完了</div>
              ) : openInsights.slice(0, 3).map((it, i) => (
                <div key={`${it.title}-${i}`} className="zsp-row">
                  <span className={`zsp-tag ${it.level === 'high' ? 'o' : it.level === 'medium' ? 'y' : 'n'}`}>
                    {it.level === 'high' ? '高' : it.level === 'medium' ? '中' : '低'}
                  </span>
                  <span className="tx" style={{ color: 'var(--zsp-ink)', cursor: 'pointer' }} onClick={() => navigate('zenskill/insights' as Route)}>
                    {it.title || it.content || '未命名洞察'}
                  </span>
                  <span className="mi">{it.type || 'info'}</span>
                </div>
              ))}
            </div>

            {/* 技能分类（对应原型最近会话位） */}
            <div className="zsp-card zsp-card--tight" style={{ gridColumn: 'span 7' }}>
              <div className="zsp-ch">
                <h3>技能分类</h3>
                <span>
                  <button type="button" className="zsp-link" onClick={() => navigate('zenskill/skill-market' as Route)}>技能市场 →</button>
                </span>
              </div>
              {skillCategories.length === 0 ? (
                <div className="zsp-empty">暂无技能分类数据</div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {skillCategories.map((cat) => (
                    <span key={cat.name} className="zsp-chip" style={{ cursor: 'default' }}>
                      {cat.name} <b style={{ marginLeft: 4 }}>{cat.count}</b>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* 成长与成就 */}
            <div className="zsp-card zsp-card--tight" style={{ gridColumn: 'span 5' }}>
              <div className="zsp-ch">
                <h3>成长与成就</h3>
                <span>{badges.length} 枚徽章</span>
              </div>
              {(growth.data?.skills ?? []).slice(0, 2).map((sk) => (
                <div key={sk.skill_id} className="zsp-row" style={{ padding: '5px 0' }}>
                  <span className="tx" style={{ color: 'var(--zsp-ink)' }}>{sk.skill_id}</span>
                  <span className="mi">{sk.level || '—'} · 使用 {sk.usage_count ?? 0}</span>
                </div>
              ))}
              {badges.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                  {badges.slice(0, 6).map((b) => (
                    <span key={b.id} className="zsp-tag p" title={b.detail}>{b.icon || '🏅'} {b.title || b.name}</span>
                  ))}
                </div>
              ) : (
                <div className="zsp-note" style={{ marginTop: 6 }}>暂无徽章记录</div>
              )}
            </div>
          </div>
        )}
      </div>

      <Dialog open={matrixOpen} onOpenChange={setMatrixOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-sm">能力矩阵 · {ZS_CAPABILITY_SUMMARY.total} 项</DialogTitle>
            <DialogDescription className="text-caption">
              现有 {ZS_CAPABILITY_SUMMARY.existing} · 规划 {ZS_CAPABILITY_SUMMARY.planned} · 待开发 {ZS_CAPABILITY_SUMMARY.todo}；只读，真相源 {ZS_CAPABILITY_SOURCE}（改状态去改 yaml 后重跑生成器）。
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto pr-1">
            {ZS_CAPABILITY_MATRIX.map((c, i) => (
              <div key={c.name} className="flex items-start gap-2 border-b border-border/30 py-1.5 last:border-b-0">
                <span className="w-5 shrink-0 text-right text-[10.5px] leading-5 text-muted-foreground/60">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] leading-5 text-foreground">{c.name}</div>
                  <div className="text-[10.5px] leading-relaxed text-muted-foreground/70">{c.evidence}</div>
                </div>
                <span className={'mt-0.5 shrink-0 rounded px-1.5 py-[2px] text-[10.5px] ' + CAP_STATUS_CLASS[c.status]}>
                  {CAP_STATUS_LABEL[c.status]}
                </span>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] text-muted-foreground/60">口径与实现线能力矩阵一致</span>
            <button
              type="button"
              onClick={() => setMatrixOpen(false)}
              className="rounded-md bg-accent px-2.5 py-1 text-caption text-background hover:bg-accent/90"
            >
              知道了
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <LevelUpCeremony
        workspaceId={workspaceId}
        open={ceremonyOpen}
        onClose={() => setCeremonyOpen(false)}
      />
    </div>
  )
}
