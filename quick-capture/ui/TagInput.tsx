import { useState } from 'react'
import { sanitizeTag } from '@qc/shared'

interface Props {
  tags: string[]
  suggestions: string[]
  onChange: (tags: string[]) => void
}

/** 标签输入：回车创建，可多标签，支持已有标签联想。 */
export function TagInput({ tags, suggestions, onChange }: Props) {
  const [value, setValue] = useState('')
  const [focused, setFocused] = useState(false)

  const add = (raw: string) => {
    const tag = sanitizeTag(raw)
    if (tag && !tags.includes(tag)) onChange([...tags, tag])
    setValue('')
  }

  const matches = value.trim()
    ? suggestions.filter((tag) => tag.toLowerCase().includes(value.trim().toLowerCase()) && !tags.includes(tag)).slice(0, 6)
    : []

  return (
    <div className="tag-input">
      <div className="tag-chips">
        {tags.map((tag) => (
          <span className="tag-chip" key={tag}>
            #{tag}
            <button type="button" onClick={() => onChange(tags.filter((item) => item !== tag))} aria-label={`移除 ${tag}`}>×</button>
          </span>
        ))}
        <input
          value={value}
          placeholder={tags.length ? '继续添加…' : '标签（回车创建）'}
          onChange={(event) => setValue(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); setTimeout(() => add(value), 120) }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              add(value)
            } else if (event.key === 'Backspace' && !value && tags.length) {
              onChange(tags.slice(0, -1))
            }
          }}
        />
      </div>
      {focused && matches.length > 0 && (
        <div className="tag-suggestions">
          {matches.map((tag) => (
            <button type="button" key={tag} onMouseDown={(event) => { event.preventDefault(); add(tag) }}>
              #{tag}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
