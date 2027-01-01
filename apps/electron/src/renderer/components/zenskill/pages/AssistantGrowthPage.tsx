/**
 * AssistantGrowthPage — D4.2 助手域「成长」页签。
 *
 * 读数全部来自真实 MCP 工具：growth_dashboard / skill_growth / achievement_list；
 * 「去回路结算」跳转 ZenLoop（zenskill/zenloop）。
 */
import React, { useMemo } from 'react'
import { Sparkles, Trophy } from 'lucide-react'
import { PageHeader } from '../ui/PageHeader'
import { DomainTabs } from '../ui/DomainTabs'
import { EmptyState } from '../ui/EmptyState'
import { RadarChart } from '../panels/RadarChart'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'
import { navigate, type Route } from '@/lib/navigate'

interface GrowthSkill { skill_id?: string; level?: string; usage_count?: number; success_rate?: number; scores?: Record<string, number> }
interface GrowthData { skills?: GrowthSkill[]; count?: number; realm?: string; realm_progress?: number; next_realm?: string; total_interactions?: number }
interface SkillGrowthData { level?: string; level_progress?: number; total_interactions?: number; success_rate?: number; abilities?: Record<string, number> }
interface Badge { id?: string; name?: string; title?: string; detail?: string; progress?: number }
interface AchData { badges?: Badge[]; locked?: Badge[]; completion_rate?: number }
interface Props { workspaceId?: string }

const LEVELS = ['NOVICE', 'APPRENTICE', 'ADEPT', 'EXPERT', 'MASTER']
const LEVEL_ZH: Record<string, string> = { NOVICE: '新手', APPRENTICE: '学徒', ADEPT: '熟练', EXPERT: '专家', MASTER: '大师' }
const LEVEL_ORDER = LEVELS
function levelLabel(lv?: string) { return lv ? (LEVEL_ZH[lv.toUpperCase()] ?? lv) : '—' }
function nextLevel(lv?: string) { if (!lv) return '—'; const i = LEVEL_ORDER.indexOf(lv.toUpperCase()); return i >= 0 && i < LEVEL_ORDER.length - 1 ? LEVEL_ZH[LEVEL_ORDER[i + 1]] : '—' }

