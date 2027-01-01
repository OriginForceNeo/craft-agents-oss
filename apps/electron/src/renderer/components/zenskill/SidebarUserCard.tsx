/**
 * ZenSkillSidebarUserCard — 侧栏底部用户块（v4.2 .side-user）。
 *
 * P0：不再硬编码「主人 / 数字总部」，改读与画像页同一份 `user_profile`
 * 真实数据（user.md）。空档案只显示明确的未设置占位，不造假身份。
 */
import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Settings, User as UserIcon } from 'lucide-react'
import { useMcpTool } from '@/hooks/zenskill/useMcpTool'
import { ZENSKILL_SOURCE_SLUG } from './zenskill-registry'
import {
  avatarInitial,
  avatarText,
  isImageAvatar,
  normalizeUserProfile,
  type UserProfilePayload,
} from './user-profile'

export interface ZenSkillSidebarUserCardProps {
  workspaceId?: string | null
  companionDays: number
  onSettingsClick: () => void
}

export function ZenSkillSidebarUserCard({
  workspaceId,
  companionDays,
  onSettingsClick,
}: ZenSkillSidebarUserCardProps) {
  const { t } = useTranslation()
  const profileQuery = useMcpTool<UserProfilePayload>(
    workspaceId,
    ZENSKILL_SOURCE_SLUG,
    'user_profile',
    { action: 'get' },
  )
  const [imageFailed, setImageFailed] = useState(false)

  const profile = normalizeUserProfile(profileQuery.data?.profile)
  useEffect(() => { setImageFailed(false) }, [profile.avatar])
  const loading = profileQuery.loading && !profileQuery.data
  const name = loading
    ? '…'
    : profile.display_name || t('zenskill.userProfile.unsetName', '未设置称呼')
  const role = loading
    ? ''
    : profile.role || t('zenskill.userProfile.unsetRole', '未填写角色')
  const imageAvatar = isImageAvatar(profile.avatar) && !imageFailed
  const textAvatar = avatarText(profile.avatar)
  const initial = avatarInitial(profile.display_name)

  return (
    <div data-zs-foot className="shrink-0 px-2 pt-1 pb-2">
      <button
        type="button"
        onClick={onSettingsClick}
        className="zs-usercard flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-sidebar-hover"
      >
        <span className="zs-user-avatar grid place-items-center shrink-0 overflow-hidden text-white font-bold">
          {imageAvatar ? (
            <img
              src={profile.avatar}
              alt=""
              className="h-full w-full object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : textAvatar ? (
            <span className="leading-none">{textAvatar}</span>
          ) : initial ? (
            <span className="leading-none">{initial}</span>
          ) : (
            <UserIcon className="h-3 w-3" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="zs-user-name block truncate font-semibold">{name}</span>
          <span className="zs-user-role block truncate text-faint-foreground">{role}</span>
        </span>
        <Settings className="h-3.5 w-3.5 shrink-0 text-faint-foreground" />
      </button>
      <div className="zs-companion">{t('zenskill.shell.companionDays', { n: companionDays })}</div>
    </div>
  )
}
