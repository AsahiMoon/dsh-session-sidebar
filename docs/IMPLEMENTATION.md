# 实现说明（0.40.2）

本文说明当前 0.40.2 的实现与验证。2.1–2.11 保留 0.30.0–0.36.1 的增量设计、已有能力与参考项目差异，其中“当前/本轮”等表述按对应的历史版本理解；2.12–2.13 记录 0.37.0–0.40.1 的会话标注、存储健康保护与早期会话标签栏（含仍保留的顶部横条行为），其中 8 标签上限、63 字段、四组设置等为当时状态；**2.14 是 `dd38d27` 后的现行设计**（竖排标签、导航、五组设置与 74 字段）。第 3–5 节区分历史基准与当前验证，不再把整合前的数字标作当前。0.40.2 在 0.40.1 的界面与配置之上仅加入性能优化、缓存/订阅调整与停止运行/状态图标等修复，不新增配置字段或存储键；详见 [CHANGELOG](../CHANGELOG.md)。插件详情页仍保持 DSH 要求的单图文档：中文见 [DETAIL.zh.md](DETAIL.zh.md)，英文见 [DETAIL.md](DETAIL.md)。

## 1. 基线、范围与参考项目

当前项目是面向 **DSH 0.3.x** 的 React + Host/Client slots 插件。2.1–2.11 的增量以 0.29.0 为历史基线，到 0.36.1 形成工作区/最近会话单按钮切换、状态筛选与计数、时间分组、折叠、文件夹、排序、原生菜单复用、当前会话定位、整任务停止、原生设置页、事件驱动的活动会话坞，以及按会话 ID 的记录、局部滚动和卸载清理。这些章节所述的基线增量没有重写上述能力，也没有引入 UI 框架、图标库或运行时依赖；0.37.0–0.40.1 在此基础上增加本地会话标注、存储健康保护、会话标签栏、竖排标签与工作区导航定位。当前共 **74** 个 volatile 配置字段（见 2.14）。

| 参考项目 | 实际实现 | 与本项目的关键差异 / 本轮取舍 |
| --- | --- | --- |
| `AsahiMoon/dsh-session-sidebar` | 本项目，基线 0.29.0 | 只做增量，保留现有紧凑布局、主题变量、Host/Client 结构和已通过的行为。 |
| `dongasai/running-sessions-float` 0.9.0 | 面向 DSH `0.3.0-rc.2` 的单个活动坞；源码只有状态/活动面板，不读取助手正文，也不提供停止。 | 借鉴状态优先级、父子会话聚合、完成未读在刷新后恢复、空状态细行、窄轨数字圆片与“折叠不淘汰计数”的思路。未复用其固定 localStorage 语义、独占 `order:-10`、修改宿主底部容器的 `promoteFooterContainer` 或旧版 engine 限制。停止和回答预览由本项目按实际 0.3.x 契约实现。 |
| `Timebro9999/dsh-session-deck` 0.2.8 | 面向 DSH `0.1.7-rc.2 / 0.2.0-rc.1` 的纯 DOM overlay，靠 DOM 类名后缀、全局扫描和捕获阶段 `contextmenu` 工作。 | 借鉴「点击最近会话不退出」、Emoji 最近使用与搜索、从事件窗口倒序取最后有效助手文本并清理 Markdown、以及失败/升版缓存处理的思路。没有复制它的 DOM 劫持、`name:` 图标回退、整页 MutationObserver、全局 `pinnedProjects` 双数据源或旧 API 事件假设。工作区级 pin、混合拖拽、定位展开和停止子智能体并不是该参考项目已有的能力。 |

## 2. 已有能力与版本增量

### 2.1 三种置顶职责分离（0.33.0）

- **全局会话置顶**：`workspaces.pinnedSessionIds` 保留原生置顶并集，`pinScopes[id]` 保存 `'global' | 'workspace' | 'both'`，`pinnedOrder` 保存会话顺序。运行时 `globalPinnedRows` 从完整非归档 `activeRows` 按全局 scope 与 `pinnedOrder` 生成，不读搜索/状态/归档/时间分桶后的列表。`globalPinnedEntries` 只映射 `kind:'session'`；唯一的独立顶部区域 `dsh-sc-pinned-section` 只遍历这些会话行，不再渲染工作区文件夹，也不根据 `pinnedMixedOrder` 混排。顶层会话行固定 `showWorkspace:true`，所属工作区用 `--dsh-sc-tertiary` 弱化显示。区域在任何工作区、视图、筛选或搜索下都完整，顶层 `pinnedAreaCollapsed` 默认 `false` 且跨视图共享。
- **工作区置顶只是文件夹优先顺序**：`view.pinnedWorkspaces` 是有序的文件夹优先列表；`pinnedMixedOrder` 仅作为旧版兼容存档及同步的 legacy order，不再驱动界面。`groupRows` 给工作区组标 `pinned`，只把全局置顶工作区或非子工作区 `group.pinned` 对象从原层级提升到 root，若它是嵌套子工作区也提升为 root，并从父 `children` 中移除以免重复；空壳未置顶父组剪枝，置顶空工作区仍保留。`pinnedRootGroups` 按 `pinnedIndex` 稳定排序后直接拼到 `folderGroups`、普通 root 和 ungrouped 之前，不创建新 group 类型/数据源。
- **统一文件夹渲染**：已置顶工作区仍由 `renderGroupSection` 渲染普通 `dsh-sc-section dsh-sc-group-section` 行，只通过现有 `.dsh-sc-group-pin.is-pinned` 图钉区分；标题、计数、折叠、状态提示、新建会话、`Show more`、子文件夹与右键菜单都复用同一实现。所有 `dsh-sc-pinned-workspace` 旧专用 DOM/样式、`data-dsh-sc-time-pinned` 标记和旧函数已移除。`renderFolderTimeGroups` 仅将 root 中 `pinned:true` 的普通组放在时间桶之前，其余文件夹仍进入原时间桶；无时间分组时 `groups` 数组本身也保证置顶组在最前。取消置顶清除 `pinned`，文件夹自然回原桶。
- **多个置顶文件夹的稳定拖拽**：新增 `reorderOrderedIds` 与纯函数 `movePinnedWorkspaceRecord`，只重排 `pinnedWorkspaces`（并同步 legacy `pinnedMixedOrder` 内的 workspace token），不碰 `pinnedOrder` 或 `pinScopes`。`renderGroupSection` 复用原 header 的 `draggable`/drop 伪线与 `manualDropBefore` 计算；`pinnedDrag.kind==='workspace'` 时仅允许在已置顶文件夹之间移动，`actions.movePinnedWorkspace` 写入新顺序。状态或时间更新、普通排序切换均不会触碰该数组。行内工作区 pin 按钮仍直接调用 `toggleWorkspacePin`，新增置顶插到队首，取消移除。
- **工作区内会话置顶只在所属文件夹排序**：`buildPinView` 恢复为通用派生：`workspacePinnedRows` 是所有带 workspace scope 的选中行（不再排除置于全局置顶工作区的行），`groupedListRows` 仍先把这些行按 `pinnedOrder` 放在其所属 workspace 分组最前；`flatRows` 只按原规则处理仅全局置顶的去重。`renderGroupSection` 在同一个文件夹 normal rows 容器里先渲染这些 workspace-pinned 行，再渲染普通行与 `Show more`；嵌套子工作区存在时 pinned rows 仍在普通子组/行之前，但无标题、无专用 section/class/icon，现有置顶图钉高亮。普通子会话不按 `view.sortBy` 单独重排，保持统一分组前的稳定顺序。
- **单工作区与最近会话**：单工作区视图将 `singleWorkspacePinnedRows` 用普通 `.dsh-sc-rows` 行容器放在该工作区自己的列表最前，再渲染其余会话的时间组/普通行；这些行不受时间桶排序影响。`workspacePinnedRows` 在 Recent 不再提升为顶部区域，workspace-pinned 行保留在普通平铺/时间列表的原始排序位置。`naturalDerived` 的时间维度保护仅在单工作区/分组视图保护 pinned 行；Recent 中只有全局置顶会话可绕过时间维度，工作区-only pin 作为普通行参与筛选和时间桶，没有所属文件夹时不获得特殊排序。最近会话不渲染任何 `workspace` 文件夹，单工作区只渲染选中工作区。
- **去重保持原语义**：工作区置顶现在属于普通列表本身，不会再从 `groupedListRows` 或 `flatRows` 删除普通成员。`pinKeepGlobalDuplicates` 仍只控制仅全局置顶（非 `both`）会话在普通列表中的副本；`both` 的全局副本在顶部、workspace 副本在同一文件夹内。全局置顶区与下方列表是两个独立集合，所以搜/筛只作用于普通列表，不清除顶部会话。
- **迁移与折叠**：`migratePinnedWorkspaceState` 在 `apply` 创建 store 后执行；以 `pinnedMixedOrder` 中仍存在的 workspace token 相对顺序修正 `pinnedWorkspaces`（缺少 token 的 pin 追加保留），不修改 `pinnedOrder` / `pinScopes` /旧 mixed 记录。对每个置顶工作区，如果旧 `pinned-workspace:<id>` 键存在，就把它的布尔折叠状态合并到普通 `workspace:<id>` 键（旧的 true 折叠因此保留为普通文件夹折叠），原 legacy 键不删除；已有普通折叠不丢失，重复调用幂等。`captureViewScope`/`activateViewScope` 恢复普通按视图折叠，不再把 `pinned-workspace:*` 当作共享键；`pinnedAreaCollapsed` 仍是全局会话区域唯一的跨视图折叠状态。`setWorkspaceGroupsCollapsedRecord` 仍兼容性地维护两种 workspace 折叠键。
- **定位**：只有全局置顶会话是 `pinnedAreaTarget`，会展开顶层；工作区置顶或位于置顶文件夹的普通会话必须走普通分组定位：通过 `findGroupLineage`（新分组树里已提升的 pinned root 是 lineage 起点）依次展开该文件夹祖先，若文件夹不在 `pinned:true` 子列表则仍按其普通时间桶展开，并清理确实隐藏它的状态筛选。单工作区中 workspace-pinned 行仍在时间组之外，保持不因时间维度禁用而阻塞；Recent 中 workspace-only pin 作为普通行检查时间维度。顶部目标不因搜索不存在于下方而清除搜索。
- **兼容字段**：`pinShowWorkspace` 仍为隐藏兼容配置，不控制全局行始终显示的所属工作区；没有新增设置、工具栏或数据源，`excludePinnedWorkspaceGroups` / `reconcileGlobalPinOrder` / `moveGlobalPinRecord` 等旧纯函数保留供旧调用兼容，但不再参与 workspace 文件夹的当前显示顺序。行内按钮/确认弹窗/Tooltip/活动按钮占用空间/右键备用和停止入口的 0.31–0.32 行为不变。

