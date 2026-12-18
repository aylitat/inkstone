import { useState } from 'react'

export interface UploadItem {
  id: string
  filename: string
  thumbnail: string
  status: 'uploading' | 'done' | 'error'
  markdown?: string
  error?: string
}

interface Props {
  items: UploadItem[]
  onRemove: (id: string) => void
  /** 初始是否展开；扩展端可传 true 使其默认不收起。 */
  defaultExpanded?: boolean
}

/** 右下角上传队列：默认缩略小尺寸收起，点击展开明细。 */
export function UploadQueue({ items, onRemove, defaultExpanded = false }: Props) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  if (!items.length) return null

  const done = items.filter((item) => item.status === 'done').length
  const uploading = items.filter((item) => item.status === 'uploading').length
  const failed = items.filter((item) => item.status === 'error').length

  return (
    <div className={`upload-queue ${expanded ? 'expanded' : ''}`}>
      <button type="button" className="upload-summary" onClick={() => setExpanded(!expanded)}>
        <span className="upload-thumbs">
          {items.slice(0, 3).map((item) => (
            <img key={item.id} src={item.thumbnail} alt={item.filename} />
          ))}
        </span>
        <span className="upload-count">
          {uploading > 0 ? `上传中 ${uploading}` : failed > 0 ? `失败 ${failed}` : `已完成 ${done}`}
        </span>
        <span>{expanded ? '▾' : '▴'}</span>
      </button>
      {expanded && (
        <div className="upload-list">
          {items.map((item) => (
            <div className="upload-row" key={item.id}>
              <img src={item.thumbnail} alt={item.filename} />
              <span className="upload-name" title={item.filename}>{item.filename}</span>
              <span className={`upload-status ${item.status}`}>
                {item.status === 'uploading' ? '上传中' : item.status === 'done' ? '已上传' : (item.error ?? '失败')}
              </span>
              <button type="button" onClick={() => onRemove(item.id)} aria-label="移除">×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
