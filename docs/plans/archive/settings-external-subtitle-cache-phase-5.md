# 计划：新版设置第五阶段 · 外部字幕资料库与翻译缓存统一

- **状态**　5A–5D 已完成，计划已归档。
- **创建日期**　2026-12-08。
- **开工基线**　YTT 的 `main` 位于 `93b991a`，第四阶段 4C 已本地提交且 4D 计划已归档，提交后工作区干净。第四阶段按用户确认的人工验收收尾，保留自动化未通过记录。
- **范围**　依次交付资料库、统一缓存容量、管理页面与整体收尾。保留播放器、时间轴、译文身份、设置偏好、用户资产和旧版入口的现有合同。

## 1. 当前数据与模块职责

| 路径 | 当前事实与计划职责 |
| --- | --- |
| `src/content/external-subtitle-parser.js`、`src/panel/panel.js`、`src/content/content.js`、`src/content/subtitle-session.js` | 播放器继续负责导入、解析、来源、校准和导出。文件哈希来自规范化字幕文本，有历史 FNV 回退。内容页已经处理 `EXTERNAL_SUBTITLE_CHANGED` 与现有字幕清除回退，Session 快照提供当前外部文件哈希。 |
| `src/background/external-subtitle-store.js` | 管理文件、绑定及外部译文业务校验。`external_files` 用 `fileHash` 作主键，保存导入后用于重解析的原始字幕文本、格式、字节和创建时间，无文件级名称。`external_bindings` 以 `videoId` 为主键，按 `fileHash` 建索引，保存导入名、格式、偏移、来源、显隐、更新时间和兼容语言字段。一视频最多一个绑定，一文件可供多个视频共用，同文件可有不同名称。播放器现有移除按视频解绑，仅在无引用时移除共享文件。 |
| `src/background/translation-cache.js` | 单个 `yst-translation-cache` v2，包含普通 `entries/metadata`、外部译文 `external_entries/external_metadata` 及两张用户资产表。已有共同 IDB 队列，两类译文现在各用完整容量、自己的字节计数和逻辑时钟。普通统计调用会裁剪普通缓存，外部统计只读并吞掉失败。底层扩展为跨两类译文的容量和排序所有者。 |
| `src/background/subtitle-cache.js`、`subtitle-translation.js` | 保留 descriptor 校验、读写合并、普通离线时间轴、历史 local 字幕续迁、在途请求和共享任务隔离。普通缓存覆盖视频和播放列表标题、章节、频道名称、简介、评论及回复、社区帖子等。外部译文以视频、文件、语种、模型和版本隔离，校准偏移不参与译文键。接收直播译文继续在会话中保留。 |
| `src/background/service-worker.js`、`src/shared/messages.js` | Worker 只接可信设置页请求、校验字段、接收存储结果及通知标签页。保留当前内容脚本及面板授权。 |
| `src/settings/settings.html`、`settings.css`、`settings.js`、`src/shared/ui-language.js` | 新版宿主负责列表、反馈、既有可见页轮询和 2D 确认。资料库视图可抽成同页经典脚本，只持有该页列表快照、加载和目标确认状态。旧版设置仍可用原清理和统计消息。 |

原始字幕内容、文件元数据、绑定与校准、字体、凭据及偏好均为用户资产。普通字幕缓存记录内可含系统保存的离线原生时间轴，随其普通缓存记录管理。恢复默认设置继续保护缓存、缓存设置与资产。

## 2. 5A · 外部字幕资料库

- 在「数据与管理 → 外部字幕」设置行内按需展开。每个 `fileHash` 一组，显示保存过的文件名与每条真实对应的视频 ID。不同绑定的文件名分别显示，格式、原始占用和导入时间仅在可靠时显示。孤立文件可用真实缺省名称并标明无关联。使用现有紧凑/宽屏样式、换行和四语文案。收起或离开数据页使过期列表响应失效，重开可刷新。列表有加载、为空、失败及重试状态。
- 新消息建议为 `EXTERNAL_SUBTITLE_LIST_FILES {type}` 与 `EXTERNAL_SUBTITLE_DELETE_FILE {type, fileHash, selection}`，仅当前新版顶层设置页使用。校验字段、长度与快照形状，保留历史哈希兼容。列表只返回必要元数据与用于确认的快照标识，原始文本继续留在存储。视频链接由验证通过的 11 位 YouTube 视频 ID 构造固定 HTTPS watch 地址，使用普通链接打开，无额外权限或网络预取。
- 危险确认显示文件名、全部受影响的视频、绑定校准和相应译文的永久删除范围。事务内重新核对文件及绑定快照，确认期间绑定新增、移除、改挂或文件重导导致目标变化时拒绝旧确认并刷新。使用现有文件时间与绑定元数据，配合 Worker 内目标代次区分同文件删除后重导的会话。取消或 Escape 无写入，超时显示结果未确认，禁止自动重发删除。
- 按 `fileHash` 删除共享文件、该文件实际存在的所有绑定及外部译文，使用现有两个 `fileHash` 索引及同一 IDB 事务更新外部使用量。播放器的按视频解绑仍沿用独立原有接口。为复用同一文件的在途任务增加目标范围代次保护，捕获点覆盖字幕请求和 `CACHE_MERGE`，同时核对绑定、单键代次及清理代次，阻止删除后同名重挂导致回填或加入旧任务。事务提交后按受影响视频发已有 remove 事件，可带期望文件哈希和当前身份核对，重用 Session 的 `clearExternalSubtitle` 和原生来源回退。旧通知到达时保护已经切换的新文件和新页面。

