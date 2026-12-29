# 实现说明（0.36.1）

本文说明 0.30.0–0.36.1 的增量设计、已有能力、参考项目差异与验证结果。插件详情页仍保持 DSH 要求的单图文档：中文见 [DETAIL.zh.md](DETAIL.zh.md)，英文见 [DETAIL.md](DETAIL.md)。

## 1. 基线、范围与参考项目

当前项目是面向 **DSH 0.3.x** 的 React + Host/Client slots 插件。0.29.0 已具备工作区/最近会话单按钮切换、状态筛选与计数、时间分组、折叠、文件夹、排序、原生菜单复用、当前会话定位、整任务停止、原生设置页、事件驱动的活动会话坞，以及按会话 ID 的记录、局部滚动和卸载清理。本轮没有重写这些能力，也没有引入 UI 框架、图标库或运行时依赖。

| 参考项目 | 实际实现 | 与本项目的关键差异 / 本轮取舍 |
| --- | --- | --- |
| `AsahiMoon/dsh-session-sidebar` | 本项目，基线 0.29.0 | 只做增量，保留现有紧凑布局、主题变量、Host/Client 结构和已通过的行为。 |
| `dongasai/running-sessions-float` 0.9.0 | 面向 DSH `0.3.0-rc.2` 的单个活动坞；源码只有状态/活动面板，不读取助手正文，也不提供停止。 | 借鉴状态优先级、父子会话聚合、完成未读在刷新后恢复、空状态细行、窄轨数字圆片与“折叠不淘汰计数”的思路。未复用其固定 localStorage 语义、独占 `order:-10`、修改宿主底部容器的 `promoteFooterContainer` 或旧版 engine 限制。停止和回答预览由本项目按实际 0.3.x 契约实现。 |
| `Timebro9999/dsh-session-deck` 0.2.8 | 面向 DSH `0.1.7-rc.2 / 0.2.0-rc.1` 的纯 DOM overlay，靠 DOM 类名后缀、全局扫描和捕获阶段 `contextmenu` 工作。 | 借鉴「点击最近会话不退出」、Emoji 最近使用与搜索、从事件窗口倒序取最后有效助手文本并清理 Markdown、以及失败/升版缓存处理的思路。没有复制它的 DOM 劫持、`name:` 图标回退、整页 MutationObserver、全局 `pinnedProjects` 双数据源或旧 API 事件假设。工作区级 pin、混合拖拽、定位展开和停止子智能体并不是该参考项目已有的能力。 |

## 2. 已有能力与本轮改动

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
- `createReplyPreviewCache` 是纯内存、LRU 式有界 Map：最多 120 条、3 个并发、单请求 10 秒超时；同 `(sessionId, updatedAt)` 请求去重，空/失败结果也缓存到时间戳变化，避免反复打开历史。`updatedAt` 变化、会话从列表消失/归档、卸载都会清理；`previewTick` 只在该次扫描结束后触发一次重绘。预览不写 localStorage。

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

`SETTINGS_CATEGORIES` 现在为四组，所有 59 个配置字段（含隐藏的旧兼容字段）仍只覆盖一次：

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

## 3. 性能与稳定性

### 实现

