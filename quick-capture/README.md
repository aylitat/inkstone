# Inkstone Quick Capture

把想法、剪贴内容和当前网页快速收录到你的云端 Inkstone。包含两种形态，共用同一套核心逻辑：

- `desktop/`：Tauri 2 桌面托盘工具，全局热键从屏幕右下角弹出输入框。
- `extension/`：Chrome/Edge MV3 扩展，工具栏弹窗 + 收录当前页。
- `shared/`：配置模型、MCP 客户端、笔记/文件夹/标签/图片上传逻辑。
- `ui/`：两端共用的文件夹选择、标签输入、上传队列组件。

## 为什么用 MCP 客户端

云端 Inkstone 的 `/api/*` 只认网页会话；`ink_...` API Key 只在 `/mcp` 端点校验（源码 `src/worker/mcp/oauth.ts` 的 `resolveExternalToken`）。要用可撤销的 API Key 又不在两端重做完整登录，MCP 是唯一官方路径，且 `create_note`、`upload_attachment`、文件夹/标签工具都在同一链路。不改动云端后端，因此始终与已部署版本同步。

## 准备 API Key

1. 打开网页版 Inkstone → 设置 → MCP。
2. 生成一个 `ink_` 开头的 API Key（只显示一次，妥善保存）。
3. 开启 `notes:write` 写入权限（图片上传/新建笔记需要）。
4. API Key 可随时在同一页面撤销。

## 统一 Node 环境（重要）

**所有依赖只装一次，所有命令都在项目根 `f:/project/inkstone` 执行。** Quick Capture 的 Tauri/Vite/Chrome 类型等依赖已并入项目根的 `package.json`，复用同一个 `node_modules`。不要进入 `desktop/`、`extension/` 或 `quick-capture/` 单独 `npm install`（旧的 `desktop/node_modules` 与 `desktop/package-lock.json` 请手动删除）。

```bash
cd f:/project/inkstone
npm install                 # 一次装齐 Inkstone 本体 + Quick Capture 全部依赖

npm run dev                 # ⚠️ 这是 Inkstone 本体开发服务器，不是托盘程序
npm run dev:qc              # 启动托盘程序开发版（Vite + tauri dev）
npm run tauri:dev           # 同上
npm run tauri:build         # 构建便携 exe（不做安装包）
npm run build:desktop       # 只构建桌面前端
npm run build:extension     # 构建扩展
npm run build:qc            # 两端前端一起构建
npm run typecheck:qc        # 两端类型检查
```

## 桌面端

- 构建产物：**仅便携 exe**，路径 `desktop/src-tauri/target/release/inkstone-quick-capture.exe`，可单独复制运行，不生成 msi/nsis 安装包（`bundle.active=false`）。
- 执行 `npm run tauri:build` 时会先自动退出正在运行的 Quick Capture 进程，避免占用 exe 导致编译失败。
- 托盘图标左键：显示/聚焦弹窗；托盘菜单：显示速记 / 设置 / 退出。
- 默认热键 `Ctrl+Alt+K`，在「设置」里可改（格式如 `Ctrl+Shift+Space`）。
- 首次启动弹窗位于主屏右下角；可拖拽调整大小，尺寸与位置会被记忆。
- 设置页填写远端地址与 API Key，点「测试连接」验证；可勾选「开机自启」（登录 Windows 后自动在托盘启动）。

### dev 版与便携版同源

开发版（`tauri dev`）和便携版（`tauri build` 出的 exe）使用**同一份 `tauri.conf.json`（同一 identifier）**，因此配置存储路径一致（`%APPDATA%\com.inkstone.quickcapture\` 下的 `quick-capture.json`），且共用 `shared/` 里的同一套 MCP 逻辑与同一个云端数据源。配置一次，两边通用；不存在 dev/prod 分叉。

### 编译报错排查（windows-sys E0080）

若首次构建报 `windows-sys ... scalar size mismatch`（Rust 1.92 对 `w!` 宏 const-eval 的间歇性 bug，见 windows-rs issue #3063）：

```bash
# 1) 先把 Rust 更新到最新稳定版（官方 1.92 已修复该预发布版问题）
rustup update stable

# 2) 清理损坏的增量编译缓存
cd f:/project/inkstone/quick-capture/desktop/src-tauri
cargo clean

# 3) 回到项目根重新构建
cd f:/project/inkstone
npm run tauri:build
```

仓库已自带 `desktop/src-tauri/.cargo/config.toml` 关闭增量编译，降低该问题复发概率。

### 连接报 403 / Invalid Origin（已修复）

Inkstone MCP 服务端对"带 Origin 且不在白名单"的请求返回 403。桌面 webview 和扩展的请求会自动带 Origin，因此两端都做了处理：

- **桌面端**：MCP 请求改走 Rust 侧 reqwest（`mcp_http_request` command），原生 HTTP 不带 Origin，绕过该校验。
- **扩展端**：用 `declarativeNetRequest` 动态规则移除发往你配置的 serverUrl 的 Origin 头（`declarativeNetRequestWithHostAccess` 权限）。

若仍报鉴权失败，新错误文案会显示具体状态码和响应体（如 `MCP 鉴权失败 (403)：...`），据此可判断是 Origin 还是 Key 问题。

## 浏览器扩展

构建（在项目根装好依赖后）：

```bash
cd f:/project/inkstone
npm run build:extension
```

加载：

1. 打开 `chrome://extensions`，开启「开发者模式」。
2. 点「加载已解压的扩展程序」，选择 `quick-capture/extension/dist`。
3. 点工具栏图标 → 打开独立的捕捉窗口；右键图标 → 选项，填写远端地址与 API Key。
4. 捕捉窗口是独立 popup 窗口，**不会因点击外部自动隐藏**（Chrome 默认 `action popup` 会，故改用独立窗口）；重复点图标会聚焦已打开的窗口。

用法：

- 弹窗里输入标题（可选）、正文，选择文件夹（默认根目录），回车创建多个标签。
- 粘贴图片会自动上传，右下角上传队列默认缩略收起，点击可展开明细。
- 「收录当前页」：通过 `chrome.scripting.executeScript` 直接注入提取函数到目标标签页（不依赖 content script 是否已注入），优先取选中文本，无选中则抓 `article`/`main` 正文，附页面标题与 URL；页面图片一并走云端上传。浏览器内部页（如 `chrome://`）不支持读取。
- 「置顶」开关（默认开启）：Chrome 扩展 API 无原生 alwaysOnTop，采用软置顶——焦点被切到其他窗口时自动把捕捉窗口拉回。若此行为干扰你使用其他窗口（如打开设置页），可取消勾选。

## 数据格式

- 文件夹：`create_note(folder_id)`，默认根目录。
- 标签：写入 YAML front matter 的 `tags: [标签1, 标签2]`（不加引号，见 `docs/文章标准格式.MD`），服务端 `extractTags` 解析。
- 收录来源：扩展「收录当前页」时写入 front matter 的 `source: "https://..."` 字段，不污染正文。
- 图片：`upload_attachment` 上传后写成 `![](/api/files/{id})`，完全走项目存储，不依赖第三方地址，无 CORS 问题。