## 3. 5B · 统一容量与淘汰

- 容量继续为 25、50、100、200 MB，默认 50，沿用原标签和每 MB 1,048,576 字节换算。两类占用均按现有 UTF-8 序列化记录估算加 64 字节，统一复用计算。每类原元数据保存精确的估算字节分项，唯一容量判断在事务里求和。目标语言、模型、文件及原文身份沿用原键。用户资产表只在校验绑定等原有业务需要时读，绝不由容量管理删除或计费。
- 两类写入由 `TranslationCache` 的现有队列串行。将写入、容量核对、跨类淘汰以及两份用量更新纳入同一 readwrite 事务，按需将绑定表加入外部写入事务。读取命中、尺寸维护及分类清理共用队列，容量设置在入队阶段读取最新存储值，明确读取失败则跳过持久化或维护并反馈，避免默认 50 MB 触发误删。Worker 沿用容量设置的 storage 变更入口，调用独立维护操作，处理变更途中按旧设置排入的事务。缺少或不可信的持久用量元数据时，按受影响仓库实际记录进行一次恢复核对；事务异常不提交部分写入，下一次维护读取已提交元数据再尝试。重启不依赖进程内用量或访问时间。
- 现有两个逻辑时钟的数值不可当作跨类历史先后。提议增加两类 `created` 的索引，进行一次添加索引的非破坏性 v3 升级，不搬运记录或改变主键，继续复用 `lastUsed` 索引。共享持久单调时钟从两类现有时钟的高水位起步，保存在普通 `metadata` 内的独立版本化记录（例如 `shared-capacity-order-v1`），同时记录旧序号的分界。启用后的访问和写入由该时钟确定跨类顺序，FIFO 只在首次写入分配顺序，续写保留入队时间。LRU 的访问顺序随事务持久化，替代各自进程内的延迟保存。旧条目在各类内部保持原相对顺序。跨类旧 LRU 条目可用已有 `touchedAt` 比较两个候选，旧 FIFO 缺少可重建的跨类绝对插入时间，两个仓库旧候选按旧序号及固定稳定规则合并。缺少 `created` 的历史条目以原 `lastUsed` 回退，仅在需要 FIFO 淘汰且索引覆盖不足时核对并补足缺失排序字段。正常写入或读取无需扫描全库，超限时从两个对应索引取候选，达到上限即停止。
- 新条目大于总上限时跳过其持久化，保留原有条目和本轮译文展示。可缓存时按所选策略淘汰到总量满足上限，两类均无预留额度。事务、取消或实际浏览器配额失败时保留翻译结果，事务回滚后可重试明确失败的操作。任何空间回收只包括译文缓存。自动淘汰可在后续有效请求再次生成，明确删除和清空继续用代次阻止旧请求回填。清空全部时，两类 IDB 的删除和统计归零可原子完成。
- **历史超限收敛提案**　升级和启动不做业务全库扫描或删除。首次正常可持久化写入，或用户主动改动容量设置时，按当前策略收敛到上限。统计轮询和设置复位本身只读或沿用原白名单。关闭缓存时不启动写入或旧缓存自动维护，关闭期间显式调容量仍按用户选定上限维护；用户仍可查询或主动清理。初次维护前允许展示历史超限，维护仅删除达到上限所需的译文。真实配额不足或事务失败时反馈失败，保留可重试状态。
- **旧版 local 兼容提案**　极早期普通字幕可能仍在 `chrome.storage.local` 的 `ystTranslation:` 索引和条目中。保持现有按需导入和验证机制，成功写入后才移除对应源。导入候选经统一容量准入；超大或写失败条目继续留作兼容续迁。两张 IDB 译文仓库有严格共同上限。仍在续迁的历史 local 记录独立标出，存在待续迁或核对失败时，页面明确提示全口径用量未确认。这个兼容边界需要设计确认，若要求旧 local 记录从首个维护点起也计入严格总容量，则须另定按需对账、跨存储删除及中断恢复方案。旧 local 兼容副本与 IDB 无跨机制事务，过渡期磁盘实际占用可能高于 IDB 管理用量。清空普通或全部缓存也清理旧 local 索引和条目。此项和 v3 索引及历史收敛策略一并请用户确认。