### 2.2 视图独立状态、最近会话切换与滚动

- 新增按作用域索引的 `view.contexts`：`workspaces`、`recent`、`workspace:<id>` 各自保存 `filter`、`archivedFilter`、`collapsed` 和 `workspacesCollapsed`。离开视图时保存，进入时恢复；当前 `view.filter/collapsed/...` 仍是活动视图的镜像，现有组件和持久化格式保持可读。旧 context 可能仍带 `pinnedAreaCollapsed` 字段用于历史迁移，但 0.32.0 起运行时忽略恢复它：全局置顶区是跨视图顶层状态。0.33.0 起 workspace 折叠（包括已置顶文件夹的 `workspace:<id>`）恢复为普通按视图折叠；旧 `pinned-workspace:*` 只用于迁移/兼容。
- `activateViewScope` 负责作用域切换。旧版顶层共享折叠/筛选在 `apply` 启动迁移时复制到工作区与最近视图，并保留旧的 `single-workspace:<id>` 键；运行中新出现的视图使用 `defaultFilter` 和空折叠，不复制当前视图的临时筛选。全局置顶区折叠始终保留当前顶层状态；普通 context 的 `collapsed` 全量保存恢复，包括 `workspace:*`，详见 2.1。
- `workspaceScrollKey` 继续区分 `all:grouped`、`all:flat` 和 `workspace:<id>`。切换时先保存旧作用域的 `scrollTop`，布局完成再恢复新作用域；`rememberScroll:false` 清空并禁用恢复，不写本地存储。点击最近会话只调用 `uiWorkspace.openSession`，不调用任何视图切换。
- 新增 `defaultViewMode`、`defaultFilter`，仅用于未保存视图状态时的初始化和新增作用域，不会覆盖已经保存的当前浏览位置。

### 2.3 工作区 Emoji

- `workspaceIcons` 本地存储形状为 `{byWorkspace:{[workspaceId]:glyph}, recent:[...]}`；严格按稳定工作区 ID 存取，不按标题回退。`WORKSPACE_EMOJIS` 是内置轻量目录（45 个）、关键词支持中英文搜索；最近使用去重、最多 12 个。校验只接受内置目录内的单个 Emoji，损坏数据被丢弃。
- 右键工作区由 Host 的 `contextMenus.register({target:'workspace'})` 贡献菜单项「更换工作区图标…」。选择器是普通原生 `Modal`，支持搜索、最近使用、空结果提示、选择及「恢复默认文件夹」，没有常驻编辑按钮和第三方依赖。
- 工作区普通行、置顶工作区、单工作区顶部、选择器菜单、带工作区上下文的行与活动组件共用 `workspaceEmojiFor`。Emoji 放在文件夹/折叠箭头之后，箭头始终独立渲染；关闭 `workspaceIcons` 后立即回到默认文件夹图标，存储数据不删除。

### 2.4 活动组件与完成未读

- 仍使用现有 `sessionState` 作为唯一主状态分类：待处理（approval / plan / answer）> 主会话运行 > 子智能体运行 > 完成未读 > 空闲。`runningChildIds` 读父会话的 `subagentCatalog` 和实时 `sessionStatus`；不把 `origin=subagent` 当独立行，不把静态置顶当活动。
- 待确认的主色改用 DSH 的真实主题变量 `--dsw-alias-state-warn-primary`（橙黄）；运行继续 `success`，完成未读继续 `business`。行状态、筛选图标/强调数字、折叠提示、坞头指示点/统计统一使用这些语义色。
- 标题右侧保留运行/待确认/未读的紧凑统计；`dockCounts:false` 时隐藏详细统计和条目状态文字。折叠仅保留标题/统计/展开箭头，并在 240 ms 过渡结束后卸载插件自己的隐藏列表节点（`CollapseWrap`）；展开时立即恢复。样式保持正常文档流、透明底、仅顶部细线、最大高度 `min(28vh, 200px)`，超限内部滚动。
- 0.31.0 以 `dockDisplayMode` 取代可见的旧空状态布尔值：`auto`（默认）仅在存在运行、待确认或完成未读时挂载组件与 footer root；`always` 空闲时仅保留一行「进行中」标题，不显示“暂无进行中”；`hidden` 完全不挂载组件或 footer root，窄轨徽标也隐藏。组件隐藏不影响顶部筛选/计数；手动折叠写入现有 `stores.dock.collapsed`，从空闲恢复活动时仍使用该状态。旧 `dockHideWhenEmpty` 保留为隐藏兼容字段：显式 `false` 迁移为 `always`，显式 `true` 迁移为 `auto`，新字段始终优先。`dockNarrowBadge:true` 且 `wide=false` 时，仅活动状态在原有 footer slot 输出紧凑数量圆片，不挂载增强主侧栏。
- 完成未读仍存于 `STORAGE.unread`。只有真正打开（`retainedBy.mainView>0`）、重新运行，或列表进入 ready 后确认会话已不存在才清除；刷新后的 `completionUnread:false` 不当作已读。仅有变化时才写存储。活动行、筛选、坞和已折叠统计共享同一行/状态对象，不新增订阅或轮询。

### 2.5 回答预览

- `replyPreviewMode`：`none`（默认）/ `hover` / `inline`。`inline` 仅用于最近会话视图；`hover` 针对普通会话行，显示不改变布局的轻量浮层；置顶项不会变成两行。
- 不调用模型、不生成摘要。优先读取 `sessions.binding(id)` 已打开会话的 `eventSource` 快照；否则调用现有 `sessions.using(id,{source:'workspaceOperation'})`，等待 `reference.ready`（若提供）后只检查当前 `entries` 窗口。从不调用 `loadOlder` 或遍历历史页。
- `previewFromEntries` 只认 `assistant/message`，跳过 `ignorable`、`interrupted`、失败尝试、流式 fragment、reasoning / tool-call / image。`cleanAssistantPreview` 移除代码围栏、HTML、链接/图片标记、标题/列表标记、强调符号与不可见空白，折叠空白，按字符截断至 280 字；没有有效文字时继续查找上一条有效助手消息。
- `createReplyPreviewCache` 是纯内存、LRU 式有界 Map：最多 120 条、3 个并发、单请求 10 秒超时；同 `(sessionId, updatedAt)` 请求去重，空/失败结果也缓存到时间戳变化，避免反复打开历史。`read(id, stamp)` 为纯读取，同一有效快照保持引用稳定；`subscribe(id, listener)` 只按会话 ID 发布成功、空答案、错误、逐项失效、LRU 淘汰、`prune` 与 `clear`。取消与超时只结算一次并清理计时器，按请求对象身份移除映射；已取消或过期的加载器迟到完成时忽略结果，不会覆盖新戳、清掉同键重试的并发占位或新请求。`updatedAt` 变化、会话从列表消失/归档、卸载都会清理。每行由 `ReplyPreviewSlot` 通过 `useSyncExternalStore` 只订阅本会话的稳定快照，inline 有效行或 hover/focus 激活后由 effect 加载，非就绪不占位；完成只重绘对应行，不再触发全局 `previewTick` 或父级重绘。组元素缓存跨预览完成复用，仅在模式或输入变化时失效。预览不写 localStorage。

### 2.6 定位、停止、菜单与视觉

- 定位在原有全局置顶优先和工作区/时间组展开基础上，新增：置顶文件夹已提升为普通 root，目标文件夹折叠时展开其标准 `workspace:<id>`；普通时间桶中的文件夹按需展开对应桶；目标被「显示更多」截断时只展开对应的组；保留不影响目标的筛选/折叠；全局置顶目标按实际 `activeRows` 永远在顶部，不因下方搜索而清除搜索。远程内容命中同样不再被误清。高亮改为 2px 主题色内环 + 短暂脉冲，仍在约 1.8 秒后自动结束。只在点击定位时触发。
- `stop-children` 为独立会话菜单贡献（order 560）：仅当 `subagentCatalog` 中有运行中子会话时可用；`confirmStop` 时确认文案明确只影响目标父会话的 N 个运行中子智能体。执行只调用 `remote.subagents.interruptByUser(childId)`，不清主队列、不取消主会话，也不遍历其他父会话。整任务「停止会话」原语义保留。子会话停止与整任务共用父会话互斥 guard，防重复提交，分别反馈结果。
- 原生会话菜单本来提供重命名、标为未读、分叉、更多、归档；本项目不重复注册它们。原有置顶行/停止贡献保留按实际状态显示或禁用；没有新增行内/悬停停止按钮。
- 工作区菜单贡献位于 order 140，提供置顶/取消置顶、更换图标、新建会话（复用 `sessionCreateAllowed` 与 `uiWorkspace.startSession`）、展开全部/折叠全部。展开折叠只操作 `workspace:*` / `pinned-workspace:*` / `folder:*`，时间分组键不受影响。
- 视觉延续现有紧凑样式：普通行依然透明、悬停才出现操作、文字不被挤动；添加 Emoji 和选择器也不增加大面积不透明底或模糊。新增颜色全部使用现有 DSH 主题变量或 `color-mix`，跟随浅色/深色/透明/壁纸主题。

### 2.7 统一区域标题与折叠（0.31.0）

- 新增 `SectionHeader` 组件，统一输出「左侧折叠箭头/占位 → 区域图标 → 标题 → 右侧内容」。它用于全局置顶、进行中活动组件及原生区域的 功能 / 插件标题。宿主拥有的区域仍只通过 `useNativeRegionHeaderHost` 往宿主 nav/footer 注入自己的标题按钮，不替换宿主组件或重排其内部内容。
- 公共 `.dsh-sc-region-header` 令牌：高 32px、左右 padding 12px、gap 6px、图标盒 16px、箭头 16px（12px chevron 居中）、标题 14px/500/20px；透明背景、无边框、主题 token 前景色。`.dsh-sc-region-right` 右对齐计数/操作。全局置顶、活动、功能、插件和全部工作区标题使用同一基线；普通工作区文件夹采用 14px 字号和同一折叠间距，时间分组保留日历 + 细线 + 右箭头独立外观。
- 「全部工作区」顶部仍是特殊复合 Header：内部保留工作区选择 Menu、视图切换、定位、搜索、更多及单工作区新建按钮；左侧使用公共箭头与区域图标，点击箭头折叠，点击工作区名称/菜单 chevron 仍打开工作区选择器，内部按钮不会触发整体折叠。
- 标题按钮点击即调用原有独立 action：pin 区域 `togglePinnedArea`、dock `toggleDock`、functions/plugins `toggleFunctions/togglePlugins`、workspace `toggleWorkspaces`。持久化键保持不变（`pinnedAreaCollapsed`、`dock.collapsed`、`functionsCollapsed`、`pluginsCollapsed`、`workspacesCollapsed`）；折叠后继续延迟卸载插件自己管理的列表节点，不改变宿主组件生命周期。

