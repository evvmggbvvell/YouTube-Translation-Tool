# YTT

YTT（YouTube Translation Tool）是 YouTube 的 Manifest V3 扩展，支持 Chrome 140 及以上版本。扩展用原生 HTML、CSS 和 JavaScript 编写，可以直接加载源码目录。

## 安装

1. 打开 Chrome 的 `chrome://extensions`，开启「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的项目根目录。
3. 点击工具栏的 YTT 图标、Chrome 扩展管理页的「扩展选项」或播放器字幕面板中的「打开扩展设置」，均可进入新版独立设置页。工具栏和播放器入口会聚焦已打开的设置页。旧设置地址会在当前标签页转到新版。按翻译场景选择 DeepSeek、Gemini 或 Chrome 本地翻译。
4. 在新版「翻译服务 → 翻译服务商」展开 DeepSeek 或 Google Gemini 以管理 API Key 和连接测试。「Chrome 本地翻译」默认展开。添加原文和目标语言后，查看各组合用到的语言包。例如日语译简体中文需 `en-ja` 和 `en-zh`。点击「全部准备」，若 Chrome 要求再次点击，请选择「继续准备」。返回原页面后重新点击翻译。

   也可复制编号或带空格的原生名称，在 Chrome 原生管理页的 Language Packages 列表逐行核对。组合可用不代表能读取每个包的安装状态。版本或依赖未核实时，编号仅供参考。
5. 在新版「数据与管理」页底部选择「恢复默认设置」，可一次恢复普通偏好，保留 API Key、翻译缓存、缓存管理设置和已导入的数据。
5. 刷新已打开的 YouTube 页面。字幕通过播放器控制条的翻译按钮配置，页面内容通过悬浮翻译按钮操作。直播聊天接收翻译由聊天室顶部控件控制。
6. 在新版「翻译服务」可直接选择发送前及直播与回放接收模型。在「数据与管理」可配置缓存分类与清理策略，并从页底进入开发者工具查看会话诊断日志。
7. 首次安装时，YTT 按 Chrome 界面语言分别匹配界面语言及全局翻译目标语言，各自以 English 回退。界面支持简体中文、繁體中文、English、日本語、한국어、Deutsch、Français、Español、Português (Brasil)、Русский、العربية 和 हिन्दी。之后可在「通用 → 界面语言」随时切换。恢复默认设置保留界面语言，按 Chrome 语言恢复全局翻译目标语言。
8. 新版设置默认采用 800px 最大宽度的紧凑布局。「通用 → 宽屏布局」可使用窗口剩余空间，选择随设置保存。
9. 新版设置在删除 API Key、自定义字体、清理缓存或外部字幕及恢复默认前会显示确认弹窗。确认说明列出各操作影响的数据。

从旧版升级时，在原安装路径重新加载已有扩展，再刷新 YouTube 页面。原路径有助于保留未打包扩展的身份及其浏览器本地数据。 Chrome 扩展管理页与工具栏的元信息由浏览器语言决定。阿拉伯语界面在独立设置页和播放器字幕面板中从右向左显示，YouTube 原生页面沿用自身方向。

## 主要功能