- `buildAllRows` 增加可选运行时缓存：稳定工作区/文件夹映射按引用复用；每行缓存静态数据、位置与轻量 `stateSignature`（本行 running、待确认类别、未读输入、按 catalog 顺序的子智能体 running 位图/数量）。只改变一个会话时，未受影响行保持对象引用；状态输入完全相同时直接返回原来的行数组，使下游 `useMemo` 短路。没有状态映射/配置变化的缓存命中仅约 0.05 ms。纯调用不传缓存时仍按原方式计算。
- 行去重、稳定排序、pin view、分组能识别 runtime 的已唯一输入（`selectRows(...,{unique:true})`、`buildPinView(...,{unique:true})`、`groupRows(...,{unique:true})`），避免对同一批结果反复 Set/排序；原调用签名保持兼容。
- 活动组件不再调用第二次全量 `selectRows`，而是从共享 `allRows` 先过滤非空闲会话再排序；活动很少时成本远低于全量计数/排序。
- `SessionRow` 使用语义 props 比较的 `React.memo`：行对象、显示状态、权限、预览、定位高亮和实际变化的相对时间文案才触发对应行重绘；忽略每次渲染新建的闭包引用；手动拖拽期间显式禁用跳过，保证拖放目标使用最新回调。
- DailySidebar 按实际时间桶边界缓存 `buildTimeGroups` 的结果：分钟 tick 只更新显示文本，不重新分桶；`localTimeGroupBounds` 每分钟变化但桶边不变时结果复用。折叠动画结束后卸载隐藏列表节点，降低隐藏区的 React 协调工作。
- 每会话对象创建数下降；分组、状态和 Dock 继续共享同一数据源。没有新轮询、额外工作区/会话订阅、模型调用或依赖；样式、挂载观察器、计时器和预览缓存清理沿用 `ctx.effect` / effect cleanup。0.31.0 的行内双按钮复用同一 `SessionRow` 和 memo，活动按钮可见时不增加额外 DOM 重排；三个显示模式只复用现有 `dockRows`，没有新增状态订阅。

### 实测（Windows，Node 24.19，2026-12-28，单机合成数据）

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

## 4. 修改文件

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

- 已执行 `npm test`（非强制退出，验证计时器/清理不会阻止测试结束）、`npm run check`、`npm run benchmark`；0.36.1 共 **198 项测试通过**（包含颜色与模型供应商状态校验/隔离/优先级、原生右键与颜色筛选、供应商品牌/复合角标/持久投影优先级、实时选择器生命周期、可选开关，以及新增的 WorkBuddy 实际路由、24 个内嵌资产和置顶行右侧预留/操作顺序回归）。
- **真实 Chromium 几何冒烟**：使用本机 Python Playwright 1.59 + Google Chrome headless，把插件实际生成的完整 CSS 注入深色主题变量下的代表性侧栏/Dock 静态 DOM，覆盖 `240 / 260 / 300 / 340 / 420px` × `compact / standard / relaxed` 共 15 组。每组验证：侧栏和 Dock 的 `scrollWidth <= clientWidth` 无横向溢出；会话/工作区/区域标题实测高度为 `28|32|30`（compact）、`34|36|34`（standard）、`42|42|38`（relaxed）；全局前置 pin、标题、工作区 11px label 无相交，240/260/300px 该 label 先隐藏而 340/420px 保留；文件夹 title→status→count→active pin 无相交；悬停前后标题 `left/width` 不变、统计 opacity 变 0、激活/未激活控件按规则显示；宽容器三状态名称、中窄容器 icon+count、240/260px 仅 primary glyph；Dock 计数名称在 300px 隐藏、240px 仅 primary，标题/副标题无重叠且背景透明。结果：**0 个几何/可见性问题**。产物位于系统临时目录，未提交截图或测试依赖；这是对真实 CSS 的浏览器布局验证，仍不等同于在每个第三方主题下对真实 DSH 宿主做人工截图验收。
- 没有在真实 DSH Desktop 会话历史库上打开多条会话做人工预览验收；预览读取面依据当前运行版本可用的 `sessions.using` / `binding.eventSource` 契约与 jsdom mock 验证。若宿主后续改动事件窗口形状，需更新 `previewFromEntries`。
- 参考 `running-sessions-float` 的 engine 范围不含当前 DSH `0.3.0-rc.3`，没有安装或复制其代码；参考 `dsh-session-deck` 使用旧版 DSH API，没有照搬其 DOM 扫描/全局右击拦截。
- 工作区 Emoji 和置顶工作区顺序为本机浏览器偏好，不跨设备同步；实际 Emoji 字形由操作系统字体决定，Windows/macOS/Linux 可能外观不同。
- 没有新增独立模型或子智能体调度；停止操作仍依赖 DSH 既有 `remote.session.*` 与 `remote.subagents.interruptByUser`，保留原有小竞态窗口。子会话停止只依据父会话 `subagentCatalog` 的实时运行状态，未使用未确认暴露给 Client 的 `listDescendants`。
- 没有自动发布 npm、没有创建 GitHub Release 或推送提交。
