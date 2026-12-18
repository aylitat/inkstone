/** 两端共用的配置与数据类型定义。 */

/** 用户填写的连接配置：远端地址 + API Key。 */
export interface QcConfig {
  /** 已部署 Inkstone 的根地址，如 https://notes.example.com */
  serverUrl: string
  /** 在网页版 MCP 设置里生成的 ink_ 开头 API Key。 */
  apiKey: string
}

/** 配置持久化接口，由桌面端 / 扩展各自实现。 */
export interface ConfigStore {
  get(): Promise<QcConfig | null>
  set(config: QcConfig): Promise<void>
}

/** 文件夹下拉项；id 为 null 表示根目录。 */
export interface FolderOption {
  id: string | null
  name: string
}

/** 标签联想项。 */
export interface TagOption {
  id: string
  name: string
}

/** 新建笔记输入。 */
export interface CreateNoteInput {
  title?: string
  content: string
  /** null / undefined 表示根目录。 */
  folderId?: string | null
  /** 以正文 #标签 方式关联，自动过滤非法字符。 */
  tags?: string[]
  /** 收录来源 URL，写入 YAML front matter 的 source 字段。 */
  sourceUrl?: string
}

/** 新建笔记结果。 */
export interface CreateNoteResult {
  id: string
  title: string
  url: string
  rev: number
}

/** 图片上传结果；markdown 可直接插入正文。 */
export interface UploadImageResult {
  id: string
  filename: string
  markdown: string
  width?: number
  height?: number
}