### 2.8 设置页重组

`SETTINGS_CATEGORIES` 在 0.31.0–0.36.1 为四组（历史）。0.36.1 时 59 个配置字段（含隐藏的旧兼容字段）只覆盖一次；0.37.0 未新增 schema 字段（`defaultFilter` 说明同步为 6 个筛选值），0.38.0 新增 `sessionTabs`、0.40.1 的早期整合新增 `showSubagentTabs`，至 `41a7994` 为 63 个字段。`dd38d27` 后现行设置与字段为五组、74 个字段，详见 2.14；下列四组条目是当时的分组记录（「活动会话」现仍包含 `sessionTabs` 与 `showSubagentTabs`）。

1. **常规与布局**：侧栏模式、默认会话视图、默认状态筛选、显示密度、记忆视图及滚动位置、折叠记忆。
2. **会话与工作区**：启用全局置顶区及子项（含反相的「隐藏重复置顶对象」）、工作区 Emoji、回答预览模式、默认展示数量、子文件夹嵌套、时间分组/维度/折叠、相对时间、分支标识、状态筛选。
3. **活动会话**：启用组件、显示工作区名称、完成未读提醒、详细状态、活动会话显示模式（自动 / 始终 / 隐藏）、窄轨徽标、折叠及记忆。
4. **高级设置**：默认折叠的 `<details>`「高级性能选项」「兼容性选项」，以及始终可见的恢复默认设置。依赖父开关的子项仍只在父功能开启时渲染；隐藏时不清除已保存的值。

### 2.9 UI 精细化、统一密度与容器响应（0.34.0）

- **全局置顶专用行（0.36.0 精简）**：`renderRow(..., 'global-pin')` 只传给顶部全局会话；`SessionRow` 的 `variant === 'global-pin'` 保持原有 pin/undo 业务和单行信息层级，但不再在左侧显示已置顶按钮：`.dsh-sc-row-global-pin` 及其 CSS 已移除，行首直接是 `button.dsh-sc-row-open`（`row-main` 标题优先，后接 `row-aux` 弱化工作区标签）。取消全局置顶仍在常规右侧操作区的 `dsh-sc-row-action dsh-sc-row-pin--global is-active` 中，仅悬停/聚焦显示并使用 business 实心 12px 图钉；双重置顶时 workspace pin 也保持激活，两枚并存。通用右侧预留规则对全局行不再被覆盖：`has-1-active-pin` 预留 32px、`has-2-active-pins` 预留 56px。右侧操作 DOM 固定为 More → workspace pin → global pin，未激活按钮即使隐藏也位于激活按钮左侧，因此可见的激活 pin 始终紧贴行最右端并被上述预留完整包含；20% 工作区标签在其左侧留 4px 间隙而不重叠。全局行的普通间距和内边距只写 `padding-top/bottom/left` 与默认 `padding-right: 6px` 的 longhand，后置密度规则不再用 `padding` 简写重置右侧激活按钮预留；悬停/聚焦时辅助文字淡出，再显示 More 等其余操作。`row-aux` 为 `flex:0 1000 auto;max-width:20%;font-size:11px`，比标题更快收缩；专用行只渲染弱化 workspace label，branch、time、snippet、state 文本和状态图标不进入 aux。根与标题 Tooltip 保留完整 title 与 owning workspace，点击/取消/双范围撤销/right-click 行为不变。
- **工作区文件夹行**：保留 `renderGroupSection`，文件图标从 16 调为 15，leading 宽 29、gap2、toggle 左 10px、gap5，标题占剩余宽度且展开/折叠均 500；只有 `group.pinned` 添加 `has-pinned-workspace` 让非 emoji 文件夹图标用 business 色，普通展开/折叠保持 secondary。`renderGroupSection` 始终渲染 `renderStatusHints(groupCounts,...)` 与 count，折叠不再才出现统计。`.dsh-sc-group-actions` 改为绝对右对齐、不占布局槽；未激活 `.dsh-sc-group-action` 仍 opacity0/pointer-events none，hover/focus-within 才显示，激活 `.dsh-sc-group-pin.is-pinned` 24px 始终可见，置顶组 toggle 右侧预留 29px，其余不预留。hover/focus 时只把统计与 count opacity 置 0，DOM 宽度不变，因此标题不跳动。coarse pointer 保留可见操作并为两个按钮预留 53px；这是无 hover 输入方式必要的可访问回退。原生工作区菜单与拖拽未动。
- **状态图标统一**：新增 `StatusGlyph`，分别复用顶部筛选的 `IconPlayOutlineRegular` / `IconCheckCircleOutlineRegular` / `IconMailUnreadOutlineRegular`，tone running/pending/unread；空闲不渲染。`renderStatusHints` 用图标代替圆点，文案取完整 `dock.running/pending/unread`（运行中/待确认/未读），输出 `data-dsh-sc-primary`，优先级计算为 pending → running → unread。tone 色通过语义变量 success/warn/business，行内 `.dsh-sc-row-status`、Dock 行与标题使用同一套 glyph。
- **容器自适应**：sidebar 自身 `container-type:inline-size;overflow-x:hidden`，用现有 `@container`。`max-width:360px` 时工作区状态隐藏文字名，保留图标+数量并提供完整 `title`/`aria-label`；`max-width:260px` 只显示 primary 对应 hint 的图标并隐藏状态数量。`max-width:300px` 普通会话 aux 上限降为 42%，隐藏 workspace/folder 名并压缩 branch/snippet；`max-width:260px` 再降为 36%、隐藏 branch 名与 snippet，但保留时间与语义状态。全局专用 workspace label 随通用窄容器规则隐藏，Tooltip 仍保留。Dock 作为自己的容器在 ≤320px 隐藏 count 名称、≤240px 仅保留 primary 统计（toggle 的 aria/title 仍涵盖完整统计）。这些规则只改 CSS 显示，不增加 resize 监听、React state 或列表重算。
- **时间分组**：`renderTimeGroupsFor` 与 `renderFolderTimeGroups` 的 button 和 static 标题现在都渲染 `time-count`，折叠/展开均沿用实际 row id 计数，folder bucket 仍用 `countSessions` 去重，空桶仍过滤。字体从 14/20 降为 13/18、图标盒 15px，标题/计数 secondary，保留日历、hairline 和右箭头。`.dsh-sc-time-group` 外边距由固定 12/10 改 `--dsh-sc-time-gap`（8/10/12）；`variant none` 的 workspace-scoped session pin 逻辑未动，置顶文件夹仍不进桶。
- **活动会话**：可见文案 `dock.title` 中英改为 活动会话 / Active sessions，empty 与设置标题/说明同步；持久化键、`dockDisplayMode`、`dockEnabled`、filters/state 与停止契约不变。Dock header 仍用 SectionHeader，活动头部图标改用 primary StatusGlyph，计数改用完整名称并带语义图标。Dock 条目 leading 从圆点改 StatusGlyph；副标题数组移除 `row.state.labelKey`，只留工作区（受 showWorkspaceName）和相对时间（受 sessionTimeDisplay）。button 的 Tooltip 始终由标题、完整详细状态（如等待审批/计划待审/等待回答）、工作区、精确更新时间组成，即使 `dockCounts:false`/时间隐藏也能从 title 获取。最大高度、滚动、portal footer、右键停止均未改。
- **显示密度**：`DENSITY_MODES=['compact','standard','relaxed']`，默认 `compact`，legacy `compact:false` 与旧 `displayDensity:'comfortable'` 归一为 `standard`，legacy `compact:true` 保持 compact；显式新值优先。`compact` 派生为 density===compact，持久化仍走现有 config form。Sidebar、Dock、原生 Function/Plugin 标题都带 `dsh-sc-density-*`；仅用 CSS 变量控制：

  | 密度 | 会话行 | 工作区行 | 区域标题 | 列表 gap | 时间组上方 | 水平区域边距 |
  | --- | --- | --- | --- | --- | --- | --- |
  | compact（默认） | 28px | 32px | 30px | 1px | 8px | 10px |
  | standard | 34px | 36px | 34px | 2px | 10px | 12px |
  | relaxed | 42px | 42px | 38px | 3px | 12px | 12px |

- 统一视觉尺度：主区域/工作区 14px/500，Dock 标题 14/500，会话/Dock 条目 14/400，时间/普通区域 13/500，辅助 11–12px，箭头 12px，普通文件夹/状态 glyph 14–15px，辅助 glyph 12–14px。透明背景、hairline、主题变量、当前选中背景与行透明均保留；没有硬编码大面积不透明底。
- 兼容/性能：未增加数据源、订阅、轮询、事件监听、设置字段或宿主组件替换；仅新增 variant/CSS 与纯展示 helper。React state、折叠状态、滚动、业务置顶顺序和选择逻辑没改。字号/宽度主要通过 CSS 和全量稳定类切换，density 表单变化仍走现有配置更新。

### 2.10 会话/文件夹颜色标签与颜色筛选（0.35.0）