export function AssistantGrowthPage({ workspaceId }: Props) {
  const growth = useMcpTool<GrowthData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'growth_dashboard', {})
  const growthData = useMemo(() => extractMcpJson(growth.data) as GrowthData | null, [growth.data])
  const headSkillId = growthData?.skills?.[0]?.skill_id
  const skillGrowth = useMcpTool<SkillGrowthData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'skill_growth', { skill_id: headSkillId ?? '' })
  const sg = useMemo(() => extractMcpJson(skillGrowth.data) as SkillGrowthData | null, [skillGrowth.data])
  const ach = useMcpTool<AchData>(workspaceId, ZENSKILL_SOURCE_SLUG, 'achievement_list', {})
  const achData = useMemo(() => extractMcpJson(ach.data) as AchData | null, [ach.data])
  const firstSkill = growthData?.skills?.[0]
  const scores = useMemo(() => {
    const raw = firstSkill?.scores ?? {}
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(raw)) if (k !== 'composite' && typeof v === 'number') out[k] = v
    return out
  }, [firstSkill])
  const level = sg?.level ?? firstSkill?.level ?? growthData?.realm
  const progress = Math.max(0, Math.min(100, Number(sg?.level_progress ?? growthData?.realm_progress ?? 0)))
  const interactions = sg?.total_interactions ?? growthData?.total_interactions ?? firstSkill?.usage_count ?? 0
  const unlocked = achData?.badges ?? []
  const locked = achData?.locked ?? []
  const loading = growth.loading && !growth.data && ach.loading && !ach.data

  const tabs = (
    <DomainTabs inline tabs={[
      { key: 'settings', label: '设定', route: 'zenskill/assistant' },
      { key: 'memory', label: '记忆', route: 'zenskill/memory' },
      { key: 'automation', label: '自动化', route: 'zenskill/assistant-automation' },
      { key: 'growth', label: '成长', active: true, route: 'zenskill/assistant-growth' },
    ]} />
  )

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={Sparkles}
        title="成长"
        subtitle="小翼的境界、能力与成就。回路「进化」会真实推动这里的数字。"
        tabs={tabs}
        actions={<button type="button" className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted" onClick={() => navigate('zenskill/zenloop' as Route)}>去回路结算</button>}
      />
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {loading ? (
          <EmptyState title="正在读取成长数据…" />
        ) : growth.error && !growthData ? (
          <EmptyState title="读不到成长数据" hint={growth.error} action={<button type="button" className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted" onClick={() => growth.refresh()}>重试</button>} />
        ) : (
          <div className="grid grid-cols-[1.15fr_1fr] gap-3.5">
            <div>
              <section className="mb-3.5 rounded-[14px] border border-border bg-card p-4">
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="text-[13px] font-semibold text-foreground">境界</h2>
                  <span className="ml-auto text-caption text-neutral">累计交互 {interactions} 次</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-semibold text-foreground">{levelLabel(level)}</span>
                  <span className="text-neutral">→</span>
                  <span className="text-sm text-neutral">{nextLevel(level)}</span>
                  <span className="ml-auto text-[13px] font-semibold text-accent">{Math.round(progress)}%</span>
                </div>
                <div className="my-2.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-accent" style={{ width: `${progress}%` }} /></div>
                <div className="text-caption text-neutral">熟练度与交互共同推进境界；完成一轮回路 +1 次有效交互。</div>
                <div className="mt-3.5 flex gap-2.5">
                  <div className="flex-1 rounded-[8px] border border-border p-2.5">
                    <div className="text-caption text-neutral">技能数</div>
                    <div className="text-sm font-semibold text-foreground">{growthData?.count ?? growthData?.skills?.length ?? 0}</div>
                  </div>
                  <div className="flex-1 rounded-[8px] border border-border p-2.5">
                    <div className="text-caption text-neutral">成功率</div>
                    <div className="text-sm font-semibold text-foreground">{typeof sg?.success_rate === 'number' ? `${Math.round(sg.success_rate * 100)}%` : '—'}</div>
                  </div>
                </div>
              </section>
              <section className="rounded-[14px] border border-border bg-card p-4">
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="text-[13px] font-semibold text-foreground">能力五维</h2>
                  <span className="ml-auto text-caption text-neutral">来自 zenskill-core</span>
                </div>
                {Object.keys(scores).length > 0 ? <RadarChart scores={scores} size={180} /> : <EmptyState title="暂无能力评分" hint="完成更多回路后会出现五维数据。" />}
              </section>
            </div>
            <div>
              <section className="mb-3.5 rounded-[14px] border border-border bg-card p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-accent" />
                  <h2 className="text-[13px] font-semibold text-foreground">成就</h2>
                  <span className="ml-auto text-caption text-neutral">{unlocked.length} / {unlocked.length + locked.length}</span>
                </div>
                {unlocked.length + locked.length === 0 ? <EmptyState title="暂无成就数据" /> : (
                  <div className="grid grid-cols-2 gap-2">
                    {[...unlocked.map((b) => ({ b, ok: true })), ...locked.map((b) => ({ b, ok: false }))].map(({ b, ok }) => (
                      <div key={b.id || b.name} className="rounded-[10px] border border-border p-2.5" style={ok ? undefined : { opacity: 0.72 }}>
                        <div className="text-[11px] font-semibold text-foreground">{b.title || b.name || '成就'}</div>
                        <div className="text-caption text-neutral">{b.detail || (ok ? '已解锁' : '未解锁')}</div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section className="rounded-[14px] border border-border bg-card p-4">
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="text-[13px] font-semibold text-foreground">成长说明</h2>
                  <span className="ml-auto text-caption text-neutral">阈值由后端结算</span>
                </div>
                <div className="text-[11px] leading-relaxed text-neutral">境界、能力和成就由成长结算产生；本页只读展示，不在前端改写数值。</div>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