## 4. 5C · 统计、清理与页面

- 单个总容量进度条及普通、外部字幕译文两个明细。两类用量从两份 IDB 元数据在同一只读事务获取，相加后换算，百分比从字节计算并对进度条封顶。显示精度明确处理分项舍入和总量，避免账面加总矛盾。总容量设置或一个分项不可用时，明确显示无法确认总量，仅保留可靠分项。统计总请求失败时可从独立只读分项获取已知值。原始外部字幕数量/绑定数以存储实际记录提供，能低成本可靠计算时再展示占用，避免每 5 秒加载字幕正文或遍历文件。
- 新版主按钮「清空全部翻译缓存」，同时保留普通和外部译文的独立清理入口。外部字幕分组保留资料库和「删除全部外部字幕」。危险操作依旧统一确认。旧版 `TRANSLATION_CACHE_STATUS`、`TRANSLATION_CACHE_CLEAR` 保持普通缓存含义和现有响应兼容，新版预留 `TRANSLATION_CACHE_USAGE`、`TRANSLATION_CACHE_CLEAR_ALL`，沿用可信设置页授权。两类 IDB 可原子清空，旧 local 清理结果独立报告。只对实际成功的类别发送对应通知，统计刷新失败和删除结果分开反馈。清理请求超时按结果待确认处理，无自动删除重试。
- 保留缓存总开关、容量、标题/评论/字幕开关与 LRU/FIFO。标题控制视频、播放列表、章节标题及频道名称；评论控制评论和回复；字幕覆盖普通和外部字幕译文。简介和社区帖子按总开关，落实时对照各线实现确认分类文案。总开关禁用子控件仍允许读取统计和主动清理。沿用 1B 可见数据页 5 秒轮询、操作后主动刷新、隐藏/离开停止及迟到结果隔离。四语、深浅与紧凑/宽屏沿用既有样式。

## 5. 分步执行与交接

- [x] **5A**　资料库、独立可信接口、目标删除、资产与回退。更新 README、地图、合同、状态。Node 覆盖授权、事务、绑定共享、代次与并发，公共静音 Chrome 专项 1 覆盖列表、长名称、空与失败、校验后视频导航、危险确认、范围和播放器回退。快速门禁通过。Chrome 首次因测试假定文件名顺序失败，修正后专项通过。提交 `cc753e7`。
- [x] **5B**　共用事务与淘汰、历史兼容、设置收敛、计量和恢复。复用小容量合成记录，Node 验证跨类 LRU/FIFO、并发、异常、重启、限制变化、超大条目、写入代次、历史模型和语言及用户资产。公共静音 Chrome 专项 2 聚焦真实 IDB 事务、缩容及跨入口缓存。快速门禁和静音 Chrome 专项通过，提交 `1ab7c0c`。
- [x] **5C**　新版统一统计、管理按钮与四语反馈。Node 核对授权、清理范围、统计错误和超时，公共静音 Chrome 专项 3 覆盖确认、统计、布局、轮询、复位和必要相邻能力。快速门禁和获额外授权的静音 Chrome 专项通过，提交 `f522912`。
- [x] **5D**　复核缓存、资产、语言、危险操作及第四阶段相关入口，沿用前面专项和 Node 有针对性的回归。检查 README、地图、合同和状态，归档计划。新增回归覆盖两类 IDB 原子回滚、早期缓存部分成功、两类迟到写入隔离和恢复正常写入；随本归档提交。
- 各步按仓库执行快速门禁和文档影响核对。默认三次 Chrome 预算已用，5A 的复跑占一次。用户另授权一次 5C 专项，全部使用公共入口的 `--mute-audio` 和视频 `muted` 防护，验证相关刷新和 SPA 及新视频节点。删除、清理、缩容及复位均在隔离配置用合成夹具。真实服务、下载、全量 Chrome、压力测试和第四阶段补测不在预算内。
- **确认记录**　用户确认文件归组及删除范围、v3 增补索引、历史超限首次维护收敛和旧 local 兼容方案。5A 的测试夹具复跑占用一次 Chrome 预算，用户额外授权一次 5C 静音专项。
- **交接入口**　资料库见 `external-subtitle-library.js` 与 `external-subtitle-store.js`。容量见 `translation-cache.js`。统计与清理见 `subtitle-cache.js` 和 `settings.js`，授权接线见 `service-worker.js`。

