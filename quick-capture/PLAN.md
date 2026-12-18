# Inkstone Quick Capture — 计划

一个与已部署云端 Inkstone 同步的「快速捕捉」工具：随时记录想法、粘贴内容、收录当前网页，直接写成云端笔记。**不改动云端后端**，两种形态共用一套核心逻辑。

## 形态

1. **Tauri 2 桌面托盘工具**：系统托盘常驻，全局热键从屏幕右下角弹出输入框。
2. **Chrome/Edge MV3 浏览器扩展**：工具栏图标弹出输入框，并支持一键收录当前页面内容。

日常高频操作一致：配置远端后端地址 → 新建笔记。

## 为什么走 MCP（而不是 REST）

- `/api/*` 只认会话 Cookie（`src/worker/middleware/auth.ts` 的 `isSessionToken`），桌面端/扩展要拿到它必须内嵌完整登录流程。
- `ink_...` API Key 是为「跑不了 OAuth 的客户端」设计的，但只在 `/mcp` 校验（全仓库唯一调用点 `src/worker/mcp/oauth.ts:101` 的 `resolveExternalToken`；`src/worker/mcp/api-keys.ts:7` 注释佐证）。
- 因此：用可撤销 API Key、又不在两端重做登录，MCP 是唯一官方支持的路径，且 `create_note`/`upload_attachment`/文件夹/标签工具都在同一链路。
- 服务端是 stateless handler，CORS `origin:*` 且允许 `Authorization`；协议版本用 `2025-11-25`（兼容 `2025-06-18`）。握手很轻，封装在 shared 内，两端无感。
- 替代方案（后端加 REST+Key 端点）需重新部署云端，破坏「连现成云端即用」的便利，不采用。

## 共用核心 `shared/`

- 配置模型：`serverUrl`、`apiKey`。
- MCP 客户端：`initialize` → `notifications/initialized` → `tools/call`，Bearer 鉴权，兼容 JSON 与 SSE 响应，解析 `result.content[0].text` 中的 JSON。stateless 场景下容忍无 `Mcp-Session-Id`。
- 业务逻辑：
  - `createNote({ title, content, folderId, tags, images })`：folder 用 `create_note` 的 `folder_id`；tags 以正文 `#tag` 写入（项目原生关联，`renderer.ts:256` TAG_RE，标签名不得含空格/`#`）；images 先 `upload_attachment` 得 id，正文插入 `![](/api/files/{id})`。
  - `listFolders` / `listTags` / `createTag`：填充文件夹下拉与标签联想。
  - `uploadImage(base64, filename, mime)`：走 `upload_attachment`，返回可用于正文的 Markdown 引用。
  - `operation_id`：每次写操作用新 UUID，仅重试时复用。

## 桌面端 `desktop/`（Tauri 2）

- 系统托盘图标；全局热键默认 `Ctrl+Alt+K`（设置页可改）。
- 无边框、置顶弹窗，定位主屏右下角；**可拖拽调整大小，尺寸与位置持久化记忆**（localStorage / Tauri store）。
- 输入区：标题（可选）→ 文件夹下拉（默认根目录/`null`）→ 正文（支持粘贴文本与图片）→ 标签输入（回车创建，可多标签）。
- 图片：粘贴/拖入走 shared 的 `upload_attachment`；**右下角上传队列**，默认缩略小尺寸收起、可展开，显示进度与完成/失败。
- 设置页：`serverUrl`、`apiKey`、热键。
- 单 exe 便携构建；Windows 依赖 WebView2（系统自带）。

## 浏览器扩展 `extension/`（MV3）

- 选项页配置 `serverUrl`、`apiKey`。
- 工具栏弹窗复用 shared：标题 / 文件夹 / 正文 / 标签 / 图片上传队列（同样右下角缩略收起）。
- 收录当前页：content script 提取选中文本（优先）或 `article`/`main` 正文，连同页面标题与 URL 交给后台创建笔记；页面内图片按同一上传链路处理（合理上限，避免过多）。
- 后台 service worker 持 `host_permissions` 调用 `/mcp`（CORS 已开，双重保险）；manifest v3。

## 数据落地格式

- 文件夹：`create_note(folder_id)`，默认 `null`（根目录）。
- 标签：正文内 `#标签`，多标签换行或空格分隔；非法字符（空格、`#`）过滤并提示。
- 图片：`upload_attachment(data:base64)` → `![name](/api/files/{id})`，完全走项目存储，无第三方地址/CORS。

## 分阶段实施

1. `shared/` 核心 + 配置模型 + MCP 客户端 + 业务封装。→ 逻辑自检（Node 脚本，不落测试文件）。
2. `desktop/` Tauri 2：脚手架 → 设置 → 托盘/热键 → 右下角可缩放弹窗 → 表单/标签/文件夹 → 图片上传队列 → 接入 shared → 构建通过。
3. `extension/` MV3：manifest → 选项页 → 弹窗 → content script 收录当前页 → 后台调用 → 图片队列 → 接入 shared → 打包。
4. 两份 README：生成 API Key 与开启 `notes:write`、安装/加载、配置项、热键、图片与队列、当前页收录用法。

## 验证边界

- 核心调用链：用 Node 脚本连本地 mock MCP 服务验证握手与 `create_note`/`upload_attachment` 参数形状（不依赖真实 Key）。
- GUI 交互（热键、弹窗定位、拖拽缩放、托盘）：无头环境无法点验，诚实标注「已编译通过、未做 GUI 点验」，由用户在桌面实测。
- 不创建测试文件；构建/运行命令与步骤告知用户执行并反馈。

## 构建与分发的调整（用户追加）

- **统一 Node 环境**：依赖并入项目根 `f:/project/inkstone/package.json`，只在项目根执行一次 `npm install`，所有构建命令从项目根运行（`npm run tauri:build` / `npm run build:extension` 等），通过 `npm --prefix quick-capture/<子包>` 转发。不进入子目录单独安装。
- **桌面端只出便携 exe**：`bundle.active=false`，不生成 msi/nsis 安装包；产物为 `desktop/src-tauri/target/release/inkstone-quick-capture.exe`。
- **dev 与便携版同源**：两者共用同一 `tauri.conf.json`（同 identifier → 同一 `%APPDATA%` 配置目录）与同一 `shared/` 逻辑，配置与云端数据源一致，不分叉。
- **构建报错规避**：`desktop/src-tauri/.cargo/config.toml` 关闭增量编译，规避 Rust 1.92 对 windows-sys 0.61.x `w!` 宏的间歇性 E0080（windows-rs issue #3063）；首次构建前建议 `rustup update stable` + `cargo clean`。