- **数据模型**：`STORAGE.colors = 'dsh-session-control:colors:v1'` 独立保存 `{sessions, workspaces, folders, recent}`，分别按会话 ID、工作区 ID、自定义文件夹 ID 映射到固定 9 色 key：`red orange yellow green teal blue purple pink gray`。`normalizeColorState` 只接受 allowlist key 与非危险字符串 ID，过滤未知颜色/非法类型；三种映射互不覆盖，`recent` 去重、最多 6 个，仅在设置非空颜色时前插，清除背景保留最近色。`setColorRecord` 纯函数用于写入单个映射；`colorUsageCounts` 统计各色直接着色对象数（会话+工作区+文件夹，供筛选菜单显示）。不增加 config 字段，也不改动 DSH 原生工作区/会话数据。
- **仅右键的设置入口与对话框（0.36.0 精简）**：着色是低频操作，会话行、文件夹标题和 `.dsh-sc-group-actions` 均不显示调色板按钮或占位；旧的 `.dsh-sc-row-color`、`.dsh-sc-group-color` 行内按钮与样式已移除，触屏文件夹操作回退恢复只预留原先的新建/置顶等按钮空间（53px）。会话的原生右键 contribution `session-control.session-color.v1`（target `session`，order 540）在插件启用时注册，目标标题带入对话框。工作区原生菜单 `workspace-actions` 包含 `session-control.change-workspace-color`；自定义文件夹由 `renderGroupSection` 的组标题 `onContextMenu` 直接 preventDefault/stopPropagation 并打开同一目标，不截获工作区自身的原生 trigger props。三个入口都调用 `openColorPicker({kind,id,title})`，仅写 `stores.dialog.colorTarget`；`ColorPickerDialog` 是共享 Modal，显示目标标题、当前颜色、最近色（最多6）和完整 9 palette swatch，选项带名称/`aria-pressed`，footer 的“无背景颜色”清除当前映射；`setSurfaceColor(kind,id,color)` 经 `setColorRecord` 写入 `stores.colors` 后关闭。取消/清除不影响置顶、搜索、停靠或原生右键停止/重命名。
- **背景渲染**：颜色只作为 CSS 类 `.dsh-sc-has-tint.dsh-sc-tint-<key>`，九色曲线色值仅作小面积变量 `--dsh-sc-tint`；实际底色由 `color-mix(in srgb, var(--dsh-sc-tint) N%, transparent/theme state)` 生成，避免硬编码大面积不透明底或牺牲浅/深/透明/壁纸主题。`SessionRow` 的 `colorKey` prop参与 memo comparator，直接着色的会话显示约14% tint并且 hover/selected/located 使用叠加合成本主题色。分组视图的 `renderGroupSection` 对工作区或自定义文件夹给 section/header 加 tint（header约13%、section约7%），组内未直接着色的会话透出文件夹色；同一会话的两处 pin 拷贝都按会话 ID 读取同一颜色。Recent/单工作区等没有分组容器的行由 Daily 计算有效继承色：会话自身 > 自定义文件夹 > 工作区，直接给行 tint；全局置顶独立行只取会话自身颜色，不继承工作区色。置顶文件夹图标仍保留 business 强调色；背景 tint 独立于操作按钮，不改变任何激活/未激活图标的语义。
- **颜色筛选**：`view.colorFilter` 默认 `'all'`，由 `normalizeColorFilter` 限定为 `all`+9色，随 `captureViewScope`/`scopedViewDefaults`/`activateViewScope` 与现有 view contexts 按视图独立保存/恢复；旧 context 缺省为 all。顶部现有筛选行在存在颜色标签或激活筛选时出现 `.dsh-sc-color-filter-btn`，否则不渲染；`Menu` 仅列 `all`、有使用计数的颜色和当前激活色，显示色点、名称、数量、check，`actions.setColorFilter` 写回当前视图。`actions.clearFilters` 同步重置 `colorFilter` 为 all，空结果仍显示既有清除按钮。筛选使 `colorFilteredDerived.rows` 只保留 `colorKeyForRow(row, colors) === active` 的会话（最直接覆盖优先），在 pinView/group/time-bucket 之前应用，因此分组、计数、时间桶和 Recent/单工作区共用过滤后的实际 rows；状态计数保持现有全量口径。`filterGroupsByColor` 递归保留匹配自身颜色的工作区和文件夹、含匹配行的父/自定义文件夹，以及匹配的深层子组；工作区自身色匹配但当前 rows 不匹配时，通过 `view.forceVisibleWorkspaces` 让 `groupRows` 保留空壳。`ordinaryGroups` 使用过滤结果，`pinnedRows/globalPinnedEntries/dockRows/scopeCounts` 来自独立数据，因此全局置顶区、活动会话和顶部状态数字不因颜色筛选改变。
- **持久化与缓存**：`stores.colors` 是新的低频本地 store，不轮询；UI 变更只写该 store 或 view.colorFilter，不回写会话/原生列表。`EnabledRuntime` 的 `colors` 用 `normalizeColorState(raw)` memo，只有颜色快照变化才重算 `colorFilteredDerived`/pinView/groups；`DailySidebar` 把 `colors` 加入现有 group render cache inputs，并把组自身颜色加入 `groupUiSignature`，确保设置/清除颜色时缓存正确失效；没有颜色变化时原有性能优化路径仍复用行/组。`SessionRow` comparator 检测 `colorKey`，回调身份仍被忽略；`groupRows` 仅读取 `forceVisibleWorkspaces`，不新增监听器或渲染副作用。

### 2.11 可选的模型供应商图标（0.36.0）