## 6. 验证记录与兼容边界

| 命令 | 结果 |
| --- | --- |
| `bash scripts/verify-fast.sh` | 5A、5B、5C 和 5D 通过，包含架构、文档、33 个独立 Node 测试入口及 Git 空白检查。 |
| `node tests/external-subtitle-foundation-tests.js` | 8 组通过，包含 v1 数据保留、外部字幕翻译、资料库目标隔离、小容量跨类 LRU/FIFO、并发、重启、统计失败、双仓库回滚和迟到响应。 |
| 公共 Chrome 入口 `--external-subtitle-library-only` | 首次在测试夹具假定文件名顺序的断言处失败。修正后通过，覆盖实际文件和绑定、链接地址、取消、单文件删除、其他校准保留、播放回退及空列表和读取错误。 |
| 公共 Chrome 入口 `--shared-cache-capacity-only` | 通过真实 IndexedDB 下的跨类 LRU、事务部分失败回滚、占用一致、浏览器重启和小容量收敛。跨类 FIFO 由 Node 夹具覆盖。 |
| 公共 Chrome 入口 `--cache-management-phase5-only` | 获额外授权后通过，覆盖统一统计、部分和总统计失败、缓存分类、危险确认与 Escape、三类清理、旧 local 部分失败和超时、可见页轮询、四语主题布局及复位资产保留。 |
| 离线 `bash scripts/verify-fast.sh --format` | 前四步通过，`npx` 解析 Prettier 时遇到 `ENOTCACHED`。以下为直接运行同版本的结果。 |
| 本机 Prettier 3.9.10 全范围只读检查 | 基线 `93b991a` 与第五阶段均报告相同 49 个文件，新增警告 0 个。 |

Chrome 命令均为 `YTT_CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node tests/title-detection-browser-tests.mjs <专项参数>`，公共入口确认 `--mute-audio`。资料库播放使用合成 YouTube 页面。第五阶段没有使用真实 YouTube、云模型、个人字幕、字体、缓存或凭据。第四阶段 4C 人工验收通过，尚无夹具修复后的浏览器专项整段通过记录。整套 Chrome 未运行，第六阶段未启动。

IDB 升级只在缓存正常打开时增补索引，两类译文键、文件哈希、关联及校准结构沿用。绝对跨类别旧 FIFO 时间不可恢复，既有各类内顺序保留，跨类候选按稳定规则合并。首次正常可持久化写入或手动调容量前，可保留历史超限。旧 local 异常条目和仍待迁移的真实占用按兼容边界处理，浏览器只使用隔离数据验证；本次没有迁移用户实际数据。

## 7. 第五阶段实际修改文件

- **生产代码**　`src/background/channel-description-translation.js`、`src/background/channel-name-translation.js`、`src/background/comment-translation.js`、`src/background/community-post-translation.js`、`src/background/external-subtitle-store.js`、`src/background/service-worker.js`、`src/background/subtitle-cache.js`、`src/background/subtitle-translation.js`、`src/background/title-translation.js`、`src/background/translation-cache.js`、`src/background/video-description-translation.js`、`src/content/content.js`、`src/settings/external-subtitle-library.js`、`src/settings/settings.css`、`src/settings/settings.html`、`src/settings/settings.js`、`src/shared/messages.js`、`src/shared/ui-language.js`。
- **验证**　`tests/api-key-boundary-tests.js`、`tests/cache-management-phase5-browser-tests.mjs`、`tests/channel-description-translation-tests.js`、`tests/external-subtitle-foundation-tests.js`、`tests/external-subtitle-library-browser-tests.mjs`、`tests/message-routing-tests.js`、`tests/reset-settings-browser-tests.mjs`、`tests/shared-cache-capacity-browser-tests.mjs`、`tests/title-detection-browser-tests.mjs`、`tests/video-description-translation-tests.js`。
- **文档**　`README.md`、`docs/CONTRACTS.md`、`docs/PROJECT_MAP.md`、`docs/STATUS.md`、`docs/plans/archive/settings-external-subtitle-cache-phase-5.md`。
