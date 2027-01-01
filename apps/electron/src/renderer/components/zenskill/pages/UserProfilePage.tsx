/**
 * UserProfilePage — 画像域 · 状态（用户域 P0 数字名片卡）。
 *
 * 数据只认 `user_profile`（~/.zenskill/profiles/<profile>/user.md）：
 *   - 读取：useMcpTool → action=get（与侧栏底部用户块同一工具、同一落盘）
 *   - 写入：callMcpTool → action=update（后端 RPC 识别为写调用 → 广播刷新）
 * 空态不造假数据：未填写的字段明确显示「未设置 / 未填写」，没有档案时给填写入口。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  Activity, Check, MapPin, Pencil, Save, Sparkles, User as UserIcon, X, Zap,
} from 'lucide-react'
import { PageHeader } from '../ui/PageHeader'
import { DomainTabs } from '../ui/DomainTabs'
import { EmptyState } from '../ui/EmptyState'
import { ZS } from '../panels/tokens'
import { ZENSKILL_SOURCE_SLUG } from '../zenskill-registry'
import { useMcpTool, extractMcpJson } from '@/hooks/zenskill/useMcpTool'
import {
  EMPTY_USER_PROFILE,
  avatarInitial,
  avatarText,
  isImageAvatar,
  normalizeUserProfile,
  type UserProfileFields,
  type UserProfilePayload,
} from '../user-profile'

interface Props { workspaceId?: string }

interface ProfileFormState {
  display_name: string
  role: string
  location: string
  mbti: string
  focus: string
  energy: string
  avatar: string
}

function toForm(profile: UserProfileFields): ProfileFormState {
  return {
    display_name: profile.display_name,
    role: profile.role,
    location: profile.location,
    mbti: profile.mbti,
    focus: profile.focus,
    energy: profile.energy === null ? '' : String(profile.energy),
    avatar: profile.avatar,
  }
}

function formatUpdatedAt(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export function UserProfilePage({ workspaceId }: Props) {
  const { t } = useTranslation()
  const profileQuery = useMcpTool<UserProfilePayload>(
    workspaceId,
    ZENSKILL_SOURCE_SLUG,
    'user_profile',
    { action: 'get' },
  )
  const data = profileQuery.data
  const profile = useMemo(() => normalizeUserProfile(data?.profile), [data?.profile])
  const exists = Boolean(data?.exists)
  const loading = profileQuery.loading && !data
  const loadError = data?.success === false
    ? (data.error || t('zenskill.userProfile.loadFailed', '读不到用户档案'))
    : profileQuery.error

  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<ProfileFormState>(() => toForm(EMPTY_USER_PROFILE))
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  useEffect(() => { setImageFailed(false) }, [profile.avatar])

  const startEdit = useCallback(() => {
    setForm(toForm(profile))
    setFormError(null)
    setEditing(true)
  }, [profile])

  const updateField = (key: keyof ProfileFormState, value: string) => {
    setForm((cur) => ({ ...cur, [key]: value }))
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!workspaceId || saving) return
    const energyText = form.energy.trim()
    let energy: number | null = null
    if (energyText !== '') {
      if (!/^\d{1,3}$/.test(energyText) || Number(energyText) > 100) {
        const message = t('zenskill.userProfile.invalidEnergy', '精力必须是 0-100 的整数')
        setFormError(message)
        toast.error(message)
        return
      }
      energy = Number(energyText)
    }
    setFormError(null)
    setSaving(true)
    try {
      const result = await window.electronAPI.callMcpTool(
        workspaceId,
        ZENSKILL_SOURCE_SLUG,
        'user_profile',
        {
          action: 'update',
          display_name: form.display_name.trim(),
          role: form.role.trim(),
          location: form.location.trim(),
          mbti: form.mbti.trim(),
          focus: form.focus.trim(),
          energy,
          avatar: form.avatar.trim(),
        },
      )
      const payload = extractMcpJson(result) as UserProfilePayload | null
      if (!payload || payload.success !== true) {
        const message = payload?.error || t('zenskill.userProfile.saveFailed', '保存档案失败')
        setFormError(message)
        toast.error(message)
        return
      }
      toast.success(t('zenskill.userProfile.saved', '档案已保存'))
      setEditing(false)
      profileQuery.refresh()
    } catch {
      const message = t('zenskill.userProfile.saveFailed', '保存档案失败')
      setFormError(message)
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  const tabs = (
    <DomainTabs inline tabs={[
      { key: 'status', label: t('zenskill.userProfile.tabStatus', '状态'), active: true, route: 'zenskill/profile' },
      { key: 'goals', label: t('zenskill.profile.goals', '目标'), route: 'zenskill/profile/goals' },
      { key: 'plans', label: t('zenskill.profilePlans.title', '计划'), route: 'zenskill/profile-plans' },
      { key: 'habits', label: t('zenskill.profile.habits', '习惯'), route: 'zenskill/profile/habits' },
    ]} />
  )

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={UserIcon}
        title={t('zenskill.userProfile.title', '状态')}
        subtitle={t('zenskill.userProfile.subtitle', '你的数字名片。画像页与侧栏读取同一份 user.md。')}
        tabs={tabs}
        actions={exists && !editing ? (
          <button
            type="button"
            onClick={startEdit}
            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted"
          >
            <Pencil className="h-3 w-3" />
            {t('zenskill.userProfile.editAction', '编辑档案')}
          </button>
        ) : undefined}
      />

      <div className="flex-1 overflow-y-auto px-6 py-5">
        {!workspaceId ? (
          <EmptyState title={t('zenskill.userProfile.noWorkspace', '未连接 ZenSkill 工作区')} />
        ) : loading ? (
          <EmptyState title={t('zenskill.userProfile.loading', '正在读取档案…')} />
        ) : loadError ? (
          <EmptyState
            title={t('zenskill.userProfile.loadFailed', '读不到用户档案')}
            hint={loadError}
            action={(
              <button
                type="button"
                onClick={() => profileQuery.refresh()}
                className="rounded-md border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted"
              >
                {t('zenskill.userProfile.retry', '重试')}
              </button>
            )}
          />
        ) : editing ? (
          <form onSubmit={submit} className="space-y-4 rounded-[14px] border border-border bg-card p-4">
            <div className="flex items-center gap-2">
              <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">
                {t('zenskill.userProfile.editTitle', '编辑用户档案')}
              </h2>
              <span className="ml-auto text-caption text-neutral">
                {t('zenskill.userProfile.editHint', '写入当前 profile 的 user.md')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-caption text-neutral">{t('zenskill.userProfile.label.name', '称呼')}</span>
                <input
                  value={form.display_name}
                  onChange={(e) => updateField('display_name', e.target.value)}
                  placeholder={t('zenskill.userProfile.placeholder.name', '例如：Hector')}
                  className={`${ZS.input} w-full`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-caption text-neutral">{t('zenskill.userProfile.label.role', '角色')}</span>
                <input
                  value={form.role}
                  onChange={(e) => updateField('role', e.target.value)}
                  placeholder={t('zenskill.userProfile.placeholder.role', '例如：产品负责人')}
                  className={`${ZS.input} w-full`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-caption text-neutral">{t('zenskill.userProfile.label.location', '地区')}</span>
                <input
                  value={form.location}
                  onChange={(e) => updateField('location', e.target.value)}
                  placeholder={t('zenskill.userProfile.placeholder.location', '例如：上海')}
                  className={`${ZS.input} w-full`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-caption text-neutral">{t('zenskill.userProfile.label.mbti', 'MBTI')}</span>
                <input
                  value={form.mbti}
                  onChange={(e) => updateField('mbti', e.target.value)}
                  placeholder={t('zenskill.userProfile.placeholder.mbti', '例如：INTJ')}
                  className={`${ZS.input} w-full`}
                />
              </label>
              <label className="col-span-2 flex flex-col gap-1">
                <span className="text-caption text-neutral">{t('zenskill.userProfile.label.focus', '今日聚焦')}</span>
                <textarea
                  value={form.focus}
                  onChange={(e) => updateField('focus', e.target.value)}
                  placeholder={t('zenskill.userProfile.placeholder.focus', '今天最想推进的一件事')}
                  rows={2}
                  className={`${ZS.input} w-full resize-none`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-caption text-neutral">{t('zenskill.userProfile.label.energy', '精力')}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.energy}
                  onChange={(e) => updateField('energy', e.target.value)}
                  placeholder={t('zenskill.userProfile.placeholder.energy', '0-100，可留空')}
                  className={`${ZS.input} w-full tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-caption text-neutral">{t('zenskill.userProfile.label.avatar', '虚拟形象')}</span>
                <input
                  value={form.avatar}
                  onChange={(e) => updateField('avatar', e.target.value)}
                  placeholder={t('zenskill.userProfile.placeholder.avatar', 'emoji 或图片 URL')}
                  className={`${ZS.input} w-full`}
                />
              </label>
            </div>

            {formError && <div className={ZS.errorBanner}>{formError}</div>}

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent/90 disabled:opacity-50"
              >
                <Check className="h-3 w-3" />
                {saving
                  ? t('zenskill.userProfile.saving', '保存中…')
                  : t('zenskill.userProfile.saveAction', '保存')}
              </button>
              <button
                type="button"
                onClick={() => { setEditing(false); setFormError(null) }}
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs text-foreground hover:bg-muted disabled:opacity-50"
              >
                <X className="h-3 w-3" />
                {t('zenskill.userProfile.cancelAction', '取消')}
              </button>
            </div>
          </form>
        ) : !exists ? (
          <EmptyState
            icon={<UserIcon className="h-5 w-5" />}
            title={t('zenskill.userProfile.emptyTitle', '还没有填写用户档案')}
            hint={t('zenskill.userProfile.emptyHint', '填写称呼、角色与当前状态；画像页与侧栏会立即显示同一份数据。')}
            action={(
              <button
                type="button"
                onClick={startEdit}
                className="inline-flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent/90"
              >
                <Pencil className="h-3 w-3" />
                {t('zenskill.userProfile.fillAction', '填写档案')}
              </button>
            )}
          />
        ) : (
          <div className="grid grid-cols-[1.05fr_0.95fr] gap-3.5">
            <section className="rounded-[14px] border border-border bg-card p-4">
              <div className="mb-3 flex items-center gap-2">
                <UserIcon className="h-3.5 w-3.5 text-muted-foreground" />
                <h2 className="text-sm font-semibold text-foreground">
                  {t('zenskill.userProfile.cardTitle', '数字名片')}
                </h2>
              </div>
              <div className="flex items-start gap-3.5">
                <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-accent text-lg font-semibold text-white">
                  {isImageAvatar(profile.avatar) && !imageFailed ? (
                    <img
                      src={profile.avatar}
                      alt=""
                      className="h-full w-full object-cover"
                      onError={() => setImageFailed(true)}
                    />
                  ) : avatarText(profile.avatar) ? (
                    <span className="leading-none">{avatarText(profile.avatar)}</span>
                  ) : avatarInitial(profile.display_name) ? (
                    <span className="leading-none">{avatarInitial(profile.display_name)}</span>
                  ) : (
                    <UserIcon className="h-6 w-6" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-semibold text-foreground">
                    {profile.display_name || t('zenskill.userProfile.unsetName', '未设置称呼')}
                  </div>
                  <div className="mt-0.5 truncate text-sm text-neutral">
                    {profile.role || t('zenskill.userProfile.unsetRole', '未填写角色')}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-border/50 px-2 py-0.5 text-caption text-neutral">
                      <MapPin className="h-3 w-3" />
                      {profile.location || t('zenskill.userProfile.unsetLocation', '地区未填写')}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-border/50 px-2 py-0.5 text-caption text-neutral">
                      <Sparkles className="h-3 w-3" />
                      {profile.mbti || t('zenskill.userProfile.unsetMbti', 'MBTI 未填写')}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-[14px] border border-border bg-card p-4">
              <div className="mb-3 flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 text-muted-foreground" />
                <h2 className="text-sm font-semibold text-foreground">
                  {t('zenskill.userProfile.statusTitle', '当前状态')}
                </h2>
              </div>
              <div className="space-y-3">
                <div>
                  <div className="mb-1 text-caption text-neutral">
                    {t('zenskill.userProfile.label.focus', '今日聚焦')}
                  </div>
                  <div className="text-sm text-foreground">
                    {profile.focus || (
                      <span className="text-muted-foreground italic">
                        {t('zenskill.userProfile.emptyFocus', '还没有填写今日聚焦')}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex items-center gap-1.5 text-caption text-neutral">
                    <Zap className="h-3 w-3" />
                    {t('zenskill.userProfile.label.energy', '精力')}
                    {profile.energy !== null && (
                      <span className="ml-auto font-semibold text-foreground tabular-nums">
                        {profile.energy}%
                      </span>
                    )}
                  </div>
                  {profile.energy === null ? (
                    <div className="text-xs text-muted-foreground italic">
                      {t('zenskill.userProfile.emptyEnergy', '未记录精力')}
                    </div>
                  ) : (
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${profile.energy}%` }} />
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-4 border-t border-border/30 pt-2 text-caption text-neutral">
                {data?.updated_at
                  ? t('zenskill.userProfile.metaLine', '数据源 user.md · 更新于 {{time}}', {
                    time: formatUpdatedAt(data.updated_at),
                  })
                  : t('zenskill.userProfile.metaUnsaved', '数据源 user.md · 尚未保存')}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