- **参考与适配**：参考 [`prgrmrwy/dsh-sidebar-session-provider-icon`](https://github.com/prgrmrwy/dsh-sidebar-session-provider-icon) 的 route-first 品牌规则、模型厂商角标、Magpie 三层推断、MIT 品牌资产与真实数据优先级。参考插件是向官方行 DOM 注入 badge 的独立插件；本插件已经拥有 React 行渲染器，因此将小图标直接集成到 `SessionRow` 标题行和现有 memo/comparator，不使用 MutationObserver、不查询 `[role=treeitem]`、不按标题反查、不替换宿主组件，也不叠加第二套插件。
- **可观测数据**：`providerSelectionsForList(list, observed)` 为每行生成 `{provider, model}`。优先级为：① 仅当前打开会话（`retainedBy.mainView > 0`）且可解析的 `services.modelDirectories.directoryFor(id).store` 的实时 `current`；② `summary.projectionValues.modelSelection.next`（兼容 `list.projectionsBySession[id].values` 与 `summary.modelSelection.next`）；③ 已有 projection 的 `provider`（最近一次真实请求）或 `list.projectionsBySession[id].values.provider`。本插件不自行注册 Host projection；若 DSH 或其他插件提供该 fallback 则读取，否则没有持久模型证据的行保持无图标。空 provider、空 snapshot 或选择器解析抛错都不会猜测或泄露其他会话数据。
- **实时绑定的生命周期**：新增 `useLiveModelSelection`，只在 `config.providerIcons !== false` 时解析开放会话目录；订阅该 store 的 `current`，变化后只更新该 session 的观察对象。每次 list 重新解析 store 身份：同会话换成新目录/新 store 时先退订旧 store 再订阅新 store；snapshot `current` 为空则撤回 live 值，退回持久投影；当前会话离开、目录不可解析或开关关闭时立即释放订阅和观察值；组件卸载清理。没有轮询、全局事件总线或 DOM 观察器。`providerSelections` 用内容比较保持 Map 身份，仅在 provider/model 真变化时更新。
- **品牌判定**：沿用参考的语义而非模糊匹配：`providerBrandOf(route)` 先识别网关/中转（magpie、opencode、trae、workbuddy 等），`modelBrandOf(model)` 独立识别模型厂（deepseek、openai、anthropic、gemini、qwen、kimi、glm、minimax、grok、meta 等 24 个品牌 key）；同品牌只画单个主图；不同模型厂追加右下 `-sub`；magpie 网关下 `<上游平台>/<模型>` 的上游若为不同品牌，再追加左下 `-via`。未知 route 可由模型厂决定主图；真正未知的已知 provider 给中性灰首字母徽标；没有证据的行不创建占位。对实际本地会话的 request/header 做只读 id 审计后，补充实际 `workbuddy`（及含该词的 connector 别名）为 WorkBuddy 主品牌：此前它落入未知 route 的 model fallback，整枚图标只显示 DeepSeek/Hunyuan/MiniMax，确实不正确；现在显示 WorkBuddy 主图，并按相同语义叠加真实模型厂角标。实际 `dsh-opencode-go`、`zai-coding-cn`、`zhipu`、`openai-codex` 已有正确映射并加入回归。
- **DOM、尺寸与无障碍**：`ProviderBadge` 是 React 普通内联组件（无 memo/状态），SVG 资产封装在 `PROVIDER_ICON_SVG` 并随 `client.js` 发布，不发起网络请求。主框固定 14×14，两级角标 10×10 向所在角落外溢 4px，不占额外布局行；父级 `overflow:visible`。仅 `config.providerIcons !== false && providerId && !renaming` 时渲染在 `.dsh-sc-row-title-wrap`、标题之前；标题 wrapper 从纵向列改为横向居中，原有标题文本、重命名输入、分支/时间/状态均不改写。外层 `role="img"`、`data-dsh-sc-provider`、`data-dsh-sc-model`、`title` 与本地化 `aria-label`；精确悬停字符串为 `provider · model`，空 model 为 provider。未知字母做 HTML escape；SVG id 对 `-sub/-via` 分别加后缀避免多行重复定义冲突。全局置顶、文件夹、单工作区、Recent 行共用该组件；颜色背景、选中、定位、状态图标与操作按钮仍各自独立。
- **可选设置**：新增 schema 字段 `providerIcons`（boolean，默认 `true`，volatile），DEFAULTS/CONFIG_FIELDS/SETTINGS_CATEGORIES 的 `session` 分类同步，中英文标签与描述见 locale DICT。配置表单现有通用开关即时持久化并重渲染；默认开启但用户可随时关闭。关闭后 `useLiveModelSelection` 释放订阅、`ProviderBadge` 全部不渲染，不保留空槽，不再观察模型选择。没有额外设置按钮或新工具条项。
- **打包依赖与许可**：`package.json` 的 `dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-model-selection`，客户端 `inject` 增加可选 `modelDirectories` getter；不向宿主导入额外 npm 运行依赖。共 24 个品牌标识：23 个 MIT SVG 原样内嵌；WorkBuddy 使用 `dsh-connect-workbuddy@5.43.4` 的 MIT `icons/dsh-connect-workbuddy-128.png` 原样 base64 内嵌到 SVG `<image>` 包装，复用14/10px尺寸管线。来源与第三方许可完整列入 [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)，并加入 npm `files`。
- **缓存兼容**：在保留 0.35 未提交性能改动的前提下，`SessionRow` comparator 增加 `providerId/modelId`；Daily 的组元素缓存 inputs 增加 `providerSelections`。否则实时模型变化发生在同一 config/view 下时，缓存的 SessionRow 元素会保留旧图标。Map 身份稳定后普通状态刷新不会误清缓存；模型或会话切换才失效对应行/组。测试专门覆盖实时更新、开关释放、旧 store 退订、新 store 重绑和切换会话后的持久回退。

### 2.12 会话标注与本地存储健康保护（0.37.0）

- **数据模型与边界**：新增独立本地存储键 `dsh-session-control:annotations:v1`，`stores.annotations` 为 `{items:{[sessionId]:{tags,note,favorite,todo}}}`。`normalizeTagList` 按半角/全角逗号分割、修剪、去重，每个标签最多 24 字、最多 8 个；`note` 最多 200 字；`favorite`/`todo` 只接受布尔 `true`。`sanitizeAnnotations` 丢弃 `__proto__`/`constructor`/`prototype` 与空键，清理后全空的条目不保留；`applyAnnotationChange` 合并/写入并清理，清空所有字段即删除条目。会话 ID 统一为字符串键：数值 ID 与字符串 ID 读写同一标注（`String(id)`）。会话暂时不在列表不删除其条目；标注只存在本浏览器 localStorage，不发送到宿主、不写入会话数据，也不跨设备同步。
- **入口与对话框**：会话行「更多」及原生右键菜单（归档行除外）提供 **编辑标记…**。`AnnotationsDialog` 复用原生 Modal/Button/Switch：收藏与待办开关、标签输入、备注 textarea，实时显示 `{n}/8 · {n}/200` 提示，正常状态使用 `role="status"`。标签数超过 8、任一标签超过 24 字或备注超过 200 字时提示升级为 `role="alert"` 且保存按钮 disabled。草稿只在目标 `targetId` 变化时重新播种，无关父级重渲染不覆盖正在编辑的内容；切换目标时恢复已存值。取消、Esc、关闭只关闭对话框不写入；「清空标记」把四项草稿清空，保存后条目及其持久化数据被删除。
- **行呈现、筛选、搜索与缓存**：`buildAllRows` 将条目的 `favorite/todo/tags/note` 带入行对象，并把注解条目引用纳入行缓存比较，未改注解的行保持原对象身份，改一条只重建该行及必要下游结果。普通列表行（工作区、Recent、单工作区）在右侧辅助簇显示紧凑 ★、☑ 与 `#tag` 文本，标签与备注合并为悬停标题；标题优先的全局置顶专用行继续只显示标题与所属工作区（0.34.0/0.36.0 的单行规则），不渲染这些注解徽标。`FILTER_MODES` 扩展为 `all, running, pending, unread, favorite, todo`；收藏/待办页签计数来自筛选前作用域列表（`selectRows().markCounts`），实际筛选在 `rowMatchesStatusFilter` 中匹配 `favorite === true` / `todo === true`。筛选可与颜色筛选、搜索、时间分组叠加；匹配的全局置顶保持可见，活动会话 Dock 独立不受影响。`matchesSearch` 在标题、工作区名之外匹配标签与备注（本地小写、按空白分词），与远端会话正文搜索并集，注解内容不拼入远端查询。
- **存储健康保护**：`createStorageHealth` 持有共享健康状态与 `loadBlockedKeys`/`failedWriteKeys`，`createStore` 通过 `readStoredState` 区分 `missing`、`read-error`、`corrupt` 与不可用；写入按 key 上报失败、恢复。读取出错、JSON 损坏或非法负载（含空串、非对象）时保持内存模式且 `loadBlocked=true`，该 store 生命周期内不再写回，绝不覆盖原值，并提示一次；无 localStorage 的环境仅内存且静默，访问 `window.localStorage` 抛错按 `read-error` 提示。写入失败时保留内存新值、不阻塞 UI；后续每次 `set` 都重试并依 key 记录；只有所有失败 key 都已重写成功、且没有仍被读取阻塞的 key 时才宣布写恢复。通知去重且读通知优先于写通知：写失败不挤掉尚未展示的首读通知；若写失败被首读提示占位，后续清通知时再补报。`EnabledRuntime` 订阅 `storageHealth` 并通过既有 toast 显示 `toast.storageLoadFailed` / `storageWriteFailed` / `storageWriteRecovered` 双语消息；`annotations`、`tabs`、`tabsLayout` 等所有持久 store 共用该健康层，不新增轮询或后台任务。

### 2.13 会话标签栏与独立浮层（0.38.0–0.40.1 早期设计；顶部横条仍保留）

> 本节记录 0.38.0–0.40.1 早期横条设计；其中“当前共 63 个字段”“满 8 个 / 各最多 8 个”“四组”等是当时状态，已被 `dd38d27` 的竖排标签与 100 条上限取代（见 2.14）。仍适用于 `top` 布局与临时顶部回退（包括固定/浮动与坐标）的行为继续有效；竖排标签由侧栏内组件渲染，不经过 `SessionTabsOverlayLayer`。

- **配置与兼容**：0.38.0 新增 `sessionTabs`（默认 `true`，位于设置「活动会话」）；0.40.1 新增 `showSubagentTabs`（默认 `false`，同分组）；`index.js` 当时共 63 个 volatile 字段（现为 74，见 2.14）。关闭 `sessionTabs` 立即隐藏标签栏与「在新标签页打开」等入口，但保留已存 tabs 与 layout；整体禁用 `enabled:false` 关闭运行时并卸载标签栏。标签栏只是本地快捷入口：不新增会话、路由、后台服务或宿主会话写入；打开复用 `openSession`，关闭只改本地 tabs。
- **存储与清洗**：`dsh-session-control:tabs:v1` 当前结构为 `{ids:[...], parked?:[...]}`，`sanitizeTabsState` 只接受非空、trim 后 ≤200 字符、无控制字符且非 `__proto__`/`constructor`/`prototype` 的字符串 ID，按 `ids` 后 `parked` 顺序去重，当时各最多 8 个（现各上限 100）；旧 `{ids}` 直接兼容，未知会话 ID 保留。`addSessionTab` 纯函数负责去重、当时满 8 拒绝且不修改输入（现满 100 拒绝）。`dsh-session-control:tabs-layout:v1` 保存 `{pinned,x,y}`，`sanitizeTabsLayoutState` 仅在 `pinned === false` 时视为浮动、默认 `pinned=true`，坐标只接受有限数字否则 `null`。`stores.tabs`/`stores.tabsLayout` 为独立持久 store；关闭标签只从 store 移除，绝不 archive/stop/delete 会话，也不改 annotations/colors/view。
- **自动收集与子代理**：`EnabledRuntime` 在 `sessionTabs` 开启时从 `currentSessionId` 派生 `tabCurrentId`，对非归档可见的当前会话由 effect 自动收集；首次挂载、恢复当前会话或切换会话都会生效，已在栏中不改变顺序、不重复。当时满 8 时自动加入被拒绝（现满 100），用 `toast.tabsLimit` 只提示一次（同一当前会话重渲染不重复，切换会话后可再次提示），不静默挤掉旧标签；关闭当前标签把 ID 记入 `closedCurrentTab`，同一当前会话不立即重加，关闭其他标签不跳转，之后通过切换会话再回来、行菜单「在新标签页打开」或栏内「＋」可加回。关闭开关不自动收集且保留数据；重新打开后当前会话（若尚未在栏）自动补入；归档会话不自动加入，也不能通过菜单/「＋」新增或从标签打开。`showSubagentTabs=false` 时，隐藏的子代理不收集、不显示且不占 8 个名额：已保存的子代理 ID（含旧 `{ids}` 数据）经 `sessionTabView` 视图投影进入有界 `parked` 隐藏区（当时至多 8 个，现至多 100 个），开启或有空位时按原顺序恢复，不替换其他会话；关闭开关、过滤或刷新/加载不重写 tabs 存储，只有实际编辑才写回 `{ids,parked}`。识别时优先 `summary.origin`：非空 origin（包括 fork/side 等）不回落地址，只有 `origin === 'subagent'` 才算子代理；仅 origin 缺失时查询 `services.sessions.subagentAddress(id)`，要求 `childSessionId === id` 且存在父 ID，未知或不匹配不误判（`dd38d27` 起，关闭当前标签或批量关闭移除了当前标签时会跳到下一个有效标签，优先 MRU，见 2.14）。开启子代理标签时，若当前是尚未收集的子代理，自动收集并写入存储；没有 `currentSessionId` 时，开启子代理标签可从 `byId` 中 `retainedBy.mainView > 0` 的已保留会话确定当前标签。
- **栏体、状态与「全部标签页」（0.40.0）**：`top` 布局与临时回退为会话头下方 30–32px 单行独立 `nav`（新配置默认竖排见 2.14）；标签非空且不是“仅当前一个固定标签”时显示。仅剩另一个会话的单个标签仍显示以便切回；浮动单标签保留固定按钮。空栏或仅当前一个固定标签时不显示、不占空白。标签条按实测宽度、固定 26px 工具位与 100px 最小标签宽度计算可见容量；窄栏始终保留当前标签，溢出项由「全部标签页」弹层按原顺序展示完整标题与状态。弹层 `role="dialog"` 为标签轨道的兄弟节点，宽度/位置受视口钳制，下方空间不足时翻到上方；弹层内 ↑/↓、栏内 ←/→、Home/End 导航，Enter 打开；Esc、点外、焦点移出或窗口失焦收起。归档项打开按钮 disabled、只能关闭；运行中显示圆点、待确认显示菱形；当前项加粗并有 2px 主题色底线。关闭按钮使用独立命中区，悬停/聚焦显示，当前项与触屏常显；支持鼠标中键关闭（关闭当前标签时的跳转行为见 2.14）。键盘关闭后仅在焦点仍因移除按钮丢失（`activeElement` 为 `body`）时移动到相邻可用标签（弹层内关闭则回「全部标签页」按钮），不抢指针焦点等新的宿主焦点。
- **独立浮层与布局（0.39.0–0.40.1）**：`SessionTabsOverlayLayer` 通过 `createPortal` 挂载到 `[data-shell-overlay]`，以当前会话自己的 `[data-conversation-header-leading]` 最近 `header[data-window-drag]` 定位，滚动容器优先取同一会话根内的 `[data-conversation-scroll]`，不抓无关页面头、不注入 body 高 z-index 元素。外层标记 `data-window-drag-exclude`，防止 macOS 窗口拖拽区吞点击或把标签条拖动变成窗口移动；未改宿主拖拽行。固定模式按 header 实测 rect 的 left/width 贴其底边绝对定位；浮动模式宽度随标签数、列宽与窗口钳制，位置经 `clampFloatingTabsPos` 使用视口尺寸与 `--dsh-frame-top-clearance` 钳制，取消固定初始落在会话列右上附近并记住坐标。
- **拖动、固定与键盘**：握把 pointer capture 拖动超过约 2px 才从固定转浮动预览；pointerup 才提交布局，Esc、pointercancel、lostpointercapture 与窗口 blur 取消且不写状态；转换时保留握把距右边缘的偏移，并每次按实时 rect 计算。浮动时握把方向键移动 8px、Shift 为 32px，固定时方向键不生效；固定/浮动按钮带 `aria-pressed` 与双语标题，取消固定再恢复固定保留之前的 x/y。窗口 resize/高度变化后浮动位置重新钳制；单个浮动标签仍可见 pin 按钮。
- **环境可见性与清理**：固定模式需要有效 headerRect；浮动模式可在缺 header 时保留，但仍要求 shell overlay、会话滚动容器且未被屏蔽；缺 overlay 或无会话滚动容器时安全隐藏。`data-global-panel` 占用布局时屏蔽；`data-sidebar-drawer` 只有在有正尺寸且未带 `data-sidebar-collapsed` 时才视为打开并屏蔽（AppFrame 折叠抽屉仍保留 marker，仅属性切换不能当作打开）。全局面板、打开抽屉与非会话页隐藏标签栏并释放预留；有会话 header 标记链保证原生搜索、设置页等无关页面头不会误匹配。取消固定、隐藏或切换滚动容器时释放 `padding-top` 预留；终止挂载（关闭 `sessionTabs`、禁用插件、崩溃或浮层卸载）时清理全部观察器与监听。已锁定环境节点只在 overlay/header/scroll 或显示条件真正变化时重装观察器。
- **预留与观察器**：只在固定栏实际可见且测得高度时向当前会话 `env.scroll` 写入 inline `padding-top:<实测高度>`，保存原值与最后写入值，仅当当前 inline 仍等于最后写入值时才恢复原值，避免覆盖宿主期间自己的写入；取消固定、隐藏、换滚动容器、卸载均释放。环境扫描由 `MutationObserver`（childList/subtree，属性过滤 `sidebar-drawer`/`sidebar-collapsed`/`global-panel`）、window `resize`、header/scroll 的 `ResizeObserver` 与捕获阶段 `transitionend` 触发；每次 transition 只触发有界 4 帧 rAF 跟随，整条路径无轮询。拖拽预览不进入重装观察器的 effect 依赖，所以拖动过程不重装观察器或全文档重扫。
- **顶部横条与侧栏解耦、崩溃恢复（0.40.1 评审修复，仍适用于顶部横条与临时回退）**：顶部横条由 `EnabledRuntime` 顶层作为增强侧栏内容的兄弟节点独立渲染，使用独立 `EnhancedErrorBoundary`（key `session-tabs-${retryKey}`）且只挂载一份；只要 `config.enabled`、`sessionTabs` 为真且 `stores.tabs` 存在即可显示。增强侧栏收起（`wide=false`）、窄屏图标/自动折叠、切回原生侧栏、被原生搜索覆盖或挂载节点缺失都不卸载标签栏；`DailySidebar` 不再渲染旧的侧栏内横条；`dd38d27` 的竖排标签由 `VerticalTabsSectionMemo` 单独渲染，崩溃时随侧栏卸载。标签栏自身环境扫描仍会在全局面板、打开的抽屉或非会话页将其隐藏。增强侧栏渲染异常时 `recoverSidebar` 置 `crashed=true`，作为插件级失败：`!crashed` 使标签栏立即卸载并清理 MutationObserver/ResizeObserver、resize/transition 监听、待执行 rAF 与 padding 预留，同时显示原生回退入口；点击重试（`setSidebarMode('enhanced')`）重置 `crashed`、递增 `retryKey` 后只重新挂载一份标签栏。关闭 `sessionTabs` 或 `enabled:false` 同样立即卸载并清理。

### 2.14 现行整合：竖排标签、导航与设置（0.40.1 引入 · `dd38d27`，0.40.2 沿用）

- **现行配置与设置分组**：`dd38d27` 后 Host schema 与客户端 `DEFAULTS` 均为 **74** 个字段，`test/core.test.mjs` 与 `test/config-parity.test.mjs` 约束数量与默认值一致。设置页为五组：`general`（常规与布局）、`session`（会话与工作区）、`activity`（活动会话）、`tabs`（标签页与导航）、`advanced`（高级设置）。`sessionTabs` 与 `showSubagentTabs` 仍在 `activity`；`tabsLayout`、`tabsPresentation`、`tabsSort`、`tabsMaxVisible`、`tabsShowRunning`、`tabsShowWorkspace`、`tabsShowModel`、`restoreClosedTabs`、`tabShortcuts` 以及 `backgroundEnhancement`/`backgroundOpacity` 在 `tabs`。现行默认值：`tabsLayout:'left'`、`tabsPresentation:'merged'`、`tabsSort:'open'`、`tabsMaxVisible:'5'`、`restoreClosedTabs:true`、`tabShortcuts:true`、`tabsShowRunning:true`、`tabsShowWorkspace:true`、`tabsShowModel:false`、`backgroundEnhancement:'follow'`、`backgroundOpacity:'72'`；`sessionTabs:true` 与 `showSubagentTabs:false` 保持不变。
- **布局与呈现**：`normalizeConfig` 对新配置（未提供旧配置或 `options.fresh`）解析为 `left`；已有配置快照没有 `tabsLayout` 时保留 `top` 顶部横条与浮动坐标（若 `sessionTabs` 显式为 `false` 则为 `off`）。`tabsLayout:'off'` 使归一结果 `sessionTabs:false` 并关闭标签功能。增强侧栏的 `DailySidebar` 仅当 `tabLayoutOf(config)==='left'` 且 `sessionTabs !== false` 时，在工作区标题之前渲染 `VerticalTabsSectionMemo`（位于侧栏滚动内容内，`dsh-sc-vtabs`）。竖排 `merged` 时 `verticalMerged=true`、`showIndependentPinned=false`：`buildVerticalTabModel` 把全局置顶 ID 作为 `pins` 组放在普通标签之前，普通标签排除置顶项，同一会话只显示一次；`separate` 时 `pins` 与包含打开项（含置顶副本）的 `ordinary` 分别显示，并保留独立全局置顶区。`off` 或 `top` 不渲染竖排区，独立全局置顶区继续按旧规则显示。竖排区折叠状态存 `tabs-ui:v1` 的 `collapsed`，不修改独立置顶区的跨视图折叠。
- **数量、容量与持久化**：`TAB_LIMITS = { maxTabs: 100, maxIdLength: 200, maxParked: 100, maxClosed: 30 }`，`TAB_MAX_VISIBLE_MIN/MAX/DEFAULT = 2/100/5`，`clampTabVisible` 对非法或越界值钳制。`sanitizeTabsState` 对 `ids` 与 `parked` 去重、清洗并各截断到 100；`sessionTabView` 在 `showSubagentTabs=false` 时把这些隐藏子代理移入 `parked`，不占可见普通标签名额；`addSessionTab` 满 100 返回 `limit` 且不挤掉旧标签。`tabsMaxVisible` 只用于 `buildVerticalTabModel` 计算普通组 `maxHeight`（`N` 行高加 `N-1` 个 gap），超出的标签仍全部渲染并在区域内滚动；`merged` 下置顶组独立、不占该可见额度。置顶组高度上限沿用 `min(34vh, 196px)`。关闭记录与竖排折叠存 `dsh-session-control:tabs-ui:v1`（`{closed:[{id,index}],collapsed}`），最多 30 条关闭记录；标签存 `dsh-session-control:tabs:v1`（`{ids,parked?}`）；布局/浮动坐标存 `tabs-layout:v1`，真实访问顺序存 `mru:v1`（每窗口上限 400），快捷键存 `keybindings:v1`。
- **排序、拖动与关闭**：`buildVerticalTabModel` 由打开的 `tabs.ids` 与全局置顶 ID 投影生成；`sortTabIds` 支持 `open`（原顺序）、`mru`（`mru:v1` 中的最近访问顺序）与 `updated`（`updatedAt` 降序）。`planTabDrop` 在 `open` 下允许普通→普通 `reorder`；`mru` / `updated` 下普通→普通返回空，但仍允许普通→置顶 `pin`、置顶→普通 `unpin`（必要时 `ensure-open`）与置顶→置顶 `reorder-pin`，不重写保存的打开顺序。`tabCloseCandidates` / `planCloseTabs` 对批量关闭使用当前展示顺序（竖排为模型 `ordinary` 的顺序，顶部为存储顺序），`pinnedIds` 与 `parked` 不参与；单关与批量关闭只写 `tabs:v1` 与关闭栈，不调用 archive / stop / delete。若被关闭集合包含当前标签，`nextTabAfterClose` 先按 MRU、再向关闭位置两侧寻找相邻有效标签，最后回退到剩余首项，并通过 `openSession(nextId)` 跳转；否则保持当前会话。`restoreClosedTab` 按记录的 `index` 插回原位置，LIFO 恢复多个关闭项。
- **快捷键**：`KEYBOARD_ACTIONS` 为插件自有，不写入宿主 keymap；默认绑定 Ctrl+Tab / Ctrl+Shift+Tab、Ctrl+W、Ctrl+Shift+T、Alt+← / Alt+→、Alt+1…9，状态存 `keybindings:v1`，Windows 桌面上 Ctrl+W 默认禁用。`useTabKeyLayer` 在捕获阶段监听 keydown/keyup，忽略 IME 组合、输入框、重复事件与标签菜单内按键；快速切换面板由 `buildSwitchCandidates` 从打开的标签与全局置顶中按 MRU 生成候选（界面最多显示 18 行），松开修饰键确认、Esc 取消。设置中可逐项启用/禁用、重绑或恢复建议；冲突绑定被拒绝或回落默认。
- **顶部横条与临时回退**：`tabsLayout:'left'`、`tabsVertical && !crashed` 下，当 `!enhancedActive`（窄屏折叠、原生模式、设置页等）或 `sidebarMountProbe==='unavailable'` 时，`leftTabsFallback` 让同一个 `SessionTabsOverlayLayer` 顶部横条接管；不改写配置、`tabs.ids` 或布局存储。`tabsLayout:'top'` 始终只渲染顶部横条，不渲染竖排区。顶部横条的独立挂载、固定/浮动、All tabs 弹层、`padding-top` 预留与观察器清理沿用 2.13；`crashed=true` 时竖排与顶部横条都不渲染，重试后只恢复一份。
- **导航与工作区定位**：标签菜单 `locate` 经 `locateSession(id)` 以 `{ inWorkspace: true }` 进入 `locateCurrentSession`；对全局置顶会话优先选择真实工作区标题或行（`workspaceTarget`），必要时切换工作区、展开祖先/时间桶/预览折叠，并只清除确实遮挡目标的筛选或搜索。工具栏「定位当前会话」不传 `inWorkspace`，保留 `pinnedAreaTarget` 的全局置顶优先与原有通知/折叠契约。`buildVerticalTabModel`、`sortTabIds`、`planTabDrop`、`tabCloseCandidates`、`planCloseTabs`、`nextTabAfterClose`、`restoreClosedTab` 等纯函数以及 `tabs.test.mjs`、`tabs-interaction.test.mjs`、`tabs-performance.test.mjs`、`tabs-switch-refresh.test.mjs`、`mru.test.mjs`、`locate-workspace.test.mjs` 等回归共同定义上述行为；本次文档同步未修改这些行为或测试。
- **保留的增强侧栏能力**：竖排标签是原有增强侧栏的增量，不替代或简化既有能力；全局置顶、状态/颜色/收藏/待办筛选、本地标注、颜色标签、工作区 Emoji、供应商图标、回答预览、活动会话、三档密度、统一区域样式、原生菜单、定位与停止仍按现行实现工作。标签只复用 `tabRowsById`、`providerSelections`、`mruOrder`、`pinnedSessionIdsForTabs` 等同一份数据，并新增独立的 `tabsUi` 关闭栈/折叠与 `keybindings` 存储，不新增服务、轮询或宿主写入。

## 3. 性能与稳定性

本节以下先保留 0.36.1 的行/组缓存实现说明，再列出两组**历史基准**（0.36.1 与 `41a7994` 上的 0.40.1 整合前记录）。`dd38d27` 现行整合与本次文档同步没有重新发布基准数字；两表均不是当前基准，也不是回归阈值。0.38.0 起顶部横条/标签栏新增的 DOM 观察器只在需要挂载时存在（见 2.13、2.14），不进入这里的纯函数基准。

### 0.36.1 行/组缓存实现（0.40.1 沿用）

- `buildAllRows` 增加可选运行时缓存：稳定工作区/文件夹映射按引用复用；每行缓存静态数据、位置与轻量 `stateSignature`（本行 running、待确认类别、未读输入、按 catalog 顺序的子智能体 running 位图/数量）。只改变一个会话时，未受影响行保持对象引用；状态输入完全相同时直接返回原来的行数组，使下游 `useMemo` 短路。没有状态映射/配置变化的缓存命中仅约 0.05 ms。纯调用不传缓存时仍按原方式计算。
- 行去重、稳定排序、pin view、分组能识别 runtime 的已唯一输入（`selectRows(...,{unique:true})`、`buildPinView(...,{unique:true})`、`groupRows(...,{unique:true})`），避免对同一批结果反复 Set/排序；原调用签名保持兼容。
- 活动组件不再调用第二次全量 `selectRows`，而是从共享 `allRows` 先过滤非空闲会话再排序；活动很少时成本远低于全量计数/排序。
- `SessionRow` 使用语义 props 比较的 `React.memo`：行对象、显示状态、权限、预览、定位高亮和实际变化的相对时间文案才触发对应行重绘；忽略每次渲染新建的闭包引用；手动拖拽期间显式禁用跳过，保证拖放目标使用最新回调。
- DailySidebar 按实际时间桶边界缓存 `buildTimeGroups` 的结果：分钟 tick 只更新显示文本，不重新分桶；`localTimeGroupBounds` 每分钟变化但桶边不变时结果复用。折叠动画结束后卸载隐藏列表节点，降低隐藏区的 React 协调工作。
- 每会话对象创建数下降；分组、状态和 Dock 继续共享同一数据源。没有新轮询、额外工作区/会话订阅、模型调用或依赖；样式、挂载观察器、计时器和预览缓存清理沿用 `ctx.effect` / effect cleanup。0.31.0 的行内双按钮复用同一 `SessionRow` 和 memo，活动按钮可见时不增加额外 DOM 重排；三个显示模式只复用现有 `dockRows`，没有新增状态订阅。

### 0.36.1 历史实测基线（Windows，Node 24.19，2026-12-28，单机合成数据）

使用 `node --expose-gc scripts/benchmark.mjs`，每个项目 2 次预热、9 次计时取中位数（流水线为 7 次中位数），阶段间强制 GC。数据每工作区等量会话，时间戳/分支/运行/待确认/未读/置顶混合。数值受 CPU 调度与 GC 影响，**不是严格回归阈值**。基线 `0.29.0` 以相同 fixture/计时方法运行原版 `client.js` 的原路径。

| 规模 | 冷 `buildAllRows` 基线 → 新版 | 旧整任务基线估算¹ | 新版单行状态更新 + 缓存流水线² | 旧 Dock 全量选择 | 新 Dock 先筛活跃再排序 |
| --- | --- | --- | --- | --- | --- |
| 100 | 0.58 → 0.73 ms | 1.18 ms | 0.99 ms | 0.23 ms | 0.05 ms |
| 1000 | 4.05 → 4.50 ms | 8.51 ms | 7.88 ms | 1.73 ms | 0.25 ms |
| 1800 | 10.00 → 6.40 ms | 18.90 ms | 23.79 ms | 4.77 ms | 0.54 ms |
| 3600 | 14.24 → 15.02 ms | 27.40 ms | 36.77 ms | 7.64 ms | 1.11 ms |
| 5000 | 26.50 → 25.49 ms | 52.24 ms | 37.38 ms | 15.77 ms | 1.44 ms |
| 5400 | 21.13 → 18.77 ms | 49.20 ms | 48.02 ms | 12.81 ms | 2.37 ms |

¹ 基线估算 = 同一轮旧版 `buildAllRows` + 旧版 `selectRows → buildPinView → groupRows` 中位数；新版包含只切换一条状态（宿主式不可变 Map 在计时外准备）后的整条插件流水线。两者测量边界接近但不完全相同，只作数量级参考。
² 整条缓存流水线在该单机运行中有明显计时抖动：1800/3600 本次慢于基线估算，1000/5000/5400 有改善，不能据此声称所有规模都更快；冷路径也基本持平并随抖动波动。**稳定收益**是：相同输入无变化时约 0.05 ms 直接返回缓存数组（100–5400 均如此）；Dock 活跃行预过滤比旧全量选择排序少约 78%–91% 的时间；1,000 会话回归测试固定验证只改一条状态时仅 1 个行对象被重建。模型不依赖具体毫秒数，性能测试只设置极宽松的 5 秒上限防严重退化。
- `npm run benchmark` 同样输出 100 / 1000 / 5000 及其他规模，用于复现上表；`npm run check` 中 `test/performance.test.mjs` 验证缓存引用复用、缓存行数上限、5000 会话流水线计数与预算。

### 0.40.1 整合前历史基准（41a7994，Windows，Node v24.19.0，2026-12-30，单机合成数据）

- 在整合前的历史提交 `41a7994` 上执行 `node --expose-gc scripts/benchmark.mjs`，退出码 0。脚本每个项目先预热 2 次；普通项目计时 9 次、流水线及 Dock 活跃对照计时 7 次，取中位数，采样前显式 GC。以下是该历史提交单机运行的 median 摘录，**不是当前 `dd38d27` 的基准，不是回归阈值，也不与上表 0.36.1 历史数字作严格同机对比，不能据此声称版本间快慢**；本次文档同步未重跑或更新基准：

| 规模 | 冷 `buildAllRows` | 单行状态更新 + 缓存 | 缓存无变化 no-op | 缓存流水线 | Dock 旧全量 `selectRows` | Dock 先筛活跃再排序 |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 0.73 ms | 0.60 ms | 0.06 ms | 1.16 ms | 0.23 ms | 0.06 ms |
| 1000 | 6.03 ms | 4.46 ms | 0.05 ms | 7.86 ms | 2.25 ms | 0.30 ms |
| 1800 | 8.61 ms | 5.94 ms | 0.04 ms | 11.40 ms | 2.66 ms | 0.52 ms |
| 3600 | 18.82 ms | 13.14 ms | 0.05 ms | 30.58 ms | 7.40 ms | 1.39 ms |
| 5000 | 17.71 ms | 15.53 ms | 0.05 ms | 42.81 ms | 15.59 ms | 1.59 ms |
| 5400 | 22.10 ms | 18.75 ms | 0.05 ms | 46.82 ms | 12.68 ms | 1.83 ms |

- 该脚本测量合成数据上的行派生、选择/分组/排序、增量状态更新与 Dock 活跃筛选的纯函数路径，**不包含 React 渲染、DOM 布局、标签栏浮层/观察器或 localStorage 读写**；这些 UI 路径继续由 `test/tabs.test.mjs`、`test/annotations.test.mjs`、`test/storage.test.mjs` 等自动化回归覆盖，结果受机器负载和 GC 影响。

## 4. 修改文件

当前 0.40.2 在 `dd38d27` 整合后的主要文件职责如下；相对 0.40.1 的运行时改动集中在 `client.js`（性能优化、订阅与修复，见 `b6c32b2`、`f39bfee`）及对应回归测试；0.30.0–0.36.1 的增量修改原因见 2.1–2.11、历史修改记录与 [CHANGELOG](../CHANGELOG.md)，`dd38d27` 的现行设计见 2.14。本次 0.40.2 发布准备只更新 `package.json`/`package-lock.json` 的版本、`README.md`/`README.en.md` 的版本标识与本说明/CHANGELOG，不改依赖、scripts、engines、运行时逻辑或测试。

| 文件 | 作用 / 当前内容 |
| --- | --- |
| `client.js` | 客户端主体：侧栏、活动组件、定位/搜索、菜单、颜色与供应商徽标、本地会话标注与存储健康层，以及 0.38.0–0.40.1 的会话标签（自动收集、子代理 `parked`、顶部横条固定/浮动、`dd38d27` 的竖排标签、MRU/更新排序、拖动、批量关闭、关闭栈/恢复、快捷键与临时顶部回退）；0.40.2 加入标签/行/分组的缓存与增量复用、当前会话细粒度订阅、访问历史延迟合并与 HMR 安全冲刷、逐行回答预览、隐藏时保留 DOM 与暂停恢复、时间文本叶与分钟时钟、权限源订阅、统一停止运行、真实状态图标与 IME/焦点修复。 |
| `index.js` | Host 入口与 **74 个 volatile 配置字段**（含 0.38.0 的 `sessionTabs: true`、0.40.1 早期 `showSubagentTabs: false`、`dd38d27` 的 `tabsLayout: 'left'` 等标签/背景字段及历史兼容字段）；`test/config-parity.test.mjs` 校验其默认值与客户端 `DEFAULTS` 一致。 |
| `locale/zh.json`、`locale/en.json` | 插件页标题、简介（已同步竖排标签、导航与当前数量）与单图详情映射。 |
| `package.json`、`package-lock.json` | 包元数据与 scripts，当前版本 **0.40.2**（本次仅把根版本与锁文件根版本由 0.40.1 升至 0.40.2，未改 `description`/依赖/scripts/engines）；`test`、`check`、`benchmark` 见 `package.json`。 |
| `README.md`、`README.en.md`、`docs/IMPLEMENTATION.md`、`CHANGELOG.md` | 双语使用说明、实现与基准记录、按版本保留的变更历史和验收记录；[DETAIL.zh.md](DETAIL.zh.md) / [DETAIL.md](DETAIL.md) 为 DSH 单图规范。 |
| `scripts/benchmark.mjs` | 100 / 1000 / 1800 / 3600 / 5000 / 5400 规模的合成基准：冷路径、缓存增量、缓存流水线与 Dock 对照。 |
| `test/*.test.mjs` | 自动化回归：核心函数、渲染、交互、宿主注入、增强项、性能、配置一致性，以及 `tabs`/`tabs-interaction`/`tabs-performance`/`tabs-switch-refresh`/`mru`/`locate-workspace`/`preview-refresh`/`workspace-expansion-performance` 与 0.40.2 的 `state-update-performance`/`current-session-isolation`/`sidebar-suspend`/`relative-time-refresh`/`stop-unified`/`activity-status-icons`/`permission-subscription`/`visited-persistence` 等回归；`dd38d27` 上 `npm run check` 为 354 项（历史）；`f39bfee` 上为 466 项、465 pass / 1 skip / 0 fail（数量随后续套件变化，不是固定能力指标）。 |

### 0.36.1 历史修改记录

| 文件 | 修改原因 |
| --- | --- |
| `client.js` | 核心增量：三种置顶职责分离、工作区优先文件夹统一排序与拖拽、工作区内会话置顶单列表排序、全局会话专属区域、旧 pinned-workspace 迁移、定位/筛选适配，以及双按钮/原生业务协调、视图作用域、Emoji、预览缓存、活动组件、统一标题与主题样式。 |
| `index.js` | volatile 配置共 60 项，保持旧字段和默认值兼容；0.32.0 将 `pinShowWorkspace` 与 `dockHideWhenEmpty` 归为隐藏兼容字段，0.33.0 未改 schema。 |
| `locale/zh.json`、`locale/en.json` | 插件页简介补充新能力，继续映射各自语言的单图详情页。 |
| `package.json`、`package-lock.json` | 版本 0.36.1、描述更新、benchmark 使用 `--expose-gc`、发布文件加入 CHANGELOG 与第三方许可说明。 |
| `README.md`、`README.en.md`、`docs/IMPLEMENTATION.md`、`CHANGELOG.md` | 中文优先说明、实现/比较/性能记录、版本说明；[DETAIL.zh.md](DETAIL.zh.md) / [DETAIL.md](DETAIL.md) 仍为 DSH 单图规范。 |
| `scripts/benchmark.mjs` | 100 / 1000 / 1800 / 3600 / 5000 / 5400 规模；冷路径、缓存增量、Dock 对照与计时隔离。 |
| `test/ux.test.mjs`、`render.test.mjs`、`apply.test.mjs`、`core.test.mjs` | 更新受规格变更影响的旧断言，添加优先文件夹排序/拖拽/控件一致、嵌套提升、全局区仅会话、工作区内置顶单列表、Recent/单工作区隔离、筛选/时间维度/定位、迁移、视图状态、活动/Dock、Emoji、预览、停止及菜单回归。 |
| `test/enhancement.test.mjs`、`test/performance.test.mjs` | 新纯函数/缓存/边界单测与 100/1000/5000 性能、内存引用回归。 |

## 5. 验证与已知兼容性

### 0.40.2 当前验证（`f39bfee` + 本次版本/文档提交，2027-01-01）

- 环境：Windows，Node `v24.19.0`，npm `11.17.0`，分支 `main`；运行时 HEAD `f39bfee`（已推送 `origin/main`），本次版本/文档提交不改代码。
- `npm run check` 通过：`node --check index.js`、`node --check client.js` 退出 0；测试 **466 项：465 pass / 1 skip / 0 fail / 0 todo**。相对 0.40.1 的 354 项新增了性能、订阅、隐藏暂停恢复、时间刷新、统一停止与状态图标等回归；466 是本次运行的观测值，不是固定代码能力。
- `git diff --check` 干净。`npm pack --dry-run --ignore-scripts` 输出包版本 `0.40.2`，文件清单仅来自 `package.json` 的 `files` 白名单（`index.js`、`client.js`、`cordis.patch.yml`、`locale/*.json`、`docs`、`CHANGELOG.md`、`icon.svg`、`README.md`、`README.en.md`、`THIRD-PARTY-NOTICES.md`），不含 `artifacts/`、本地备份、`test/` 或 `scripts/`。
- npm 官方已有 0.40.1（由旧提交 `02d6cee` 发布，不可覆盖）；0.40.2 尚未发布。本次未执行 `npm publish`：npm 认证不可用（whoami 返回 E401），发布需在认证恢复后单独进行，不改配置或版本以绕过。
- 相对 0.40.1 的改动未重新提供固定基准数字：性能收益来自消除周期性渲染、减少扫描与复用缓存，不在此承诺具体毫秒值；第 3 节性能表仍为历史记录而不是当前基准或回归阈值。

### 0.40.1 历史验证（`dd38d27` + 文档同步，2026-12-30）

- 环境：Windows，Node `v24.19.0`，npm `11.17.0`，分支 `feature/session-annotations-v036`，整合/验证代码 HEAD `dd38d27`；本次文档提交不改代码。与 `origin/feature/session-annotations-v036` 的远端同步结果以本次提交后的 push 报告为准。
- `npm run check` 通过：`node --check index.js` 与 `node --check client.js` 均退出 0；测试 **354 项全部通过（354 pass / 0 fail / 0 skipped / 0 todo）**。测试数量由 `41a7994` 的 285 项增至 354 项，新增/扩展覆盖标签交互（`test/tabs-interaction.test.mjs`：批量关闭、显示顺序、置顶与 `parked` 保护、拖动与自动排序、可见条数、菜单键盘、左右布局回退等）、标签性能、切换刷新、MRU、工作区定位、预览刷新与工作区展开性能等；354 是本次运行的观测值，不是固定代码能力，测试数会随回归套件变化。
- 单独执行 `node --check index.js` 退出 0；`git diff --check` 干净。验证对象为仅包含文档与配置说明字符串改动的提交。
- 本次文档同步核查了中英文 README、`docs/IMPLEMENTATION.md`、`CHANGELOG.md`、`package.json`（仅 `description`）、`index.js`（仅说明字符串）与两份 locale 简介的相互一致性，并保持版本 **0.40.1**（未 bump、未发布 npm）。`dd38d27` 未在本次文档同步中重跑基准，因此第 3 节两组性能表均为历史记录而不是当前基准。
- 当前已知边界/未覆盖项：会话标注、标签、布局、关闭栈、MRU 与快捷键只保存在本浏览器 localStorage，不跨设备同步；标签管理不支持拖拽分屏或独立窗口，自动排序下普通标签之间不支持拖动重排（仍可跨区置顶/取消置顶与重排置顶）；竖排布局依赖增强侧栏，窄屏/原生模式临时使用顶部横条。真实 DSH Desktop 界面的人工验收仍建议单独安排；现有界面、焦点、观察器与回退行为以代码和 Node/jsdom 自动化回归为证据。

### 0.40.1 整合前历史验证（41a7994，285 项）

- 环境：Windows，Node `v24.19.0`，npm `11.17.0`，分支 `feature/session-annotations-v036`，HEAD `41a7994`（当时与 `origin/feature/session-annotations-v036` 一致）。以下记录为 `dd38d27` 整合前的历史基线。
- `npm run check` 通过：`node --check index.js` 与 `node --check client.js` 均退出 0；测试 **285 项全部通过（285 pass / 0 fail / 0 skipped / 0 todo）**，两次运行约 35–41 秒（随负载变化；输出含有 React `act(...)` 测试警告，但不影响退出结果）。测试覆盖由 0.36.1 的 198 项增至 285 项：新增会话标注（`test/annotations.test.mjs`）、配置一致性（`test/config-parity.test.mjs`）、存储健康（`test/storage.test.mjs`）以及 0.38.0–0.40.1 的会话标签栏/浮层/崩溃恢复（`test/tabs.test.mjs`）等回归。
- 在当时 HEAD 上执行 `node --expose-gc scripts/benchmark.mjs`，退出码 0；实测摘录见第 3 节「0.40.1 整合前历史基准」。`npm run check` 中的性能测试同样通过。
- 该次文档同步已核查内部 Markdown 相对链接与工作区状态；当时未提交、未推送、未发布。当时记录的非阻塞边界为：会话标注与标签数据只保存在本浏览器 localStorage，不跨设备同步；标签栏上限 8 且不支持排序、拖拽分屏或独立窗口（该限制已由 `dd38d27` 取代：普通标签上限 100，支持排序、批量关闭、恢复与快捷键等，见 2.14）；当时未在真实 DSH Desktop 界面做人工验收，界面/焦点/观察器行为以代码与 Node/jsdom 自动化回归为证据。

### 0.36.1 及更早历史验证基线（原文保留）

- 已执行 `npm test`（非强制退出，验证计时器/清理不会阻止测试结束）、`npm run check`、`npm run benchmark`；0.36.1 共 **198 项测试通过**（包含颜色与模型供应商状态校验/隔离/优先级、原生右键与颜色筛选、供应商品牌/复合角标/持久投影优先级、实时选择器生命周期、可选开关，以及新增的 WorkBuddy 实际路由、24 个内嵌资产和置顶行右侧预留/操作顺序回归）。
- **真实 Chromium 几何冒烟**：使用本机 Python Playwright 1.59 + Google Chrome headless，把插件实际生成的完整 CSS 注入深色主题变量下的代表性侧栏/Dock 静态 DOM，覆盖 `240 / 260 / 300 / 340 / 420px` × `compact / standard / relaxed` 共 15 组。每组验证：侧栏和 Dock 的 `scrollWidth <= clientWidth` 无横向溢出；会话/工作区/区域标题实测高度为 `28|32|30`（compact）、`34|36|34`（standard）、`42|42|38`（relaxed）；全局前置 pin、标题、工作区 11px label 无相交，240/260/300px 该 label 先隐藏而 340/420px 保留；文件夹 title→status→count→active pin 无相交；悬停前后标题 `left/width` 不变、统计 opacity 变 0、激活/未激活控件按规则显示；宽容器三状态名称、中窄容器 icon+count、240/260px 仅 primary glyph；Dock 计数名称在 300px 隐藏、240px 仅 primary，标题/副标题无重叠且背景透明。结果：**0 个几何/可见性问题**。产物位于系统临时目录，未提交截图或测试依赖；这是对真实 CSS 的浏览器布局验证，仍不等同于在每个第三方主题下对真实 DSH 宿主做人工截图验收。
- 没有在真实 DSH Desktop 会话历史库上打开多条会话做人工预览验收；预览读取面依据当前运行版本可用的 `sessions.using` / `binding.eventSource` 契约与 jsdom mock 验证。若宿主后续改动事件窗口形状，需更新 `previewFromEntries`。
- 参考 `running-sessions-float` 的 engine 范围不含当前 DSH `0.3.0-rc.3`，没有安装或复制其代码；参考 `dsh-session-deck` 使用旧版 DSH API，没有照搬其 DOM 扫描/全局右击拦截。
- 工作区 Emoji 和置顶工作区顺序为本机浏览器偏好，不跨设备同步；实际 Emoji 字形由操作系统字体决定，Windows/macOS/Linux 可能外观不同。
- 没有新增独立模型或子智能体调度；停止操作仍依赖 DSH 既有 `remote.session.*` 与 `remote.subagents.interruptByUser`，保留原有小竞态窗口。子会话停止只依据父会话 `subagentCatalog` 的实时运行状态，未使用未确认暴露给 Client 的 `listDescendants`。
- 没有自动发布 npm、没有创建 GitHub Release 或推送提交（此条为 0.36.1 历史基线记录，不代表 0.40.1 的发布状态）。