- **字幕与播放器**。字幕翻译跟随原生 CC 和轨道选择，使用 YouTube 的人工字幕或自动生成字幕原轨。选择 YouTube 字幕来源时，或 YTT 正在翻译 YouTube 字幕时，播放器会退出 YouTube 自动翻译并恢复对应原轨。支持单语及双语显示、迷你播放器和节省 Token 模式。源语言与目标语言匹配时，按当前样式显示一份原文，无需翻译引擎或 API Key。可导入 SRT 或 WebVTT、校准外部字幕时间轴、导出原文或部分／完整译文 SRT。也可翻译文字稿、时间轴和章节。字幕位置可在播放器中调整。新版设置的「字幕外观」可实时预览样式，并可在字体选择器下展开字体管理，从 [YTT 字体资源 Release](https://github.com/evvmggbvvell/YouTube-Translation-Tool/releases/tag/font-assets-v1) 按需下载资源韩圆体或霞鹜文楷，也可导入本地字体。
- 在新版设置「数据与管理 → 外部字幕」查看已导入文件、打开关联视频或删除指定文件。
- **标题及页面内容**。支持普通视频、Shorts、播放列表及 Mix 标题，以及适用页面的视频简介、频道名称、频道说明、社区帖子、评论和回复。根据页面类型提供缓存复用及原文／译文切换。设置页可分别隐藏首页和侧栏的 Shorts 入口。
- **评论和直播聊天**。评论及直播草稿支持先翻译、查看、复制或填回输入框，发送由用户点击 YouTube 原生控件。实时及回放聊天可翻译接收的消息，并按聊天室和活跃窗口管理扫描。
- **翻译引擎与数据**。全局、发送前及直播接收可按场景选择引擎。云端翻译会把相关文本发送给所选服务商。Chrome 本地翻译使用浏览器提供的模型和语言包。发送前使用 Chrome 本地翻译时，新版设置页会停用自定义指令输入框，切回支持指令的模型后可以继续编辑原有内容。译文缓存及已导入的字幕和字体各自保存在浏览器本地，可从设置页管理。普通译文与外部字幕译文共用一个容量上限，原始文件和字体独立存储。新版设置可查看总量与分项，并清空全部译文或指定分类。关闭缓存总开关后仍可统计、手动清理及管理外部字幕文件。

## API Key 与诊断

DeepSeek 与 Gemini 的 Key 分别保存在 `chrome.storage.local`。Service Worker 将该存储的访问级别设为 `TRUSTED_CONTEXTS`，通过受限消息向内容脚本提供普通设置和凭据状态。设置页显示配置状态，可替换或删除 Key。后台仅向对应服务商的官方 API 发起带认证的 HTTPS 请求，并拒绝认证请求重定向。

诊断日志在当前浏览器会话中暂存，记录受限字段并遮盖常见凭据和 URL 参数。分享时使用源码或通过扫描的 ZIP，浏览器配置及备份可能含有已保存的凭据。旧版 Key 的迁移、场景授权和缓存合同见[接口约定](docs/CONTRACTS.md)。

## 项目结构

| 路径 | 用途 |
| --- | --- |
| `manifest.json` | MV3 入口、权限、注入顺序和公开资源 |
| `src/background/` | Service Worker、翻译提供商、授权、请求与缓存 |
| `src/content/`、`src/injected/` | 页面交互、播放器与字幕会话、YouTube 页面桥接 |
| `src/panel/`、`src/settings/`、`src/shared/` | 播放器面板、独立设置页、共享协议和资源 |
| `icons/` | 扩展和页面所用图标及授权 |
| `tests/`、`scripts/` | 回归测试、架构和文档检查、发布工具 |
| `docs/`、`AGENTS.md` | 架构地图、接口合同、当前状态和开发规则 |

开发前可以从[项目地图](docs/PROJECT_MAP.md)定位模块。修改源码后，在 Chrome 扩展管理页重载 YTT，再刷新 YouTube 页面。扩展运行无需安装 npm 依赖。开发验证使用 Node.js；格式检查使用 npm 执行固定版本的 Prettier。

## 测试

```sh
bash scripts/verify-fast.sh
bash scripts/verify-fast.sh --format
node scripts/check-docs.test.js
```

快速门禁运行文档、架构和独立 Node 测试。有独立 Git 元数据时，同时检查暂存区和工作区差异。还可以直接在浏览器打开 `tests/parser-tests.html` 验证字幕解析。

Chrome 模拟套件用临时浏览器配置和静音播放器覆盖扩展加载、字幕、页面、聊天、缓存和重启。将 `YTT_CHROME_BIN` 指向本机 Chrome 可执行文件。下例为 macOS 路径。

```sh
YTT_CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  node tests/title-detection-browser-tests.mjs
```

主要专项、字体夹具及历史升级测试见[项目地图](docs/PROJECT_MAP.md#chrome-模拟页面)。历史原地升级专项需要包含旧版本的独立 Git 历史。日常发布前还需用真实 YouTube 核对原生 CC 和换轨、播放器各模式、页面导航、登录后评论与直播，以及所选翻译引擎和字体的实际表现。

## 诊断

### 开发者执行环境定位

**最快找到播放器面板。** 在 YouTube 播放页打开字幕翻译面板，打开 DevTools 的 Console 执行上下文菜单，查找 `ytt-player-panel` 或 `panel.html`。Chrome 158 的静音合成页面实测可选中 `ytt-player-panel (panel.html)`。选中后运行 `YTT.debug.context()`，应得到 `name: "YTT.PlayerPanel"`、`path: "/src/panel/panel.html"` 和 `isExtensionIframe: true`。

如果菜单未显示清楚的面板标签，在 Elements 用 `Cmd+F` / `Ctrl+F` 搜索 `#ytt-settings-panel-frame`，核对唯一的 iframe、`name="ytt-player-panel"` 和 `src`。要直接进入该实例的执行环境，在 Sources 按 `Cmd+P` / `Ctrl+P` 打开扩展的 `src/panel/panel.js`，在 `openStylePage` 点击回调中的 `setActiveView("style", …)` 设断点，再点字幕面板的外观入口。暂停后选中 `panel.js` 调用帧，按 Esc 打开 Console 并运行诊断命令。

| 要找的环境 | 定位方法 |
| --- | --- |
| `YTT.Content` | YouTube 主页面 Console 中，选择 `top` 下的 `YTT` 隔离上下文。快照显示 `world: "ISOLATED"` 和 `isTopLevel: true`。 |
| `YTT.LiveChat` / `YTT.ChatReplay` | 在原生 `live_chat` / `live_chat_replay` 文档项下选 `YTT`。独立聊天窗口则在自身的 `top` 下选 `YTT`。 |
| `YTT.Settings` | 在独立设置标签页打开 DevTools，选择默认的 `top`。路径为 `/src/settings/settings.html`。 |
| `YTT.Worker` | 打开 `chrome://extensions`，开启开发者模式，点击 YTT 的 Service Worker 检查链接。 |
| `YTT.MainBridge` | 在 YouTube 主页面选择默认的 `top`，于 Sources 查找 `src/injected/page-bridge.js`。该世界沿用现有页面桥边界。 |
| `YTT.Unsupported` | 诊断表明当前注入文档或 SPA 路由的 `supported` 为 `false`。 |

命令返回当前路由的冻结快照，包含环境、文档类型、脱敏路径、frame 关系、适用时的视口尺寸、版本和职责。Chrome 原生隔离世界标签按扩展命名，所以不同 frame 的隔离上下文仍可同名为 `YTT`。面板的 frame 名与标题提供额外定位线索，网站自有 frame 继续使用原有标识。

### 普通 Watch 简介专项诊断

1. 重新加载本扩展。打开一条当前模型和目标语言尚未翻译的普通 YouTube 长简介视频，保持简介折叠。在开发者工具的 Console 执行上下文菜单选中 YTT 扩展上下文。
2. 执行 `YTT.WatchDescriptionDiagnostics.start()`。返回 `ok: true` 表示已启动，`expanded: false` 表示识别为折叠。
3. 点击原有 YTT 悬浮翻译按钮，等简介反馈出现后展开。将鼠标移入正文、停留至少半秒后移开，再收起并重展开。
4. 在同一个 Console 上下文执行 `await YTT.WatchDescriptionDiagnostics.download()`，取得浏览器下载的 `ytt-watch-description-diagnostics-*.json`。若展开后仍在翻译，可先等它完成或报错。报告也会列出导出时仍在途的任务。

报告关联播放器来源摘要、YTT 读取与提交、模型批次、缓存、提示归属和渲染变化。核对 `firstFullRequest` 的来源和展开标志、`firstExpandedAt`、`requests.full.translations` 以及 `domWrites` 的补写与恢复计数。可在刷新后再次采集，检查折叠时的全文缓存恢复和模型请求数。正文、译文和凭据不写入报告。会话限当前视频和文档，导出即停止采集。

## 安全扫描与发布

使用 Python 3.8+。扩展没有编译步骤。发布脚本扫描源码目录和 Git 对象库，检查凭据字面量、认证信息、私密配置和受支持的嵌套压缩文件。它先复核本地 Git 完整性，再生成并二次扫描 ZIP。请把输出写在仓库外。

```sh
python3 scripts/release.py --files
mkdir -p /tmp/through-release
python3 scripts/release.py --output /tmp/through-release/through-v1.1.2.zip --candidate
python3 scripts/release.py --archive /tmp/through-release/through-v1.1.2.zip
(cd /tmp/through-release && shasum -a 256 -c SHA256SUMS.txt)
```

`--candidate` 用于本地验证。ZIP 根目录包含 `manifest.json`、`LICENSE`、`src/`、`icons/` 和 `_locales/`。ZIP、`SHA256SUMS.txt` 和 `RELEASE_NOTES.md` 写入同一空输出目录。相同输入在同一 Python/zlib 工具链下可复现。

正式发布先更新 manifest 版本与各语种 `settings.about.changelogItem*`，确保 About 页对应记录完整，再执行 `bash scripts/verify-fast.sh` 和相关 Chrome 验收。经授权提交后，为该提交创建 `v<manifest 版本>` Tag。检出该 Tag，在新的输出目录用 `--tag v<版本>` 替代 `--candidate`，并将输出名改为 `through-v<版本>.zip`。脚本要求完整 Git 仓库，验证 Tag、HEAD 和将进入 ZIP 的文件。打开 [GitHub Releases](https://github.com/evvmggbvvell/YouTube-Translation-Tool/releases)，为该 Tag 创建正式 Release，使用生成的 `RELEASE_NOTES.md` 作为说明，上传 ZIP 和 `SHA256SUMS.txt`，发布时标记为该仓库的 Latest。字体专用 Release 保持独立，不设为通过更新器分发的最新扩展版本。发布后从较旧的安装验证检查、下载、重新加载和数据保留。

测试商店渠道时使用 `--channel store --candidate`，输出名为 `through-store-v<版本>.zip`。构建会禁用 GitHub 更新交互并移除仅此功能使用的权限。未来通过 Chrome Web Store 上传商店包后由 Chrome 原生机制分发，仓库字体下载权限独立保留。

第三方资源的来源和授权见[图标](icons/SOURCES.md)、[预览照片](src/panel/assets/README.md)及[字体](src/shared/font-licenses/SOURCES.md)。基础发布包含设置页字标使用的 Manrope SemiBold 及其 [SIL OFL 1.1 授权](src/settings/assets/Manrope-OFL.txt)，字幕字体授权文本也随包提供。浏览器语言包、按需下载的字体及用户自有字体由本机单独管理。

## 许可证

YTT 公开源代码，并免费供个人非商业使用。未经授权，禁止商业使用、二次分发、重新打包及重新发布。

完整授权条款请参阅 [LICENSE](./LICENSE) 文件。
