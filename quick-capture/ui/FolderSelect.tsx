import { useState } from 'react'
import type { FolderOption } from '@qc/shared'

interface Props {
  folders: FolderOption[]
  value: string | null
  onChange: (value: string | null) => void
}

/** 文件夹下拉，默认根目录。 */
export function FolderSelect({ folders, value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const current = folders.find((folder) => folder.id === value) ?? folders[0]
  return (
    <div className="folder-select">
      <button type="button" className="folder-trigger" onClick={() => setOpen(!open)}>
        <span>文件夹：{current?.name ?? '根目录'}</span>
        <span>▾</span>
      </button>
      {open && (
        <div className="folder-menu">
          {folders.map((folder) => (
            <button
              type="button"
              key={folder.id ?? '__root__'}
              className={folder.id === value ? 'active' : ''}
              onClick={() => { onChange(folder.id); setOpen(false) }}
            >
              {folder.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
