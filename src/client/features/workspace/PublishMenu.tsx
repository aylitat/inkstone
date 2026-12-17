import { useMemo, useRef, useState } from 'react'
import { AtSign, MessageCircle, Palette } from 'lucide-react'
import { IconButton } from '../../components/primitives'
import { Menu, Tooltip, type MenuItem } from '../../components/overlay'
import { t, useLocale } from '../../lib/i18n'
import { renderMarkdown } from '../../lib/markdown/renderer'
import { applyInlineStyles } from '../../lib/wechat/render'
import { copyToWechat, copyToX } from '../../lib/wechat/copy'
import { WECHAT_STYLE_OPTIONS } from '../../lib/wechat/styles'
import { useUi } from '../../store/ui'

/**
 * 预览区顶部的排版与复制控件：调色板按钮打开主题下拉（实时作用于主预览），
 * 旁边两个独立小按钮分别把当前笔记复制为公众号 / X Articles 格式。
 */
export function PublishMenu({ content }: { content: string }) {
  const anchorRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const publishTheme = useUi((s) => s.publishTheme)
  const setPublishTheme = useUi((s) => s.setPublishTheme)
  const toast = useUi((s) => s.toast)
  const locale = useLocale()

  /** 复制当前笔记的渲染内容；主题为 none 时按默认公众号样式复制。 */
  const handleCopy = async (target: 'wechat' | 'x') => {
    const styleId = publishTheme === 'none' ? 'wechat-default' : publishTheme
    const styled = applyInlineStyles(renderMarkdown(content).html, styleId)
    const ok = target === 'wechat'
      ? await copyToWechat(styled, styleId)
      : copyToX(styled)
    toast({
      title: ok
        ? target === 'wechat' ? t('publish.copied_wechat') : t('publish.copied_x')
        : t('publish.copy_failed'),
      tone: ok ? 'success' : 'danger',
    })
  }

  const items = useMemo<MenuItem[]>(() => [
    { id: 'theme-native', label: t('publish.native'), checked: publishTheme === 'none', onSelect: () => setPublishTheme('none') },
    ...WECHAT_STYLE_OPTIONS.map((option) => ({
      id: `theme-${option.id}`,
      label: option.name,
      checked: publishTheme === option.id,
      onSelect: () => setPublishTheme(option.id),
    })),
  // locale 变化时「原样预览」文案需刷新。
  ], [publishTheme, setPublishTheme, locale])

  return (<>
    <Tooltip label={t('publish.menu')}>
      <IconButton ref={anchorRef} label={t('publish.menu')} size="sm" active={publishTheme !== 'none'} onClick={() => setOpen(true)}>
        <Palette size={14} />
      </IconButton>
    </Tooltip>
    <Menu anchor={anchorRef} open={open} onClose={() => setOpen(false)} items={items} align="end" width={220} label={t('publish.menu')} />
    <Tooltip label={t('publish.copy_wechat')}>
      <IconButton label={t('publish.copy_wechat')} size="sm" onClick={() => { void handleCopy('wechat') }}>
        <MessageCircle size={14} />
      </IconButton>
    </Tooltip>
    <Tooltip label={t('publish.copy_x')}>
      <IconButton label={t('publish.copy_x')} size="sm" onClick={() => { void handleCopy('x') }}>
        <AtSign size={14} />
      </IconButton>
    </Tooltip>
  </>)
}
