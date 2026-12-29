/**
 * dsh-session-sidebar — daily session sidebar, in-progress dock, and native
 * Session Control settings page for DeepSeek Harness 0.3.x.
 *
 * The browser bundle is hand-written so the package has no build step and no
 * runtime dependencies. React, react-dom, and the native UI primitives come
 * from the host's shared module table.
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-sidebar',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const P = require('@deepseek-ai/dsh-client-ui-primitives/client')
    const h = React.createElement
    const Fragment = React.Fragment
    const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = React
    const { createPortal } = ReactDOM
    const {
      Button,
      Switch,
      SegmentedControl,
      Menu,
      Modal,
      Toast,
      IconArchiveOutlineRegular,
      IconCheckCircleOutlineRegular,
      IconCheckOutlineRegular,
      IconChevronDownOutlineRegular,
      IconClockOutlineRegular,
      IconEllipsisOutlineRegular,
      IconFolderCloseRegular,
      IconFolderOpenRegular,
      IconPinFillRegular,
      IconPinOutlineRegular,
      IconPlayOutlineRegular,
      IconMailUnreadOutlineRegular,
      IconStopFillRegular,
      IconTrashOutlineRegular,
      IconWorkspaceTreeOutlineRegular,
      IconUnarchiveOutlineRegular,
    } = P

    const NS = 'sessionControl'
    const CONFIG_ID = 'session-control'
    const STORAGE = {
      view: 'dsh-session-control:view:v1',
      folders: 'dsh-session-control:folders:v1',
      dock: 'dsh-session-control:dock:v1',
      firstSeen: 'dsh-session-control:first-seen:v1',
      visited: 'dsh-session-control:visited:v1',
      unread: 'dsh-session-control:unread:v1',
      annotations: 'dsh-session-control:annotations:v1',
    }

    const DEFAULTS = Object.freeze({
      enabled: true,
      compact: false,
      displayDensity: 'comfortable',
      showSessionBranch: true,
      animations: true,
      showFilters: true,
      showCounts: true,
      showViewSwitch: true,
      showSortMenu: true,
      timeGroupsMode: 'all',
      timeGroupsRecent: true,
      timeGroupsSingle: true,
      timeGroupsCollapsible: true,
      timeGroupToday: true,
      timeGroupYesterday: false,
      timeGroupWeek: true,
      timeGroupMonth: false,
      timeGroupEarlier: true,
      sessionTimeDisplay: 'smart',
      timeGroupsHideRowTime: true,
      sessionSearch: true,
      locateCurrentSession: true,
      locateSwitchWorkspace: true,
      locateExpandCollapsed: true,
      showWorkspaceName: true,
      nestSubfolderWorkspaces: true,
      showUpdatedAt: true,
      completionUnread: true,
      pinSessions: true,
      pinMode: 'global',
      pinShowWorkspace: true,
      pinDragSort: true,
      pinPersistCollapsed: true,
      pinHideDuplicates: true,
      pinMaxHeight: 'auto',
      pinWorkspaces: true,
      pinKeepGlobalDuplicates: false,
      collapseWorkspaces: true,
      collapseIndividualWorkspaces: true,
      collapseFunctions: true,
      collapsePlugins: true,
      collapsePinned: true,
      collapseDock: true,
      rememberCollapsed: true,
      dockEnabled: true,
      dockCounts: true,
      dockPersistCollapsed: true,
      stopSession: true,
      confirmStop: true,
      hideUnavailableStop: true,
      stableOrder: true,
      rememberScroll: true,
    })

    const PIN_MODES = Object.freeze(['global', 'workspace', 'auto'])
    const DENSITY_MODES = Object.freeze(['comfortable', 'compact'])
    const PIN_MAX_HEIGHTS = Object.freeze(['auto', '120', '180', '260'])
    const TIME_GROUPS_MODES = Object.freeze(['off', 'recent', 'recent-single', 'single', 'all'])
    const TIME_GROUPS_MODE_OPTIONS = Object.freeze(['off', 'recent', 'recent-single', 'all'])
    const TIME_GROUP_DIMENSIONS = Object.freeze([
      { bucket: 'today', key: 'timeGroupToday', titleKey: 'timeGroup.today' },
      { bucket: 'yesterday', key: 'timeGroupYesterday', titleKey: 'timeGroup.yesterday' },
      { bucket: 'week', key: 'timeGroupWeek', titleKey: 'timeGroup.week' },
      { bucket: 'month', key: 'timeGroupMonth', titleKey: 'timeGroup.month' },
      { bucket: 'earlier', key: 'timeGroupEarlier', titleKey: 'timeGroup.earlier' },
    ])
    const TIME_DIMENSION_KEYS = Object.freeze(Object.fromEntries(TIME_GROUP_DIMENSIONS.map(item => [item.bucket, item.key])))
    const SESSION_TIME_DISPLAY_MODES = Object.freeze(['smart', 'always', 'never', 'hover'])
    const PIN_MAX_HEIGHT_CSS = Object.freeze({
      auto: 'min(32vh, 220px)',
      '120': '120px',
      '180': '180px',
      '260': '260px',
    })
    const SORT_MODES = Object.freeze(['updated', 'visited', 'created', 'manual'])
    const ARCHIVED_FILTERS = Object.freeze(['hide', 'show', 'only'])
    const TIME_GROUP_BUCKETS = Object.freeze(['today', 'yesterday', 'week', 'month', 'earlier'])
    const TIME_GROUP_TITLE_KEYS = Object.freeze({
      today: 'timeGroup.today',
      yesterday: 'timeGroup.yesterday',
      week: 'timeGroup.week',
      month: 'timeGroup.month',
      earlier: 'timeGroup.earlier',
    })
    const EMPTY_PINNED_IDS = Object.freeze([])
    const UNDO_TOAST_MS = 8000

    const SETTINGS_MASTER_ITEM = Object.freeze({
      key: 'enabled', labelKey: 'setting.enabled', descKey: 'setting.enabledDesc',
    })

    const SETTINGS_CATEGORIES = Object.freeze([
      {
        id: 'list',
        titleKey: 'settings.category.list',
        items: Object.freeze([
          { key: 'sidebarMode', special: 'sidebarMode', labelKey: 'setting.sidebarMode' },
          {
            key: 'displayDensity', type: 'select', labelKey: 'setting.displayDensity', descKey: 'setting.displayDensityDesc',
            options: [
              { value: 'comfortable', labelKey: 'setting.displayDensityComfortable' },
              { value: 'compact', labelKey: 'setting.displayDensityCompact' },
            ],
          },
          { key: 'showViewSwitch', labelKey: 'setting.showViewSwitch', descKey: 'setting.showViewSwitchDesc' },
          { key: 'showSortMenu', labelKey: 'setting.showSortMenu', descKey: 'setting.showSortMenuDesc' },
          { key: 'showWorkspaceName', labelKey: 'setting.showWorkspaceName', descKey: 'setting.showWorkspaceNameDesc' },
          { key: 'nestSubfolderWorkspaces', labelKey: 'setting.nestSubfolderWorkspaces', descKey: 'setting.nestSubfolderWorkspacesDesc' },
          { key: 'showFilters', labelKey: 'setting.showFilters', descKey: 'setting.showFiltersDesc' },
          {
            key: 'showCounts', labelKey: 'setting.showCounts', descKey: 'setting.showCountsDesc',
            child: true, visible: config => config.showFilters !== false,
          },
          {
            key: 'timeGroupsMode', type: 'select', labelKey: 'setting.timeGroupsMode', descKey: 'setting.timeGroupsModeDesc',
            options: [
              { value: 'off', labelKey: 'setting.timeGroupsModeOff' },
              { value: 'recent', labelKey: 'setting.timeGroupsModeRecent' },
              { value: 'recent-single', labelKey: 'setting.timeGroupsModeRecentSingle' },
              { value: 'all', labelKey: 'setting.timeGroupsModeAll' },
            ],
            legacyOption: { value: 'single', labelKey: 'setting.timeGroupsModeLegacySingle' },
          },
          {
            key: 'timeGroupDimensions', special: 'timeGroupDimensions',
            labelKey: 'setting.timeGroupDimensions', descKey: 'setting.timeGroupDimensionsDesc',
            child: true, visible: config => config.timeGroupsMode !== 'off',
          },
          {
            key: 'timeGroupsCollapsible', labelKey: 'setting.timeGroupsCollapsible', descKey: 'setting.timeGroupsCollapsibleDesc',
            child: true, visible: config => config.timeGroupsMode !== 'off',
          },
          {
            key: 'sessionTimeDisplay', type: 'select', labelKey: 'setting.sessionTimeDisplay', descKey: 'setting.sessionTimeDisplayDesc',
            options: [
              { value: 'smart', labelKey: 'setting.sessionTimeSmart' },
              { value: 'always', labelKey: 'setting.sessionTimeAlways' },
              { value: 'never', labelKey: 'setting.sessionTimeNever' },
              { value: 'hover', labelKey: 'setting.sessionTimeHover' },
            ],
          },
          { key: 'showSessionBranch', labelKey: 'setting.showSessionBranch', descKey: 'setting.showSessionBranchDesc' },
          { key: 'collapseWorkspaces', labelKey: 'setting.collapseWorkspaces', descKey: 'setting.collapseWorkspacesDesc' },
          { key: 'collapseIndividualWorkspaces', labelKey: 'setting.collapseIndividualWorkspaces', descKey: 'setting.collapseIndividualWorkspacesDesc' },
          { key: 'collapseFunctions', labelKey: 'setting.collapseFunctions', descKey: 'setting.collapseFunctionsDesc' },
          { key: 'collapsePlugins', labelKey: 'setting.collapsePlugins', descKey: 'setting.collapsePluginsDesc' },
          {
            key: 'collapsePinned', labelKey: 'setting.collapsePinned', descKey: 'setting.collapsePinnedDesc',
            visible: config => config.pinSessions !== false,
          },
          {
            key: 'collapseDock', labelKey: 'setting.collapseDock', descKey: 'setting.collapseDockDesc',
            visible: config => config.dockEnabled !== false,
          },
          { key: 'rememberCollapsed', labelKey: 'setting.rememberCollapsed', descKey: 'setting.rememberCollapsedDesc' },
        ]),
      },
      {
        id: 'pins',
        titleKey: 'settings.category.pins',
        items: Object.freeze([
          { key: 'pinSessions', labelKey: 'setting.pinSessions', descKey: 'setting.pinSessionsDesc' },
          {
            key: 'pinMode', type: 'select', labelKey: 'setting.pinMode', descKey: 'setting.pinModeDesc',
            child: true, visible: config => config.pinSessions !== false,
            options: [
              { value: 'global', labelKey: 'setting.pinModeGlobal' },
              { value: 'workspace', labelKey: 'setting.pinModeWorkspace' },
              { value: 'auto', labelKey: 'setting.pinModeAuto' },
            ],
          },
          {
            key: 'pinWorkspaces', labelKey: 'setting.pinWorkspaces', descKey: 'setting.pinWorkspacesDesc',
            child: true, visible: config => config.pinSessions !== false,
          },
          {
            key: 'pinDragSort', labelKey: 'setting.pinDragSort', descKey: 'setting.pinDragSortDesc',
            child: true, visible: config => config.pinSessions !== false,
          },
          {
            key: 'pinShowWorkspace', labelKey: 'setting.pinShowWorkspace', descKey: 'setting.pinShowWorkspaceDesc',
            child: true, visible: config => config.pinSessions !== false,
          },
          {
            key: 'pinKeepGlobalDuplicates', labelKey: 'setting.pinKeepGlobalDuplicates', descKey: 'setting.pinKeepGlobalDuplicatesDesc',
            child: true, visible: config => config.pinSessions !== false,
          },
          {
            key: 'pinMaxHeight', type: 'select', labelKey: 'setting.pinMaxHeight', descKey: 'setting.pinMaxHeightDesc',
            child: true, visible: config => config.pinSessions !== false,
            options: [
              { value: 'auto', labelKey: 'setting.pinMaxHeightAuto' },
              { value: '120', labelKey: 'setting.pinMaxHeight120' },
              { value: '180', labelKey: 'setting.pinMaxHeight180' },
              { value: '260', labelKey: 'setting.pinMaxHeight260' },
            ],
          },
          {
            key: 'pinPersistCollapsed', labelKey: 'setting.pinPersistCollapsed', descKey: 'setting.pinPersistCollapsedDesc',
            child: true, visible: config => config.pinSessions !== false && config.collapsePinned !== false && config.rememberCollapsed !== false,
          },
        ]),
      },
      {
        id: 'quick',
        titleKey: 'settings.category.quick',
        items: Object.freeze([
          { key: 'locateCurrentSession', labelKey: 'setting.locateCurrentSession', descKey: 'setting.locateCurrentSessionDesc' },
          {
            key: 'locateSwitchWorkspace', labelKey: 'setting.locateSwitchWorkspace', descKey: 'setting.locateSwitchWorkspaceDesc',
            child: true, visible: config => config.locateCurrentSession !== false,
          },
          {
            key: 'locateExpandCollapsed', labelKey: 'setting.locateExpandCollapsed', descKey: 'setting.locateExpandCollapsedDesc',
            child: true, visible: config => config.locateCurrentSession !== false,
          },
          { key: 'sessionSearch', labelKey: 'setting.sessionSearch', descKey: 'setting.sessionSearchDesc' },
          { key: 'stopSession', labelKey: 'setting.stopSession', descKey: 'setting.stopSessionDesc' },
          {
            key: 'confirmStop', labelKey: 'setting.confirmStop', descKey: 'setting.confirmStopDesc',
            child: true, visible: config => config.stopSession !== false,
          },
          {
            key: 'hideUnavailableStop', labelKey: 'setting.hideUnavailableStop', descKey: 'setting.hideUnavailableStopDesc',
            child: true, visible: config => config.stopSession !== false,
          },
        ]),
      },
      {
        id: 'advanced',
        titleKey: 'settings.category.advanced',
        items: Object.freeze([
          { key: 'dockEnabled', labelKey: 'setting.dockEnabled', descKey: 'setting.dockEnabledDesc' },
          {
            key: 'dockCounts', labelKey: 'setting.dockCounts', descKey: 'setting.dockCountsDesc',
            child: true, visible: config => config.dockEnabled !== false,
          },
          {
            key: 'dockPersistCollapsed', labelKey: 'setting.dockPersistCollapsed', descKey: 'setting.dockPersistCollapsedDesc',
            child: true, visible: config => config.dockEnabled !== false && config.collapseDock !== false && config.rememberCollapsed !== false,
          },
          { key: 'completionUnread', labelKey: 'setting.completionUnread', descKey: 'setting.completionUnreadDesc' },
          { key: 'stableOrder', labelKey: 'setting.stableOrder', descKey: 'setting.stableOrderDesc' },
          { key: 'rememberScroll', labelKey: 'setting.rememberScroll', descKey: 'setting.rememberScrollDesc' },
          { key: 'animations', labelKey: 'setting.animations', descKey: 'setting.animationsDesc' },
        ]),
      },
    ])
    const HIDDEN_CONFIG_KEYS = Object.freeze([
      'timeGroupsRecent', 'timeGroupsSingle', 'timeGroupsHideRowTime', 'showUpdatedAt', 'pinHideDuplicates', 'compact',
    ])
    const SETTINGS_GROUPS = SETTINGS_CATEGORIES
    const CONFIG_FIELDS = Object.freeze([
      SETTINGS_MASTER_ITEM,
      ...SETTINGS_CATEGORIES.flatMap(group => group.items.filter(item => item.key !== 'sidebarMode' && !item.special)),
      ...TIME_GROUP_DIMENSIONS.map(item => ({ key: item.key })),
      ...HIDDEN_CONFIG_KEYS.map(key => ({ key })),
    ])

    const DICTS = {
      zh: {
        'settings.title': 'Session Control',
        'settings.subtitle': '会话列表、置顶、快捷操作与高级选项的统一设置。',
        'settings.loading': '正在读取配置…',
        'settings.unavailable': '当前环境未提供 Session Control 配置。',
        'settings.readOnly': '当前配置为只读，无法保存修改。',
        'settings.saveFailed': '保存失败，请重试。',
        'settings.resetDone': '已恢复默认设置。',
        'settings.resetFailed': '恢复默认设置失败，请重试。',
        'settings.categoriesLabel': '设置分类',
        'settings.category.list': '会话列表',
        'settings.category.pins': '置顶',
        'settings.category.quick': '快捷操作',
        'settings.category.advanced': '高级',
        'setting.sidebarMode': '侧栏模式',
        'setting.sidebarModeDesc': '当前使用增强会话侧栏，可在这里切换到 DSH 原生工作区浏览器。',
        'setting.sidebarModeNativeDesc': '当前使用 DSH 原生工作区浏览器，可在这里恢复增强会话侧栏。',
        'group.basic': '基础设置',
        'group.list': '会话列表',
        'group.pins': '置顶管理',
        'group.collapse': '区域折叠',
        'group.dock': '进行中会话坞',
        'group.stop': '会话停止操作',
        'group.config': '配置管理',
        'setting.enabled': '插件总开关',
        'setting.enabledDesc': '关闭后恢复 DSH 原生侧栏，并保留全部偏好。',
        'setting.compact': '紧凑显示',
        'setting.compactDesc': '缩小行高与字号，让侧栏容纳更多会话。',
        'setting.displayDensity': '显示密度',
        'setting.displayDensityDesc': '调整会话行高、标题字号和留白节奏；默认使用舒适模式。',
        'setting.displayDensityComfortable': '舒适模式',
        'setting.displayDensityCompact': '紧凑模式',
        'setting.animations': '界面动画',
        'setting.animationsDesc': '允许筛选、折叠与菜单的过渡动画。',
        'setting.showFilters': '顶部状态筛选栏',
        'setting.showFiltersDesc': '显示全部、运行中、待确认、未读四个筛选。',
        'setting.showCounts': '筛选栏数量统计',
        'setting.showCountsDesc': '在筛选项与会话坞标题中显示数量。',
        'setting.showViewSwitch': '快捷视图切换',
        'setting.showViewSwitchDesc': '在更多菜单中提供按工作区分组或全局平铺。',
        'setting.showSortMenu': '快捷排序菜单',
        'setting.showSortMenuDesc': '在更多菜单中提供最近活动或创建时间排序。',
        'setting.timeGroupsMode': '时间分组',
        'setting.timeGroupsModeDesc': '按本地时间将普通会话分组；全局置顶独立，工作区内置顶固定在对应列表顶部。',
        'setting.timeGroupsModeOff': '关闭',
        'setting.timeGroupsModeRecent': '仅最近会话',
        'setting.timeGroupsModeRecentSingle': '最近会话及单独工作区',
        'setting.timeGroupsModeAll': '所有视图',
        'setting.timeGroupsModeLegacySingle': '仅单独工作区（旧版）',
        'setting.timeGroupDimensions': '时间维度',
        'setting.timeGroupDimensionsDesc': '默认按 今天 / 本周 / 更早 三段分组。启用 昨天 / 本月 可拆出独立区间；关闭 昨天 时并入本周，关闭 本月 时并入更早。关闭 今天 / 本周 / 更早 会隐藏该区间，置顶会话不受影响；至少保留一个维度。',
        'setting.timeGroupDimensionsKeepOne': '至少保留一个时间维度',
        'setting.sessionTimeDisplay': '会话时间',
        'setting.sessionTimeDisplayDesc': '智能模式在时间分组内隐藏重复时间并保留悬停提示；其他模式可独立于时间分组设置。',
        'setting.showSessionBranch': '分支标识',
        'setting.showSessionBranchDesc': '在会话行右侧显示当前分支；没有分支信息的会话不占位。',
        'setting.sessionTimeSmart': '智能显示',
        'setting.sessionTimeAlways': '始终显示',
        'setting.sessionTimeNever': '始终隐藏',
        'setting.sessionTimeHover': '悬停显示',
        'setting.timeGroupsRecent': '最近会话视图启用时间分组',
        'setting.timeGroupsRecentDesc': '按当前排序时间将最近会话分为今天、本周、更早；可在时间维度中启用昨天或本月拆出更多标题。',
        'setting.timeGroupsSingle': '单独工作区启用时间分组',
        'setting.timeGroupsSingleDesc': '在单独工作区列表中按当前排序时间分组显示普通会话。',
        'setting.timeGroupsCollapsible': '允许折叠时间分组',
        'setting.timeGroupsCollapsibleDesc': '点击时间分组标题可独立折叠或展开该分组。',
        'setting.timeGroupsHideRowTime': '隐藏会话行重复时间',
        'setting.timeGroupsHideRowTimeDesc': '时间分组启用时隐藏行内重复的更新时间；悬停仍可查看具体时间。',
        'group.locate': '当前会话定位',
        'setting.locateCurrentSession': '启用当前会话定位按钮',
        'setting.locateCurrentSessionDesc': '在工作区工具栏显示定位按钮，用于查找当前聊天中打开的会话。',
        'setting.locateSwitchWorkspace': '定位时自动切换工作区',
        'setting.locateSwitchWorkspaceDesc': '当前会话不属于当前工作区时，允许定位时自动切换。',
        'setting.locateExpandCollapsed': '定位时自动展开折叠区域',
        'setting.locateExpandCollapsedDesc': '目标会话位于折叠的分组、工作区列表或置顶区域时，自动展开后再定位。',
        'locate.label': '定位当前会话',
        'toast.locateBlockedWorkspace': '当前会话在其他工作区；已关闭定位时自动切换工作区。',
        'toast.locateBlockedCollapsed': '目标会话位于折叠区域；已关闭定位时自动展开。',
        'toast.locateBlockedTimeDimension': '当前会话所在的时间维度已关闭；请在会话列表设置中启用。',
        'toast.locateNotFound': '未找到当前会话的位置。',
        'setting.showWorkspaceName': '显示所属工作区',
        'setting.showWorkspaceNameDesc': '在会话行与会话坞行中显示所属工作区。',
        'setting.nestSubfolderWorkspaces': '嵌套子文件夹工作区',
        'setting.nestSubfolderWorkspacesDesc': '当一个工作区的目录位于另一个工作区目录内时，将子工作区缩进显示在其父工作区下方。关闭后所有工作区保持平级。',
        'setting.showUpdatedAt': '显示更新时间',
        'setting.showUpdatedAtDesc': '在会话行与会话坞行中显示最近更新时间。',
        'setting.completionUnread': '完成未读提醒',
        'setting.completionUnreadDesc': '会话在后台完成后保留未读标记，刷新后仍可看到。',
        'setting.pinSessions': '启用置顶',
        'setting.pinSessionsDesc': '关闭后隐藏置顶区域与入口，但保留已有置顶记录，重新启用后自动恢复。',
        'setting.pinMode': '默认置顶范围',
        'setting.pinModeDesc': '默认置顶范围：全局、工作区或自动推荐。它只决定置顶操作时的初始选项，仍可在每次置顶时手动选择其他范围。',
        'setting.pinModeGlobal': '全局置顶',
        'setting.pinModeWorkspace': '工作区内置顶',
        'setting.pinModeAuto': '自动推荐',
        'setting.pinShowWorkspace': '置顶行显示所属工作区',
        'setting.pinShowWorkspaceDesc': '在置顶会话副标题中显示所属工作区名称，与更新时间用分隔点连接。',
        'setting.pinDragSort': '拖拽排序',
        'setting.pinDragSortDesc': '拖动置顶会话调整置顶顺序；置顶顺序独立于普通会话排序。',
        'setting.pinPersistCollapsed': '记住置顶区域折叠',
        'setting.pinPersistCollapsedDesc': '刷新或重启后恢复全局置顶区域的折叠状态。',
        'setting.pinHideDuplicates': '隐藏普通列表中的重复置顶会话',
        'setting.pinHideDuplicatesDesc': '全局置顶模式下，默认从普通列表隐藏已置顶会话，避免同一会话重复出现；关闭后普通列表仍保留。',
        'setting.pinKeepGlobalDuplicates': '在普通列表中保留全局置顶会话',
        'setting.pinKeepGlobalDuplicatesDesc': '关闭时全局置顶会话仅显示在顶部全局置顶区域；开启后还会保留在所属工作区、最近会话及单独工作区等普通列表中。',
        'setting.pinMaxHeight': '全局置顶区域最大高度',
        'setting.pinMaxHeightDesc': '限制全局置顶区域高度；超出后在置顶区域内独立滚动。',
        'setting.pinMaxHeightAuto': '自动限制',
        'setting.pinMaxHeight120': '120 px',
        'setting.pinMaxHeight180': '180 px',
        'setting.pinMaxHeight260': '260 px',
        'pin.scopeLabel': '置顶范围',
        'pin.scopeWorkspace': '项目',
        'pin.scopeGlobal': '全局',
        'pin.dropGlobal': '拖到此处设为全局置顶',
        'setting.pinWorkspaces': '全局工作区置顶',
        'setting.pinWorkspacesDesc': '允许把常用工作区固定在分组列表顶部。',
        'setting.collapseWorkspaces': '启用工作区区域折叠',
        'setting.collapseWorkspacesDesc': '在工作区列表上方显示折叠箭头，可整体折叠所有工作区与会话。',
        'setting.collapseIndividualWorkspaces': '启用独立工作区折叠',
        'setting.collapseIndividualWorkspacesDesc': '允许单独折叠每个工作区、文件夹及其会话列表。',
        'setting.collapseFunctions': '启用功能区域折叠',
        'setting.collapseFunctionsDesc': '在原生全局面板列表旁显示折叠箭头，可整体收起功能入口。',
        'setting.collapsePlugins': '启用插件区域折叠',
        'setting.collapsePluginsDesc': '在底部第三方插件入口上方显示折叠箭头；折叠时保留插件组件与注册槽位。',
        'setting.collapsePinned': '启用置顶区域折叠',
        'setting.collapsePinnedDesc': '允许独立折叠置顶会话区域。',
        'setting.collapseDock': '启用进行中会话坞折叠',
        'setting.collapseDockDesc': '允许独立折叠进行中会话坞；关闭后会话坞始终展开。',
        'setting.rememberCollapsed': '记住折叠状态',
        'setting.rememberCollapsedDesc': '自动保存各区域与每个工作区的折叠状态，刷新或重启后恢复。',
        'setting.dockEnabled': '进行中会话坞',
        'setting.dockEnabledDesc': '在侧栏底部动作区显示进行中、待确认与未读会话。',
        'setting.dockCounts': '显示会话坞数量统计',
        'setting.dockCountsDesc': '在会话坞标题中显示运行中、待确认、未读数量。',
        'setting.dockPersistCollapsed': '记住会话坞折叠状态',
        'setting.dockPersistCollapsedDesc': '刷新后保持会话坞的展开或折叠状态。',
        'setting.stopSession': '右键停止操作',
        'setting.stopSessionDesc': '在会话右键菜单中提供停止会话的操作；停止会话会同时停止主会话及其全部子智能体。',
        'setting.confirmStop': '停止前二次确认',
        'setting.confirmStopDesc': '执行任何停止操作前显示确认对话框，明确目标会话和停止范围。',
        'setting.hideUnavailableStop': '隐藏不可用的停止项',
        'setting.hideUnavailableStopDesc': '根据真实运行状态隐藏不可用项；关闭后改为显示为禁用项。',
        'setting.reset': '恢复默认设置',
        'setting.resetDesc': '清除本插件的用户覆盖，恢复全部默认值。',
        'setting.sessionSearch': '会话搜索',
        'setting.sessionSearchDesc': '在工具栏显示会话搜索（标题、工作区名与聊天内容）；关闭后不显示搜索控件，原生搜索仍可使用。',
        'setting.stableOrder': '列表顺序稳定模式',
        'setting.stableOrderDesc': '后台任务更新时间变化时不跳动已有行；切换排序、视图、筛选、搜索或当前会话时重新排序。',
        'setting.rememberScroll': '滚动位置记忆',
        'setting.rememberScrollDesc': '在当前插件会话内记住每个工作区与视图的滚动位置；关闭后切换列表回到顶部。',
        'filter.all': '全部',
        'filter.running': '运行中',
        'filter.pending': '待确认',
        'filter.unread': '未读',
        'filter.short.all': '全部',
        'filter.short.running': '运行',
        'filter.short.pending': '确认',
        'filter.short.unread': '未读',
        'filter.favorite': '收藏',
        'filter.todo': '待办',
        'filter.short.favorite': '收藏',
        'filter.short.todo': '待办',
        'filter.label': '会话状态筛选',
        'view.label': '会话视图切换',
        'view.workspace': '工作区',
        'view.recent': '最近会话',
        'view.toggleHint': '当前：{current} · 点击切换到{target}',
        'more.label': '更多操作',
        'more.view': '视图',
        'more.grouped': '按工作区分组',
        'more.flat': '全局平铺',
        'more.sort': '排序',
        'more.updated': '最近活动时间',
        'more.visited': '最近访问时间',
        'more.created': '创建时间',
        'more.manual': '手动排序',
        'more.archivedFilter': '归档显示',
        'archive.filter.hide': '隐藏已归档',
        'archive.filter.show': '显示已归档',
        'archive.filter.only': '仅显示已归档',
        'more.newFolder': '新建文件夹',
        'more.archived': '已归档会话',
        'more.multiSelect': '多选模式',
        'more.exitMultiSelect': '退出多选模式',
        'more.settings': '会话侧栏设置',
        'workspace.all': '全部工作区',
        'workspace.add': '添加工作区…',
        'workspace.switch': '切换工作区',
        'workspace.searchLabel': '搜索工作区标题或路径',
        'workspace.searchEmpty': '没有匹配的工作区',
        'workspace.ungrouped': '未分组',
        'workspace.defaultName': '默认工作区',
        'workspace.pin': '置顶工作区',
        'workspace.unpin': '取消置顶工作区',
        'workspace.newSession': '在「{name}」新建会话',
        'workspace.manage': '管理工作区…',
        'pinned.title': '全局置顶',
        'region.workspaces': '工作区',
        'region.functions': '功能',
        'region.plugins': '插件',
        'region.collapse': '折叠{title}',
        'region.expand': '展开{title}',
        'folder.newTitle': '新建文件夹',
        'folder.namePlaceholder': '文件夹名称',
        'folder.create': '创建',
        'folder.cancel': '取消',
        'folder.none': '移出文件夹',
        'folder.delete': '删除文件夹',
        'row.pin': '置顶会话',
        'row.unpin': '取消置顶',
        'row.more': '会话操作',
        'row.showMoreSessions': '显示更多',
        'row.showMoreAria': '显示更多剩余 {count} 个会话',
        'row.branchHint': '分支：{branch}',
        'row.archive': '归档会话',
        'row.unarchive': '恢复会话',
        'row.archived': '已归档',
        'row.rename': '重命名会话',
        'row.renameInput': '会话名称',
        'row.editAnnotations': '编辑标记…',
        'row.favorite': '收藏',
        'row.todo': '待办',
        'row.tagsHint': '标签：{tags}',
        'ann.title': '编辑标记',
        'ann.favorite': '收藏',
        'ann.todo': '待办',
        'ann.tagsLabel': '标签（中英文逗号分隔）',
        'ann.tagsPlaceholder': '例如：修复, 重点',
        'ann.noteLabel': '备注',
        'ann.notePlaceholder': '仅保存在本地，不会发送到会话内容。',
        'ann.hint': '{tags}/{maxTags} 个标签 · {note}/{maxNote} 字',
        'ann.overLimit': '超出限制：最多 {maxTags} 个标签、每标签 {maxTagLength} 字、备注 {maxNoteLength} 字。',
        'ann.clear': '清空标记',
        'ann.save': '保存',
        'row.moveToFolder': '移动到文件夹',
        'row.select': '选择会话',
        'session.new': '新会话',
        'state.running': '运行中',
        'state.subagent': '子智能体运行中',
        'state.approval': '等待审批',
        'state.plan': '计划待审',
        'state.answer': '等待回答',
        'state.done': '已完成',
        'dock.title': '进行中',
        'dock.empty': '暂无进行中',
        'dock.collapse': '收起会话坞',
        'dock.expand': '展开会话坞',
        'dock.running': '运行中',
        'dock.pending': '待确认',
        'dock.unread': '未读',
        'archive.title': '已归档会话',
        'archive.empty': '没有已归档会话',
        'archive.restore': '恢复',
        'archive.close': '关闭',
        'stop.session': '停止会话',
        'stop.sessionUnavailable': '停止会话（没有可停止的任务）',
        'stop.none': '没有可停止的运行任务。',
        'stop.failure': '停止操作失败',
        'stop.mainLabel': '主会话',
        'stop.queueLabel': '排队消息',
        'stop.subagentLabel': '子智能体',
        'stop.unknown': '未知错误',
        'stop.stopping': '正在停止…',
        'toast.stopping': '正在停止会话及其运行中的任务…',
        'confirm.sessionTitle': '停止会话？',
        'confirm.sessionDesc': '将停止「{title}」的主会话当前运行、清除该会话待处理的排队消息，并停止其 {n} 个子智能体。',
        'confirm.sessionDescNoSubagents': '将停止「{title}」的主会话当前运行，并清除该会话待处理的排队消息。',
        'confirm.sessionDescChildrenOnly': '「{title}」的主会话当前未运行；将停止其 {n} 个子智能体。',
        'confirm.stoppedSession': '已请求停止会话及其 {n} 个子智能体。',
        'confirm.stoppedSessionNoSubagents': '已请求停止会话并清除待处理队列。',
        'confirm.stoppedSessionChildrenOnly': '已请求停止该会话的 {n} 个子智能体。',
        'confirm.partialReasons': '停止完成，但有部分失败：{reasons}',
        'confirm.failedReasons': '停止失败：{reasons}',
        'confirm.cancel': '取消',
        'confirm.stop': '停止',
        'toast.pinFailed': '置顶失败，请重试。',
        'toast.unpinFailed': '取消置顶失败，请重试。',
        'toast.archiveFailed': '归档失败；运行中的会话需要先停止或等待完成。',
        'toast.unarchiveFailed': '恢复会话失败，请重试。',
        'toast.renameFailed': '重命名会话失败，请重试。',
        'toast.archivedNotOpenable': '已归档会话不能直接打开，请先恢复。',
        'toast.folderCreated': '已创建文件夹。',
        'toast.folderDeleted': '已删除文件夹，会话已回到工作区分组。',
        'toast.moved': '已移动会话。',
        'toast.workspaceAdded': '已添加工作区。',
        'toast.workspaceAddFailed': '添加工作区失败，请重试。',
        'toast.selectArchivePartial': '有 {n} 个会话未能归档；运行中的会话需要先停止或等待完成。',
        'toast.selectPinPartial': '有 {n} 个会话置顶失败，请重试。',
        'toast.multiSelectOn': '多选模式已开启，点击会话行进行选择。',
        'toast.multiSelectOff': '已退出多选模式。',
        'toast.pinnedGlobal': '已置顶到全局置顶区域。',
        'toast.pinnedWorkspace': '已置顶到工作区置顶区域。',
        'toast.pinUndone': '已撤销置顶。',
        'toast.undoUnavailable': '该会话已不再置顶，无需撤销。',
        'toast.undoFailed': '撤销置顶失败，请重试。',
        'toast.storageLoadFailed': '本地存储读取失败：受影响的项目本页更改暂不保存，也不会覆盖原有数据；恢复后请刷新页面。',
        'toast.storageWriteFailed': '本地保存暂时失败：受影响的项目本页可继续使用，后续更改会自动重试保存。',
        'toast.storageWriteRecovered': '本地保存已恢复。',
        'toast.scopeChangedGlobal': '已切换为全局置顶。',
        'toast.scopeChangedWorkspace': '已切换为工作区内置顶。',
        'toast.pinnedSelected': '已置顶 {n} 个会话。',
        'toast.pinnedSelectedGlobal': '已将 {n} 个会话置顶到全局置顶区域。',
        'toast.pinnedSelectedWorkspace': '已将 {n} 个会话置顶到工作区置顶区域。',
        'toast.startSessionFailed': '无法在该工作区新建会话，请重试。',
        'action.undo': '撤销',
        'time.justNow': '刚刚',
        'timeGroup.today': '今天',
        'timeGroup.yesterday': '昨天',
        'timeGroup.week': '本周',
        'timeGroup.month': '本月',
        'timeGroup.earlier': '更早',
        'time.minutes': '{n} 分钟前',
        'time.hours': '{n} 小时前',
        'time.days': '{n} 天前',
        'selection.selected': '已选 {n} 项',
        'selection.mode': '多选模式',
        'selection.selectAll': '全选',
        'selection.clear': '清空',
        'selection.archive': '归档',
        'selection.pin': '置顶',
        'selection.move': '移动到…',
        'selection.done': '完成',
        'empty.noSessions': '还没有会话',
        'empty.noMatch': '没有符合条件的会话',
        'empty.noArchived': '没有已归档会话',
        'empty.clearFilters': '清除筛选',
        'row.pinDefaultGlobal': '置顶到全局（默认范围）',
        'row.pinDefaultWorkspace': '置顶到工作区（默认范围）',
        'row.pinQuickGlobal': '置顶会话（默认：全局）',
        'row.pinQuickWorkspace': '置顶会话（默认：工作区）',
        'row.unpinScope': '取消置顶（当前：{scope}）',
        'row.pinGlobal': '置顶到全局',
        'row.pinWorkspace': '置顶到工作区',
        'row.pinUp': '置顶上移',
        'row.pinDown': '置顶下移',
        'row.updatedHint': '更新时间：{time}',
        'pin.currentGlobal': '全局置顶',
        'pin.currentWorkspace': '工作区内置顶',
        'pin.scopeOptionGlobal': '全局置顶',
        'pin.scopeOptionWorkspace': '工作区内置顶',
        'mode.switchNative': '切换到原生侧栏',
        'mode.nativeTitle': '正在使用原生侧栏',
        'mode.nativeDesc': '使用 DSH 原生工作区浏览器；扩展与原生视图选项保持原样。',
        'mode.crashedTitle': '增强侧栏未能显示',
        'mode.crashedDesc': '已恢复原生侧栏，原生功能可继续使用。',
        'mode.restoreEnhanced': '恢复增强侧栏',
        'mode.retryEnhanced': '重试增强侧栏',
        'mode.enhancedLabel': '增强会话侧栏',
        'search.open': '搜索会话',
        'search.close': '收起搜索',
        'search.placeholder': '搜索会话标题、工作区名或聊天内容…',
        'search.label': '会话搜索',
        'search.clear': '清除搜索内容',
        'search.pending': '正在搜索会话内容…',
        'search.hasMore': '还有更多匹配，请输入更具体的关键词',
        'search.error': '内容搜索暂时不可用，仅显示标题和工作区匹配。',
        'state.short.running': '运行中',
        'state.short.subagent': '子智能体',
        'state.short.approval': '待审批',
        'state.short.plan': '待审计划',
        'state.short.answer': '待回答',
        'state.short.done': '已完成',
        'hint.running': '运行',
        'hint.pending': '待确认',
        'hint.unread': '未读',
        'common.cancel': '取消',
        'common.close': '关闭',
      },
      en: {
        'settings.title': 'Session Control',
        'settings.subtitle': 'Session list, pins, quick actions, and advanced options in one compact place.',
        'settings.loading': 'Reading configuration…',
        'settings.unavailable': 'Session Control configuration is not available in this environment.',
        'settings.readOnly': 'Configuration is read-only; changes cannot be saved.',
        'settings.saveFailed': 'Could not save. Try again.',
        'settings.resetDone': 'Defaults restored.',
        'settings.resetFailed': 'Could not restore defaults. Try again.',
        'settings.categoriesLabel': 'Settings categories',
        'settings.category.list': 'Session list',
        'settings.category.pins': 'Pins',
        'settings.category.quick': 'Quick actions',
        'settings.category.advanced': 'Advanced',
        'setting.sidebarMode': 'Sidebar mode',
        'setting.sidebarModeDesc': 'Using the enhanced session sidebar. Switch to the native DSH workspace browser here.',
        'setting.sidebarModeNativeDesc': 'Using the native DSH workspace browser. Restore the enhanced session sidebar here.',
        'group.basic': 'Basics',
        'group.list': 'Session list',
        'group.pins': 'Pin management',
        'group.collapse': 'Region collapsing',
        'group.dock': 'In-progress dock',
        'group.stop': 'Session stop actions',
        'group.config': 'Configuration',
        'setting.enabled': 'Plugin enabled',
        'setting.enabledDesc': 'Turn off to restore the native DSH sidebar while keeping every preference.',
        'setting.compact': 'Compact display',
        'setting.compactDesc': 'Tighter rows and smaller type fit more sessions.',
        'setting.displayDensity': 'Display density',
        'setting.displayDensityDesc': 'Adjust row height, title size and spacing rhythm. Comfortable is the default.',
        'setting.displayDensityComfortable': 'Comfortable',
        'setting.displayDensityCompact': 'Compact',
        'setting.animations': 'Interface motion',
        'setting.animationsDesc': 'Allow transitions for filters, folds, and menus.',
        'setting.showFilters': 'Status filter bar',
        'setting.showFiltersDesc': 'Show All, Running, Pending, and Unread filters.',
        'setting.showCounts': 'Status counts',
        'setting.showCountsDesc': 'Show counts beside filters and in the dock header.',
        'setting.showViewSwitch': 'Grouped / flat view switch',
        'setting.showViewSwitchDesc': 'Offer workspace grouping or a global flat list in More.',
        'setting.showSortMenu': 'Quick sort menu',
        'setting.showSortMenuDesc': 'Offer last-updated, last-visited, or created-time sorting in More.',
        'setting.timeGroupsMode': 'Time groups',
        'setting.timeGroupsModeDesc': 'Group ordinary sessions by local time. Global pins stay separate and project pins stay above their list.',
        'setting.timeGroupsModeOff': 'Off',
        'setting.timeGroupsModeRecent': 'Recent view only',
        'setting.timeGroupsModeRecentSingle': 'Recent and single workspace',
        'setting.timeGroupsModeAll': 'All views',
        'setting.timeGroupsModeLegacySingle': 'Single workspace only (legacy)',
        'setting.timeGroupDimensions': 'Time dimensions',
        'setting.timeGroupDimensionsDesc': 'Defaults to Today / This week / Earlier. Enable Yesterday or This month to split out separate headings; with them off, yesterday folds into This week and this month folds into Earlier. Turning off Today, This week, or Earlier hides that range; pinned sessions are unaffected. Keep at least one bucket.',
        'setting.timeGroupDimensionsKeepOne': 'Keep at least one time dimension',
        'setting.sessionTimeDisplay': 'Session time',
        'setting.sessionTimeDisplayDesc': 'Smart hides repeated time inside time groups and keeps a hover hint; other modes are independent of time grouping.',
        'setting.showSessionBranch': 'Branch label',
        'setting.showSessionBranchDesc': 'Show the current branch on the right side of a session row; rows without branch metadata reserve no space.',
        'setting.sessionTimeSmart': 'Smart',
        'setting.sessionTimeAlways': 'Always show',
        'setting.sessionTimeNever': 'Always hide',
        'setting.sessionTimeHover': 'Show on hover',
        'setting.timeGroupsRecent': 'Group Recent view by time',
        'setting.timeGroupsRecentDesc': 'Group recent sessions into Today, This week, and Earlier using the active sort time; enable Yesterday or This month under Time dimensions to split out more headings.',
        'setting.timeGroupsSingle': 'Group single-workspace list by time',
        'setting.timeGroupsSingleDesc': 'Group ordinary sessions in single-workspace mode using the active sort time.',
        'setting.timeGroupsCollapsible': 'Allow collapsing time groups',
        'setting.timeGroupsCollapsibleDesc': 'Allow each time group heading to collapse or expand independently.',
        'setting.timeGroupsHideRowTime': 'Hide repeated row times',
        'setting.timeGroupsHideRowTimeDesc': 'Hide repeated updated times on rows inside time groups; hover still shows the exact update time.',
        'group.locate': 'Current session locator',
        'setting.locateCurrentSession': 'Enable locate-current button',
        'setting.locateCurrentSessionDesc': 'Show a locate button in the workspace toolbar for finding the session open in the current chat.',
        'setting.locateSwitchWorkspace': 'Switch workspace when locating',
        'setting.locateSwitchWorkspaceDesc': 'When the current session is in another workspace, allow locating it to switch to that workspace.',
        'setting.locateExpandCollapsed': 'Expand collapsed regions when locating',
        'setting.locateExpandCollapsedDesc': 'Allow locating to expand a collapsed group, workspace list, or pinned area before revealing the target.',
        'locate.label': 'Locate current session',
        'toast.locateBlockedWorkspace': 'The current session is in another workspace; automatic workspace switching is off.',
        'toast.locateBlockedCollapsed': 'The target session is inside a collapsed region; automatic expansion is off.',
        'toast.locateBlockedTimeDimension': 'The current session is in a disabled time dimension. Enable it in Session list settings first.',
        'toast.locateNotFound': 'Could not find the current session.',
        'setting.showWorkspaceName': 'Show owning workspace',
        'setting.showWorkspaceNameDesc': 'Show the owning workspace on session and dock rows.',
        'setting.nestSubfolderWorkspaces': 'Nest subfolder workspaces',
        'setting.nestSubfolderWorkspacesDesc': 'When one workspace directory is inside another workspace directory, indent the child workspace beneath its parent. Turn off to keep every workspace flat.',
        'setting.showUpdatedAt': 'Show updated time',
        'setting.showUpdatedAtDesc': 'Show the last-updated time on session and dock rows.',
        'setting.completionUnread': 'Completion unread reminders',
        'setting.completionUnreadDesc': 'Keep background completions marked unread across reloads.',
        'setting.pinSessions': 'Enable pins',
        'setting.pinSessionsDesc': 'Turning this off hides pin areas and entries while keeping existing pin records for when it is enabled again.',
        'setting.pinMode': 'Default pin scope',
        'setting.pinModeDesc': 'Default scope for a new pin action: global, workspace, or auto recommended from the current view. It only sets the initial choice and never restricts manual selection.',
        'setting.pinModeGlobal': 'Global pins',
        'setting.pinModeWorkspace': 'Within workspace',
        'setting.pinModeAuto': 'Auto recommend',
        'setting.pinShowWorkspace': 'Show workspace on pinned rows',
        'setting.pinShowWorkspaceDesc': 'Show the owning workspace name in the pinned subtitle, separated from the updated time by a dot.',
        'setting.pinDragSort': 'Drag to reorder',
        'setting.pinDragSortDesc': 'Drag pinned sessions to change pin order independently of ordinary sorting.',
        'setting.pinPersistCollapsed': 'Remember pinned-area fold',
        'setting.pinPersistCollapsedDesc': 'Restore the global pinned area expanded or collapsed state after reloads or restarts.',
        'setting.pinHideDuplicates': 'Hide pinned duplicates in ordinary lists',
        'setting.pinHideDuplicatesDesc': 'In global pin mode, hide pinned sessions from ordinary lists by default to avoid duplicates; turn off to keep them in the ordinary list too.',
        'setting.pinKeepGlobalDuplicates': 'Keep globally pinned sessions in ordinary lists',
        'setting.pinKeepGlobalDuplicatesDesc': 'Off: globally pinned sessions appear only in the top Global pins area. On: they also remain in their workspace, Recent and single-workspace lists.',
        'setting.pinMaxHeight': 'Global pinned area max height',
        'setting.pinMaxHeightDesc': 'Limit the height of the global pinned area; excess pinned sessions scroll inside it.',
        'setting.pinMaxHeightAuto': 'Auto limit',
        'setting.pinMaxHeight120': '120 px',
        'setting.pinMaxHeight180': '180 px',
        'setting.pinMaxHeight260': '260 px',
        'pin.scopeLabel': 'Pin scope',
        'pin.scopeWorkspace': 'Project',
        'pin.scopeGlobal': 'Global',
        'pin.dropGlobal': 'Drop here to pin globally',
        'setting.pinWorkspaces': 'Global workspace pins',
        'setting.pinWorkspacesDesc': 'Keep frequently used workspaces at the top of the grouped list.',
        'setting.collapseWorkspaces': 'Enable workspace region collapse',
        'setting.collapseWorkspacesDesc': 'Show a fold arrow above the workspace list to collapse all workspaces and sessions at once.',
        'setting.collapseIndividualWorkspaces': 'Enable per-workspace collapse',
        'setting.collapseIndividualWorkspacesDesc': 'Allow each workspace or folder and its session list to collapse independently.',
        'setting.collapseFunctions': 'Enable functions region collapse',
        'setting.collapseFunctionsDesc': 'Show a fold arrow beside the native global panels list to collapse the function entries.',
        'setting.collapsePlugins': 'Enable plugins region collapse',
        'setting.collapsePluginsDesc': 'Show a fold arrow above the bottom third-party plugin entries while keeping their components and slots mounted.',
        'setting.collapsePinned': 'Enable pinned region collapse',
        'setting.collapsePinnedDesc': 'Allow the pinned sessions region to collapse independently.',
        'setting.collapseDock': 'Enable in-progress dock collapse',
        'setting.collapseDockDesc': 'Allow the in-progress session dock to collapse independently; when off it stays expanded.',
        'setting.rememberCollapsed': 'Remember collapsed state',
        'setting.rememberCollapsedDesc': 'Automatically save region and per-workspace collapse state and restore it after reloads or restarts.',
        'setting.dockEnabled': 'In-progress dock',
        'setting.dockEnabledDesc': 'Show running, pending, and unread sessions above the sidebar footer.',
        'setting.dockCounts': 'Show dock counts',
        'setting.dockCountsDesc': 'Show running, pending, and unread counts in the dock header.',
        'setting.dockPersistCollapsed': 'Remember dock fold',
        'setting.dockPersistCollapsedDesc': 'Keep the dock expanded or collapsed across reloads.',
        'setting.stopSession': 'Right-click stop action',
        'setting.stopSessionDesc': 'Offer stopping a session in the session context menu; stopping a session also stops its main task and all of its subagents.',
        'setting.confirmStop': 'Confirm before stopping',
        'setting.confirmStopDesc': 'Show a confirmation dialog naming the target session and stop scope before any stop action.',
        'setting.hideUnavailableStop': 'Hide unavailable stop items',
        'setting.hideUnavailableStopDesc': 'Hide unavailable actions based on live state; turn off to show them disabled instead.',
        'setting.reset': 'Restore defaults',
        'setting.resetDesc': 'Clear this plugin\'s user overrides and restore every default.',
        'setting.sessionSearch': 'Session search',
        'setting.sessionSearchDesc': 'Show toolbar search for titles, workspace names, and chat content; when off, the search control is hidden and native search remains available.',
        'setting.stableOrder': 'Stable list order',
        'setting.stableOrderDesc': 'Keep established rows in place when background updates change timestamps; sorting, view, filter, search, workspace, or current-session changes establish a new order.',
        'setting.rememberScroll': 'Remember scroll positions',
        'setting.rememberScrollDesc': 'Remember each workspace and view scroll position while the plugin session stays mounted; when off, switching lists starts at the top.',
        'filter.all': 'All',
        'filter.running': 'Running',
        'filter.pending': 'Pending',
        'filter.unread': 'Unread',
        'filter.short.all': 'All',
        'filter.short.running': 'Running',
        'filter.short.pending': 'Pending',
        'filter.short.unread': 'Unread',
        'filter.favorite': 'Favorites',
        'filter.todo': 'To-do',
        'filter.short.favorite': 'Fav',
        'filter.short.todo': 'Todo',
        'filter.label': 'Session status filter',
        'view.label': 'Session view switch',
        'view.workspace': 'Workspaces',
        'view.recent': 'Recent',
        'view.toggleHint': 'Current: {current} · Click to switch to {target}',
        'more.label': 'More actions',
        'more.view': 'View',
        'more.grouped': 'Group by workspace',
        'more.flat': 'Flat global list',
        'more.sort': 'Sort',
        'more.updated': 'Last updated',
        'more.visited': 'Last visited',
        'more.created': 'Created time',
        'more.manual': 'Manual order',
        'more.archivedFilter': 'Archived filter',
        'archive.filter.hide': 'Hide archived',
        'archive.filter.show': 'Show archived',
        'archive.filter.only': 'Only archived',
        'more.newFolder': 'New folder',
        'more.archived': 'Archived sessions',
        'more.multiSelect': 'Multi-select',
        'more.exitMultiSelect': 'Exit multi-select',
        'more.settings': 'Session sidebar settings',
        'workspace.all': 'All workspaces',
        'workspace.add': 'Add workspace…',
        'workspace.switch': 'Switch workspace',
        'workspace.searchLabel': 'Search workspace titles or paths',
        'workspace.searchEmpty': 'No matching workspaces',
        'workspace.ungrouped': 'Ungrouped',
        'workspace.defaultName': 'Default workspace',
        'workspace.pin': 'Pin workspace',
        'workspace.unpin': 'Unpin workspace',
        'workspace.newSession': 'New session in “{name}”',
        'workspace.manage': 'Manage workspace…',
        'pinned.title': 'Global pins',
        'region.workspaces': 'Workspaces',
        'region.functions': 'Functions',
        'region.plugins': 'Plugins',
        'region.collapse': 'Collapse {title}',
        'region.expand': 'Expand {title}',
        'folder.newTitle': 'New folder',
        'folder.namePlaceholder': 'Folder name',
        'folder.create': 'Create',
        'folder.cancel': 'Cancel',
        'folder.none': 'Remove from folder',
        'folder.delete': 'Delete folder',
        'row.pin': 'Pin session',
        'row.unpin': 'Unpin',
        'row.more': 'Session actions',
        'row.showMoreSessions': 'Show more',
        'row.showMoreAria': 'Show {count} more sessions',
        'row.branchHint': 'Branch: {branch}',
        'row.archive': 'Archive session',
        'row.unarchive': 'Restore session',
        'row.archived': 'Archived',
        'row.rename': 'Rename session',
        'row.renameInput': 'Session name',
        'row.editAnnotations': 'Edit annotations…',
        'row.favorite': 'Favorite',
        'row.todo': 'To-do',
        'row.tagsHint': 'Tags: {tags}',
        'ann.title': 'Edit annotations',
        'ann.favorite': 'Favorite',
        'ann.todo': 'To-do',
        'ann.tagsLabel': 'Tags (comma-separated)',
        'ann.tagsPlaceholder': 'e.g. fix, focus',
        'ann.noteLabel': 'Note',
        'ann.notePlaceholder': 'Stored locally only; never sent as chat content.',
        'ann.hint': '{tags}/{maxTags} tags · {note}/{maxNote} chars',
        'ann.overLimit': 'Over the limit: at most {maxTags} tags, {maxTagLength} chars each, note up to {maxNoteLength} chars.',
        'ann.clear': 'Clear all',
        'ann.save': 'Save',
        'row.moveToFolder': 'Move to folder',
        'row.select': 'Select session',
        'session.new': 'New session',
        'state.running': 'Running',
        'state.subagent': 'Subagent running',
        'state.approval': 'Awaiting approval',
        'state.plan': 'Plan review',
        'state.answer': 'Awaiting answer',
        'state.done': 'Completed',
        'dock.title': 'In progress',
        'dock.empty': 'Nothing in progress',
        'dock.collapse': 'Collapse dock',
        'dock.expand': 'Expand dock',
        'dock.running': 'Running',
        'dock.pending': 'Pending',
        'dock.unread': 'Unread',
        'archive.title': 'Archived sessions',
        'archive.empty': 'No archived sessions',
        'archive.restore': 'Restore',
        'archive.close': 'Close',
        'stop.session': 'Stop session',
        'stop.sessionUnavailable': 'Stop session (nothing to stop)',
        'stop.none': 'Nothing is running to stop.',
        'stop.failure': 'Stop action failed',
        'stop.mainLabel': 'Main session',
        'stop.queueLabel': 'Queued messages',
        'stop.subagentLabel': 'Subagent',
        'stop.unknown': 'Unknown error',
        'stop.stopping': 'Stopping…',
        'toast.stopping': 'Stopping the session and its running tasks…',
        'confirm.sessionTitle': 'Stop session?',
        'confirm.sessionDesc': 'Stops the main session\'s active turn for “{title}”, clears its pending queued messages, and stops its {n} subagents.',
        'confirm.sessionDescNoSubagents': 'Stops the main session\'s active turn for “{title}” and clears its pending queued messages.',
        'confirm.sessionDescChildrenOnly': 'The main session of “{title}” is not running; stops its {n} subagents.',
        'confirm.stoppedSession': 'Requested stopping the session and its {n} subagents.',
        'confirm.stoppedSessionNoSubagents': 'Requested stopping the session and clearing pending queued work.',
        'confirm.stoppedSessionChildrenOnly': 'Requested stopping the {n} subagents of this session.',
        'confirm.partialReasons': 'Stop completed with partial failures: {reasons}',
        'confirm.failedReasons': 'Stop failed: {reasons}',
        'confirm.cancel': 'Cancel',
        'confirm.stop': 'Stop',
        'toast.pinFailed': 'Could not pin. Try again.',
        'toast.unpinFailed': 'Could not unpin. Try again.',
        'toast.archiveFailed': 'Could not archive; running sessions must stop or finish first.',
        'toast.unarchiveFailed': 'Could not restore the session. Try again.',
        'toast.renameFailed': 'Could not rename the session. Try again.',
        'toast.archivedNotOpenable': 'Archived sessions cannot be opened directly. Restore the session first.',
        'toast.folderCreated': 'Folder created.',
        'toast.folderDeleted': 'Folder deleted; its sessions returned to workspace groups.',
        'toast.moved': 'Session moved.',
        'toast.workspaceAdded': 'Workspace added.',
        'toast.workspaceAddFailed': 'Could not add the workspace. Try again.',
        'toast.selectArchivePartial': '{n} sessions could not be archived; running sessions must stop or finish first.',
        'toast.selectPinPartial': '{n} sessions could not be pinned. Try again.',
        'toast.multiSelectOn': 'Multi-select is on. Click session rows to select them.',
        'toast.multiSelectOff': 'Multi-select is off.',
        'toast.pinnedGlobal': 'Pinned to the global pins area.',
        'toast.pinnedWorkspace': 'Pinned to the workspace pins area.',
        'toast.pinUndone': 'Pin undone.',
        'toast.undoUnavailable': 'The session is no longer pinned; nothing to undo.',
        'toast.undoFailed': 'Could not undo the pin. Try again.',
        'toast.storageLoadFailed': 'Local storage read failed: affected items are not saved on this page and stored data is left untouched. Refresh after it is restored.',
        'toast.storageWriteFailed': 'Saving to local storage failed for now; affected items keep working and later changes retry automatically.',
        'toast.storageWriteRecovered': 'Local saving has recovered.',
        'toast.scopeChangedGlobal': 'Switched to a global pin.',
        'toast.scopeChangedWorkspace': 'Switched to a workspace pin.',
        'toast.pinnedSelected': 'Pinned {n} sessions.',
        'toast.pinnedSelectedGlobal': 'Pinned {n} sessions to the global pins area.',
        'toast.pinnedSelectedWorkspace': 'Pinned {n} sessions to the workspace pins area.',
        'toast.startSessionFailed': 'Could not start a new session in that workspace. Try again.',
        'action.undo': 'Undo',
        'time.justNow': 'just now',
        'timeGroup.today': 'Today',
        'timeGroup.yesterday': 'Yesterday',
        'timeGroup.week': 'This week',
        'timeGroup.month': 'This month',
        'timeGroup.earlier': 'Earlier',
        'time.minutes': '{n}m ago',
        'time.hours': '{n}h ago',
        'time.days': '{n}d ago',
        'selection.selected': '{n} selected',
        'selection.mode': 'Multi-select',
        'selection.selectAll': 'Select all',
        'selection.clear': 'Clear',
        'selection.archive': 'Archive',
        'selection.pin': 'Pin',
        'selection.move': 'Move to…',
        'selection.done': 'Done',
        'empty.noSessions': 'No sessions yet',
        'empty.noMatch': 'No sessions match this view',
        'empty.noArchived': 'No archived sessions',
        'empty.clearFilters': 'Clear filters',
        'row.pinDefaultGlobal': 'Pin to global (default scope)',
        'row.pinDefaultWorkspace': 'Pin to workspace (default scope)',
        'row.pinQuickGlobal': 'Pin session (default: Global)',
        'row.pinQuickWorkspace': 'Pin session (default: Workspace)',
        'row.unpinScope': 'Unpin (current: {scope})',
        'row.pinGlobal': 'Pin to global',
        'row.pinWorkspace': 'Pin to workspace',
        'row.pinUp': 'Move pin up',
        'row.pinDown': 'Move pin down',
        'row.updatedHint': 'Updated: {time}',
        'pin.currentGlobal': 'Global pin',
        'pin.currentWorkspace': 'Workspace pin',
        'pin.scopeOptionGlobal': 'Global pin',
        'pin.scopeOptionWorkspace': 'Workspace pin',
        'mode.switchNative': 'Switch to native sidebar',
        'mode.nativeTitle': 'Using the native sidebar',
        'mode.nativeDesc': 'Use DSH’s original workspace browser; extensions and native view options stay as they are.',
        'mode.crashedTitle': 'Enhanced sidebar could not render',
        'mode.crashedDesc': 'The native sidebar was restored, so native features keep working.',
        'mode.restoreEnhanced': 'Restore enhanced sidebar',
        'mode.retryEnhanced': 'Retry enhanced sidebar',
        'mode.enhancedLabel': 'Enhanced session sidebar',
        'search.open': 'Search sessions',
        'search.close': 'Close search',
        'search.placeholder': 'Search session titles, workspaces, or chat content…',
        'search.label': 'Session search',
        'search.clear': 'Clear search text',
        'search.pending': 'Searching session content…',
        'search.hasMore': 'More matches exist; refine your search to see them.',
        'search.error': 'Content search is unavailable; showing title and workspace matches only.',
        'state.short.running': 'Running',
        'state.short.subagent': 'Subagent',
        'state.short.approval': 'Approval',
        'state.short.plan': 'Plan',
        'state.short.answer': 'Answer',
        'state.short.done': 'Done',
        'hint.running': 'Run',
        'hint.pending': 'Pending',
        'hint.unread': 'Unread',
        'common.cancel': 'Cancel',
        'common.close': 'Close',
      },
    }

    function translate(key, vars, bound) {
      let text
      if (typeof bound === 'function') {
        try { text = bound(key) } catch { text = undefined }
      }
      if (typeof text !== 'string' || text === key) text = DICTS.zh[key] ?? DICTS.en[key] ?? key
      if (vars) {
        for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value))
      }
      return text
    }

    function undoNoticeExpired(notice, now = Date.now()) {
      return Boolean(notice?.undo && typeof notice.expiresAt === 'number' && now >= notice.expiresAt)
    }

    function hasExplicitNewField(raw, user, key) {
      if (user && typeof user === 'object') return Object.prototype.hasOwnProperty.call(user, key)
      return Boolean(raw && typeof raw === 'object'
        && Object.prototype.hasOwnProperty.call(raw, key)
        && raw[key] !== DEFAULTS[key])
    }

    function legacyTimeGroupsMode(config) {
      const recent = config.timeGroupsRecent !== false
      const single = config.timeGroupsSingle !== false
      if (recent && single) return 'recent-single'
      if (recent) return 'recent'
      if (single) return 'single'
      return 'off'
    }

    function hasExplicitLegacyTimeGroupPreference(raw, user) {
      if (user && typeof user === 'object') {
        return Object.prototype.hasOwnProperty.call(user, 'timeGroupsRecent')
          || Object.prototype.hasOwnProperty.call(user, 'timeGroupsSingle')
      }
      if (!raw || typeof raw !== 'object') return false
      const hasRecent = Object.prototype.hasOwnProperty.call(raw, 'timeGroupsRecent')
      const hasSingle = Object.prototype.hasOwnProperty.call(raw, 'timeGroupsSingle')
      if (!hasRecent && !hasSingle) return false
      return raw.timeGroupsRecent !== DEFAULTS.timeGroupsRecent || raw.timeGroupsSingle !== DEFAULTS.timeGroupsSingle
    }

    function resolvedTimeGroupsMode(config) {
      if (TIME_GROUPS_MODES.includes(config?.timeGroupsMode)) return config.timeGroupsMode
      return legacyTimeGroupsMode(config || {})
    }

    function rowTimeDisplayFor(config, inTimeGroup = false) {
      const mode = SESSION_TIME_DISPLAY_MODES.includes(config?.sessionTimeDisplay)
        ? config.sessionTimeDisplay
        : 'smart'
      if (mode === 'always') return 'show'
      if (mode === 'never') return 'never'
      if (mode === 'hover') return 'hover'
      return inTimeGroup ? 'smart-hidden' : 'show'
    }

    function normalizeConfig(value, user) {
      const next = { ...DEFAULTS }
      const raw = value && typeof value === 'object' ? value : {}
      if (value && typeof value === 'object') {
        for (const key of Object.keys(DEFAULTS)) {
          if (typeof DEFAULTS[key] === 'boolean') {
            if (typeof value[key] === 'boolean') next[key] = value[key]
          }
          else if (key === 'pinMode') {
            if (PIN_MODES.includes(value[key])) next[key] = value[key]
          }
          else if (key === 'pinMaxHeight') {
            if (PIN_MAX_HEIGHTS.includes(value[key])) next[key] = value[key]
          }
          else if (key === 'displayDensity') {
            if (DENSITY_MODES.includes(value[key])) next[key] = value[key]
          }
        }
      }
      if (!hasExplicitNewField(raw, user, 'pinKeepGlobalDuplicates')) {
        const legacyPinPreferenceExplicit = user && typeof user === 'object'
          ? Object.prototype.hasOwnProperty.call(user, 'pinHideDuplicates')
          : Boolean(raw && typeof raw === 'object'
            && Object.prototype.hasOwnProperty.call(raw, 'pinHideDuplicates')
            && raw.pinHideDuplicates !== DEFAULTS.pinHideDuplicates)
        if (legacyPinPreferenceExplicit) {
          next.pinKeepGlobalDuplicates = raw.pinHideDuplicates === false
        }
      }
      if (hasExplicitNewField(raw, user, 'displayDensity') && DENSITY_MODES.includes(raw.displayDensity)) {
        next.displayDensity = raw.displayDensity
      }
      else if (next.compact === true) {
        next.displayDensity = 'compact'
      }
      else {
        next.displayDensity = DEFAULTS.displayDensity
      }
      next.compact = next.displayDensity === 'compact'
      if (hasExplicitNewField(raw, user, 'timeGroupsMode') && TIME_GROUPS_MODES.includes(raw.timeGroupsMode)) {
        next.timeGroupsMode = raw.timeGroupsMode
      }
      else if (hasExplicitLegacyTimeGroupPreference(raw, user)) {
        next.timeGroupsMode = legacyTimeGroupsMode(next)
      }
      else if (TIME_GROUPS_MODES.includes(raw.timeGroupsMode)) {
        next.timeGroupsMode = raw.timeGroupsMode
      }
      else {
        next.timeGroupsMode = DEFAULTS.timeGroupsMode
      }
      if (hasExplicitNewField(raw, user, 'sessionTimeDisplay') && SESSION_TIME_DISPLAY_MODES.includes(raw.sessionTimeDisplay)) {
        next.sessionTimeDisplay = raw.sessionTimeDisplay
      }
      else if (next.showUpdatedAt === false) {
        next.sessionTimeDisplay = 'never'
      }
      else if (next.timeGroupsHideRowTime === false) {
        next.sessionTimeDisplay = 'always'
      }
      else {
        next.sessionTimeDisplay = 'smart'
      }
      return next
    }

    function pendingKind(kind) {
      const normalized = String(kind || '').toLowerCase()
      if (normalized.includes('plan')) return 'plan'
      if (normalized.includes('approval') || normalized.includes('permission')) return 'approval'
      return 'answer'
    }

    function runningChildIds(list, parentId, statuses) {
      const catalog = list?.projectionsBySession?.[parentId]?.values?.subagentCatalog
      if (!Array.isArray(catalog)) return EMPTY_PINNED_IDS
      const ids = []
      for (const child of catalog) {
        const id = child && (child.id || child.sessionId)
        if (!id) continue
        const status = statuses && typeof statuses.get === 'function' ? statuses.get(id) : undefined
        const running = status && status.running !== undefined
          ? status.running === true
          : Boolean(list?.byId?.[id]?.running === true)
        if (running) ids.push(id)
      }
      return ids.length > 0 ? ids : EMPTY_PINNED_IDS
    }

    function sessionState(id, summary, list, statuses, rememberedUnread, config) {
      const status = statuses && typeof statuses.get === 'function' ? statuses.get(id) : undefined
      const running = status && status.running !== undefined
        ? status.running === true
        : summary?.running === true
      const childIds = runningChildIds(list, id, statuses)
      const childRunning = childIds.length > 0
      const pending = status ? status.pendingInteraction : undefined
      const unreadCandidate = config.completionUnread !== false
        && (status?.completionUnread === true || rememberedUnread?.has(id) === true)
      // One primary state drives every label, filter, count, hint, and dock entry:
      // pending wins over running (including running subagents), which wins over
      // unread. Raw flags stay available for callers such as stop availability.
      let primary = 'idle'
      let labelKey = null
      let tone = 'idle'
      if (pending) {
        primary = 'pending'
        const kind = pendingKind(pending.kind)
        labelKey = kind === 'plan' ? 'state.plan' : kind === 'approval' ? 'state.approval' : 'state.answer'
        tone = 'pending'
      }
      else if (running) {
        primary = 'running'
        labelKey = 'state.running'
        tone = 'running'
      }
      else if (childRunning) {
        primary = 'running'
        labelKey = 'state.subagent'
        tone = 'running'
      }
      else if (unreadCandidate) {
        primary = 'unread'
        labelKey = 'state.done'
        tone = 'unread'
      }
      return {
        primary,
        running,
        childRunning,
        childIds,
        pending,
        unread: primary === 'unread',
        unreadCandidate,
        live: primary === 'pending' || primary === 'running',
        labelKey,
        tone,
      }
    }

    function primaryState(state) {
      if (state && typeof state.primary === 'string') return state.primary
      if (state?.pending) return 'pending'
      if (state?.running === true || state?.childRunning === true) return 'running'
      if (state?.unread === true) return 'unread'
      return 'idle'
    }

    function normalizeSearchQuery(value) {
      return String(value ?? '').trim().toLocaleLowerCase()
    }

    function matchesSearch(row, query) {
      const terms = normalizeSearchQuery(query).split(/\s+/).filter(Boolean)
      if (terms.length === 0) return true
      const title = String(row?.title ?? '').toLocaleLowerCase()
      const workspace = String(row?.workspaceName ?? '').toLocaleLowerCase()
      const tags = Array.isArray(row?.tags) ? row.tags.join(' ').toLocaleLowerCase() : ''
      const note = typeof row?.note === 'string' ? row.note.toLocaleLowerCase() : ''
      return terms.every(term => title.includes(term) || workspace.includes(term) || tags.includes(term) || note.includes(term))
    }

    function filterRowsBySearch(rows, query) {
      if (normalizeSearchQuery(query) === '') return Array.isArray(rows) ? rows : []
      return (rows || []).filter(row => matchesSearch(row, query))
    }

    const ANNOTATION_LIMITS = Object.freeze({ maxTags: 8, maxTagLength: 24, maxNoteLength: 200 })
    const EMPTY_ANNOTATION = Object.freeze({ tags: Object.freeze([]), note: '', favorite: false, todo: false })

    function splitTagInput(value) {
      return String(value ?? '').split(/[,\uFF0C]/).map(part => part.trim()).filter(Boolean)
    }

    function normalizeTagList(value) {
      const seen = new Set()
      const tags = []
      const raw = Array.isArray(value) ? value.join(',') : value
      for (const part of splitTagInput(raw)) {
        const tag = part.slice(0, ANNOTATION_LIMITS.maxTagLength)
        if (!tag || seen.has(tag)) continue
        seen.add(tag)
        tags.push(tag)
        if (tags.length >= ANNOTATION_LIMITS.maxTags) break
      }
      return tags
    }

    function sanitizeAnnotationEntry(value) {
      const tags = normalizeTagList(value?.tags)
      const note = typeof value?.note === 'string' ? value.note.slice(0, ANNOTATION_LIMITS.maxNoteLength) : ''
      const favorite = value?.favorite === true
      const todo = value?.todo === true
      if (tags.length === 0 && note === '' && !favorite && !todo) return null
      return { tags, note, favorite, todo }
    }

    function sanitizeAnnotations(value) {
      const source = value && typeof value === 'object' && !Array.isArray(value) ? value.items : null
      const items = {}
      if (source && typeof source === 'object' && !Array.isArray(source)) {
        for (const key of Object.keys(source)) {
          if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
          if (key === '') continue
          const entry = sanitizeAnnotationEntry(source[key])
          if (entry) items[key] = entry
        }
      }
      return { items }
    }

    function annotationsEntryFor(state, id) {
      if (typeof id !== 'string' || id === '') return EMPTY_ANNOTATION
      const items = state?.items
      if (!items || typeof items !== 'object') return EMPTY_ANNOTATION
      return sanitizeAnnotationEntry(items[id]) || EMPTY_ANNOTATION
    }

    function applyAnnotationChange(items, id, patch) {
      const key = typeof id === 'number' ? String(id) : id
      if (typeof key !== 'string' || key === '' || key === '__proto__' || key === 'constructor' || key === 'prototype') return items || {}
      const current = annotationsEntryFor({ items }, id)
      const merged = { ...current, ...(patch && typeof patch === 'object' ? patch : {}) }
      const entry = sanitizeAnnotationEntry(merged)
      const next = { ...(items || {}) }
      if (entry) next[id] = entry
      else delete next[id]
      return next
    }

    function formatCompactCount(value) {
      const count = Number(value)
      if (!Number.isFinite(count) || Math.abs(count) < 1000) return String(value ?? count)
      const sign = count < 0 ? '-' : ''
      const units = ['', 'k', 'M', 'B']
      let scaled = Math.abs(count)
      let unit = 0
      while (scaled >= 1000 && unit < units.length - 1) {
        scaled /= 1000
        unit++
      }
      const rounded = scaled >= 100 ? Math.floor(scaled) : Math.floor(scaled * 10) / 10
      return sign + String(rounded).replace(/\.0$/, '') + units[unit]
    }

    function effectiveWorkspaceId(view) {
      if (!view || view.viewMode === 'flat') return null
      return view.workspaceId || null
    }

    function archivedFilterForView(view) {
      return ARCHIVED_FILTERS.includes(view?.archivedFilter) ? view.archivedFilter : 'hide'
    }

    function singleWorkspaceIdFor(view) {
      if (!view || view.viewMode !== 'grouped' || !view.workspaceId) return null
      return view.workspaceId
    }

    function sortByForView(view) {
      const workspaceId = singleWorkspaceIdFor(view)
      if (workspaceId && view.workspaceSortBy && Object.prototype.hasOwnProperty.call(view.workspaceSortBy, workspaceId)) {
        const stored = view.workspaceSortBy[workspaceId]
        if (SORT_MODES.includes(stored)) return stored
      }
      return SORT_MODES.includes(view?.sortBy) ? view.sortBy : 'updated'
    }

    function sortLabelKey(sortBy) {
      if (sortBy === 'manual') return 'more.manual'
      if (sortBy === 'created') return 'more.created'
      if (sortBy === 'visited') return 'more.visited'
      return 'more.updated'
    }

    function rowSortTime(row, sortBy) {
      if (sortBy === 'created') return Number(row?.createdAt) || 0
      if (sortBy === 'visited') return Number(row?.visitedAt) || 0
      return Number(row?.updatedAt) || 0
    }

    function timeGroupCollapseKey(bucket) {
      return `time-group:${bucket}`
    }

    function timeGroupingForView(view, config) {
      if (!view || !config) return false
      const mode = resolvedTimeGroupsMode(config)
      if (mode === 'off') return false
      if (mode === 'all') return true
      if (view.viewMode === 'flat') return mode === 'recent' || mode === 'recent-single'
      if (view.viewMode === 'grouped' && view.workspaceId) return mode === 'recent-single' || mode === 'single'
      return false
    }

    function sessionTimeGroupingForView(view, config) {
      if (!view || !config) return false
      const mode = resolvedTimeGroupsMode(config)
      if (mode === 'off') return false
      if (view.viewMode === 'flat') return mode === 'recent' || mode === 'recent-single' || mode === 'all'
      if (view.viewMode === 'grouped' && view.workspaceId) return mode === 'recent-single' || mode === 'single' || mode === 'all'
      return false
    }

    function localTimeGroupBounds(now) {
      const date = new Date(Number(now) || Date.now())
      const year = date.getFullYear()
      const month = date.getMonth()
      const day = date.getDate()
      const weekday = date.getDay()
      return {
        today: new Date(year, month, day).getTime(),
        yesterday: new Date(year, month, day - 1).getTime(),
        week: new Date(year, month, day - ((weekday + 6) % 7)).getTime(),
        month: new Date(year, month, 1).getTime(),
      }
    }

    function timeGroupForTimestamp(timestamp, now, bounds) {
      const value = Number(timestamp)
      if (!Number.isFinite(value)) return 'earlier'
      const edges = bounds || localTimeGroupBounds(now)
      if (value >= edges.today) return 'today'
      if (value >= edges.yesterday) return 'yesterday'
      if (value >= edges.week) return 'week'
      if (value >= edges.month) return 'month'
      return 'earlier'
    }

    function effectiveTimeGroupForTimestamp(timestamp, now, bounds, config) {
      const bucket = timeGroupForTimestamp(timestamp, now, bounds)
      const settings = config || DEFAULTS
      if (bucket === 'yesterday' && settings.timeGroupYesterday === false) return 'week'
      if (bucket === 'month' && settings.timeGroupMonth === false) return 'earlier'
      return bucket
    }

    function buildTimeGroups(rows, sortBy, now, config) {
      const bounds = localTimeGroupBounds(now)
      const buckets = new Map()
      const seen = new Set()
      for (const row of rows || []) {
        const id = row?.id
        if (id !== undefined && id !== null) {
          if (seen.has(id)) continue
          seen.add(id)
        }
        const bucket = effectiveTimeGroupForTimestamp(rowSortTime(row, sortBy), now, bounds, config)
        const bucketRows = buckets.get(bucket)
        if (bucketRows) bucketRows.push(row)
        else buckets.set(bucket, [row])
      }
      return TIME_GROUP_BUCKETS
        .map(bucket => ({
          bucket,
          key: timeGroupCollapseKey(bucket),
          titleKey: TIME_GROUP_TITLE_KEYS[bucket],
          rows: buckets.get(bucket) || [],
        }))
        .filter(group => group.rows.length > 0)
    }

    function isTimeDimensionEnabled(bucket, config) {
      const key = TIME_DIMENSION_KEYS[bucket]
      return Boolean(key) && config?.[key] !== false
    }

    function rowTimeDimensionEnabled(row, sortBy, now, config, bounds) {
      const bucket = effectiveTimeGroupForTimestamp(rowSortTime(row, sortBy), now, bounds, config)
      return isTimeDimensionEnabled(bucket, config)
    }

    function timeDimensionSignature(config) {
      return TIME_GROUP_DIMENSIONS.map(item => config?.[item.key] === false ? '0' : '1').join('')
    }

    function formatExactTime(timestamp) {
      const date = new Date(Number(timestamp))
      if (!Number.isFinite(date.getTime())) return ''
      const pad = value => String(value).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    }

    function workspaceScrollKey(view) {
      const workspaceId = singleWorkspaceIdFor(view)
      return workspaceId ? `workspace:${workspaceId}` : `all:${view?.viewMode === 'flat' ? 'flat' : 'grouped'}`
    }

    function singleWorkspaceCollapseKey(workspaceId) {
      return workspaceId ? `single-workspace:${workspaceId}` : null
    }

    function rowGroupKey(row) {
      if (row?.folderId) return `folder:${row.folderId}`
      if (row?.workspaceId) return `workspace:${row.workspaceId}`
      return 'ungrouped'
    }

    function findGroupLineage(groups, key) {
      for (const group of groups || []) {
        if (group.key === key) return [group]
        const childLineage = findGroupLineage(group.children, key)
        if (childLineage) return [group, ...childLineage]
      }
      return null
    }

    function buildWorkspaceMaps(workspaces) {
      const bySession = new Map()
      const byPath = new Map()
      for (const workspace of workspaces?.items || []) {
        if (!workspace) continue
        if (workspace.path) byPath.set(workspace.path, workspace)
        for (const id of workspace.sessionIds || []) bySession.set(id, workspace)
      }
      return { bySession, byPath }
    }

    function workspaceTitle(workspace, t) {
      if (!workspace) return ''
      const title = workspace.title || ''
      if (title === 'default-workspace' || title === 'Default workspace') return t('workspace.defaultName')
      return title || t('workspace.ungrouped')
    }

    function distinguishingPathSuffixes(rows) {
      const entries = (rows || []).map(row => ({ ...row, parts: String(row?.path || '').split(/([\\/])/) }))
      const suffix = (parts, count) => parts.slice(-(2 * count - 1)).join('')
      const suffixes = new Map()
      for (const entry of entries) {
        const peers = entries.filter(other => other !== entry && other.title === entry.title)
        if (peers.length === 0) continue
        let count = 1
        while (2 * count - 1 < entry.parts.length
          && (suffix(entry.parts, count) === ''
            || peers.some(peer => suffix(peer.parts, count) === suffix(entry.parts, count)))) count++
        suffixes.set(entry.id, suffix(entry.parts, count))
      }
      return suffixes
    }

    function sortRows(rows, sortBy, config, manualOrder) {
      const manualRanks = sortBy === 'manual' ? new Map() : null
      if (manualRanks) {
        for (const [index, id] of (Array.isArray(manualOrder) ? manualOrder : []).entries()) {
          if (!manualRanks.has(id)) manualRanks.set(id, index)
        }
      }
      const entries = (rows || []).map((row, index) => ({
        row,
        index,
        time: rowSortTime(row, sortBy),
        id: String(row?.id),
        rank: manualRanks ? (manualRanks.has(row?.id) ? manualRanks.get(row.id) : Number.MAX_SAFE_INTEGER) : 0,
      }))
      entries.sort((left, right) => {
        if (manualRanks && left.rank !== right.rank) return left.rank - right.rank
        if (manualRanks) return left.index - right.index
        if (right.time !== left.time) return right.time - left.time
        return left.id.localeCompare(right.id)
      })
      return entries.map(entry => entry.row)
    }

    function reconcilePinnedOrder(currentOrder, pinnedIds) {
      const pinned = [...new Set(Array.isArray(pinnedIds) ? pinnedIds : [])]
      const pinnedSet = new Set(pinned)
      const seen = new Set()
      const existing = []
      for (const id of Array.isArray(currentOrder) ? currentOrder : []) {
        if (pinnedSet.has(id) && !seen.has(id)) {
          existing.push(id)
          seen.add(id)
        }
      }
      return [...pinned.filter(id => !seen.has(id)), ...existing]
    }

    function orderPinnedRows(rows, pinnedOrder) {
      const rank = new Map()
      for (const [index, id] of (Array.isArray(pinnedOrder) ? pinnedOrder : []).entries()) {
        if (!rank.has(id)) rank.set(id, index)
      }
      return rows
        .map((row, index) => ({ row, index }))
        .filter(entry => entry.row.pinnedSession === true)
        .sort((left, right) => {
          const leftRank = rank.has(left.row.id) ? rank.get(left.row.id) : Number.MAX_SAFE_INTEGER
          const rightRank = rank.has(right.row.id) ? rank.get(right.row.id) : Number.MAX_SAFE_INTEGER
          if (leftRank !== rightRank) return leftRank - rightRank
          const leftNative = Number.isFinite(left.row.pinRank) ? left.row.pinRank : Number.MAX_SAFE_INTEGER
          const rightNative = Number.isFinite(right.row.pinRank) ? right.row.pinRank : Number.MAX_SAFE_INTEGER
          if (leftNative !== rightNative) return leftNative - rightNative
          return left.index - right.index
        })
        .map(entry => entry.row)
    }

    function reorderPinnedOrder(order, sourceId, targetId, after) {
      const original = Array.isArray(order) ? [...order] : []
      if (!sourceId || !targetId || sourceId === targetId) return original
      const sourceIndex = original.indexOf(sourceId)
      if (sourceIndex < 0) return original
      const list = [...original]
      list.splice(sourceIndex, 1)
      let targetIndex = list.indexOf(targetId)
      if (targetIndex < 0) return original
      if (after) targetIndex += 1
      list.splice(targetIndex, 0, sourceId)
      return list
    }

    function resolvePinScope(scope, fallback) {
      if (scope === 'global' || scope === 'workspace') return scope
      return fallback === 'workspace' ? 'workspace' : 'global'
    }

    function recommendPinScope(view) {
      if (view?.workspaceId) return 'workspace'
      return view?.viewMode === 'grouped' ? 'workspace' : 'global'
    }

    function defaultPinScopeFor(config, view) {
      if (config?.pinMode === 'global' || config?.pinMode === 'workspace') return config.pinMode
      return recommendPinScope(view)
    }

    function reconcilePinScopes(currentScopes, pinnedIds, fallback) {
      const pinned = [...new Set(Array.isArray(pinnedIds) ? pinnedIds : [])]
      const next = {}
      for (const id of pinned) {
        const existing = currentScopes?.[id]
        next[id] = existing === 'global' || existing === 'workspace'
          ? existing
          : resolvePinScope(undefined, fallback)
      }
      return next
    }

    function movePinnedRecord(pinnedOrder, pinScopes, sourceId, target) {
      const targetScope = target?.scope === 'workspace' ? 'workspace' : 'global'
      const original = Array.isArray(pinnedOrder) ? [...pinnedOrder] : []
      const withoutSource = original.filter(id => id !== sourceId)
      let nextOrder
      if (target?.targetId && withoutSource.includes(target.targetId)) {
        const index = withoutSource.indexOf(target.targetId) + (target.after ? 1 : 0)
        nextOrder = [...withoutSource.slice(0, index), sourceId, ...withoutSource.slice(index)]
      }
      else {
        nextOrder = [sourceId, ...withoutSource]
      }
      return {
        pinnedOrder: nextOrder,
        pinScopes: { ...(pinScopes || {}), [sourceId]: targetScope },
      }
    }

    function buildPinView(allRows, derived, view, config) {
      const defaultScope = defaultPinScopeFor(config, view)
      const uniqueAllRows = uniqueRowsById(allRows)
      const uniqueDerivedRows = uniqueRowsById(derived.rows)
      if (config.pinSessions !== true) {
        return {
          active: false,
          defaultScope,
          globalPinnedRows: [],
          workspacePinnedRows: [],
          listRows: uniqueDerivedRows,
          flatRows: uniqueDerivedRows,
          groupedListRows: uniqueDerivedRows,
          hidePinnedDuplicates: false,
        }
      }
      const scopes = view.pinScopes || {}
      const scopeOf = row => resolvePinScope(scopes[row.id], defaultScope)
      const globalPinnedRows = orderPinnedRows(
        uniqueAllRows.filter(row => row.pinnedSession === true && scopeOf(row) === 'global'),
        view.pinnedOrder,
      )
      const workspacePinnedRows = orderPinnedRows(
        uniqueDerivedRows.filter(row => row.pinnedSession === true && scopeOf(row) === 'workspace'),
        view.pinnedOrder,
      )
      const keepGlobalPinnedDuplicates = config.pinKeepGlobalDuplicates === true
        || (config.pinKeepGlobalDuplicates === undefined && config.pinHideDuplicates === false)
      const hidePinnedDuplicates = !keepGlobalPinnedDuplicates
      const flatRows = uniqueDerivedRows.filter(row => !(row.pinnedSession === true && scopeOf(row) === 'global' && hidePinnedDuplicates))
      const groupedOrdinaryRows = uniqueDerivedRows.filter(row => {
        if (row.pinnedSession !== true) return true
        if (scopeOf(row) === 'workspace') return false
        return keepGlobalPinnedDuplicates
      })
      const groupedListRows = uniqueRowsById([...workspacePinnedRows, ...groupedOrdinaryRows])
      return {
        active: true,
        defaultScope,
        globalPinnedRows,
        workspacePinnedRows,
        listRows: view.viewMode === 'grouped' ? groupedListRows : flatRows,
        flatRows,
        groupedListRows,
        hidePinnedDuplicates,
      }
    }

    function groupSortValue(group, sortBy) {
      if (Number.isFinite(group.sortValue)) return group.sortValue
      if (sortBy === 'created') {
        if (group.type === 'folder' && group.createdAt) return group.createdAt
        if (group.rows.length > 0) return group.rows.reduce((minimum, row) => Math.min(minimum, row.createdAt || 0), Infinity)
        return group.createdAt || 0
      }
      if (sortBy === 'visited') {
        if (group.rows.length > 0) return group.rows.reduce((maximum, row) => Math.max(maximum, row.visitedAt || 0), 0)
        return group.type === 'folder' ? Number(group.createdAt) || 0 : 0
      }
      if (group.rows.length > 0) return group.rows.reduce((maximum, row) => Math.max(maximum, row.updatedAt || 0), 0)
      return 0
    }

    function timeGroupForGroup(group, sortBy, now, bounds, config) {
      return effectiveTimeGroupForTimestamp(groupSortValue(group, sortBy), now, bounds, config)
    }

    function compareGroupOrder(left, right, sortBy) {
      if (sortBy === 'manual') {
        const leftRank = Number.isFinite(left.manualRank) ? left.manualRank : Number.MAX_SAFE_INTEGER
        const rightRank = Number.isFinite(right.manualRank) ? right.manualRank : Number.MAX_SAFE_INTEGER
        if (leftRank !== rightRank) return leftRank - rightRank
        const leftSource = Number.isFinite(left.sourceIndex) ? left.sourceIndex : Number.MAX_SAFE_INTEGER
        const rightSource = Number.isFinite(right.sourceIndex) ? right.sourceIndex : Number.MAX_SAFE_INTEGER
        if (leftSource !== rightSource) return leftSource - rightSource
        return String(left.title).localeCompare(String(right.title))
      }
      const leftValue = groupSortValue(left, sortBy)
      const rightValue = groupSortValue(right, sortBy)
      if (rightValue !== leftValue) return rightValue - leftValue
      return String(left.title).localeCompare(String(right.title))
    }

    function normalizeBranchLabel(value) {
      if (typeof value !== 'string' && typeof value !== 'number') return ''
      return String(value).trim().replace(/^refs\/heads\//, '')
    }

    function sessionBranchLabel(summary, workspace) {
      return normalizeBranchLabel(summary?.gitBranch)
        || normalizeBranchLabel(summary?.branch)
        || normalizeBranchLabel(summary?.branchName)
        || normalizeBranchLabel(summary?.git?.branch)
        || normalizeBranchLabel(summary?.git?.currentBranch)
        || normalizeBranchLabel(workspace?.gitBranch)
        || normalizeBranchLabel(workspace?.branch)
        || normalizeBranchLabel(workspace?.branchName)
        || normalizeBranchLabel(workspace?.git?.branch)
        || normalizeBranchLabel(workspace?.git?.currentBranch)
    }

    function buildAllRows({ list, statuses, workspaces, rememberedUnread, config, folders, firstSeen, visited, t, includeArchived = false, annotations = null }) {
      const annotationItems = annotations?.items && typeof annotations.items === 'object' ? annotations.items : null
      const maps = buildWorkspaceMaps(workspaces)
      const archived = new Set(workspaces?.archivedSessionIds || [])
      const nativePinned = Array.isArray(workspaces?.pinnedSessionIds) ? workspaces.pinnedSessionIds : []
      const pinnedSessions = new Set(config.pinSessions ? nativePinned : [])
      const pinRanks = new Map()
      for (let index = 0; index < nativePinned.length; index++) {
        if (!pinRanks.has(nativePinned[index])) pinRanks.set(nativePinned[index], index)
      }
      const folderBySession = new Map()
      for (const folder of folders?.folders || []) {
        for (const id of folder.sessionIds || []) folderBySession.set(id, folder)
      }
      const rows = []
      for (const id of list?.ids || []) {
        const summary = list.byId?.[id]
        const isArchived = archived.has(id)
        if (!summary || summary.origin === 'subagent' || summary.origin === 'side' || (isArchived && !includeArchived)) continue
        const workspace = maps.bySession.get(id) || (summary.cwd ? maps.byPath.get(summary.cwd) : undefined)
        const state = sessionState(id, summary, list, statuses, rememberedUnread, config)
        const folder = folderBySession.get(id)
        const ann = annotationItems ? annotationItems[id] : null
        rows.push({
          id,
          title: summary.blank === true ? t('session.new') : (summary.displayTitle || summary.title || id),
          blank: summary.blank === true,
          workspaceId: workspace?.workspaceId || null,
          workspaceName: workspace ? workspaceTitle(workspace, t) : '',
          branch: sessionBranchLabel(summary, workspace),
          updatedAt: Number(summary.updatedAt) || 0,
          createdAt: Number(firstSeen?.seen?.[id]) || Number(summary.updatedAt) || 0,
          visitedAt: Number(visited?.seen?.[id]) || Number(summary.updatedAt) || 0,
          state,
          pinnedSession: !isArchived && pinnedSessions.has(id),
          pinRank: pinRanks.get(id) ?? -1,
          archived: isArchived,
          folderId: folder?.id || null,
          folderName: folder?.name || '',
          favorite: ann?.favorite === true,
          todo: ann?.todo === true,
          tags: Array.isArray(ann?.tags) ? ann.tags : [],
          note: typeof ann?.note === 'string' ? ann.note : '',
        })
      }
      return rows
    }

    function uniqueRowsById(rows) {
      const seen = new Set()
      const unique = []
      for (const row of rows || []) {
        const id = row?.id
        if (id !== undefined && id !== null) {
          if (seen.has(id)) continue
          seen.add(id)
        }
        unique.push(row)
      }
      return unique
    }

    function selectRows(rows, view, config, pinnedOrder) {
      const workspaceId = effectiveWorkspaceId(view)
      const archivedFilter = archivedFilterForView(view)
      const scoped = []
      const scopedIds = new Set()
      for (const row of rows || []) {
        const id = row?.id
        if (id !== undefined && id !== null) {
          if (scopedIds.has(id)) continue
          scopedIds.add(id)
        }
        if (workspaceId && row.workspaceId !== workspaceId) continue
        if (archivedFilter === 'hide' && row.archived === true) continue
        if (archivedFilter === 'only' && row.archived !== true) continue
        scoped.push(row)
      }
      const counts = { all: scoped.length, running: 0, pending: 0, unread: 0 }
      const markCounts = { favorite: 0, todo: 0 }
      for (const row of scoped) {
        const primary = primaryState(row.state)
        if (primary === 'running') counts.running++
        else if (primary === 'pending') counts.pending++
        else if (primary === 'unread') counts.unread++
        if (row.favorite === true) markCounts.favorite++
        if (row.todo === true) markCounts.todo++
      }
      let filtered = scoped
      if (config.showFilters !== false && view.filter && view.filter !== 'all') {
        filtered = scoped.filter(row => rowMatchesStatusFilter(row, view.filter, config))
      }
      const sorted = sortRows(filtered, sortByForView(view), config, view?.manualSessionOrder)
      const pinnedRows = orderPinnedRows(filtered, pinnedOrder)
      const rest = sorted.filter(row => !row.pinnedSession)
      return { rows: sorted, pinnedRows, rest, counts, markCounts }
    }

    function rowMatchesStatusFilter(row, filter, config) {
      if (config?.showFilters === false || !filter || filter === 'all') return true
      if (filter === 'favorite') return row?.favorite === true
      if (filter === 'todo') return row?.todo === true
      const primary = primaryState(row?.state)
      if (filter === 'running') return primary === 'running'
      if (filter === 'pending') return primary === 'pending'
      if (filter === 'unread') return primary === 'unread'
      return true
    }

    function deriveRows(args) {
      return selectRows(buildAllRows(args), args.view, args.config, args.view?.pinnedOrder)
    }

    function normalizeWorkspacePath(path) {
      if (typeof path !== 'string') return ''
      let value = path.trim()
      if (!value) return ''
      value = value.replace(/\\/g, '/')
      const driveRoot = /^[A-Za-z]:\/$/.test(value)
      while (value.length > 1 && value.endsWith('/') && !driveRoot) value = value.slice(0, -1)
      const lead = value.startsWith('//') ? '//' : ''
      value = lead + value.slice(lead.length).replace(/\/+/g, '/')
      if (/^[A-Za-z]:\//.test(value) || value.startsWith('//')) value = value.toLowerCase()
      return value
    }

    function workspaceParentMap(workspaces) {
      const entries = []
      for (const workspace of workspaces?.items || []) {
        const path = normalizeWorkspacePath(workspace?.path)
        if (workspace?.workspaceId && path) entries.push({ id: workspace.workspaceId, path })
      }
      const parents = new Map()
      for (const entry of entries) {
        let parent = null
        for (const candidate of entries) {
          if (candidate.id === entry.id || candidate.path === entry.path) continue
          const prefix = candidate.path.endsWith('/') ? candidate.path : candidate.path + '/'
          if (!entry.path.startsWith(prefix) || entry.path.length <= candidate.path.length) continue
          if (!parent || candidate.path.length > parent.path.length) parent = candidate
        }
        if (parent) parents.set(entry.id, parent.id)
      }
      return parents
    }

    function groupRows(rows, workspaces, view, config, folders, t) {
      const groups = []
      const folderList = folders?.folders || []
      const manualWorkspaceOrder = Array.isArray(view?.manualWorkspaceOrder) ? view.manualWorkspaceOrder : []
      const manualWorkspaceRanks = new Map()
      for (const [index, id] of manualWorkspaceOrder.entries()) {
        if (!manualWorkspaceRanks.has(id)) manualWorkspaceRanks.set(id, index)
      }
      const folderBuckets = new Map()
      for (const folder of folderList) folderBuckets.set(folder.id, [])
      const workspaceBuckets = new Map()
      const ungroupedRows = []
      for (const row of uniqueRowsById(rows)) {
        if (row.folderId && folderBuckets.has(row.folderId)) {
          folderBuckets.get(row.folderId).push(row)
        }
        else if (row.workspaceId) {
          const bucket = workspaceBuckets.get(row.workspaceId)
          if (bucket) bucket.push(row)
          else workspaceBuckets.set(row.workspaceId, [row])
        }
        else {
          ungroupedRows.push(row)
        }
      }
      const folderGroups = []
      for (const [folderIndex, folder] of folderList.entries()) {
        const members = folderBuckets.get(folder.id) || []
        folderGroups.push({
          key: `folder:${folder.id}`,
          type: 'folder',
          title: folder.name,
          folderId: folder.id,
          workspaceId: null,
          pinned: false,
          createdAt: Number(folder.createdAt) || 0,
          rows: members,
          count: members.length,
          sourceIndex: folderIndex,
          manualRank: Number.MAX_SAFE_INTEGER,
        })
      }
      for (const group of folderGroups) group.sortValue = groupSortValue(group, view.sortBy)
      folderGroups.sort((left, right) => compareGroupOrder(left, right, view.sortBy))
      groups.push(...folderGroups)
      const pinnedWorkspaces = config.pinWorkspaces ? (view.pinnedWorkspaces || []) : []
      const pinnedWorkspaceSet = new Set(pinnedWorkspaces)
      const pinnedIndex = new Map(pinnedWorkspaces.map((id, index) => [id, index]))
      const workspaceList = workspaces?.items || []
      const parents = config.nestSubfolderWorkspaces !== false ? workspaceParentMap(workspaces) : new Map()
      const workspaceGroups = new Map()
      for (const [workspaceIndex, workspace] of workspaceList.entries()) {
        if (!workspace?.workspaceId || workspaceGroups.has(workspace.workspaceId)) continue
        const members = workspaceBuckets.get(workspace.workspaceId) || []
        workspaceGroups.set(workspace.workspaceId, {
          key: `workspace:${workspace.workspaceId}`,
          type: 'workspace',
          title: workspaceTitle(workspace, t),
          folderId: null,
          workspaceId: workspace.workspaceId,
          pinned: pinnedWorkspaceSet.has(workspace.workspaceId),
          parentWorkspaceId: null,
          children: [],
          rows: members,
          count: members.length,
          sourceIndex: workspaceIndex,
          manualRank: manualWorkspaceRanks.has(workspace.workspaceId)
            ? manualWorkspaceRanks.get(workspace.workspaceId)
            : Number.MAX_SAFE_INTEGER,
        })
      }
      for (const group of workspaceGroups.values()) group.sortValue = groupSortValue(group, view.sortBy)
      for (const [id, parentId] of [...parents.entries()]) {
        if (!workspaceGroups.has(id) || !workspaceGroups.has(parentId)) parents.delete(id)
      }
      const visibleWorkspaces = new Set()
      for (const [id, group] of workspaceGroups) {
        if (group.rows.length > 0 || (group.pinned && view.showEmptyPinned !== false)) visibleWorkspaces.add(id)
      }
      for (const id of [...visibleWorkspaces]) {
        const guard = new Set([id])
        let parentId = parents.get(id)
        while (parentId && workspaceGroups.has(parentId) && !guard.has(parentId)) {
          guard.add(parentId)
          visibleWorkspaces.add(parentId)
          parentId = parents.get(parentId)
        }
      }
      const childrenByParent = new Map()
      const rootGroups = []
      for (const [id, group] of workspaceGroups) {
        if (!visibleWorkspaces.has(id)) continue
        const parentId = parents.get(id)
        if (parentId && visibleWorkspaces.has(parentId) && workspaceGroups.has(parentId)) {
          group.parentWorkspaceId = parentId
          const siblings = childrenByParent.get(parentId) || []
          siblings.push(group)
          childrenByParent.set(parentId, siblings)
        }
        else rootGroups.push(group)
      }
      const compareSiblings = (left, right) => {
        if (left.pinned !== right.pinned) return left.pinned ? -1 : 1
        if (left.pinned && right.pinned) {
          const leftIndex = pinnedIndex.has(left.workspaceId) ? pinnedIndex.get(left.workspaceId) : Number.MAX_SAFE_INTEGER
          const rightIndex = pinnedIndex.has(right.workspaceId) ? pinnedIndex.get(right.workspaceId) : Number.MAX_SAFE_INTEGER
          if (leftIndex !== rightIndex) return leftIndex - rightIndex
        }
        return compareGroupOrder(left, right, view.sortBy)
      }
      const finalizeGroup = group => {
        const children = childrenByParent.get(group.workspaceId) || []
        for (const child of children) finalizeGroup(child)
        if (group.rows.length === 0 && children.length > 0) {
          const values = children.map(child => groupSortValue(child, view.sortBy)).filter(Number.isFinite)
          if (values.length > 0) group.sortValue = view.sortBy === 'created' ? Math.min(...values) : Math.max(...values)
        }
        group.children = [...children].sort(compareSiblings)
      }
      for (const root of rootGroups) finalizeGroup(root)
      groups.push(...rootGroups.sort(compareSiblings))
      if (ungroupedRows.length > 0) {
        groups.push({
          key: 'ungrouped',
          type: 'ungrouped',
          title: t('workspace.ungrouped'),
          folderId: null,
          workspaceId: null,
          pinned: false,
          rows: ungroupedRows,
          count: ungroupedRows.length,
          sourceIndex: Number.MAX_SAFE_INTEGER,
          manualRank: Number.MAX_SAFE_INTEGER,
        })
      }
      return groups
    }

    function formatRelativeTime(timestamp, now, t) {
      if (!timestamp) return ''
      const diff = Math.max(0, now - timestamp)
      if (diff < 60_000) return t('time.justNow')
      if (diff < 3_600_000) return t('time.minutes', { n: Math.floor(diff / 60_000) })
      if (diff < 86_400_000) return t('time.hours', { n: Math.floor(diff / 3_600_000) })
      if (diff < 604_800_000) return t('time.days', { n: Math.floor(diff / 86_400_000) })
      try { return new Date(timestamp).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }) }
      catch { return '' }
    }

    function errorMessage(error) {
      if (error === undefined || error === null) return 'unknown error'
      if (typeof error === 'string') return error
      if (typeof error.message === 'string' && error.message) return error.message
      if (typeof error.code === 'string' && error.code) return error.code
      try { return JSON.stringify(error) } catch { return String(error) }
    }

    function remoteResult(response) {
      if (response && typeof response === 'object' && Object.prototype.hasOwnProperty.call(response, 'ok')) {
        return { ok: response.ok !== false, value: response.value, error: response.error }
      }
      return { ok: true, value: response, error: null }
    }

    async function interruptChildrenDetailed(remote, childIds) {
      const result = { attempted: childIds.length, succeeded: 0, failed: 0, reasons: [] }
      const subagents = remote?.subagents
      if (!subagents || typeof subagents.interruptByUser !== 'function') {
        result.failed = childIds.length
        if (childIds.length > 0) result.reasons.push('subagents.interruptByUser unavailable')
        return result
      }
      for (const id of childIds) {
        try {
          const response = remoteResult(await subagents.interruptByUser(id))
          if (!response.ok) {
            result.failed++
            result.reasons.push(`${id}: ${errorMessage(response.error)}`)
          }
          else result.succeeded++
        } catch (error) {
          result.failed++
          result.reasons.push(`${id}: ${errorMessage(error)}`)
        }
      }
      return result
    }

    async function interruptChildren(remote, childIds) {
      return (await interruptChildrenDetailed(remote, childIds)).failed
    }

    function createStopSignal() {
      try {
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(5000)
      } catch {}
      try {
        if (typeof AbortController !== 'undefined') return new AbortController().signal
      } catch {}
      return undefined
    }

    async function cancelMain(remote, sessionId) {
      const session = remote?.session
      if (!session || typeof session.cancel !== 'function') return { ok: false, error: 'session.cancel unavailable' }
      try {
        const response = remoteResult(await session.cancel({ sessionId }))
        return response.ok ? { ok: true, error: null } : { ok: false, error: errorMessage(response.error) }
      } catch (error) {
        return { ok: false, error: errorMessage(error) }
      }
    }

    async function clearPendingQueue(remote, sessionId) {
      const result = { attempted: 0, removed: 0, failed: 0, errors: [] }
      const session = remote?.session
      if (!session || typeof session.state !== 'function' || typeof session.updateQueue !== 'function') {
        result.errors.push('session.state/updateQueue unavailable')
        return result
      }
      let state
      try {
        const response = remoteResult(await session.state({ sessionId }, createStopSignal()))
        if (!response.ok) {
          result.errors.push(errorMessage(response.error))
          return result
        }
        state = response.value
      } catch (error) {
        result.errors.push(errorMessage(error))
        return result
      }
      const queue = Array.isArray(state?.queue) ? state.queue : []
      const removable = queue.filter(item => item && (item.placement === 'queued' || item.placement === 'steering'))
      result.attempted = removable.length
      for (const item of removable) {
        try {
          const response = remoteResult(await session.updateQueue({
            sessionId,
            itemId: item.id,
            action: { kind: 'remove' },
          }))
          if (!response.ok) {
            if (response.error?.code === 'session/queue-item-not-found') {
              result.removed++
              continue
            }
            result.failed++
            result.errors.push(errorMessage(response.error))
          }
          else result.removed++
        } catch (error) {
          result.failed++
          result.errors.push(errorMessage(error))
        }
      }
      return result
    }

    async function executeStop(sessionId, state, remote) {
      const result = {
        main: { attempted: false, ok: true, error: null },
        queue: { attempted: 0, removed: 0, failed: 0, errors: [] },
        subagents: { attempted: 0, succeeded: 0, failed: 0, reasons: [] },
      }
      if (state.mainRunning) {
        result.main.attempted = true
        result.queue = await clearPendingQueue(remote, sessionId)
        const cancel = await cancelMain(remote, sessionId)
        result.main.ok = cancel.ok
        result.main.error = cancel.error
      }
      if (state.childIds.length > 0) {
        result.subagents = await interruptChildrenDetailed(remote, state.childIds)
      }
      return result
    }

    function stopSessionAvailable(state, config) {
      return config.stopSession !== false && (state.mainRunning === true || state.childIds.length > 0)
    }

    function buildStopMenuAction(state, config, t, busy = false) {
      if (config.stopSession === false) return null
      if (busy) {
        return {
          available: false,
          busy: true,
          label: t('stop.stopping'),
        }
      }
      const available = state.mainRunning === true || state.childIds.length > 0
      if (!available && config.hideUnavailableStop !== false) return null
      return {
        available,
        busy: false,
        label: t(available ? 'stop.session' : 'stop.sessionUnavailable'),
      }
    }

    function createStopGuard() {
      const pending = new Set()
      const running = new Set()
      return {
        isBusy: key => pending.has(key) || running.has(key),
        reserve: (key) => {
          if (pending.has(key) || running.has(key)) return false
          pending.add(key)
          return true
        },
        start: (key) => {
          pending.delete(key)
          if (running.has(key)) return false
          running.add(key)
          return true
        },
        cancel: (key) => { pending.delete(key) },
        finish: (key) => { running.delete(key) },
      }
    }

    function formatStopResult(result, t) {
      const reasons = []
      if (result.main.attempted && !result.main.ok) {
        reasons.push(`${t('stop.mainLabel')}: ${result.main.error || t('stop.unknown')}`)
      }
      for (const error of result.queue.errors) reasons.push(`${t('stop.queueLabel')}: ${error}`)
      for (const reason of result.subagents.reasons) reasons.push(`${t('stop.subagentLabel')}: ${reason}`)
      const mainOk = !result.main.attempted || result.main.ok
      const queueOk = result.queue.failed === 0 && result.queue.errors.length === 0
      const subOk = result.subagents.failed === 0 && result.subagents.reasons.length === 0
      const allOk = mainOk && queueOk && subOk
      const successCount = (result.main.attempted && result.main.ok ? 1 : 0)
        + (result.queue.removed > 0 ? 1 : 0)
        + (result.subagents.succeeded > 0 ? 1 : 0)
      if (allOk) {
        if (result.main.attempted && result.subagents.attempted) {
          return { message: t('confirm.stoppedSession', { n: result.subagents.succeeded }), ok: true }
        }
        if (result.main.attempted) return { message: t('confirm.stoppedSessionNoSubagents'), ok: true }
        return { message: t('confirm.stoppedSessionChildrenOnly', { n: result.subagents.succeeded }), ok: true }
      }
      const reasonText = reasons.length > 0 ? reasons.join('; ') : t('stop.unknown')
      const clipped = reasonText.length > 260 ? `${reasonText.slice(0, 257)}…` : reasonText
      if (successCount > 0) return { message: t('confirm.partialReasons', { reasons: clipped }), ok: false }
      return { message: t('confirm.failedReasons', { reasons: clipped }), ok: false }
    }

    // Persistent stores share one storage backend and one health tracker so a
    // failing backend warns once instead of once per store. Reuse
    // createStore(key, initial, options) for future local metadata stores.
    function localStorageState() {
      try {
        if (typeof localStorage === 'undefined') return { available: false, storage: null }
        return { available: true, storage: localStorage }
      } catch {
        // A throwing window.localStorage getter behaves like a blocked backend.
        return { available: true, storage: null }
      }
    }

    function readStoredState(key) {
      const env = localStorageState()
      if (!env.available) return { status: 'unavailable' }
      if (!env.storage) return { status: 'read-error' }
      let raw
      try {
        raw = env.storage.getItem(key)
      } catch {
        return { status: 'read-error' }
      }
      if (raw === null) return { status: 'missing' }
      try {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return { status: 'ok', value: parsed }
        return { status: 'corrupt' }
      } catch {
        return { status: 'corrupt' }
      }
    }

    function createStorageHealth() {
      let state = Object.freeze({ loadFailed: false, writeFailed: false, notice: null })
      let noticeSeq = 0
      const loadBlockedKeys = new Set()
      const failedWriteKeys = new Set()
      let pendingWriteNotice = false
      const listeners = new Set()
      const emit = () => {
        for (const listener of [...listeners]) {
          try { listener() } catch {}
        }
      }
      const update = (patch) => {
        state = Object.freeze({ ...state, ...patch })
        emit()
      }
      return {
        getSnapshot: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        reportLoadFailure(key, kind) {
          loadBlockedKeys.add(key)
          if (state.loadFailed) return
          noticeSeq += 1
          const notice = { id: noticeSeq, kind }
          if (state.notice && state.notice.kind === 'write') {
            // Load problems outrank write problems; the write notice is
            // re-promoted once the load notice has been shown and cleared.
            pendingWriteNotice = true
          }
          update({ loadFailed: true, notice })
        },
        reportWriteFailure(key) {
          failedWriteKeys.add(key)
          if (state.writeFailed && state.notice && state.notice.kind === 'write') return
          noticeSeq += 1
          if (!state.notice) {
            update({ writeFailed: true, notice: { id: noticeSeq, kind: 'write' } })
          } else if (state.notice.kind === 'load' || state.notice.kind === 'read-error' || state.notice.kind === 'corrupt') {
            // Never displace a pending first-read notice with a write notice.
            update({ writeFailed: true })
            pendingWriteNotice = true
          } else {
            update({ writeFailed: true, notice: { id: noticeSeq, kind: 'write' } })
          }
        },
        reportWriteRecovered(key) {
          failedWriteKeys.delete(key)
          if (failedWriteKeys.size > 0) return
          if (loadBlockedKeys.size > 0) {
            // Keys that never loaded stay unprotected; claiming a full
            // recovery would be wrong while any of them remain.
            return
          }
          if (!state.writeFailed) return
          noticeSeq += 1
          if (state.notice && state.notice.kind === 'write') {
            update({ writeFailed: false, notice: { id: noticeSeq, kind: 'write-recovered' } })
          } else {
            // The write failure was never announced (a load notice occupies
            // the slot), so stay quiet about the recovery too.
            pendingWriteNotice = false
            update({ writeFailed: false })
          }
        },
        clearNotice(id) {
          if (!state.notice || state.notice.id !== id) return
          if (pendingWriteNotice && failedWriteKeys.size > 0) {
            noticeSeq += 1
            pendingWriteNotice = false
            update({ notice: { id: noticeSeq, kind: 'write' } })
          } else {
            update({ notice: null })
          }
        },
      }
    }

    const storageHealth = createStorageHealth()
    const STORAGE_NOTICE_KEYS = Object.freeze({
      'read-error': 'toast.storageLoadFailed',
      corrupt: 'toast.storageLoadFailed',
      write: 'toast.storageWriteFailed',
      'write-recovered': 'toast.storageWriteRecovered',
    })

    function createStore(key, initial, options = {}) {
      let state = initial
      let loadBlocked = false
      let writeFailed = false
      const deserialize = typeof options.deserialize === 'function' ? options.deserialize : value => value
      if (key) {
        const stored = readStoredState(key)
        if (stored.status === 'ok') {
          try {
            state = { ...initial, ...deserialize(stored.value) }
          } catch {
            state = { ...initial, ...stored.value }
          }
        } else if (stored.status === 'read-error' || stored.status === 'corrupt') {
          // Never persist over a value we could not read: stay memory-only
          // until the backend recovers and the page is reloaded.
          loadBlocked = true
          storageHealth.reportLoadFailure(key, stored.status)
        }
      }
      const listeners = new Set()
      const serialize = typeof options.serialize === 'function' ? options.serialize : value => value
      const persist = () => {
        if (!key || loadBlocked) return
        const env = localStorageState()
        if (!env.available) return
        if (!env.storage) {
          // A getter that used to work now throws: treat like a write failure.
          if (!writeFailed) {
            writeFailed = true
            storageHealth.reportWriteFailure(key)
          }
          return
        }
        const storage = env.storage
        try {
          const written = serialize(state)
          if (written === undefined || written === null) storage.removeItem(key)
          else storage.setItem(key, JSON.stringify(written))
          if (writeFailed) {
            writeFailed = false
            storageHealth.reportWriteRecovered(key)
          }
        } catch {
          if (!writeFailed) {
            writeFailed = true
            storageHealth.reportWriteFailure(key)
          }
        }
      }
      return {
        getSnapshot: () => state,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set: (next) => {
          const value = typeof next === 'function' ? next(state) : next
          if (Object.is(value, state)) return
          state = value
          persist()
          for (const listener of [...listeners]) {
            try { listener() } catch {}
          }
        },
      }
    }

    function useStore(store) {
      return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    }

    const FALLBACK_SETTINGS_VIEW = Object.freeze({ sidebarMode: 'enhanced' })
    const FALLBACK_SETTINGS_STORE = Object.freeze({
      subscribe: () => () => {},
      getSnapshot: () => FALLBACK_SETTINGS_VIEW,
    })
    const FALLBACK_VISITED_VIEW = Object.freeze({ seen: Object.freeze({}) })
    const FALLBACK_VISITED_STORE = Object.freeze({
      subscribe: () => () => {},
      getSnapshot: () => FALLBACK_VISITED_VIEW,
    })
    const FALLBACK_STORAGE_HEALTH_SNAPSHOT = Object.freeze({ loadFailed: false, writeFailed: false, notice: null })
    const FALLBACK_STORAGE_HEALTH = Object.freeze({
      subscribe: () => () => {},
      getSnapshot: () => FALLBACK_STORAGE_HEALTH_SNAPSHOT,
    })
    const FALLBACK_ANNOTATIONS_VIEW = Object.freeze({ items: Object.freeze({}) })
    const FALLBACK_ANNOTATIONS_STORE = Object.freeze({
      subscribe: () => () => {},
      getSnapshot: () => FALLBACK_ANNOTATIONS_VIEW,
    })

    function useTranslator(locale) {
      const [epoch, setEpoch] = useState(0)
      useEffect(() => {
        if (!locale || typeof locale.subscribe !== 'function') return undefined
        return locale.subscribe(() => setEpoch(value => value + 1))
      }, [locale])
      return useMemo(() => {
        const bound = locale && typeof locale.bind === 'function' ? locale.bind(NS) : null
        return (key, vars) => translate(key, vars, bound)
      }, [locale, epoch])
    }

    function useConfig(form) {
      const subscribe = useCallback(listener => form.subscribe(listener), [form])
      const getSnapshot = useCallback(() => form.getSnapshot(), [form])
      const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
      const config = useMemo(() => normalizeConfig(snapshot.value, snapshot.user), [snapshot.value, snapshot.user])
      return { snapshot, config }
    }

    function useNativeWorkspaceSnapshot(services) {
      const list = services?.workspaces?.list
      const subscribe = useCallback(listener => {
        if (list && typeof list.subscribe === 'function') return list.subscribe(listener)
        return () => {}
      }, [list])
      const getSnapshot = useCallback(
        () => (list && typeof list.getSnapshot === 'function' ? list.getSnapshot() : null),
        [list],
      )
      return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    }

    function useNativeSidebarMount(active, rendered) {
      const [mount, setMount] = useState(null)
      const renderedRef = useRef(false)
      renderedRef.current = Boolean(rendered)
      useEffect(() => {
        if (!active || typeof document === 'undefined') {
          setMount(null)
          return undefined
        }
        let disposed = false
        let root = null
        let slot = null
        let frame = 0
        let observer = null
        let observedParent = null
        const observeParent = () => {
          if (!observer || !slot || !slot.parentElement) return
          if (observedParent === slot.parentElement) return
          observer.disconnect()
          observedParent = slot.parentElement
          observer.observe(observedParent, { childList: true })
        }
        const attach = () => {
          if (disposed) return
          const candidates = Array.from(document.querySelectorAll('[data-slot="sidebar.workspaces"]'))
          const next = candidates.find(element => element.getClientRects().length > 0) || candidates[0]
          if (!next || !next.parentElement) return
          if (slot && slot !== next) slot.removeAttribute('data-dsh-session-control-hidden')
          slot = next
          if (!root) {
            root = document.createElement('div')
            root.className = 'dsh-sc-portal-root'
            root.setAttribute('data-dsh-session-control-root', '')
          }
          if (root.parentElement !== slot.parentElement) slot.parentElement.appendChild(root)
          if (!root.isConnected) slot.parentElement.appendChild(root)
          // Only hide the native region after the enhanced sidebar has actually
          // committed. Before that, or if rendering failed, the host stays visible.
          if (renderedRef.current) slot.setAttribute('data-dsh-session-control-hidden', '')
          else slot.removeAttribute('data-dsh-session-control-hidden')
          observeParent()
          setMount(current => (current && current.root === root && current.slot === slot ? current : { root, slot }))
        }
        attach()
        observer = new MutationObserver(() => {
          if (disposed) return
          if (slot && slot.parentElement && slot.parentElement !== observedParent) observeParent()
          if (!root || !root.isConnected || !slot || !slot.isConnected) {
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(attach)
          }
        })
        observeParent()
        return () => {
          disposed = true
          observer.disconnect()
          cancelAnimationFrame(frame)
          if (slot) slot.removeAttribute('data-dsh-session-control-hidden')
          if (root && root.parentElement) root.parentElement.removeChild(root)
          setMount(null)
        }
      }, [active])
      useEffect(() => {
        if (!active || !mount?.slot) return undefined
        if (rendered && mount.root) mount.slot.setAttribute('data-dsh-session-control-hidden', '')
        else mount.slot.removeAttribute('data-dsh-session-control-hidden')
        return () => { mount.slot.removeAttribute('data-dsh-session-control-hidden') }
      }, [active, rendered, mount])
      return mount?.root || null
    }

    function findVisibleElement(selector) {
      const candidates = Array.from(document.querySelectorAll(selector))
      return candidates.find(element => element.getClientRects().length > 0) || candidates[0] || null
    }

    function useNativeDockMount(active) {
      const [node, setNode] = useState(null)
      useEffect(() => {
        if (!active || typeof document === 'undefined') {
          setNode(null)
          return undefined
        }
        let disposed = false
        let root = null
        let target = null
        let parent = null
        let observer = null
        let observedParent = null
        let frame = 0
        const ensure = () => {
          if (disposed) return
          const next = findVisibleElement('div[class*="footerActions"]')
          if (!next || !next.parentElement) return
          target = next
          parent = next.parentElement
          if (!root) {
            root = document.createElement('div')
            root.className = 'dsh-sc-dock-root'
            root.setAttribute('data-dsh-sc-dock-root', '')
          }
          const header = parent.querySelector('[data-dsh-sc-region-header="plugins"]')
          const before = header && header.parentElement === parent ? header : target
          if (root.parentElement !== parent || root.nextSibling !== before) parent.insertBefore(root, before)
          if (observer && observedParent !== parent) {
            observer.disconnect()
            observedParent = parent
            observer.observe(parent, { childList: true })
          }
          setNode(root)
        }
        observer = new MutationObserver(() => {
          if (disposed) return
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(() => {
            if (disposed) return
            if (!root || !root.isConnected || !target || !target.isConnected || target.parentElement !== parent) {
              ensure()
              return
            }
            const header = parent.querySelector('[data-dsh-sc-region-header="plugins"]')
            const before = header && header.parentElement === parent ? header : target
            if (root.parentElement !== parent || root.nextSibling !== before) parent.insertBefore(root, before)
          })
        })
        ensure()
        return () => {
          disposed = true
          observer.disconnect()
          cancelAnimationFrame(frame)
          if (root && root.parentElement) root.parentElement.removeChild(root)
          setNode(null)
        }
      }, [active])
      return node
    }

    function useNativeRegionHeaderHost(region, active, collapsed) {
      const [host, setHost] = useState(null)
      const targetRef = useRef(null)
      const collapsedRef = useRef(collapsed)
      collapsedRef.current = collapsed
      useEffect(() => {
        if (!active || typeof document === 'undefined') {
          setHost(null)
          return undefined
        }
        let disposed = false
        let header = null
        let target = null
        let parent = null
        let observer = null
        let observedTarget = null
        let observedParent = null
        let frame = 0
        const applyCollapsed = (element) => {
          if (!element) return
          if (collapsedRef.current) element.setAttribute('data-dsh-sc-native-collapsed', region)
          else element.removeAttribute('data-dsh-sc-native-collapsed')
        }
        const observe = () => {
          if (!observer) return
          if (region === 'functions') {
            if (target && observedTarget !== target) {
              observer.observe(target, { childList: true })
              observedTarget = target
            }
            if (target?.parentElement && observedParent !== target.parentElement) {
              observer.observe(target.parentElement, { childList: true })
              observedParent = target.parentElement
            }
          } else if (parent && observedParent !== parent) {
            observer.observe(parent, { childList: true })
            observedParent = parent
          }
        }
        const ensure = () => {
          if (disposed) return
          const selector = region === 'functions' ? 'nav[class*="panelList"]' : 'div[class*="footerActions"]'
          const next = findVisibleElement(selector)
          if (!next) return
          if (target !== next) {
            if (target) {
              target.removeAttribute('data-dsh-sc-native-collapsed')
              target.removeAttribute('data-dsh-sc-native-region')
            }
            target = next
            target.setAttribute('data-dsh-sc-native-region', region)
            parent = next.parentElement
            targetRef.current = target
          }
          if (!header) {
            header = document.createElement('div')
            header.className = 'dsh-sc-native-region-head dsh-sc-native-region-head--' + region
            header.setAttribute('data-dsh-sc-region-header', region)
            document.querySelectorAll(`[data-dsh-sc-region-header="${region}"]`).forEach(node => {
              if (node !== header) node.remove()
            })
          }
          if (region === 'functions') {
            if (header.parentElement !== target || target.firstChild !== header) target.prepend(header)
          } else if (parent && (header.parentElement !== parent || header.nextSibling !== target)) {
            parent.insertBefore(header, target)
          }
          applyCollapsed(target)
          observe()
          setHost(header)
        }
        const schedule = () => {
          if (disposed) return
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(() => {
            if (disposed) return
            if (!header || !header.isConnected || !target || !target.isConnected
              || (region === 'plugins' && target.parentElement !== header.parentElement)) {
              ensure()
              return
            }
            if (region === 'functions') {
              if (target.firstChild !== header) target.prepend(header)
            } else if (parent && header.nextSibling !== target) {
              parent.insertBefore(header, target)
            }
            applyCollapsed(target)
          })
        }
        observer = new MutationObserver(schedule)
        ensure()
        observe()
        return () => {
          disposed = true
          observer.disconnect()
          cancelAnimationFrame(frame)
          if (target) {
            target.removeAttribute('data-dsh-sc-native-collapsed')
            target.removeAttribute('data-dsh-sc-native-region')
          }
          if (header && header.parentElement) header.parentElement.removeChild(header)
          targetRef.current = null
          setHost(null)
        }
      }, [region, active])
      useEffect(() => {
        const target = targetRef.current
        if (!target) return
        if (collapsed) target.setAttribute('data-dsh-sc-native-collapsed', region)
        else target.removeAttribute('data-dsh-sc-native-collapsed')
      }, [region, active, collapsed])
      return host
    }

    function NativeRegionHeader({ host, region, title, collapsed, onToggle, t }) {
      if (!host) return null
      const actionLabel = collapsed ? t('region.expand', { title }) : t('region.collapse', { title })
      return createPortal(h('button', {
        type: 'button',
        className: 'dsh-sc-native-region-toggle',
        'aria-expanded': !collapsed,
        'aria-label': actionLabel,
        title: actionLabel,
        'data-dsh-sc-region-toggle': region,
        onClick: onToggle,
        },
        renderChevron(collapsed, 12),
        h('span', { className: 'dsh-sc-native-region-icon-spacer', 'aria-hidden': true }),
        h('span', { className: 'dsh-sc-native-region-title' }, title),
      ), host)
    }

    function NativeRegionHeaders(props) {
      const {
        active, functionsEnabled, pluginsEnabled, functionsCollapsed, pluginsCollapsed,
        onToggleFunctions, onTogglePlugins, t,
      } = props
      const functionsHost = useNativeRegionHeaderHost('functions', active && functionsEnabled, functionsCollapsed)
      const pluginsHost = useNativeRegionHeaderHost('plugins', active && pluginsEnabled, pluginsCollapsed)
      return h(Fragment, null,
        functionsHost ? h(NativeRegionHeader, {
          host: functionsHost,
          region: 'functions',
          title: t('region.functions'),
          collapsed: functionsCollapsed,
          onToggle: onToggleFunctions,
          t,
        }) : null,
        pluginsHost ? h(NativeRegionHeader, {
          host: pluginsHost,
          region: 'plugins',
          title: t('region.plugins'),
          collapsed: pluginsCollapsed,
          onToggle: onTogglePlugins,
          t,
        }) : null,
      )
    }

    function TimeDimensionToggles({ item, config, disabled, pending, t, onToggle }) {
      const label = t(item.labelKey)
      const description = t(item.descKey)
      const activeKeys = TIME_GROUP_DIMENSIONS.filter(dimension => config[dimension.key] !== false)
      return h('div', {
        className: 'dsh-sc-setting-row dsh-sc-setting-dimensions is-child',
        'data-dsh-sc-setting': item.key,
        title: description || undefined,
      },
        h('div', { className: 'dsh-sc-setting-copy' },
          h('div', { className: 'dsh-sc-setting-label', title: description || undefined }, label),
        ),
        h('div', {
          className: 'dsh-sc-setting-action dsh-sc-dimension-toggles',
          role: 'group',
          'aria-label': label,
        },
          TIME_GROUP_DIMENSIONS.map(dimension => {
            const active = config[dimension.key] !== false
            const lastActive = active && activeKeys.length === 1
            const text = t(dimension.titleKey)
            const busy = disabled || Boolean(pending && pending.has(dimension.key))
            return h('button', {
              key: dimension.key,
              type: 'button',
              className: 'dsh-sc-dimension-chip' + (active ? ' is-active' : ''),
              'aria-pressed': active,
              'aria-label': text,
              'aria-disabled': lastActive ? 'true' : undefined,
              title: lastActive ? t('setting.timeGroupDimensionsKeepOne') : text,
              disabled: busy,
              onClick: () => {
                if (lastActive || busy) return
                onToggle(dimension.key, !active)
              },
            }, text)
          }),
        ),
      )
    }

    function SettingsSelect({ id, value, options, disabled, label, onChange }) {
      return h('span', { className: 'dsh-sc-settings-select-wrap' },
        h('select', {
          id,
          className: 'dsh-sc-settings-select',
          value,
          disabled,
          'aria-label': label,
          onChange: event => onChange(event.target.value),
        }, options.map(option => h('option', { key: option.value, value: option.value }, option.label))),
        h(IconChevronDownOutlineRegular, { size: 12, 'aria-hidden': true, className: 'dsh-sc-settings-select-chevron' }),
      )
    }

    function SettingsRow({ item, checked, value, disabled, onChange, t }) {
      const label = t(item.labelKey)
      const description = item.descKey ? t(item.descKey) : ''
      const options = item.type === 'select'
        ? item.options.map(option => ({ value: option.value, label: t(option.labelKey) }))
          .concat(item.legacyOption && value === item.legacyOption.value
            ? [{ value: item.legacyOption.value, label: t(item.legacyOption.labelKey) }]
            : [])
        : []
      return h('div', {
        className: 'dsh-sc-setting-row' + (item.child ? ' is-child' : ''),
        'data-dsh-sc-setting': item.key,
        title: description || undefined,
      },
        h('div', { className: 'dsh-sc-setting-copy' },
          h('div', { className: 'dsh-sc-setting-label', title: description || undefined }, label),
        ),
        h('div', { className: 'dsh-sc-setting-action' },
          item.type === 'select'
            ? h(SettingsSelect, {
              id: `dsh-sc-setting-${item.key}`,
              value,
              options,
              disabled,
              label,
              onChange,
            })
            : h(Switch, {
              checked,
              onChange,
              label,
              disabled,
            }),
        ),
      )
    }

    function SettingsPage(props) {
      const { form, locale, stores, onSidebarModeChange, initialCategory } = props
      const t = useTranslator(locale)
      const { snapshot, config } = useConfig(form)
      const [pending, setPending] = useState(() => new Set())
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [category, setCategory] = useState(() => (
        SETTINGS_CATEGORIES.some(group => group.id === initialCategory) ? initialCategory : 'list'
      ))
      const viewStore = stores?.view
      const settingsView = useStore(viewStore || FALLBACK_SETTINGS_STORE)
      const nativeSidebar = settingsView.sidebarMode === 'native'
      const toggleSidebarMode = useCallback(() => {
        if (!viewStore) return
        const current = viewStore.getSnapshot()
        const next = current.sidebarMode === 'native' ? 'enhanced' : 'native'
        viewStore.set({ ...current, sidebarMode: next })
        onSidebarModeChange?.(next)
      }, [viewStore, onSidebarModeChange])

      const setField = useCallback(async (field, value) => {
        setError(null)
        setNotice(null)
        setPending(current => new Set(current).add(field))
        try {
          const accepted = await form.set(field, value)
          if (!accepted) setError(t('settings.saveFailed'))
        } catch {
          setError(t('settings.saveFailed'))
        } finally {
          setPending(current => {
            const next = new Set(current)
            next.delete(field)
            return next
          })
        }
      }, [form, t])

      const resetDefaults = useCallback(async () => {
        setError(null)
        setNotice(null)
        setPending(current => new Set(current).add('__reset__'))
        try {
          const accepted = await form.mutate(CONFIG_FIELDS.map(item => ({ op: 'unset', path: [item.key] })))
          if (accepted) setNotice(t('settings.resetDone'))
          else setError(t('settings.resetFailed'))
        } catch {
          setError(t('settings.resetFailed'))
        } finally {
          setPending(current => {
            const next = new Set(current)
            next.delete('__reset__')
            return next
          })
        }
      }, [form, t])

      if (snapshot.status === 'loading') {
        return h('div', { className: 'dsh-sc-settings' },
          h('header', { className: 'dsh-sc-settings-head' },
            h('h1', null, t('settings.title')),
            h('p', null, t('settings.subtitle')),
          ),
          h('div', { className: 'dsh-sc-note', role: 'status' }, t('settings.loading')),
        )
      }
      if (snapshot.status === 'unavailable') {
        return h('div', { className: 'dsh-sc-settings' },
          h('header', { className: 'dsh-sc-settings-head' },
            h('h1', null, t('settings.title')),
            h('p', null, t('settings.subtitle')),
          ),
          h('div', { className: 'dsh-sc-error', role: 'alert' }, t('settings.unavailable')),
        )
      }

      const sidebarModeRow = h('div', {
        key: 'sidebar-mode',
        className: 'dsh-sc-setting-row',
        'data-dsh-sc-sidebar-mode': nativeSidebar ? 'native' : 'enhanced',
        title: t(nativeSidebar ? 'setting.sidebarModeNativeDesc' : 'setting.sidebarModeDesc'),
      },
        h('div', { className: 'dsh-sc-setting-copy' },
          h('div', { className: 'dsh-sc-setting-label' }, t('setting.sidebarMode')),
        ),
        h('div', { className: 'dsh-sc-setting-action' },
          h(Button, {
            variant: 'outline',
            size: 'sm',
            disabled: !viewStore || config.enabled === false,
            onClick: toggleSidebarMode,
          }, t(nativeSidebar ? 'mode.restoreEnhanced' : 'mode.switchNative')),
        ),
      )

      const categoryOptions = SETTINGS_CATEGORIES.map(group => ({ value: group.id, label: t(group.titleKey) }))
      const activeCategory = SETTINGS_CATEGORIES.find(group => group.id === category) || SETTINGS_CATEGORIES[0]
      const visibleItems = activeCategory.items.filter(item => typeof item.visible !== 'function' || item.visible(config))
      const masterRow = h(SettingsRow, {
        key: 'enabled',
        item: SETTINGS_MASTER_ITEM,
        checked: config.enabled === true,
        value: config.enabled,
        disabled: !snapshot.writable || pending.has('enabled'),
        onChange: next => { void setField('enabled', next) },
        t,
      })
      return h('div', { className: 'dsh-sc-settings' },
        h('header', { className: 'dsh-sc-settings-head' },
          h('h1', null, t('settings.title')),
          h('p', null, t('settings.subtitle')),
        ),
        !snapshot.writable ? h('div', { className: 'dsh-sc-note', role: 'status' }, t('settings.readOnly')) : null,
        h('div', { className: 'dsh-sc-settings-master', 'data-dsh-sc-settings-master': '' }, masterRow),
        h('div', { className: 'dsh-sc-settings-nav' },
          h(SegmentedControl, {
            id: 'dsh-sc-settings-category',
            value: activeCategory.id,
            options: categoryOptions,
            onChange: setCategory,
            label: t('settings.categoriesLabel'),
            className: 'dsh-sc-settings-tabs',
          }),
        ),
        h('section', {
          key: activeCategory.id,
          className: 'dsh-sc-settings-group',
          role: 'tabpanel',
          'data-dsh-sc-settings-category': activeCategory.id,
        },
          h('div', { className: 'dsh-sc-settings-card' },
            visibleItems.map(item => {
              if (item.special === 'sidebarMode') return sidebarModeRow
              if (item.special === 'timeGroupDimensions') {
                return h(TimeDimensionToggles, {
                  key: item.key,
                  item,
                  config,
                  disabled: !snapshot.writable,
                  pending,
                  t,
                  onToggle: (key, next) => { void setField(key, next) },
                })
              }
              return h(SettingsRow, {
                key: item.key,
                item,
                checked: config[item.key] === true,
                value: config[item.key],
                disabled: !snapshot.writable || pending.has(item.key),
                onChange: next => { void setField(item.key, next) },
                t,
              })
            }),
            activeCategory.id === 'advanced' ? h('div', {
              className: 'dsh-sc-setting-row dsh-sc-setting-reset',
              'data-dsh-sc-setting': 'reset',
            },
              h('div', { className: 'dsh-sc-setting-copy' },
                h('div', { className: 'dsh-sc-setting-label', title: t('setting.resetDesc') }, t('setting.reset')),
              ),
              h('div', { className: 'dsh-sc-setting-action' },
                h(Button, {
                  variant: 'outline',
                  size: 'sm',
                  disabled: !snapshot.writable || pending.size > 0,
                  onClick: () => { void resetDefaults() },
                }, t('setting.reset')),
              ),
            ) : null,
          ),
        ),
        error ? h('div', { className: 'dsh-sc-error', role: 'alert' }, error) : null,
        notice ? h('div', { className: 'dsh-sc-note', role: 'status' }, notice) : null,
      )
    }

    function PinMenuItem(props) {
      const { sessionId, useMenuOpenState, scForm, scLocale, scServices, scStores } = props
      const [, setMenuOpen] = useMenuOpenState()
      const { config } = useConfig(scForm)
      const t = useTranslator(scLocale)
      const view = useStore(scStores.view)
      const runtime = scStores.runtime ? useStore(scStores.runtime) : null
      const workspaceSnapshot = useNativeWorkspaceSnapshot(scServices)
      const pinnedIds = Array.isArray(workspaceSnapshot?.pinnedSessionIds) ? workspaceSnapshot.pinnedSessionIds : EMPTY_PINNED_IDS
      const pinned = pinnedIds.includes(sessionId)
      const archived = Array.isArray(workspaceSnapshot?.archivedSessionIds)
        && workspaceSnapshot.archivedSessionIds.includes(sessionId)
      const allowed = !archived && (typeof scServices?.pinAllowed === 'function' ? Boolean(scServices.pinAllowed(sessionId, pinned)) : true)
      const fallbackScope = defaultPinScopeFor(config, view)
      const [scope, setScope] = useState(fallbackScope)

      useEffect(() => {
        if (!pinned) setScope(fallbackScope)
      }, [sessionId, pinned, fallbackScope])

      if (!config.enabled || !config.pinSessions) return null
      if (view.sidebarMode === 'native' || runtime?.fallbackNative) return null
      if (!allowed) return null
      const dismiss = () => {
        try { setMenuOpen(false) } catch {}
      }
      const selectedScope = resolvePinScope(scope, fallbackScope)
      const fail = (key) => {
        scStores.toast.set({ message: t(key), tone: 'info', seq: Date.now() + Math.random() })
      }
      const pin = async (event) => {
        event?.stopPropagation?.()
        dismiss()
        if (typeof scServices.pinAllowed === 'function' && !scServices.pinAllowed(sessionId, false)) {
          fail('toast.pinFailed')
          return
        }
        try {
          const uiWorkspace = scServices.uiWorkspace
          if (!uiWorkspace) return
          await uiWorkspace.pinSession(sessionId)
          const current = scStores.view.getSnapshot()
          const order = Array.isArray(current.pinnedOrder) ? current.pinnedOrder : []
          scStores.view.set({
            ...current,
            pinnedOrder: order.includes(sessionId) ? order : [sessionId, ...order],
            pinScopes: { ...(current.pinScopes || {}), [sessionId]: selectedScope },
          })
          scStores.toast.set({
            message: t(selectedScope === 'global' ? 'toast.pinnedGlobal' : 'toast.pinnedWorkspace'),
            tone: 'success',
            seq: Date.now() + Math.random(),
            undo: { kind: 'unpin', sessionId },
            expiresAt: Date.now() + UNDO_TOAST_MS,
          })
        } catch {
          fail('toast.pinFailed')
        }
      }
      const unpin = async (event) => {
        event?.stopPropagation?.()
        dismiss()
        if (typeof scServices.pinAllowed === 'function' && !scServices.pinAllowed(sessionId, true)) {
          fail('toast.unpinFailed')
          return
        }
        try {
          const uiWorkspace = scServices.uiWorkspace
          if (!uiWorkspace) return
          await uiWorkspace.unpinSession(sessionId)
          const current = scStores.view.getSnapshot()
          const order = Array.isArray(current.pinnedOrder) ? current.pinnedOrder : []
          const scopes = { ...(current.pinScopes || {}) }
          delete scopes[sessionId]
          scStores.view.set({ ...current, pinnedOrder: order.filter(id => id !== sessionId), pinScopes: scopes })
        } catch {
          fail('toast.unpinFailed')
        }
      }

      if (pinned) {
        return h('div', { className: 'dsh-sc-pin-menu-row', 'data-dsh-sc-pin-menu-row': '' },
          h('button', {
            type: 'button',
            role: 'menuitem',
            className: 'dsh-sc-pin-menu-action',
            onClick: unpin,
          },
            h('span', { className: 'dsh-sc-pin-menu-icon', 'aria-hidden': true }, h(IconPinFillRegular, { size: 14 })),
            h('span', { className: 'dsh-sc-pin-menu-label' }, t('row.unpin')),
          ),
        )
      }

      return h('div', { className: 'dsh-sc-pin-menu-row', 'data-dsh-sc-pin-menu-row': '' },
        h('button', {
          type: 'button',
          role: 'menuitem',
          className: 'dsh-sc-pin-menu-action',
          onClick: pin,
        },
          h('span', { className: 'dsh-sc-pin-menu-icon', 'aria-hidden': true }, h(IconPinOutlineRegular, { size: 14 })),
          h('span', { className: 'dsh-sc-pin-menu-label' }, t('row.pin')),
        ),
        h('div', {
          className: 'dsh-sc-pin-scope',
          role: 'radiogroup',
          'aria-label': t('pin.scopeLabel'),
        },
          ['workspace', 'global'].map(value => h('button', {
            key: value,
            type: 'button',
            role: 'radio',
            'aria-checked': selectedScope === value,
            className: 'dsh-sc-pin-scope-option' + (selectedScope === value ? ' is-active' : ''),
            onClick: (event) => {
              event.stopPropagation()
              event.preventDefault()
              setScope(value)
            },
          }, t(value === 'workspace' ? 'pin.scopeWorkspace' : 'pin.scopeGlobal'))),
        ),
      )
    }

    function SessionRow(props) {
      const {
        row, config, t, current, selection, onToggleSelect, onOpen, onPin,
        onArchive, onUnarchive, onArchivedOpen, onMove, useContextMenu, showWorkspace, folders, now,
        pinScope, pinNav, onPinScope, onMovePin, allowPin = true, located = false, inTimeGroup = false, hidePinAction = false,
        manualDragEnabled = false, manualDragging = false, manualDropBefore = null,
        onManualDragStart, onManualDragOver, onManualDrop, onManualDragEnd,
        onRename,
        onEditAnnotations,
      } = props
      const [menuOpen, setMenuOpen] = useState(false)
      const [renaming, setRenaming] = useState(false)
      const [renameValue, setRenameValue] = useState(row.title)
      const renameInputRef = useRef(null)
      const renameActiveRef = useRef(false)
      useEffect(() => {
        if (!renaming) return
        const input = renameInputRef.current
        try { input?.focus?.(); input?.select?.() } catch {}
      }, [renaming])
      const canRename = typeof onRename === 'function' && row.archived !== true && row.blank !== true && !selection.active
      const beginRename = () => {
        if (!canRename) return
        renameActiveRef.current = true
        setRenameValue(row.title)
        setRenaming(true)
      }
      const finishRename = (commit) => {
        if (!renameActiveRef.current) return
        renameActiveRef.current = false
        setRenaming(false)
        const value = renameValue.trim()
        if (commit && value && value !== row.title) onRename?.(row.id, value)
      }
      const contextMenu = typeof useContextMenu === 'function' ? useContextMenu() : null
      const selected = selection.active && selection.ids.includes(row.id)
      const toggleOrOpen = () => {
        if (renaming) return
        if (row.archived === true) {
          onArchivedOpen?.()
          return
        }
        if (selection.active) onToggleSelect(row.id)
        else onOpen(row.id)
      }
      const handlers = {
        onClick: (event) => {
          if (event.defaultPrevented) return
          const target = event.target
          if (target && typeof target.closest === 'function' && target.closest('input, textarea')) return
          if (target && target !== event.currentTarget) {
            const control = typeof target.closest === 'function'
              ? target.closest('button, input, a, [role="menuitem"], [role="radio"]')
              : null
            // The open control is the only nested button that activates the row.
            // Pin, overflow, checkbox, and menu items stay independent.
            if (control && !control.classList.contains('dsh-sc-row-open')) return
          }
          toggleOrOpen()
        },
        onKeyDown: (event) => {
          // Keyboard activation belongs to the focused open button or to the
          // independent row controls; bubbling from those controls must never
          // trigger the parent row as well.
          if (event.target !== event.currentTarget) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          toggleOrOpen()
        },
      }
      const triggerProps = contextMenu && typeof contextMenu.getTriggerProps === 'function'
        ? contextMenu.getTriggerProps({ kind: 'session', value: { sessionId: row.id, displayTitle: row.title } }, handlers)
        : handlers
      const fallbackScope = defaultPinScopeFor(config, {})
      const resolvedScope = resolvePinScope(pinScope, fallbackScope)
      const scopeLabel = t(resolvedScope === 'global' ? 'pin.currentGlobal' : 'pin.currentWorkspace')
      const pinTooltip = row.pinnedSession
        ? t('row.unpinScope', { scope: scopeLabel })
        : t(resolvedScope === 'global' ? 'row.pinDefaultGlobal' : 'row.pinDefaultWorkspace')
      const quickPinLabel = t(resolvedScope === 'global' ? 'row.pinQuickGlobal' : 'row.pinQuickWorkspace')
      const scopeOption = (label, active) => h('span', { className: 'dsh-sc-menu-option' },
        h('span', null, label),
        active ? h(IconCheckOutlineRegular, { size: 12, 'aria-hidden': true }) : null,
      )
      const items = []
      if (row.archived === true) {
        items.push({ id: 'unarchive', label: t('row.unarchive') })
      }
      else {
      if (config.pinSessions && allowPin) {
        if (row.pinnedSession) {
          items.push({ id: 'unpin', label: t('row.unpin') })
          items.push({ id: 'scope:global', label: scopeOption(t('pin.scopeOptionGlobal'), resolvedScope === 'global') })
          items.push({ id: 'scope:workspace', label: scopeOption(t('pin.scopeOptionWorkspace'), resolvedScope === 'workspace') })
          items.push({
            id: 'pin:up',
            label: t('row.pinUp'),
            disabled: !pinNav || !pinNav.up || !pinNav.prevId,
          })
          items.push({
            id: 'pin:down',
            label: t('row.pinDown'),
            disabled: !pinNav || !pinNav.down || !pinNav.nextId,
          })
        }
        else {
          items.push({ id: 'pin', label: quickPinLabel })
          items.push({ id: 'pin:global', label: t('row.pinGlobal') })
          items.push({ id: 'pin:workspace', label: t('row.pinWorkspace') })
        }
      }
      if (folders.length > 0) {
        items.push({
          id: 'move',
          label: t('row.moveToFolder'),
          submenu: [
            ...folders.map(folder => ({ id: `folder:${folder.id}`, label: folder.name })),
            { id: 'folder:none', label: t('folder.none') },
          ],
        })
      }
      if (typeof onEditAnnotations === 'function') {
        items.push({ id: 'annotations', label: t('row.editAnnotations') })
      }
      if (items.length > 0) items.push({ type: 'separator', id: 'sep' })
      items.push({ id: 'archive', label: t('row.archive'), danger: true })
      }
      const onMenuSelect = (id) => {
        setMenuOpen(false)
        if (id === 'unarchive') onUnarchive(row.id)
        else if (id === 'pin') onPin(row.id, false)
        else if (id === 'pin:global') onPin(row.id, false, 'global')
        else if (id === 'pin:workspace') onPin(row.id, false, 'workspace')
        else if (id === 'unpin') onPin(row.id, true)
        else if (id === 'scope:global' && resolvedScope !== 'global') onPinScope?.(row.id, 'global')
        else if (id === 'scope:workspace' && resolvedScope !== 'workspace') onPinScope?.(row.id, 'workspace')
        else if (id === 'pin:up' && pinNav?.up && pinNav.prevId) onMovePin?.(row.id, pinNav.prevId, resolvedScope, false)
        else if (id === 'pin:down' && pinNav?.down && pinNav.nextId) onMovePin?.(row.id, pinNav.nextId, resolvedScope, true)
        else if (id === 'archive') onArchive(row.id)
        else if (id.startsWith('folder:')) onMove(row.id, id === 'folder:none' ? null : id.slice(7))
        else if (id === 'annotations') onEditAnnotations?.(row.id)
      }
      const pinnedContext = row.pinnedSession === true
      const recentRow = Boolean(showWorkspace && !pinnedContext)
      const timeDisplay = rowTimeDisplayFor(config, inTimeGroup || pinnedContext)
      const showRowTime = Boolean(row.updatedAt && timeDisplay === 'show')
      const hideRowTime = Boolean(row.updatedAt && !showRowTime)
      const timeTooltipEnabled = timeDisplay === 'smart-hidden' || timeDisplay === 'hover'
      const updatedHint = row.updatedAt && timeTooltipEnabled ? t('row.updatedHint', { time: formatExactTime(row.updatedAt) }) : ''
      const compactRow = Boolean(inTimeGroup && !showWorkspace && timeDisplay !== 'show')
      const showWorkspaceMeta = Boolean(showWorkspace && row.workspaceName && (pinnedContext || config.showWorkspaceName !== false))
      const branchLabel = config.showSessionBranch !== false && typeof row.branch === 'string' ? row.branch.trim() : ''
      const stateLabel = row.state.labelKey ? t(row.state.labelKey) : ''
      const shortKey = row.state.labelKey ? row.state.labelKey.replace(/^state\./, 'state.short.') : ''
      const rawShort = shortKey ? t(shortKey) : ''
      const stateShortLabel = rawShort && rawShort !== shortKey && rawShort !== stateLabel ? rawShort : ''
      const stateNode = stateLabel ? h('span', {
        className: `dsh-sc-row-state dsh-sc-row-state--${row.state.tone}` + (stateShortLabel ? ' has-short' : ''),
        title: stateLabel,
        'aria-label': stateLabel,
        'aria-hidden': 'true',
      },
        h('span', { className: 'dsh-sc-row-state-full', 'aria-hidden': true }, stateLabel),
        stateShortLabel
          ? h('span', { className: 'dsh-sc-row-state-short', 'aria-hidden': true }, stateShortLabel)
          : null,
      ) : null
      const auxParts = []
      if (showWorkspaceMeta) auxParts.push(h('span', { key: 'ws', className: 'dsh-sc-row-ws', title: row.workspaceName }, row.workspaceName))
      const rowTags = Array.isArray(row.tags) ? row.tags : []
      const annHintParts = []
      if (rowTags.length > 0) annHintParts.push(t('row.tagsHint', { tags: rowTags.join(', ') }))
      if (typeof row.note === 'string' && row.note) annHintParts.push(row.note)
      const annHint = annHintParts.join('\n')
      if (row.favorite === true) auxParts.push(h('span', {
        key: 'ann-favorite',
        className: 'dsh-sc-row-flag dsh-sc-row-flag--favorite',
        role: 'img',
        'aria-label': t('row.favorite'),
        title: annHint || t('row.favorite'),
      }, '★'))
      if (row.todo === true) auxParts.push(h('span', {
        key: 'ann-todo',
        className: 'dsh-sc-row-flag dsh-sc-row-flag--todo',
        role: 'img',
        'aria-label': t('row.todo'),
        title: annHint || t('row.todo'),
      }, '☑'))
      if (rowTags.length > 0) auxParts.push(h('span', {
        key: 'ann-tags',
        className: 'dsh-sc-row-tags',
        title: annHint || undefined,
      }, rowTags.map(tag => `#${tag}`).join(' ')))
      if (row.snippet) auxParts.push(h('span', { key: 'snippet', className: 'dsh-sc-row-snippet', title: row.snippet }, row.snippet))
      if (branchLabel) auxParts.push(h('span', {
        key: 'branch',
        className: 'dsh-sc-row-branch',
        title: t('row.branchHint', { branch: branchLabel }),
      }, h(BranchGlyph, { size: 12 }), h('span', { className: 'dsh-sc-row-branch-name' }, branchLabel)))
      if (showRowTime) auxParts.push(h('span', {
        key: 'time',
        className: 'dsh-sc-row-time',
        title: row.updatedAt ? t('row.updatedHint', { time: formatExactTime(row.updatedAt) }) : undefined,
      }, formatRelativeTime(row.updatedAt, now, t)))
      if (row.folderName) auxParts.push(h('span', { key: 'folder', className: 'dsh-sc-row-folder', title: row.folderName }, row.folderName))
      if (stateLabel) auxParts.push(h('span', {
        key: 'state-icon',
        className: `dsh-sc-row-status dsh-sc-row-status--${row.state.tone}`,
        role: 'img',
        'aria-label': stateLabel,
        title: stateLabel,
      }, h('span', { className: `dsh-sc-dot dsh-sc-dot--${row.state.tone}`, 'aria-hidden': true })))
      if (stateNode) auxParts.push(stateNode)
      const auxNode = auxParts.length > 0
        ? h('span', { className: 'dsh-sc-row-meta dsh-sc-row-aux' }, auxParts)
        : null
      return h('div', {
        className: 'dsh-sc-row' + (current ? ' is-current' : '') + (selected ? ' is-selected' : '')
          + (row.archived === true ? ' is-archived' : '')
          + (manualDragging ? ' is-manual-dragging' : '')
          + (manualDropBefore ? ` is-drop-${manualDropBefore}` : '')
          + (located ? ' is-located' : '') + (row.state.tone !== 'idle' ? ` is-${row.state.tone}` : '')
          + (compactRow ? ' is-compact-row' : '') + (recentRow ? ' is-recent-row' : ''),
        role: 'group',
        'data-session-id': row.id,
        'data-dsh-sc-archived': row.archived === true ? '' : undefined,
        title: updatedHint || undefined,
        draggable: manualDragEnabled && !renaming ? true : undefined,
        onDragStart: manualDragEnabled ? (event => onManualDragStart?.(event, row)) : undefined,
        onDragOver: manualDragEnabled ? (event => onManualDragOver?.(event, row)) : undefined,
        onDrop: manualDragEnabled ? (event => onManualDrop?.(event, row)) : undefined,
        onDragEnd: manualDragEnabled ? (event => onManualDragEnd?.(event, row)) : undefined,
        'data-dsh-sc-time-hidden': hideRowTime ? '' : undefined,
        'data-dsh-sc-time-display': timeDisplay,
        ...triggerProps,
      },
        selection.active && row.archived !== true ? h('input', {
          type: 'checkbox',
          className: 'dsh-sc-check',
          checked: selected,
          'aria-label': t('row.select'),
          onClick: event => { event.stopPropagation() },
          onKeyDown: event => { event.stopPropagation() },
          onChange: () => onToggleSelect(row.id),
        }) : null,
        h('button', {
          type: 'button',
          className: 'dsh-sc-row-open',
          'aria-current': current ? 'true' : undefined,
          'aria-disabled': row.archived === true ? 'true' : undefined,
          title: row.archived === true ? t('row.archived') : undefined,
          onKeyDown: (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            event.stopPropagation()
            toggleOrOpen()
          },
        },
          h('span', { className: 'dsh-sc-row-main' + (compactRow ? ' is-compact' : '') },
            renaming ? h('input', {
              ref: renameInputRef,
              type: 'text',
              className: 'dsh-sc-rename-input',
              value: renameValue,
              'aria-label': t('row.renameInput'),
              autoComplete: 'off',
              spellCheck: false,
              onClick: event => event.stopPropagation(),
              onDoubleClick: event => event.stopPropagation(),
              onChange: event => setRenameValue(event.target.value),
              onBlur: () => finishRename(true),
              onKeyDown: (event) => {
                event.stopPropagation()
                if (event.key === 'Enter') {
                  event.preventDefault()
                  finishRename(true)
                }
                else if (event.key === 'Escape') {
                  event.preventDefault()
                  finishRename(false)
                }
              },
            }) : h('span', {
              className: 'dsh-sc-row-title',
              title: row.archived === true
                ? `${row.title}\n${t('row.archived')}`
                : (updatedHint ? `${row.title}\n${updatedHint}` : row.title),
              onDoubleClick: canRename ? (event) => {
                event.preventDefault()
                event.stopPropagation()
                beginRename()
              } : undefined,
            }, row.title),
          ),
          auxNode,
        ),
        h('div', { className: 'dsh-sc-row-actions' },
          row.archived === true ? h('button', {
            type: 'button',
            className: 'dsh-sc-icon-btn dsh-sc-row-action dsh-sc-row-unarchive',
            'aria-label': t('row.unarchive'),
            title: t('row.unarchive'),
            onClick: (event) => { event.stopPropagation(); onUnarchive(row.id) },
            onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation() },
          }, h(IconUnarchiveOutlineRegular, { size: 13 })) : (config.pinSessions && allowPin && !hidePinAction ? h('button', {
            type: 'button',
            className: 'dsh-sc-icon-btn dsh-sc-row-action dsh-sc-row-pin' + (row.pinnedSession ? ' is-active' : ''),
            'aria-label': pinTooltip,
            title: pinTooltip,
            'aria-pressed': row.pinnedSession ? 'true' : 'false',
            onClick: (event) => { event.stopPropagation(); onPin(row.id, row.pinnedSession) },
            onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation() },
          }, h(row.pinnedSession ? IconPinFillRegular : IconPinOutlineRegular, { size: 12 })) : null),
          h(Menu, {
            open: menuOpen,
            onClose: () => setMenuOpen(false),
            anchor: h('button', {
              type: 'button',
              className: 'dsh-sc-icon-btn dsh-sc-row-action dsh-sc-row-more',
              'aria-label': t('row.more'),
              title: t('row.more'),
              'aria-haspopup': 'menu',
              'aria-expanded': menuOpen,
              onClick: (event) => { event.stopPropagation(); setMenuOpen(value => !value) },
              onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation() },
            }, h(IconEllipsisOutlineRegular, { size: 14 })),
            items,
            onSelect: onMenuSelect,
            portal: true,
            align: 'end',
            minWidthFromAnchor: true,
          }),
        ),
      )
    }

    function countRowStates(rows) {
      const counts = { running: 0, pending: 0, unread: 0 }
      for (const row of uniqueRowsById(rows)) {
        const primary = primaryState(row.state)
        if (primary === 'running') counts.running++
        else if (primary === 'pending') counts.pending++
        else if (primary === 'unread') counts.unread++
      }
      return counts
    }

    function renderChevron(collapsed, size = 12, key) {
      return h('span', {
        key,
        className: 'dsh-sc-chevron' + (collapsed ? ' is-collapsed' : ''),
        'aria-hidden': true,
      }, h(IconChevronDownOutlineRegular, { size }))
    }

    function BranchGlyph({ size = 12 } = {}) {
      return h('svg', {
        className: 'dsh-sc-branch-icon',
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': true,
      },
        h('path', {
          d: 'M4.5 2.5v8.2M4.5 5.5h4a2 2 0 0 1 2 2v2',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
        h('circle', { cx: 4.5, cy: 12.8, r: 1.4, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('circle', { cx: 10.5, cy: 11, r: 1.4, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('circle', { cx: 4.5, cy: 2.5, r: 1.1, fill: 'currentColor' }),
      )
    }

    function CalendarGlyph({ size = 14 } = {}) {
      return h('svg', {
        className: 'dsh-sc-calendar-icon',
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false',
      },
        h('rect', { key: 'frame', x: 2.2, y: 3.3, width: 11.6, height: 10.2, rx: 2 }),
        h('path', { key: 'binding', d: 'M5.1 1.8v3M10.9 1.8v3M2.2 6.5h11.6' }),
      )
    }

    function SearchGlyph({ size = 14 } = {}) {
      return h('svg', {
        className: 'dsh-sc-search-glyph',
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        'aria-hidden': true,
        focusable: 'false',
      },
        h('circle', { cx: 7, cy: 7, r: 4.25 }),
        h('path', { d: 'M10.25 10.25 14 14' }),
      )
    }

    function LocateGlyph({ size = 14 } = {}) {
      return h('svg', {
        className: 'dsh-sc-locate-glyph',
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.45,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        focusable: 'false',
      },
        h('circle', { cx: 8, cy: 8, r: 4.1 }),
        h('circle', { cx: 8, cy: 8, r: 1.05, fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M8 1.5v2.1M8 12.4v2.1M1.5 8h2.1M12.4 8h2.1' }),
      )
    }

    function CollapseWrap({ collapsed, children }) {
      return h('div', {
        className: 'dsh-sc-collapse' + (collapsed ? ' is-collapsed' : ''),
        'aria-hidden': collapsed ? 'true' : undefined,
        inert: collapsed ? true : undefined,
      },
        h('div', { className: 'dsh-sc-collapse-inner' }, children),
      )
    }

    function renderCountNumber(count, className, fullLabel, decorative = false, key) {
      const exact = String(count)
      const compact = formatCompactCount(count)
      return h('span', {
        key,
        className: className + ' dsh-sc-num' + (compact !== exact ? ' has-compact' : ''),
        title: decorative ? undefined : fullLabel,
        'aria-label': decorative ? undefined : fullLabel,
        'aria-hidden': decorative ? true : undefined,
      },
        h('span', { className: 'dsh-sc-num-full' }, exact),
        compact !== exact ? h('span', { className: 'dsh-sc-num-compact', 'aria-hidden': true }, compact) : null,
      )
    }

    function renderStatusHints(counts, t, showNumbers, key) {
      if (!counts) return null
      const hints = [
        counts.running > 0 ? { key: 'running', tone: 'running', count: counts.running, label: t('dock.running'), short: t('hint.running') } : null,
        counts.pending > 0 ? { key: 'pending', tone: 'pending', count: counts.pending, label: t('dock.pending'), short: t('hint.pending') } : null,
        counts.unread > 0 ? { key: 'unread', tone: 'unread', count: counts.unread, label: t('dock.unread'), short: t('hint.unread') } : null,
      ].filter(Boolean)
      if (hints.length === 0) return null
      return h('span', { key, className: 'dsh-sc-status-hints', role: 'group', 'aria-label': hints.map(hint => showNumbers ? `${hint.label} ${hint.count}` : hint.label).join('，') },
        hints.map(hint => {
          const fullLabel = showNumbers ? `${hint.label} ${hint.count}` : hint.label
          return h('span', {
            key: hint.key,
            className: `dsh-sc-status-hint dsh-sc-status-hint--${hint.tone}`,
            title: fullLabel,
          },
            h('span', { className: `dsh-sc-dot dsh-sc-dot--${hint.tone}`, 'aria-hidden': true }),
            h('span', { className: 'dsh-sc-status-name' }, hint.short),
            showNumbers ? renderCountNumber(hint.count, `dsh-sc-status-count dsh-sc-status-count--${hint.tone}`, fullLabel) : null,
          )
        }),
      )
    }

    function renderScopeStatusHints(counts, t, showNumbers, key) {
      if (!counts || showNumbers === false) return null
      const hints = [
        counts.running > 0 ? { key: 'running', tone: 'running', count: counts.running, label: t('dock.running') } : null,
        counts.pending > 0 ? { key: 'pending', tone: 'pending', count: counts.pending, label: t('dock.pending') } : null,
        counts.unread > 0 ? { key: 'unread', tone: 'unread', count: counts.unread, label: t('dock.unread') } : null,
      ].filter(Boolean)
      if (hints.length === 0) return null
      return h('span', {
        key,
        className: 'dsh-sc-scope-hints',
        'data-dsh-sc-scope-hints': '',
        role: 'group',
        'aria-label': hints.map(hint => `${hint.label} ${hint.count}`).join('，'),
      }, hints.map(hint => {
        const fullLabel = `${hint.label} ${hint.count}`
        return h('span', {
          key: hint.key,
          className: `dsh-sc-scope-hint dsh-sc-scope-hint--${hint.tone}`,
          title: fullLabel,
        },
          h('span', { className: `dsh-sc-dot dsh-sc-dot--${hint.tone}`, 'aria-hidden': true }),
          renderCountNumber(hint.count, `dsh-sc-scope-hint-count dsh-sc-scope-hint-count--${hint.tone}`, fullLabel),
        )
      }))
    }

    function CompactTabs({ id, value, options, onChange, label, className }) {
      const onTabKeyDown = (event, index) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        let nextIndex = index
        if (event.key === 'ArrowLeft') nextIndex = (index - 1 + options.length) % options.length
        else if (event.key === 'ArrowRight') nextIndex = (index + 1) % options.length
        else if (event.key === 'Home') nextIndex = 0
        else if (event.key === 'End') nextIndex = options.length - 1
        const next = options[nextIndex]
        if (!next) return
        if (next.value !== value) onChange(next.value)
        try {
          requestAnimationFrame(() => {
            const element = typeof document !== 'undefined' ? document.getElementById(`${id}-${next.value}`) : null
            element?.focus?.()
          })
        } catch {}
      }
      return h('div', {
        id,
        className: 'dsh-sc-tabs' + (className ? ` ${className}` : ''),
        role: 'group',
        'aria-label': label,
      },
        options.map((option, index) => {
          const active = option.value === value
          return h('button', {
            key: option.value,
            id: `${id}-${option.value}`,
            type: 'button',
            title: option.title || option.ariaLabel,
            'aria-pressed': active,
            'aria-label': option.ariaLabel,
            className: 'dsh-sc-tab' + (active ? ' is-active' : '') + (option.className ? ` ${option.className}` : ''),
            onClick: () => { if (!active) onChange(option.value) },
            onKeyDown: (event) => onTabKeyDown(event, index),
          }, option.label)
        }),
      )
    }

    function Dock(props) {
      const { config, rows, collapsed, onToggle, onOpen, t, now, wide, useContextMenu, compact } = props
      if (!config.dockEnabled || !wide) return null
      const contextMenu = typeof useContextMenu === 'function' ? useContextMenu() : null
      const active = rows.filter(row => primaryState(row.state) !== 'idle')
      const collapseEnabled = config.collapseDock !== false
      const isCollapsed = collapseEnabled && Boolean(collapsed)
      const counts = countRowStates(active)
      if (active.length === 0) {
        return null
      }
      const dockCount = (key, tone, count) => {
        const fullLabel = `${t(`dock.${key}`)} ${count}`
        return h('span', {
          key: tone,
          className: `dsh-sc-dock-count dsh-sc-dock-count--${tone}`,
          'aria-hidden': true,
        },
          h('span', { className: 'dsh-sc-dock-count-name', 'aria-hidden': true }, t(`hint.${key}`)),
          renderCountNumber(count, 'dsh-sc-dock-count-num', fullLabel, true),
        )
      }
      const countSummary = config.dockCounts
        ? [['running', counts.running], ['pending', counts.pending], ['unread', counts.unread]]
          .filter(([, count]) => count > 0)
          .map(([key, count]) => `${t(`hint.${key}`)} ${count}`)
          .join(' · ')
        : ''
      const toggleLabel = `${t(isCollapsed ? 'dock.expand' : 'dock.collapse')}${countSummary ? ` · ${countSummary}` : ''}`
      const headContent = [
        h('span', { key: 'dot', className: 'dsh-sc-dock-dot' }),
        h('span', { key: 'title', className: 'dsh-sc-dock-title' }, t('dock.title')),
        config.dockCounts ? h('span', { key: 'counts', className: 'dsh-sc-dock-counts' },
          counts.running > 0 ? dockCount('running', 'running', counts.running) : null,
          counts.pending > 0 ? dockCount('pending', 'pending', counts.pending) : null,
          counts.unread > 0 ? dockCount('unread', 'unread', counts.unread) : null,
        ) : null,
        collapseEnabled
          ? renderChevron(isCollapsed, 13, 'chevron')
          : null,
      ]
      const head = collapseEnabled
        ? h('button', {
          type: 'button',
          className: 'dsh-sc-dock-head dsh-sc-dock-toggle',
          'aria-expanded': !isCollapsed,
          'aria-label': toggleLabel,
          title: toggleLabel,
          onClick: onToggle,
        }, headContent)
        : h('div', { className: 'dsh-sc-dock-head' }, headContent)
      return h('div', { className: 'dsh-sc-dock' + (compact ? ' dsh-sc-compact' : ''), 'data-dsh-sc-dock': '' },
        head,
        h(CollapseWrap, { collapsed: isCollapsed },
          h('div', { className: 'dsh-sc-dock-list' },
            active.map(row => {
            const triggerProps = contextMenu && typeof contextMenu.getTriggerProps === 'function'
              ? contextMenu.getTriggerProps({ kind: 'session', value: { sessionId: row.id, displayTitle: row.title } })
              : {}
            const dockTimeDisplay = rowTimeDisplayFor(config, false)
            const dockTimeHint = row.updatedAt && dockTimeDisplay === 'hover'
              ? t('row.updatedHint', { time: formatExactTime(row.updatedAt) })
              : ''
            return h('button', {
              key: row.id,
              type: 'button',
              className: 'dsh-sc-dock-row',
              title: dockTimeHint || undefined,
              'data-session-id': row.id,
              'data-dsh-sc-time-display': dockTimeDisplay,
              onClick: () => onOpen(row.id),
              ...triggerProps,
            },
            h('span', { className: `dsh-sc-dot dsh-sc-dot--${row.state.tone}` }),
            h('span', { className: 'dsh-sc-dock-row-main' },
              h('span', { className: 'dsh-sc-dock-row-title', title: row.title }, row.title),
              h('span', { className: 'dsh-sc-dock-row-meta' },
                [
                  config.showWorkspaceName && row.workspaceName ? row.workspaceName : null,
                  row.state.labelKey ? t(row.state.labelKey) : null,
                  row.updatedAt && dockTimeDisplay === 'show' ? formatRelativeTime(row.updatedAt, now, t) : null,
                ].filter(Boolean).join(' · '),
              ),
            ),
            )
            }),
          ),
        ),
      )
    }

    const ErrorBoundaryBase = (() => {
      try { return class extends React.Component {} } catch { return class {} }
    })()

    class EnhancedErrorBoundary extends ErrorBoundaryBase {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }
      static getDerivedStateFromError() {
        return { failed: true }
      }
      componentDidCatch(error) {
        try { this.props.onError?.(error) } catch {}
      }
      render() {
        return this.state.failed ? null : this.props.children
      }
    }

    function SidebarReady({ onReady, children }) {
      useEffect(() => {
        onReady?.()
      }, [onReady])
      return children
    }

    function NativeModeEntry({ t, crashed, onRestore }) {
      const title = crashed ? t('mode.crashedTitle') : t('mode.nativeTitle')
      const desc = crashed ? t('mode.crashedDesc') : t('mode.nativeDesc')
      const action = crashed ? t('mode.retryEnhanced') : t('mode.restoreEnhanced')
      return h('div', {
        className: 'dsh-sc-native-entry' + (crashed ? ' is-fallback' : ''),
        role: 'group',
        'aria-label': t('mode.enhancedLabel'),
        'data-dsh-sc-native-entry': crashed ? 'fallback' : 'native',
      },
        h('div', { className: 'dsh-sc-native-entry-copy' },
          h('span', { className: 'dsh-sc-native-entry-title' }, title),
          h('span', { className: 'dsh-sc-native-entry-desc' }, desc),
        ),
        h('button', {
          type: 'button',
          className: 'dsh-sc-native-entry-action',
          title: action,
          onClick: onRestore,
        }, action),
      )
    }

    function PinUndoNotice({ notice, t, onUndo, onDismiss }) {
      const expiresAt = typeof notice.expiresAt === 'number' ? notice.expiresAt : null
      useEffect(() => {
        const remaining = expiresAt === null ? UNDO_TOAST_MS : expiresAt - Date.now()
        if (remaining <= 0) {
          onDismiss?.()
          return undefined
        }
        const timer = setTimeout(() => onDismiss?.(), remaining)
        return () => clearTimeout(timer)
      }, [notice.seq, expiresAt, onDismiss])
      if (expiresAt !== null && Date.now() >= expiresAt) return null
      return h('div', {
        className: 'dsh-sc-undo-toast',
        role: 'status',
        'aria-live': 'polite',
        'data-dsh-sc-undo-toast': '',
      },
        h('span', { className: 'dsh-sc-undo-icon', 'aria-hidden': true }, h(IconCheckOutlineRegular, { size: 14 })),
        h('span', { className: 'dsh-sc-undo-message' }, notice.message),
        notice.undo ? h('button', {
          type: 'button',
          className: 'dsh-sc-undo-action',
          onClick: onUndo,
        }, t('action.undo')) : null,
        h('button', {
          type: 'button',
          className: 'dsh-sc-undo-close',
          'aria-label': t('common.close'),
          title: t('common.close'),
          onClick: onDismiss,
        }, '×'),
      )
    }

    function readOpenNativeSearch(header) {
      const input = header?.querySelector?.('input[type="text"]')
      if (!input) return null
      const tabindex = input.getAttribute('tabindex')
      const expanded = Array.from(header.querySelectorAll('button[aria-expanded="true"]')).length > 0
      if (tabindex === '0' || (expanded && tabindex !== '-1')) return { header, input }
      return null
    }

    function findNativeSearchHeaders() {
      if (typeof document === 'undefined') return []
      const scoped = Array.from(document.querySelectorAll('[data-slot="sidebar.workspaces"] [data-sidebar-workspace-header]'))
      return scoped.length > 0 ? scoped : Array.from(document.querySelectorAll('[data-sidebar-workspace-header]'))
    }

    function useNativeSearchOverride(enabled) {
      const [override, setOverride] = useState(false)
      const [focusTick, setFocusTick] = useState(0)
      const overrideRef = useRef(false)
      const openPairRef = useRef(null)
      const pendingFocusRef = useRef(null)
      overrideRef.current = override

      useEffect(() => {
        if (!enabled || typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
          openPairRef.current = null
          pendingFocusRef.current = null
          overrideRef.current = false
          setOverride(false)
          return undefined
        }
        let disposed = false
        const observer = new MutationObserver(() => { if (!disposed) sync() })
        const observeTargets = (headers) => {
          observer.disconnect()
          const seen = new Set()
          const observe = (node, options) => {
            if (!node || seen.has(node)) return
            seen.add(node)
            observer.observe(node, options)
          }
          const slots = Array.from(document.querySelectorAll('[data-slot="sidebar.workspaces"]'))
          for (const slot of slots) {
            observe(slot, { childList: true, subtree: true })
            for (let node = slot.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
              observe(node, { childList: true })
            }
          }
          for (const header of headers) {
            observe(header.parentElement, { childList: true })
            observe(header, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ['tabindex', 'aria-expanded'],
            })
          }
          observe(document.body, { childList: true })
        }
        const sync = () => {
          if (disposed) return
          const headers = findNativeSearchHeaders()
          observeTargets(headers)
          let open = null
          for (const header of headers) {
            open = readOpenNativeSearch(header)
            if (open) break
          }
          const previous = openPairRef.current
          if (open) {
            if (!overrideRef.current) {
              overrideRef.current = true
              setOverride(true)
            }
            if (!previous || previous.header !== open.header || previous.input !== open.input) {
              openPairRef.current = open
              pendingFocusRef.current = open
              setFocusTick(value => value + 1)
            }
          }
          else {
            openPairRef.current = null
            pendingFocusRef.current = null
            if (overrideRef.current) {
              overrideRef.current = false
              setOverride(false)
            }
          }
        }
        sync()
        return () => {
          disposed = true
          observer.disconnect()
          openPairRef.current = null
          pendingFocusRef.current = null
          overrideRef.current = false
        }
      }, [enabled])

      useEffect(() => {
        if (!enabled || !override) return undefined
        const pair = pendingFocusRef.current
        if (!pair) return undefined
        pendingFocusRef.current = null
        const frame = requestAnimationFrame(() => {
          const current = readOpenNativeSearch(pair.header)
          const input = pair.input
          if (!current || current.input !== input || !input.isConnected) return
          const active = document.activeElement
          if (active === input) return
          if (active && active !== document.body && active !== document.documentElement && active.isConnected) {
            const trigger = pair.header.querySelector('button[aria-expanded="true"]')
            if (active !== trigger) return
          }
          try { input.focus({ preventScroll: true }) } catch { try { input.focus() } catch {} }
        })
        return () => { cancelAnimationFrame(frame) }
      }, [enabled, override, focusTick])

      return Boolean(enabled && override)
    }

    function ConfirmDialog({ request, t, onConfirm, onCancel }) {
      let description = ''
      if (request) {
        if (request.mainRunning && request.childIds.length > 0) {
          description = t('confirm.sessionDesc', { title: request.title, n: request.childIds.length })
        }
        else if (request.mainRunning) {
          description = t('confirm.sessionDescNoSubagents', { title: request.title })
        }
        else {
          description = t('confirm.sessionDescChildrenOnly', { title: request.title, n: request.childIds.length })
        }
      }
      return h(Modal, {
        open: Boolean(request),
        onClose: onCancel,
        title: t('confirm.sessionTitle'),
        closeLabel: t('common.close'),
        tone: 'warning',
        description,
        footer: h(Fragment, null,
          h(Button, { variant: 'ghost', onClick: onCancel, 'data-modal-autofocus': true }, t('confirm.cancel')),
          h(Button, { variant: 'primary', onClick: onConfirm }, t('confirm.stop')),
        ),
      })
    }

    function FolderDialog({ open, t, onClose, onCreate }) {
      const [name, setName] = useState('')
      useEffect(() => { if (open) setName('') }, [open])
      const submit = () => {
        const trimmed = name.trim()
        if (!trimmed) return
        onCreate(trimmed)
        onClose()
      }
      return h(Modal, {
        open,
        onClose,
        title: t('folder.newTitle'),
        closeLabel: t('common.close'),
        footer: h(Fragment, null,
          h(Button, { variant: 'ghost', onClick: onClose }, t('folder.cancel')),
          h(Button, { variant: 'primary', disabled: !name.trim(), onClick: submit }, t('folder.create')),
        ),
      },
        h('input', {
          className: 'dsh-sc-input',
          value: name,
          placeholder: t('folder.namePlaceholder'),
          'aria-label': t('folder.namePlaceholder'),
          'data-modal-autofocus': true,
          onChange: event => setName(event.target.value),
          onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); submit() } },
        }),
      )
    }

    function AnnotationsDialog({ target, t, onClose, onSave }) {
      const [tags, setTags] = useState('')
      const [note, setNote] = useState('')
      const [favorite, setFavorite] = useState(false)
      const [todo, setTodo] = useState(false)
      const targetRef = useRef(target)
      targetRef.current = target
      const targetId = target ? String(target.id) : null
      useEffect(() => {
        const current = targetRef.current
        if (!current) return
        setTags(current.entry.tags.join(', '))
        setNote(current.entry.note)
        setFavorite(current.entry.favorite)
        setTodo(current.entry.todo)
      }, [targetId])
      const tagsInput = splitTagInput(tags)
      const overLimit = tagsInput.length > ANNOTATION_LIMITS.maxTags
        || tagsInput.some(tag => tag.length > ANNOTATION_LIMITS.maxTagLength)
        || note.length > ANNOTATION_LIMITS.maxNoteLength
      const submit = () => {
        if (!target || overLimit) return
        onSave(target.id, { tags, note, favorite, todo })
        onClose()
      }
      const clearAll = () => {
        setTags('')
        setNote('')
        setFavorite(false)
        setTodo(false)
      }
      const hintVars = {
        tags: tagsInput.length,
        maxTags: ANNOTATION_LIMITS.maxTags,
        maxTagLength: ANNOTATION_LIMITS.maxTagLength,
        note: note.length,
        maxNote: ANNOTATION_LIMITS.maxNoteLength,
        maxNoteLength: ANNOTATION_LIMITS.maxNoteLength,
      }
      return h(Modal, {
        open: Boolean(target),
        onClose,
        title: target ? `${t('ann.title')} · ${target.title}` : t('ann.title'),
        closeLabel: t('common.close'),
        footer: h(Fragment, null,
          h(Button, { variant: 'ghost', onClick: clearAll }, t('ann.clear')),
          h(Button, { variant: 'ghost', onClick: onClose }, t('folder.cancel')),
          h(Button, { variant: 'primary', disabled: overLimit, onClick: submit }, t('ann.save')),
        ),
      },
        h('div', { className: 'dsh-sc-ann-switches' },
          h(Switch, { checked: favorite, onChange: setFavorite, label: t('ann.favorite') }),
          h(Switch, { checked: todo, onChange: setTodo, label: t('ann.todo') }),
        ),
        h('label', { className: 'dsh-sc-field-label', htmlFor: 'dsh-sc-ann-tags' }, t('ann.tagsLabel')),
        h('input', {
          id: 'dsh-sc-ann-tags',
          className: 'dsh-sc-input',
          value: tags,
          placeholder: t('ann.tagsPlaceholder'),
          'data-modal-autofocus': true,
          onChange: event => setTags(event.target.value),
        }),
        h('label', { className: 'dsh-sc-field-label', htmlFor: 'dsh-sc-ann-note' }, t('ann.noteLabel')),
        h('textarea', {
          id: 'dsh-sc-ann-note',
          className: 'dsh-sc-input dsh-sc-ann-note',
          value: note,
          placeholder: t('ann.notePlaceholder'),
          rows: 3,
          onChange: event => setNote(event.target.value),
        }),
        h('div', {
          className: 'dsh-sc-ann-hint' + (overLimit ? ' is-over' : ''),
          role: overLimit ? 'alert' : 'status',
        }, t(overLimit ? 'ann.overLimit' : 'ann.hint', hintVars)),
      )
    }

    function ArchivedDialog({ open, t, rows, onRestore, onClose }) {
      return h(Modal, {
        open,
        onClose,
        title: t('archive.title'),
        closeLabel: t('common.close'),
        footer: h(Button, { variant: 'ghost', onClick: onClose }, t('archive.close')),
      },
        rows.length === 0
          ? h('div', { className: 'dsh-sc-note' }, t('archive.empty'))
          : h('div', { className: 'dsh-sc-archive-list' },
            rows.map(row => h('div', { key: row.id, className: 'dsh-sc-archive-row' },
              h('div', { className: 'dsh-sc-archive-main' },
                h('div', { className: 'dsh-sc-archive-title', title: row.title }, row.title),
                h('div', { className: 'dsh-sc-archive-meta' },
                  [row.workspaceName, row.updatedAt ? formatRelativeTime(row.updatedAt, Date.now(), t) : ''].filter(Boolean).join(' · '),
                ),
              ),
              h(Button, { variant: 'outline', size: 'sm', onClick: () => onRestore(row.id) }, t('archive.restore')),
            )),
          ),
      )
    }

    function SidebarSettingsDialog({ open, form, locale, stores, t, onClose }) {
      return h(Modal, {
        open,
        onClose,
        title: t('more.settings'),
        closeLabel: t('common.close'),
        footer: h(Button, { variant: 'ghost', onClick: onClose }, t('common.close')),
      },
        h('div', { className: 'dsh-sc-settings-modal', 'data-dsh-sc-settings-modal': '' },
          h(SettingsPage, { form, locale, stores, onSidebarModeChange: onClose }),
        ),
      )
    }

    function DailySidebar(props) {
      const {
        config, view, folders, selection, derived, groups, currentSessionId, t,
        actions, useContextMenu, now, compact, animations, workspaces,
        globalPinnedRows, pinnedCollapsed: pinnedCollapsedProp, visibleRows,
        search, hasAnyRows, pinAllowed, sessionCreateAllowed, scrollRef, onScroll,
        canLocateCurrent, locateHighlightId, scopeCounts,
      } = props
      const contextMenu = typeof useContextMenu === 'function' ? useContextMenu() : null
      const pinnedRows = Array.isArray(globalPinnedRows) ? globalPinnedRows : (derived.pinnedRows || [])
      const listedRows = Array.isArray(visibleRows) ? visibleRows : derived.rest
      const pinScopes = view.pinScopes || {}
      const fallbackPinScope = defaultPinScopeFor(config, view)
      const pinScopeOf = row => resolvePinScope(pinScopes[row.id], fallbackPinScope)
      const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false)
      const [workspaceSearchQuery, setWorkspaceSearchQuery] = useState('')
      const [moreOpen, setMoreOpen] = useState(false)
      const [moveMenuOpen, setMoveMenuOpen] = useState(false)
      const [pinnedDrag, setPinnedDrag] = useState(null)
      const [pinnedDrop, setPinnedDrop] = useState(null)
      const [manualDrag, setManualDrag] = useState(null)
      const [manualDrop, setManualDrop] = useState(null)
      const [manualGroupDrag, setManualGroupDrag] = useState(null)
      const [manualGroupDrop, setManualGroupDrop] = useState(null)
      const [expandedGroupRows, setExpandedGroupRows] = useState({})
      const moreButtonRef = useRef(null)
      const workspaceList = workspaces?.items || []
      const recentGlobal = view.viewMode === 'flat'
      const singleWorkspace = view.viewMode === 'grouped' && Boolean(view.workspaceId)
      const activeSortBy = sortByForView(view)
      const currentWorkspace = !recentGlobal && view.workspaceId
        ? workspaceList.find(workspace => workspace.workspaceId === view.workspaceId)
        : null
      const canCreateCurrent = singleWorkspace && currentWorkspace
        && (typeof sessionCreateAllowed !== 'function' || sessionCreateAllowed(currentWorkspace.workspaceId))
      const workspaceTriggerProps = (group) => {
        if (!contextMenu || typeof contextMenu.getTriggerProps !== 'function' || group.type !== 'workspace') return {}
        const workspace = workspaceList.find(item => item.workspaceId === group.workspaceId)
        if (!workspace) return {}
        return contextMenu.getTriggerProps({
          kind: 'workspace',
          value: {
            workspaceId: workspace.workspaceId,
            path: workspace.path,
            displayTitle: workspaceTitle(workspace, t),
          },
        }, {})
      }
      const collapsePinnedEnabled = config.collapsePinned !== false
      const pinnedCollapsed = collapsePinnedEnabled && (pinnedCollapsedProp !== undefined ? Boolean(pinnedCollapsedProp) : Boolean(view.pinnedAreaCollapsed))
      const collapseIndividualEnabled = config.collapseIndividualWorkspaces !== false
      const collapseWorkspacesEnabled = config.collapseWorkspaces !== false
      const workspacesCollapsed = collapseWorkspacesEnabled && Boolean(view.workspacesCollapsed)
      const singleWorkspaceKey = singleWorkspace
        ? singleWorkspaceCollapseKey(currentWorkspace?.workspaceId || view.workspaceId)
        : null
      const singleCollapsed = Boolean(collapseWorkspacesEnabled && singleWorkspaceKey && view.collapsed?.[singleWorkspaceKey])
      const topCollapsed = singleWorkspace ? singleCollapsed : workspacesCollapsed
      const topContentHidden = topCollapsed
      const pinnedCounts = countRowStates(pinnedRows)
      const pinnedMaxHeight = PIN_MAX_HEIGHT_CSS[config.pinMaxHeight] || PIN_MAX_HEIGHT_CSS.auto
      const pinDragEnabled = config.pinDragSort !== false
      const showGlobalPinned = config.pinSessions === true && pinnedRows.length > 0
      const showGlobalDropzone = config.pinSessions === true && !showGlobalPinned && Boolean(pinnedDrag)
      const workspacePinnedRows = orderPinnedRows(
        (derived.rows || []).filter(row => row.pinnedSession === true && pinScopeOf(row) === 'workspace'),
        view.pinnedOrder,
      )
      const timeGroupingEnabled = timeGroupingForView(view, config)
      const folderTimeGroupingEnabled = view.viewMode === 'grouped' && !view.workspaceId && timeGroupingEnabled
      const timeGroupsCollapsibleEnabled = config.timeGroupsCollapsible === true
      const ordinaryListedRows = listedRows.filter(row => !(row.pinnedSession === true && pinScopeOf(row) === 'workspace'))
      const pinNavFor = (row) => {
        if (row.pinnedSession !== true) return null
        const scope = pinScopeOf(row)
        const list = scope === 'global'
          ? pinnedRows
          : workspacePinnedRows.filter(item => rowGroupKey(item) === rowGroupKey(row))
        const index = list.findIndex(item => item.id === row.id)
        if (index < 0) return { scope, up: false, down: false, prevId: null, nextId: null }
        return {
          scope,
          up: index > 0,
          down: index < list.length - 1,
          prevId: index > 0 ? list[index - 1].id : null,
          nextId: index < list.length - 1 ? list[index + 1].id : null,
        }
      }
      const showWorkspaceSearch = workspaceList.length > 1
      const workspaceSearchTerms = normalizeSearchQuery(workspaceSearchQuery).split(/\s+/).filter(Boolean)
      const workspaceMenuRows = workspaceList.map(workspace => ({
        id: `ws:${workspace.workspaceId}`,
        title: workspaceTitle(workspace, t),
        path: typeof workspace.path === 'string' ? workspace.path : '',
      }))
      const workspacePathSuffixes = distinguishingPathSuffixes(workspaceMenuRows)
      const matchedWorkspaceRows = workspaceSearchTerms.length === 0
        ? workspaceMenuRows
        : workspaceMenuRows.filter(row => {
          const haystack = `${row.title} ${row.path}`.toLocaleLowerCase()
          return workspaceSearchTerms.every(term => haystack.includes(term))
        })
      const workspaceItems = []
      if (workspaceSearchTerms.length === 0
        || workspaceSearchTerms.every(term => t('workspace.all').toLocaleLowerCase().includes(term))) {
        workspaceItems.push({ id: 'ws:all', label: t('workspace.all') })
      }
      for (const row of matchedWorkspaceRows) {
        const suffix = workspacePathSuffixes.get(row.id) || ''
        workspaceItems.push({
          id: row.id,
          label: suffix
            ? h('span', { className: 'dsh-sc-workspace-menu-label', title: row.path },
              h('span', { className: 'dsh-sc-workspace-menu-title' }, row.title),
              ' ',
              h('span', { className: 'dsh-sc-workspace-menu-suffix' }, suffix),
            )
            : h('span', { className: 'dsh-sc-workspace-menu-label', title: row.path || row.title }, row.title),
        })
      }
      if (workspaceSearchTerms.length > 0 && matchedWorkspaceRows.length === 0) {
        workspaceItems.push({ id: 'ws:search-empty', label: t('workspace.searchEmpty'), disabled: true })
      }
      workspaceItems.push({ type: 'separator', id: 'ws-sep' })
      workspaceItems.push({ id: 'ws:add', label: t('workspace.add') })
      const moreItems = []
      const archivedMode = archivedFilterForView(view)
      const viewLabel = t(view.viewMode === 'flat' ? 'more.flat' : 'more.grouped')
      const sortLabel = t(sortLabelKey(activeSortBy))
      const menuOption = (label, active) => h('span', { className: 'dsh-sc-menu-option' },
        h('span', null, label),
        active ? h(IconCheckOutlineRegular, { size: 12, 'aria-hidden': true }) : null,
      )
      if (config.showViewSwitch && !singleWorkspace) {
        moreItems.push({
          id: 'view',
          label: `${t('more.view')} · ${viewLabel}`,
          submenu: [
            { id: 'view:grouped', label: menuOption(t('more.grouped'), view.viewMode === 'grouped') },
            { id: 'view:flat', label: menuOption(t('more.flat'), view.viewMode === 'flat') },
          ],
        })
      }
      if (config.showSortMenu) {
        moreItems.push({
          id: 'sort',
          label: `${t('more.sort')} · ${sortLabel}`,
          submenu: [
            { id: 'sort:updated', label: menuOption(t('more.updated'), activeSortBy === 'updated') },
            { id: 'sort:visited', label: menuOption(t('more.visited'), activeSortBy === 'visited') },
            { id: 'sort:created', label: menuOption(t('more.created'), activeSortBy === 'created') },
            { id: 'sort:manual', label: menuOption(t('more.manual'), activeSortBy === 'manual') },
          ],
        })
      }
      moreItems.push({
        id: 'archived-filter',
        label: `${t('more.archivedFilter')} · ${t(`archive.filter.${archivedMode}`)}`,
        submenu: ARCHIVED_FILTERS.map(mode => ({
          id: `archived-filter:${mode}`,
          label: menuOption(t(`archive.filter.${mode}`), archivedMode === mode),
        })),
      })
      if (singleWorkspace && currentWorkspace) {
        moreItems.push({ id: 'workspace-manage', label: t('workspace.manage') })
      }
      if (config.locateCurrentSession !== false) {
        moreItems.push({ id: 'locate-current', label: t('locate.label'), disabled: !canLocateCurrent })
      }
      if (search) moreItems.push({ id: 'search-toggle', label: t(search.open ? 'search.close' : 'search.open') })
      if (moreItems.length > 0) moreItems.push({ type: 'separator', id: 'more-sep-1' })
      moreItems.push({ id: 'new-folder', label: t('more.newFolder') })
      moreItems.push({ id: 'archived', label: t('more.archived') })
      moreItems.push({ id: 'multiselect', label: selection.active ? t('more.exitMultiSelect') : t('more.multiSelect') })
      moreItems.push({ type: 'separator', id: 'more-sep-2' })
      moreItems.push({ id: 'settings', label: t('more.settings') })
      const selectedIds = []
      if (config.showViewSwitch && !singleWorkspace) selectedIds.push(`view:${view.viewMode}`)
      if (config.showSortMenu) selectedIds.push(`sort:${activeSortBy}`)
      selectedIds.push(`archived-filter:${archivedMode}`)
      const handleMoreSelect = (id) => {
        setMoreOpen(false)
        if (id === 'view:grouped') actions.setViewMode('grouped')
        else if (id === 'view:flat') actions.setViewMode('flat')
        else if (id === 'sort:updated') actions.setSortBy('updated')
        else if (id === 'sort:visited') actions.setSortBy('visited')
        else if (id === 'sort:created') actions.setSortBy('created')
        else if (id === 'sort:manual') actions.setSortBy('manual')
        else if (id.startsWith('archived-filter:')) actions.setArchivedFilter(id.slice('archived-filter:'.length))
        else if (id === 'new-folder') actions.openFolderDialog()
        else if (id === 'archived') actions.openArchivedDialog()
        else if (id === 'multiselect') actions.toggleSelectionMode()
        else if (id === 'workspace-manage') actions.openWorkspaceMenu?.(currentWorkspace, moreButtonRef.current)
        else if (id === 'locate-current') actions.locateCurrentSession?.()
        else if (id === 'search-toggle') search?.onToggle?.()
        else if (id === 'settings') actions.openSettings?.()
      }
      const filterOptions = ['all', 'running', 'pending', 'unread', 'favorite', 'todo'].map(value => {
        const labelText = t(`filter.${value}`)
        const markCounts = derived.markCounts || { favorite: 0, todo: 0 }
        const count = value === 'favorite' ? markCounts.favorite
          : value === 'todo' ? markCounts.todo
            : derived.counts[value] ?? 0
        const exact = String(count)
        const compact = formatCompactCount(count)
        const zero = count === 0
        const emphasis = count > 0 && value !== 'all'
        const filterIcon = value === 'running' ? IconPlayOutlineRegular
          : value === 'pending' ? IconCheckCircleOutlineRegular
            : value === 'unread' ? IconMailUnreadOutlineRegular
              : null
        return {
          value,
          ariaLabel: config.showCounts ? `${labelText} ${count}` : labelText,
          className: `dsh-sc-filter-tab dsh-sc-filter-tab--${value}`
            + (zero ? ' is-zero' : '')
            + (emphasis ? ' is-emphasized' : ''),
          label: h(Fragment, null,
            filterIcon
              ? h('span', { className: 'dsh-sc-filter-icon', 'aria-hidden': true }, h(filterIcon, { size: 14 }))
              : h('span', { className: 'dsh-sc-tab-label' },
                h('span', { className: 'dsh-sc-tab-label-full' }, labelText),
                h('span', { className: 'dsh-sc-tab-label-short', 'aria-hidden': true }, t(`filter.short.${value}`)),
              ),
            config.showCounts ? h('span', {
              className: 'dsh-sc-tab-count dsh-sc-num' + (zero ? ' is-zero' : '') + (emphasis ? ' is-emphasized' : '') + (compact !== exact ? ' has-compact' : ''),
              'aria-hidden': true,
              title: `${labelText} ${exact}`,
            },
              h('span', { className: 'dsh-sc-num-full' }, exact),
              compact !== exact ? h('span', { className: 'dsh-sc-num-compact' }, compact) : null,
            ) : null,
          ),
        }
      })
      const folderMoveItems = [
        ...(folders.folders || []).map(folder => ({ id: `folder:${folder.id}`, label: folder.name })),
        { id: 'folder:none', label: t('folder.none') },
      ]
      const manualDropBefore = (event, element) => {
        const rect = typeof element?.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : null
        if (!rect || !(rect.height > 0)) return true
        return Number(event?.clientY) < rect.top + rect.height / 2
      }
      const canManualRowDrag = row => activeSortBy === 'manual' && !selection.active
        && row.archived !== true && row.pinnedSession !== true && row.blank !== true
      const canDropManualRow = row => Boolean(manualDrag) && row.id !== manualDrag.id
        && activeSortBy === 'manual' && !selection.active
        && row.archived !== true && row.pinnedSession !== true && row.blank !== true
        && rowGroupKey(row) === manualDrag.groupKey
      const startManualRowDrag = (event, row) => {
        if (!canManualRowDrag(row)) return
        setManualDrag({ id: row.id, groupKey: rowGroupKey(row) })
        setManualDrop(null)
        try {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', row.id)
        } catch {}
      }
      const overManualRow = (event, row) => {
        if (!canDropManualRow(row)) return
        event.preventDefault()
        const before = manualDropBefore(event, event.currentTarget)
        setManualDrop(previous => previous && previous.id === row.id && previous.before === before
          ? previous
          : { id: row.id, before })
      }
      const dropManualRow = (event, row) => {
        if (!canDropManualRow(row)) return
        event.preventDefault()
        const before = manualDrop && manualDrop.id === row.id
          ? manualDrop.before
          : manualDropBefore(event, event.currentTarget)
        actions.moveManualSession?.(manualDrag.id, row.id, !before)
        setManualDrag(null)
        setManualDrop(null)
      }
      const endManualRowDrag = () => {
        setManualDrag(null)
        setManualDrop(null)
      }
      const canManualGroupDrag = group => activeSortBy === 'manual' && !selection.active
        && group.type === 'workspace' && group.pinned !== true
      const canDropManualGroup = group => Boolean(manualGroupDrag) && group.key !== manualGroupDrag.key
        && activeSortBy === 'manual' && !selection.active && group.type === 'workspace' && group.pinned !== true
        && (group.parentWorkspaceId || null) === (manualGroupDrag.parentWorkspaceId || null)
      const startManualGroupDrag = (event, group) => {
        if (!canManualGroupDrag(group)) return
        setManualGroupDrag({
          key: group.key,
          workspaceId: group.workspaceId,
          parentWorkspaceId: group.parentWorkspaceId || null,
        })
        setManualGroupDrop(null)
        try {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', group.workspaceId || '')
        } catch {}
      }
      const overManualGroup = (event, group) => {
        if (!canDropManualGroup(group)) return
        event.preventDefault()
        const before = manualDropBefore(event, event.currentTarget)
        setManualGroupDrop(previous => previous && previous.key === group.key && previous.before === before
          ? previous
          : { key: group.key, before })
      }
      const dropManualGroup = (event, group) => {
        if (!canDropManualGroup(group)) return
        event.preventDefault()
        const before = manualGroupDrop && manualGroupDrop.key === group.key
          ? manualGroupDrop.before
          : manualDropBefore(event, event.currentTarget)
        actions.moveManualWorkspace?.(manualGroupDrag.workspaceId, group.workspaceId, !before)
        setManualGroupDrag(null)
        setManualGroupDrop(null)
      }
      const endManualGroupDrag = () => {
        setManualGroupDrag(null)
        setManualGroupDrop(null)
      }
      const renderRow = (row, showWorkspace, suppressCurrent = false, inTimeGroup = false, hidePinAction = false) => h(SessionRow, {
        key: row.id,
        row,
        config,
        t,
        current: !suppressCurrent && currentSessionId === row.id,
        selection,
        onToggleSelect: actions.toggleSelect,
        onOpen: actions.openSession,
        onPin: actions.pinSession,
        onArchive: actions.archiveSession,
        onUnarchive: actions.unarchiveSession,
        onArchivedOpen: actions.notifyArchivedNotOpenable,
        onRename: actions.renameSession,
        onEditAnnotations: actions.editAnnotations,
        onMove: actions.moveToFolder,
        useContextMenu,
        showWorkspace,
        folders: folders.folders || [],
        now,
        pinScope: pinScopeOf(row),
        pinNav: pinNavFor(row),
        onPinScope: actions.setPinScope,
        onMovePin: actions.movePinned,
        allowPin: typeof pinAllowed === 'function' ? Boolean(pinAllowed(row.id, row.pinnedSession === true)) : true,
        located: locateHighlightId === row.id,
        inTimeGroup,
        hidePinAction,
        manualDragEnabled: canManualRowDrag(row),
        manualDragging: manualDrag?.id === row.id,
        manualDropBefore: manualDrop?.id === row.id ? (manualDrop.before ? 'before' : 'after') : null,
        onManualDragStart: startManualRowDrag,
        onManualDragOver: overManualRow,
        onManualDrop: dropManualRow,
        onManualDragEnd: endManualRowDrag,
      })
      const startPinDrag = (event, row) => {
        if (!pinDragEnabled || selection.active || row.pinnedSession !== true) return
        setPinnedDrag({
          id: row.id,
          scope: pinScopeOf(row),
          workspaceId: row.workspaceId ?? null,
          folderId: row.folderId || null,
        })
        try {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', row.id)
        } catch {}
      }
      const canDropOnPinnedRow = (row, targetScope) => {
        if (!pinnedDrag || pinnedDrag.id === row.id || row.pinnedSession !== true) return false
        if (targetScope === 'workspace') return (row.workspaceId ?? null) === pinnedDrag.workspaceId
        return true
      }
      const pinnedRowDropProps = (row, targetScope) => ({
        onDragOver: (event) => {
          if (!canDropOnPinnedRow(row, targetScope)) return
          event.preventDefault()
          try { event.dataTransfer.dropEffect = 'move' } catch {}
          const rect = event.currentTarget.getBoundingClientRect()
          const after = event.clientY > rect.top + rect.height / 2
          setPinnedDrop(current => (
            current && current.type === 'row' && current.id === row.id
            && current.after === after && current.scope === targetScope
              ? current
              : { type: 'row', id: row.id, after, scope: targetScope }
          ))
        },
        onDrop: (event) => {
          if (!canDropOnPinnedRow(row, targetScope)) return
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          const after = pinnedDrop && pinnedDrop.type === 'row' && pinnedDrop.id === row.id
            ? pinnedDrop.after
            : event.clientY > rect.top + rect.height / 2
          actions.movePinned(pinnedDrag.id, { scope: targetScope, targetId: row.id, after })
          setPinnedDrag(null)
          setPinnedDrop(null)
        },
      })
      const pinDragProps = (row, targetScope) => {
        if (!pinDragEnabled || selection.active || row.pinnedSession !== true) return {}
        return {
          draggable: true,
          onDragStart: event => startPinDrag(event, row),
          ...pinnedRowDropProps(row, targetScope),
          onDragEnd: () => {
            setPinnedDrag(null)
            setPinnedDrop(null)
          },
        }
      }
      const globalDropProps = {
        onDragOver: (event) => {
          if (!pinDragEnabled || selection.active || !pinnedDrag) return
          event.preventDefault()
          try { event.dataTransfer.dropEffect = 'move' } catch {}
          setPinnedDrop(current => current && current.type === 'global-top' ? current : { type: 'global-top' })
        },
        onDrop: (event) => {
          if (!pinDragEnabled || selection.active || !pinnedDrag) return
          event.preventDefault()
          actions.movePinned(pinnedDrag.id, { scope: 'global', targetId: null })
          setPinnedDrag(null)
          setPinnedDrop(null)
        },
      }
      const groupDropProps = (group) => {
        if (!pinDragEnabled || selection.active || !pinnedDrag) return {}
        const matches = group.type === 'workspace'
          ? pinnedDrag.folderId === null && pinnedDrag.workspaceId === group.workspaceId
          : group.type === 'folder'
            ? pinnedDrag.folderId === group.folderId
            : pinnedDrag.folderId === null && pinnedDrag.workspaceId === null
        if (!matches) return {}
        return {
          onDragOver: (event) => {
            event.preventDefault()
            try { event.dataTransfer.dropEffect = 'move' } catch {}
            setPinnedDrop(current => current && current.type === 'group' && current.key === group.key
              ? current
              : { type: 'group', key: group.key })
          },
          onDrop: (event) => {
            event.preventDefault()
            actions.movePinned(pinnedDrag.id, { scope: 'workspace', targetId: null })
            setPinnedDrag(null)
            setPinnedDrop(null)
          },
        }
      }
      const renderPinnedRow = (row, targetScope, showWorkspace) => {
        const dragProps = pinDragProps(row, targetScope)
        const className = 'dsh-sc-pinned-item'
          + (pinnedDrag && pinnedDrag.id === row.id ? ' is-dragging' : '')
          + (pinnedDrop && pinnedDrop.type === 'row' && pinnedDrop.id === row.id ? ' is-drop-target' : '')
        return h('div', { key: row.id, className, ...dragProps }, renderRow(row, showWorkspace, false, false, targetScope === 'global'))
      }
      const renderWorkspacePinnedTop = (showWorkspace) => workspacePinnedRows.length > 0
        ? h('div', {
          className: 'dsh-sc-rows dsh-sc-time-pinned-rows',
          'data-dsh-sc-time-pinned': 'workspace',
        }, workspacePinnedRows.map(row => renderPinnedRow(row, 'workspace', showWorkspace)))
        : null
      const renderTimeGroupsFor = (rows, showWorkspace, nested = false) => {
    const timeGroupList = buildTimeGroups(rows || [], activeSortBy, now, config)
        return timeGroupList.length > 0
          ? h('div', {
            className: 'dsh-sc-time-groups' + (nested ? ' is-nested' : ''),
            'data-dsh-sc-time-groups': '',
            'data-dsh-sc-time-groups-nested': nested ? '' : undefined,
          }, timeGroupList.map(group => {
            const title = t(group.titleKey)
            const collapsed = timeGroupsCollapsibleEnabled && Boolean(view.collapsed?.[group.key])
            const actionLabel = t(collapsed ? 'region.expand' : 'region.collapse', { title })
            return h('section', {
              key: group.key,
              className: 'dsh-sc-time-group',
              'data-dsh-sc-time-group': group.bucket,
              'data-dsh-sc-time-group-collapsed': collapsed ? 'true' : 'false',
            },
              timeGroupsCollapsibleEnabled
                ? h('button', {
                  type: 'button',
                  className: 'dsh-sc-time-head has-toggle',
                  'aria-expanded': !collapsed,
                  'aria-label': actionLabel,
                  title: actionLabel,
                  onClick: () => actions.toggleTimeGroup?.(group.key),
                },
                  h('span', { key: 'calendar', className: 'dsh-sc-time-calendar', 'aria-hidden': true }, h(CalendarGlyph, { size: 14 })),
                  h('span', { key: 'title', className: 'dsh-sc-time-title' }, title),
                  collapsed ? renderCountNumber(group.rows.length, 'dsh-sc-time-count', `${title} ${group.rows.length}`, false, 'count') : null,
                  h('span', { key: 'rule', className: 'dsh-sc-time-rule', 'aria-hidden': true }),
                  renderChevron(collapsed, 12, 'time-chevron'),
                )
                : h('div', { className: 'dsh-sc-time-head is-static' },
                  h('span', { key: 'calendar', className: 'dsh-sc-time-calendar', 'aria-hidden': true }, h(CalendarGlyph, { size: 14 })),
                  h('span', { key: 'title', className: 'dsh-sc-time-title' }, title),
                  h('span', { key: 'rule', className: 'dsh-sc-time-rule', 'aria-hidden': true }),
                ),
              h(CollapseWrap, { collapsed },
                h('div', { className: 'dsh-sc-rows' }, group.rows.map(row => (
                  renderRow(row, showWorkspace, row.pinnedSession === true && pinScopeOf(row) === 'global', true)
                ))),
              ),
            )
          }),
        ) : null
      }
      const renderGroupSection = group => {
        const collapsed = collapseIndividualEnabled && Boolean(view.collapsed?.[group.key])
        const groupCounts = collapsed ? countRowStates(group.rows) : null
        const childGroups = group.children || []
        const canCreateSession = group.type === 'workspace'
          && (typeof sessionCreateAllowed !== 'function' || sessionCreateAllowed(group.workspaceId))
        const renderGroupRow = row => (
          row.pinnedSession === true && pinScopeOf(row) === 'workspace'
            ? renderPinnedRow(row, 'workspace', group.type !== 'workspace')
            : renderRow(
              row,
              folderTimeGroupingEnabled ? false : group.type !== 'workspace',
              row.pinnedSession === true && pinScopeOf(row) === 'global',
              false,
            )
        )
        const pinnedRowsInGroup = group.rows.filter(row => row.pinnedSession === true && pinScopeOf(row) === 'workspace')
        const ordinaryRowsInGroup = group.rows.filter(row => !(row.pinnedSession === true && pinScopeOf(row) === 'workspace'))
        const groupRowsExpanded = Boolean(expandedGroupRows[group.key])
        const visibleOrdinaryRows = groupRowsExpanded ? ordinaryRowsInGroup : ordinaryRowsInGroup.slice(0, 5)
        const remainingOrdinaryRows = ordinaryRowsInGroup.length - visibleOrdinaryRows.length
        const showMoreButton = remainingOrdinaryRows > 0
          ? h('button', {
            type: 'button',
            className: 'dsh-sc-show-more',
            'data-dsh-sc-show-more': group.key,
            'aria-label': t('row.showMoreAria', { count: remainingOrdinaryRows }),
            onClick: (event) => {
              event.stopPropagation()
              setExpandedGroupRows(current => current[group.key] ? current : { ...current, [group.key]: true })
            },
          },
            renderChevron(false, 12, 'chevron'),
            h('span', { className: 'dsh-sc-show-more-label' }, t('row.showMoreSessions')),
            renderCountNumber(remainingOrdinaryRows, 'dsh-sc-show-more-count', `${t('row.showMoreSessions')} ${remainingOrdinaryRows}`),
          )
          : null
        const ordinaryContent = [...visibleOrdinaryRows.map(renderGroupRow), showMoreButton]
        let bodyContent = null
        if (childGroups.length > 0) {
          bodyContent = [
            pinnedRowsInGroup.length > 0
              ? h('div', { key: 'pinned', className: 'dsh-sc-rows', 'data-dsh-sc-time-pinned': 'workspace' }, pinnedRowsInGroup.map(renderGroupRow))
              : null,
            h('div', {
              key: 'children',
              className: 'dsh-sc-workspace-children',
              'data-dsh-sc-workspace-children': '',
            }, childGroups.map(child => renderGroupSection(child))),
            ordinaryContent.some(Boolean)
              ? h('div', { key: 'rows', className: 'dsh-sc-rows' }, ordinaryContent)
              : null,
          ]
        }
        else {
          const flatContent = [...pinnedRowsInGroup.map(renderGroupRow), ...ordinaryContent]
          bodyContent = flatContent.some(Boolean) ? h('div', { className: 'dsh-sc-rows' }, flatContent) : null
        }
        const GroupFolderIcon = group.type === 'ungrouped' || collapsed ? IconFolderCloseRegular : IconFolderOpenRegular
        const headerContent = [
          h('span', {
            key: 'leading',
            className: 'dsh-sc-group-leading',
            'aria-hidden': true,
          },
            collapseIndividualEnabled
              ? renderChevron(collapsed, 12, 'group-chevron')
              : h('span', { key: 'group-arrow-placeholder', className: 'dsh-sc-group-arrow-placeholder' }),
            h('span', { className: 'dsh-sc-group-folder' }, h(GroupFolderIcon, { size: 16 })),
          ),
          h('span', { key: 'title', className: 'dsh-sc-group-title', title: group.title }, group.title),
          collapsed ? renderStatusHints(groupCounts, t, config.showCounts, 'hints') : null,
          renderCountNumber(group.count, 'dsh-sc-count', `${group.title} ${group.count}`),
        ]
        return h('section', {
          key: group.key,
          className: 'dsh-sc-section dsh-sc-group-section' + (childGroups.length > 0 ? ' has-child-workspaces' : ''),
          'data-dsh-sc-workspace-group': group.type === 'workspace' && group.parentWorkspaceId ? 'child' : undefined,
        },
          h('div', {
            className: 'dsh-sc-group-head' + (pinnedDrop && pinnedDrop.type === 'group' && pinnedDrop.key === group.key ? ' is-drop-target' : '')
              + (manualGroupDrag?.key === group.key ? ' is-manual-dragging' : '')
              + (manualGroupDrop?.key === group.key ? ` is-drop-${manualGroupDrop.before ? 'before' : 'after'}` : ''),
            draggable: canManualGroupDrag(group) ? true : undefined,
            onDragStart: canManualGroupDrag(group) ? (event => startManualGroupDrag(event, group)) : undefined,
            onDragOver: canManualGroupDrag(group) || manualGroupDrag ? (event => overManualGroup(event, group)) : undefined,
            onDrop: canManualGroupDrag(group) || manualGroupDrag ? (event => dropManualGroup(event, group)) : undefined,
            onDragEnd: canManualGroupDrag(group) || manualGroupDrag ? (() => endManualGroupDrag()) : undefined,
            ...groupDropProps(group),
            ...workspaceTriggerProps(group),
          },
            collapseIndividualEnabled ? h('button', {
              type: 'button',
              className: 'dsh-sc-group-toggle ' + (collapsed ? 'is-collapsed' : 'is-expanded'),
              'aria-expanded': !collapsed,
              onClick: () => {
                if (!collapsed && collapseIndividualEnabled) {
                  setExpandedGroupRows(current => {
                    const keys = []
                    const collectKeys = node => {
                      keys.push(node.key)
                      for (const child of node.children || []) collectKeys(child)
                    }
                    collectKeys(group)
                    let changed = false
                    const next = { ...current }
                    for (const key of keys) {
                      if (!Object.prototype.hasOwnProperty.call(next, key)) continue
                      delete next[key]
                      changed = true
                    }
                    return changed ? next : current
                  })
                }
                actions.toggleGroup(group.key)
              },
            }, headerContent) : h('div', { className: 'dsh-sc-group-toggle is-static' }, headerContent),
            h('div', { className: 'dsh-sc-group-actions' },
              canCreateSession ? h('button', {
                type: 'button',
                className: 'dsh-sc-icon-btn dsh-sc-group-action dsh-sc-group-new',
                'aria-label': t('workspace.newSession', { name: group.title }),
                title: t('workspace.newSession', { name: group.title }),
                onClick: (event) => { event.stopPropagation(); actions.startSession?.(group.workspaceId) },
              }, h('span', { className: 'dsh-sc-plus', 'aria-hidden': true }, '+')) : null,
              group.type === 'workspace' && config.pinWorkspaces ? h('button', {
                type: 'button',
                className: 'dsh-sc-icon-btn dsh-sc-group-action dsh-sc-group-pin' + (group.pinned ? ' is-pinned' : ''),
                'aria-label': t(group.pinned ? 'workspace.unpin' : 'workspace.pin'),
                'aria-pressed': group.pinned ? 'true' : 'false',
                title: t(group.pinned ? 'workspace.unpin' : 'workspace.pin'),
                onClick: () => actions.toggleWorkspacePin(group.workspaceId),
              }, h(group.pinned ? IconPinFillRegular : IconPinOutlineRegular, { size: 12 })) : null,
              group.type === 'folder' ? h('button', {
                type: 'button',
                className: 'dsh-sc-icon-btn dsh-sc-group-action dsh-sc-group-delete',
                'aria-label': t('folder.delete'),
                title: t('folder.delete'),
                onClick: () => actions.deleteFolder(group.folderId),
              }, h(IconTrashOutlineRegular, { size: 12 })) : null,
            ),
          ),
          h(CollapseWrap, { collapsed },
            h('div', { className: 'dsh-sc-workspace-group-body', 'data-dsh-sc-workspace-group-body': '' },
              bodyContent,
            ),
          ),
        )
      }
      const renderFolderTimeGroups = () => {
        const pinnedGroups = []
        const bucketMap = new Map()
        const bounds = localTimeGroupBounds(now)
        for (const group of groups) {
          if (group.pinned === true) {
            pinnedGroups.push(group)
            continue
          }
        const bucket = timeGroupForGroup(group, activeSortBy, now, bounds, config)
          if (!isTimeDimensionEnabled(bucket, config)) continue
          const list = bucketMap.get(bucket)
          if (list) list.push(group)
          else bucketMap.set(bucket, [group])
        }
        const countSessions = groupsInBucket => {
          const ids = new Set()
          const collect = group => {
            for (const row of group.rows || []) {
              if (row?.id !== undefined && row?.id !== null) ids.add(row.id)
            }
            for (const child of group.children || []) collect(child)
          }
          for (const group of groupsInBucket) collect(group)
          return ids.size
        }
        const buckets = TIME_GROUP_BUCKETS.map(bucket => ({
          bucket,
          groups: bucketMap.get(bucket) || [],
        })).filter(entry => entry.groups.length > 0)
        if (pinnedGroups.length === 0 && buckets.length === 0) return null
        return [
          ...pinnedGroups.map(group => renderGroupSection(group)),
          buckets.length > 0 ? h('div', {
            key: 'folder-time-groups',
            className: 'dsh-sc-time-groups dsh-sc-folder-time-groups',
            'data-dsh-sc-folder-time-groups': '',
          }, buckets.map(entry => {
            const key = timeGroupCollapseKey(entry.bucket)
            const title = t(TIME_GROUP_TITLE_KEYS[entry.bucket])
            const collapsed = timeGroupsCollapsibleEnabled && Boolean(view.collapsed?.[key])
            const count = countSessions(entry.groups)
            const actionLabel = t(collapsed ? 'region.expand' : 'region.collapse', { title })
            return h('section', {
              key: `folder-${entry.bucket}`,
              className: 'dsh-sc-time-group dsh-sc-folder-time-group',
              'data-dsh-sc-time-group': entry.bucket,
              'data-dsh-sc-folder-time-group': '',
              'data-dsh-sc-time-group-collapsed': collapsed ? 'true' : 'false',
            },
              timeGroupsCollapsibleEnabled
                ? h('button', {
                  type: 'button',
                  className: 'dsh-sc-time-head has-toggle',
                  'aria-expanded': !collapsed,
                  'aria-label': actionLabel,
                  title: actionLabel,
                  onClick: () => actions.toggleTimeGroup?.(key),
                },
                  h('span', { key: 'calendar', className: 'dsh-sc-time-calendar', 'aria-hidden': true }, h(CalendarGlyph, { size: 14 })),
                  h('span', { key: 'title', className: 'dsh-sc-time-title' }, title),
                  collapsed ? renderCountNumber(count, 'dsh-sc-time-count', `${title} ${count}`, false, 'count') : null,
                  h('span', { key: 'rule', className: 'dsh-sc-time-rule', 'aria-hidden': true }),
                  renderChevron(collapsed, 12, 'time-chevron'),
                )
                : h('div', { className: 'dsh-sc-time-head is-static' },
                  h('span', { key: 'calendar', className: 'dsh-sc-time-calendar', 'aria-hidden': true }, h(CalendarGlyph, { size: 14 })),
                  h('span', { key: 'title', className: 'dsh-sc-time-title' }, title),
                  h('span', { key: 'rule', className: 'dsh-sc-time-rule', 'aria-hidden': true }),
                ),
              h(CollapseWrap, { collapsed },
                h('div', { className: 'dsh-sc-folder-time-list' }, entry.groups.map(group => renderGroupSection(group))),
              ),
            )
          })) : null,
        ]
      }
      return h('div', {
        ref: scrollRef,
        onScroll,
        className: 'dsh-sc-sidebar' + (compact ? ' dsh-sc-compact' : '') + (animations ? '' : ' dsh-sc-no-anim')
          + (selection.active ? ' is-selecting' : '') + (singleWorkspace ? ' is-single-workspace' : ''),
      },
        showGlobalDropzone ? h('div', {
          className: 'dsh-sc-pin-dropzone' + (pinnedDrop && pinnedDrop.type === 'global-top' ? ' is-drop-target' : ''),
          ...globalDropProps,
        },
          h(IconPinOutlineRegular, { size: 12 }),
          h('span', null, t('pin.dropGlobal')),
        ) : null,
        showGlobalPinned ? h('section', { className: 'dsh-sc-section dsh-sc-pinned-section' },
          collapsePinnedEnabled ? h('button', {
            type: 'button',
            className: 'dsh-sc-section-head' + (pinnedDrop && pinnedDrop.type === 'global-top' ? ' is-drop-target' : ''),
            'aria-expanded': !pinnedCollapsed,
            'aria-label': pinnedCollapsed
              ? t('region.expand', { title: t('pinned.title') })
              : t('region.collapse', { title: t('pinned.title') }),
            title: pinnedCollapsed
              ? t('region.expand', { title: t('pinned.title') })
              : t('region.collapse', { title: t('pinned.title') }),
            onClick: actions.togglePinnedArea,
            ...globalDropProps,
          },
            renderChevron(pinnedCollapsed, 12),
            h(IconPinFillRegular, { size: 12 }),
            h('span', { className: 'dsh-sc-section-title' }, t('pinned.title')),
            pinnedCollapsed ? renderStatusHints(pinnedCounts, t, config.showCounts) : null,
            h('span', { className: 'dsh-sc-count' }, String(pinnedRows.length)),
          ) : h('div', {
            className: 'dsh-sc-section-head is-static' + (pinnedDrop && pinnedDrop.type === 'global-top' ? ' is-drop-target' : ''),
            ...globalDropProps,
          },
            h(IconPinFillRegular, { size: 12 }),
            h('span', { className: 'dsh-sc-section-title' }, t('pinned.title')),
            h('span', { className: 'dsh-sc-count' }, String(pinnedRows.length)),
          ),
          h('div', { className: 'dsh-sc-pinned-scroll', style: { maxHeight: pinnedMaxHeight } },
            h(CollapseWrap, { collapsed: pinnedCollapsed },
              h('div', { className: 'dsh-sc-rows' }, pinnedRows.map(row => renderPinnedRow(row, 'global', config.pinShowWorkspace !== false))),
            ),
          ),
        ) : null,
        h('div', { className: 'dsh-sc-topbar' + (topCollapsed ? ' is-collapsed' : '') },
          h('div', { className: 'dsh-sc-workspace-menu' },
          collapseWorkspacesEnabled ? h('button', {
            type: 'button',
            className: 'dsh-sc-icon-btn dsh-sc-workspace-collapse-toggle',
            'aria-expanded': !topCollapsed,
            'aria-label': topCollapsed
              ? t('region.expand', { title: t('region.workspaces') })
              : t('region.collapse', { title: t('region.workspaces') }),
            title: topCollapsed
              ? t('region.expand', { title: t('region.workspaces') })
              : t('region.collapse', { title: t('region.workspaces') }),
            onClick: () => {
              if (singleWorkspace) actions.toggleSingleWorkspaceCollapse?.(currentWorkspace?.workspaceId || view.workspaceId)
              else actions.toggleWorkspaces()
            },
          }, h('span', { className: 'dsh-sc-folder-fold', 'aria-hidden': true },
            h('span', { className: 'dsh-sc-folder-glyph' }, h(topCollapsed ? IconFolderCloseRegular : IconFolderOpenRegular, { size: 15 })),
            renderChevron(topCollapsed, 13, 'fold-chevron'),
          )) : h('span', { className: 'dsh-sc-workspace-folder-static', 'aria-hidden': true }, h(IconFolderOpenRegular, { size: 15 })),
          h(Menu, {
            open: workspaceMenuOpen,
            onClose: () => { setWorkspaceMenuOpen(false); setWorkspaceSearchQuery('') },
            anchor: h('button', {
              type: 'button',
              className: 'dsh-sc-workspace-btn' + (recentGlobal ? ' is-global' : ''),
              'aria-label': `${t('workspace.switch')}: ${currentWorkspace ? workspaceTitle(currentWorkspace, t) : t('workspace.all')}`,
              title: currentWorkspace ? workspaceTitle(currentWorkspace, t) : t('workspace.all'),
              'aria-haspopup': 'menu',
              'aria-expanded': workspaceMenuOpen,
              onClick: () => setWorkspaceMenuOpen(value => {
                if (value) setWorkspaceSearchQuery('')
                return !value
              }),
            },
              h('span', { className: 'dsh-sc-workspace-name' }, currentWorkspace ? workspaceTitle(currentWorkspace, t) : t('workspace.all')),
              h(IconChevronDownOutlineRegular, { size: 14 }),
            ),
            items: workspaceItems,
            search: showWorkspaceSearch ? {
              label: t('workspace.searchLabel'),
              value: workspaceSearchQuery,
              onChange: setWorkspaceSearchQuery,
              emptyMessage: t('workspace.searchEmpty'),
              skipAutoFocusOnTouch: true,
            } : undefined,
            selectedId: recentGlobal || !view.workspaceId ? 'ws:all' : `ws:${view.workspaceId}`,
            onSelect: (id) => {
              setWorkspaceMenuOpen(false)
              setWorkspaceSearchQuery('')
              if (id === 'ws:search-empty') return
              if (id === 'ws:add') actions.addWorkspace()
              else if (id === 'ws:all') actions.setWorkspace(null)
              else if (id.startsWith('ws:')) actions.setWorkspace(id.slice(3))
            },
            portal: true,
            align: 'start',
            minWidthFromAnchor: true,
          }),
          topCollapsed ? renderScopeStatusHints(scopeCounts, t, config.showCounts !== false, 'scope-hints') : null,
          ),
          h('div', { className: 'dsh-sc-topbar-actions' },
          singleWorkspace && currentWorkspace && canCreateCurrent ? h('button', {
            type: 'button',
            className: 'dsh-sc-icon-btn dsh-sc-workspace-new dsh-sc-topbar-hover-action',
            'aria-label': t('workspace.newSession', { name: workspaceTitle(currentWorkspace, t) }),
            title: t('workspace.newSession', { name: workspaceTitle(currentWorkspace, t) }),
            onClick: () => actions.startSession?.(currentWorkspace.workspaceId),
          }, h('span', { className: 'dsh-sc-plus', 'aria-hidden': true }, '+')) : null,
          !topContentHidden && config.showViewSwitch && !singleWorkspace ? (() => {
            const toRecent = view.viewMode !== 'flat'
            const currentLabel = t(toRecent ? 'view.workspace' : 'view.recent')
            const targetLabel = t(toRecent ? 'view.recent' : 'view.workspace')
            const viewToggleHint = t('view.toggleHint', { current: currentLabel, target: targetLabel })
            return h('button', {
              type: 'button',
              className: 'dsh-sc-icon-btn dsh-sc-topbar-view-toggle' + (toRecent ? ' is-workspace-view' : ' is-recent-view'),
              'data-dsh-sc-view-toggle': toRecent ? 'grouped' : 'flat',
              'aria-label': viewToggleHint,
              title: viewToggleHint,
              onClick: () => actions.setViewMode(toRecent ? 'flat' : 'grouped'),
            }, h('span', { className: 'dsh-sc-tab-icon', 'aria-hidden': true },
              h(toRecent ? IconWorkspaceTreeOutlineRegular : IconClockOutlineRegular, { size: 16 })))
          })() : null,
          config.locateCurrentSession !== false ? h('button', {
            type: 'button',
            className: 'dsh-sc-icon-btn dsh-sc-locate-btn',
            'aria-label': t('locate.label'),
            title: t('locate.label'),
            disabled: !canLocateCurrent,
            onClick: () => actions.locateCurrentSession?.(),
          }, h(LocateGlyph, { size: 14 })) : null,
          search ? h('button', {
            ref: search.toggleRef,
            type: 'button',
            className: 'dsh-sc-icon-btn dsh-sc-search-toggle' + (search.open ? ' is-active' : '') + (search.query ? ' has-query' : ''),
            'aria-label': t(search.open ? 'search.close' : 'search.open'),
            title: t(search.open ? 'search.close' : 'search.open'),
            'aria-expanded': Boolean(search.open),
            'aria-controls': 'dsh-sc-search-row',
            onClick: search.onToggle,
          }, h(SearchGlyph, { size: 14 })) : null,
          h(Menu, {
            open: moreOpen,
            onClose: () => setMoreOpen(false),
            anchor: h('button', {
              ref: moreButtonRef,
              type: 'button',
              className: 'dsh-sc-icon-btn',
              'aria-label': `${t('more.label')} · ${sortLabel}`,
              title: `${t('more.label')} · ${sortLabel}`,
              'aria-haspopup': 'menu',
              'aria-expanded': moreOpen,
              onClick: () => setMoreOpen(value => !value),
            }, h(IconEllipsisOutlineRegular, { size: 14 })),
            items: moreItems,
            selectedIds,
            onSelect: handleMoreSelect,
            portal: true,
            align: 'end',
            minWidthFromAnchor: true,
          }),
          ),
        ),
        !topContentHidden && search && search.open ? h('div', {
          id: 'dsh-sc-search-row',
          className: 'dsh-sc-search-row',
          role: 'search',
          'aria-label': t('search.label'),
        },
          h(SearchGlyph, { size: 13 }),
          h('input', {
            ref: search.inputRef,
            type: 'text',
            className: 'dsh-sc-search-input',
            value: search.query || '',
            placeholder: t('search.placeholder'),
            'aria-label': t('search.label'),
            autoComplete: 'off',
            spellCheck: false,
            enterKeyHint: 'search',
            onChange: event => search.onChange?.(event.target.value),
            onKeyDown: (event) => {
              if (event.key !== 'Escape') return
              event.preventDefault()
              event.stopPropagation()
              search.onClose?.()
            },
          }),
          search.query ? h('button', {
            type: 'button',
            className: 'dsh-sc-search-clear',
            'aria-label': t('search.clear'),
            title: t('search.clear'),
            onClick: () => search.onClear?.(),
          }, '×') : null,
        ) : null,
        !topContentHidden && search && search.open && search.query && (search.pending || search.hasMore || search.error) ? h('div', {
          key: 'search-status',
          className: 'dsh-sc-search-status' + (search.error ? ' is-error' : ''),
          role: 'status',
          'aria-live': 'polite',
        }, t(search.error ? 'search.error' : search.pending ? 'search.pending' : 'search.hasMore')) : null,
        !topContentHidden && config.showFilters ? h('div', { className: 'dsh-sc-filters' },
          h(CompactTabs, {
            id: 'dsh-sc-filter',
            value: view.filter,
            options: filterOptions,
            onChange: actions.setFilter,
            label: t('filter.label'),
            className: 'dsh-sc-filter-tabs',
          }),
        ) : null,
        !topContentHidden && selection.active ? h('div', { className: 'dsh-sc-selection-banner', role: 'status' },
          h('span', { className: 'dsh-sc-selection-banner-title' }, t('selection.mode')),
          h('span', { className: 'dsh-sc-selection-banner-count' }, t('selection.selected', { n: selection.ids.length })),
          h('button', { type: 'button', className: 'dsh-sc-link', onClick: actions.selectAll }, t('selection.selectAll')),
          h('button', { type: 'button', className: 'dsh-sc-link', onClick: actions.exitSelection }, t('selection.done')),
        ) : null,
        !topContentHidden ? (derived.rows.length === 0 && !(search && search.open && search.pending)
          ? h('div', { className: 'dsh-sc-empty', role: 'status' },
            h('span', { className: 'dsh-sc-empty-text' },
              t(archivedFilterForView(view) === 'only' && hasAnyRows === false
                ? 'empty.noArchived'
                : ((hasAnyRows === false || (hasAnyRows === undefined && view.filter === 'all' && !effectiveWorkspaceId(view))) ? 'empty.noSessions' : 'empty.noMatch'))),
            (view.filter !== 'all' || Boolean(effectiveWorkspaceId(view)) || Boolean(search && String(search.query || '').trim())) && typeof actions.clearFilters === 'function'
              ? h('button', { type: 'button', className: 'dsh-sc-empty-clear', onClick: actions.clearFilters }, t('empty.clearFilters'))
              : null,
          )
          : listedRows.length > 0 ? (singleWorkspace
            ? h('div', {
              className: 'dsh-sc-single-workspace-list',
              'data-dsh-sc-single-workspace': currentWorkspace?.workspaceId || view.workspaceId,
            },
              renderWorkspacePinnedTop(false),
              timeGroupingEnabled
                ? renderTimeGroupsFor(ordinaryListedRows, false, false)
                : ordinaryListedRows.length > 0
                  ? h('div', { className: 'dsh-sc-rows dsh-sc-single-workspace-rows' }, ordinaryListedRows.map(row => (
                    renderRow(row, false, row.pinnedSession === true && pinScopeOf(row) === 'global')
                  )))
                  : null,
            )
            : h(CollapseWrap, { collapsed: workspacesCollapsed },
            view.viewMode === 'grouped'
              ? folderTimeGroupingEnabled
                ? (renderFolderTimeGroups() || h('div', { className: 'dsh-sc-empty', role: 'status' },
                  h('span', { className: 'dsh-sc-empty-text' }, t('empty.noMatch')),
                ))
                : groups.map(group => renderGroupSection(group))
              : timeGroupingEnabled
                ? h('div', { className: 'dsh-sc-recent-time-list', 'data-dsh-sc-recent-time-list': '' },
                  renderWorkspacePinnedTop(true),
                  renderTimeGroupsFor(ordinaryListedRows, true, false),
                )
                : h('div', { className: 'dsh-sc-rows' }, listedRows.map(row => (
                  renderRow(row, true, row.pinnedSession === true && pinScopeOf(row) === 'global')
                ))),
          )) : null) : null,
        !topContentHidden && selection.active ? h('div', { className: 'dsh-sc-selection-bar' },
          h('div', { className: 'dsh-sc-selection-info' },
            h('span', null, t('selection.selected', { n: selection.ids.length })),
            h('button', { type: 'button', className: 'dsh-sc-link', onClick: actions.selectAll }, t('selection.selectAll')),
            h('button', { type: 'button', className: 'dsh-sc-link', onClick: actions.clearSelection }, t('selection.clear')),
          ),
          h('div', { className: 'dsh-sc-selection-actions' },
            h(Button, { size: 'sm', variant: 'outline', disabled: selection.ids.length === 0, onClick: actions.archiveSelected }, t('selection.archive')),
            h(Button, { size: 'sm', variant: 'outline', disabled: selection.ids.length === 0, onClick: actions.pinSelected }, t('selection.pin')),
            h(Menu, {
              open: moveMenuOpen,
              onClose: () => setMoveMenuOpen(false),
              anchor: h(Button, {
                size: 'sm',
                variant: 'outline',
                disabled: selection.ids.length === 0,
                onClick: () => setMoveMenuOpen(value => !value),
              }, t('selection.move')),
              items: folderMoveItems,
              onSelect: (id) => {
                setMoveMenuOpen(false)
                actions.moveSelected(id === 'folder:none' ? null : id.slice(7))
              },
              portal: true,
              align: 'start',
            }),
            h(Button, { size: 'sm', variant: 'ghost', onClick: actions.exitSelection }, t('selection.done')),
          ),
        ) : null,
      )
    }

    function EnabledRuntime(props) {
      const {
        config, form, locale, services, stores, stopController, wide,
        useSessions, useSessionStatus, useWorkspaces, useContextMenu,
      } = props
      const t = useTranslator(locale)
      const list = useSessions(state => state)
      const statuses = useSessionStatus(state => state)
      const workspaces = useWorkspaces(state => state)
      const view = useStore(stores.view)
      const folders = useStore(stores.folders)
      const selection = useStore(stores.selection)
      const dock = useStore(stores.dock)
      const firstSeen = useStore(stores.firstSeen)
      const visited = useStore(stores.visited || FALLBACK_VISITED_STORE)
      const unread = useStore(stores.unread)
      const confirm = useStore(stores.confirm)
      const dialog = useStore(stores.dialog)
      const toast = useStore(stores.toast)
      const storageHealthState = useStore(stores.storageHealth || FALLBACK_STORAGE_HEALTH)
      const annotations = useStore(stores.annotations || FALLBACK_ANNOTATIONS_STORE)
      const runtimeFallback = stores.runtime ? useStore(stores.runtime).fallbackNative : false
      const [localDockCollapsed, setLocalDockCollapsed] = useState(false)
      const [localPinnedCollapsed, setLocalPinnedCollapsed] = useState(false)
      const [now, setNow] = useState(() => Date.now())
      const [sidebarRendered, setSidebarRendered] = useState(false)
      const [crashed, setCrashed] = useState(false)
      const [retryKey, setRetryKey] = useState(0)
      const [searchOpen, setSearchOpen] = useState(false)
      const [searchQuery, setSearchQuery] = useState('')
      const searchInputRef = useRef(null)
      const searchToggleRef = useRef(null)
      const normalizedSearchQuery = normalizeSearchQuery(searchQuery)
      const [remoteSearch, setRemoteSearch] = useState({ query: '', status: 'idle', items: [], hasMore: false })
      useEffect(() => {
        const query = normalizedSearchQuery
        const sessionSearch = services.sessions
        if (!searchOpen || !query || typeof sessionSearch?.search !== 'function') {
          setRemoteSearch(previous => previous.status === 'idle' ? previous : { query: '', status: 'idle', items: [], hasMore: false })
          return undefined
        }
        let fallbackAborted = false
        const controller = typeof AbortController === 'function'
          ? new AbortController()
          : {
            signal: { get aborted() { return fallbackAborted } },
            abort() { fallbackAborted = true },
          }
        setRemoteSearch({ query, status: 'loading', items: [], hasMore: false })
        const timer = setTimeout(() => {
          Promise.resolve().then(() => sessionSearch.search(query, controller.signal)).then(result => {
            if (controller.signal.aborted) return
            if (!result?.ok) throw new Error(result?.error?.message || 'session search failed')
            const items = Array.isArray(result.value?.items) ? result.value.items : []
            setRemoteSearch({ query, status: 'ready', items, hasMore: result.value?.hasMore === true })
          }).catch(() => {
            if (controller.signal.aborted) return
            setRemoteSearch({ query, status: 'error', items: [], hasMore: false })
          })
        }, 180)
        return () => {
          clearTimeout(timer)
          controller.abort()
        }
      }, [searchOpen, normalizedSearchQuery, services.sessions])
      const sidebarScrollRef = useRef(null)
      const scrollPositionsRef = useRef(new Map())
      const rememberScrollRef = useRef(config.rememberScroll !== false)
      rememberScrollRef.current = config.rememberScroll !== false
      const stableOrderRef = useRef(new Map())
      const locateSeqRef = useRef(0)
      const locateHighlightTimerRef = useRef(0)
      const [locateRequest, setLocateRequest] = useState(null)
      const [locateHighlight, setLocateHighlight] = useState(null)
      const activeSortBy = sortByForView(view)
      const singleWorkspaceId = singleWorkspaceIdFor(view)
      const scrollScope = workspaceScrollKey(view)
      const mode = view.sidebarMode === 'native' ? 'native' : 'enhanced'
      const baseEnhanced = Boolean(wide && config.enabled && mode !== 'native' && !crashed)
      const searchOverride = useNativeSearchOverride(baseEnhanced)
      const enhancedActive = baseEnhanced && !searchOverride

      useEffect(() => {
        if (!enhancedActive) setSidebarRendered(false)
      }, [enhancedActive])

      useLayoutEffect(() => {
        const node = sidebarScrollRef.current
        if (!node) return
        const saved = rememberScrollRef.current ? scrollPositionsRef.current.get(scrollScope) : undefined
        const target = typeof saved === 'number' ? saved : 0
        if (node.scrollTop === target) return
        try { node.scrollTop = target } catch {}
      }, [scrollScope, sidebarRendered])

      useEffect(() => {
        if (config.rememberScroll === false) scrollPositionsRef.current.clear()
      }, [config.rememberScroll])

      useEffect(() => {
        if (config.stableOrder === false) stableOrderRef.current.clear()
      }, [config.stableOrder])

      useEffect(() => {
        if (config.sessionSearch === false) {
          setSearchOpen(false)
          setSearchQuery('')
        }
      }, [config.sessionSearch])

      useEffect(() => {
        if (!stores.runtime) return
        const fallbackNative = !wide || mode === 'native' || crashed || searchOverride
        if (runtimeFallback !== fallbackNative) stores.runtime.set({ ...stores.runtime.getSnapshot(), fallbackNative })
      }, [wide, mode, crashed, searchOverride, runtimeFallback, stores])

      useEffect(() => {
        if (!searchOpen || config.sessionSearch === false) return undefined
        let frame = 0
        try {
          frame = requestAnimationFrame(() => {
            try { searchInputRef.current?.focus?.() } catch {}
          })
        } catch {}
        return () => { try { cancelAnimationFrame(frame) } catch {} }
      }, [searchOpen, config.sessionSearch])

      const dismissToast = useCallback(() => {
        stores.toast.set({ message: null, tone: 'info', seq: 0 })
      }, [stores.toast])
      useEffect(() => {
        if (!toast.message || !toast.undo || typeof toast.expiresAt !== 'number') return undefined
        const remaining = toast.expiresAt - Date.now()
        if (remaining <= 0) {
          dismissToast()
          return undefined
        }
        const timer = setTimeout(dismissToast, remaining)
        return () => clearTimeout(timer)
      }, [toast, dismissToast, enhancedActive])
      const markSidebarReady = useCallback(() => setSidebarRendered(true), [])
      const recoverSidebar = useCallback(() => {
        setSidebarRendered(false)
        setCrashed(true)
      }, [])
      useEffect(() => () => {
        if (locateHighlightTimerRef.current) clearTimeout(locateHighlightTimerRef.current)
      }, [])

      useEffect(() => {
        if (typeof stores.syncCollapsePrefs === 'function') stores.syncCollapsePrefs(config)
      }, [config.rememberCollapsed, config.dockPersistCollapsed, config.pinPersistCollapsed, stores])

      useEffect(() => {
        if (!config.rememberCollapsed || !config.dockPersistCollapsed || config.collapseDock === false) {
          setLocalDockCollapsed(false)
        }
      }, [config.rememberCollapsed, config.dockPersistCollapsed, config.collapseDock])

      useEffect(() => {
        if (!config.rememberCollapsed || !config.pinPersistCollapsed || config.collapsePinned === false) {
          setLocalPinnedCollapsed(false)
        }
      }, [config.rememberCollapsed, config.pinPersistCollapsed, config.collapsePinned])

      useEffect(() => {
        if (typeof document === 'undefined' || !enhancedActive) return undefined
        const root = document.documentElement
        const previous = root.getAttribute('data-dsh-sc-animations')
        root.setAttribute('data-dsh-sc-animations', config.animations ? 'on' : 'off')
        return () => {
          if (previous === null) root.removeAttribute('data-dsh-sc-animations')
          else root.setAttribute('data-dsh-sc-animations', previous)
        }
      }, [config.animations, enhancedActive])

      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60_000)
        return () => clearInterval(timer)
      }, [])

      useEffect(() => {
        if (!list || !Array.isArray(list.ids)) return
        const seen = stores.firstSeen.getSnapshot().seen || {}
        let changed = false
        const next = { ...seen }
        for (const id of list.ids) {
          if (next[id] !== undefined) continue
          const summary = list.byId?.[id]
          next[id] = Number(summary?.updatedAt) || Date.now()
          changed = true
        }
        if (list.phase === 'ready') {
          for (const id of Object.keys(next)) {
            if (!list.byId?.[id]) {
              delete next[id]
              changed = true
            }
          }
        }
        if (changed) stores.firstSeen.set({ seen: next })
      }, [list, stores.firstSeen])

      useEffect(() => {
        if (!stores.visited || !list || !Array.isArray(list.ids)) return
        const seen = stores.visited.getSnapshot().seen || {}
        let changed = false
        const next = { ...seen }
        for (const id of list.ids) {
          if (next[id] !== undefined) continue
          const summary = list.byId?.[id]
          next[id] = Number(summary?.updatedAt) || Date.now()
          changed = true
        }
        if (list.phase === 'ready') {
          for (const id of Object.keys(next)) {
            if (!list.byId?.[id]) {
              delete next[id]
              changed = true
            }
          }
        }
        if (changed) stores.visited.set({ seen: next })
      }, [list, stores.visited])

      useEffect(() => {
        if (!config.completionUnread || !list || !Array.isArray(list.ids)) return
        const current = new Set(stores.unread.getSnapshot().ids || [])
        let changed = false
        for (const id of list.ids) {
          const summary = list.byId?.[id]
          if (!summary) continue
          const status = statuses && typeof statuses.get === 'function' ? statuses.get(id) : undefined
          const running = status && status.running !== undefined ? status.running === true : summary.running === true
          const inMain = Boolean(summary.retainedBy && (summary.retainedBy.mainView || 0) > 0)
          if (inMain || running) {
            if (current.delete(id)) changed = true
          }
          else if (status && status.completionUnread === true) {
            if (!current.has(id)) {
              current.add(id)
              changed = true
            }
          }
        }
        if (list.phase === 'ready') {
          for (const id of [...current]) {
            if (!list.byId?.[id]) {
              current.delete(id)
              changed = true
            }
          }
        }
        if (changed) stores.unread.set({ ids: [...current] })
      }, [config.completionUnread, list, statuses, stores.unread])

      useEffect(() => {
        const archived = new Set(workspaces?.archivedSessionIds || [])
        const listReady = list?.phase === 'ready'
        const native = Array.isArray(workspaces?.pinnedSessionIds) ? workspaces.pinnedSessionIds : []
        const valid = native.filter(id => !archived.has(id) && (!listReady || Boolean(list?.byId?.[id])))
        const snapshot = stores.view.getSnapshot()
        const currentOrder = snapshot.pinnedOrder || []
        const currentScopes = snapshot.pinScopes || {}
        const nextOrder = reconcilePinnedOrder(currentOrder, valid)
        const nextScopes = reconcilePinScopes(currentScopes, valid, defaultPinScopeFor(config, snapshot))
        const orderChanged = nextOrder.length !== currentOrder.length || nextOrder.some((id, index) => id !== currentOrder[index])
        const scopeKeys = Object.keys(nextScopes)
        const scopesChanged = scopeKeys.length !== Object.keys(currentScopes).length
          || scopeKeys.some(id => currentScopes[id] !== nextScopes[id])
        if (orderChanged || scopesChanged) {
          stores.view.set({ ...snapshot, pinnedOrder: nextOrder, pinScopes: nextScopes })
        }
      }, [workspaces?.pinnedSessionIds, workspaces?.archivedSessionIds, list?.phase, list?.byId, config.pinMode, view.workspaceId, view.viewMode, stores.view])

      const currentSessionId = useMemo(() => {
        for (const id of list?.ids || []) {
          const summary = list.byId?.[id]
          if (summary && summary.retainedBy && (summary.retainedBy.mainView || 0) > 0) return id
        }
        return null
      }, [list])
      useEffect(() => {
        if (!stores.visited || !currentSessionId) return
        const seen = stores.visited.getSnapshot().seen || {}
        stores.visited.set({ seen: { ...seen, [currentSessionId]: Date.now() } })
      }, [currentSessionId, stores.visited])

      const rememberedUnread = useMemo(() => new Set(unread.ids || []), [unread.ids])
      const archivedFilter = archivedFilterForView(view)
      const includeArchived = archivedFilter !== 'hide'
      const allRows = useMemo(() => buildAllRows({
        list, statuses, workspaces, rememberedUnread, config, folders, firstSeen, visited, t, includeArchived, annotations,
      }), [list, statuses, workspaces, rememberedUnread, config, folders, firstSeen, visited, t, includeArchived, annotations])
      const activeRows = useMemo(() => allRows.filter(row => row.archived !== true), [allRows])
      const remoteContent = useMemo(() => {
        if (!normalizedSearchQuery || remoteSearch.status !== 'ready' || remoteSearch.query !== normalizedSearchQuery) return null
        return new Map(remoteSearch.items
          .filter(item => item && item.sessionId !== undefined && item.sessionId !== null)
          .map(item => [item.sessionId, item]))
      }, [normalizedSearchQuery, remoteSearch.status, remoteSearch.query, remoteSearch.items])
      const searchedRows = useMemo(() => {
        const local = filterRowsBySearch(allRows, searchQuery)
        if (!remoteContent || remoteContent.size === 0) return local
        const rowsById = new Map(allRows.map(row => [row.id, row]))
        const seen = new Set()
        const merged = []
        for (const row of local) {
          seen.add(row.id)
          const match = remoteContent.get(row.id)
          merged.push(match ? { ...row, snippet: typeof match.snippet === 'string' ? match.snippet : '' } : row)
        }
        for (const item of remoteSearch.items) {
          const id = item?.sessionId
          if (id === undefined || id === null || seen.has(id)) continue
          const row = rowsById.get(id)
          if (!row) continue
          seen.add(id)
          merged.push({ ...row, snippet: typeof item.snippet === 'string' ? item.snippet : '' })
        }
        return merged
      }, [allRows, searchQuery, remoteContent, remoteSearch.items])
      const selectionView = useMemo(() => ({
        viewMode: view.viewMode,
        workspaceId: view.workspaceId,
        filter: view.filter,
        sortBy: activeSortBy,
        archivedFilter,
        manualSessionOrder: view.manualSessionOrder,
      }), [view.viewMode, view.workspaceId, view.filter, activeSortBy, archivedFilter, view.manualSessionOrder])
      const selectedRows = useMemo(
        () => selectRows(searchedRows, selectionView, config, view.pinnedOrder),
        [searchedRows, selectionView, config, view.pinnedOrder],
      )
      const timeBounds = useMemo(() => localTimeGroupBounds(now), [now])
      const timeBoundsKey = `${timeBounds.today}:${timeBounds.yesterday}:${timeBounds.week}:${timeBounds.month}`
      const naturalDerived = useMemo(() => {
        if (!sessionTimeGroupingForView(selectionView, config)) return selectedRows
        const rows = selectedRows.rows.filter(row => row.pinnedSession === true
          || rowTimeDimensionEnabled(row, selectionView.sortBy, now, config, timeBounds))
        return { ...selectedRows, rows, rest: rows.filter(row => row.pinnedSession !== true) }
      }, [selectedRows, selectionView, config, timeBoundsKey])
      const currentVisitedAt = currentSessionId ? (visited?.seen?.[currentSessionId] || '') : ''
      const stableOrderKey = `${scrollScope}|${activeSortBy}|${view.filter}|${normalizeSearchQuery(searchQuery)}|${currentSessionId || ''}|${currentVisitedAt}|${timeDimensionSignature(config)}`
      const derived = useMemo(() => {
        if (config.stableOrder === false || activeSortBy === 'manual') return naturalDerived
        const previous = stableOrderRef.current.get(stableOrderKey) || []
        const rank = new Map()
        for (const [index, id] of previous.entries()) if (!rank.has(id)) rank.set(id, index)
        const existing = naturalDerived.rows.filter(row => rank.has(row.id))
          .sort((left, right) => rank.get(left.id) - rank.get(right.id))
        const fresh = naturalDerived.rows.filter(row => !rank.has(row.id))
        const rows = fresh.length > 0 ? [...fresh, ...existing] : existing
        const stable = rows.length === naturalDerived.rows.length ? rows : naturalDerived.rows
        stableOrderRef.current.set(stableOrderKey, stable.map(row => row.id))
        if (stableOrderRef.current.size > 32) {
          const oldest = stableOrderRef.current.keys().next().value
          if (oldest !== undefined && oldest !== stableOrderKey) stableOrderRef.current.delete(oldest)
        }
        return { ...naturalDerived, rows: stable, rest: stable.filter(row => row.pinnedSession !== true) }
      }, [naturalDerived, config.stableOrder, stableOrderKey])
      const pinView = useMemo(
        () => buildPinView(searchedRows, derived, view, config),
        [searchedRows, derived, view, config],
      )
      const globalPinnedRows = pinView.globalPinnedRows
      const listRows = pinView.listRows
      const groupView = useMemo(() => ({
        sortBy: activeSortBy,
        pinnedWorkspaces: view.pinnedWorkspaces,
        showEmptyPinned: archivedFilter !== 'only',
        manualWorkspaceOrder: view.manualWorkspaceOrder,
      }), [activeSortBy, view.pinnedWorkspaces, archivedFilter, view.manualWorkspaceOrder])
      const groups = useMemo(
        () => (singleWorkspaceId ? [] : groupRows(listRows, workspaces, groupView, config, folders, t)),
        [singleWorkspaceId, listRows, workspaces, groupView, config, folders, t],
      )
      const dockRows = useMemo(() => selectRows(
        allRows,
        { ...view, filter: 'all', workspaceId: null, archivedFilter: 'hide' },
        config,
        view.pinnedOrder,
      ).rows, [allRows, view.sortBy, config])
      const workspaceScopeCounts = useMemo(() => {
        const scopeId = singleWorkspaceId || null
        const rows = scopeId ? activeRows.filter(row => row.workspaceId === scopeId) : activeRows
        return countRowStates(rows)
      }, [activeRows, singleWorkspaceId])
      const archivedRows = useMemo(() => {
        const archived = new Set(workspaces?.archivedSessionIds || [])
        const maps = buildWorkspaceMaps(workspaces)
        const rows = []
        for (const id of list?.ids || []) {
          if (!archived.has(id)) continue
          const summary = list.byId?.[id]
          if (!summary) continue
          const workspace = maps.bySession.get(id) || (summary.cwd ? maps.byPath.get(summary.cwd) : undefined)
          rows.push({
            id,
            title: summary.displayTitle || summary.title || id,
            workspaceName: workspace ? workspaceTitle(workspace, t) : '',
            branch: sessionBranchLabel(summary, workspace),
            updatedAt: Number(summary.updatedAt) || 0,
          })
        }
        rows.sort((left, right) => right.updatedAt - left.updatedAt)
        return rows
      }, [list, workspaces, t])
      const locateTargetRow = useMemo(
        () => (currentSessionId ? activeRows.find(row => row.id === currentSessionId) || null : null),
        [activeRows, currentSessionId],
      )
      const canLocateCurrent = config.locateCurrentSession !== false && Boolean(locateTargetRow)

      useEffect(() => {
        if (!selection.active) return
        const visible = new Set(derived.rows.map(row => row.id))
        const next = selection.ids.filter(id => visible.has(id))
        if (next.length !== selection.ids.length) stores.selection.set({ ...selection, ids: next })
      }, [selection, derived.rows, stores.selection])

      useEffect(() => {
        if (!view.workspaceId || !Array.isArray(workspaces?.items)) return
        if (workspaces.items.some(workspace => workspace.workspaceId === view.workspaceId)) return
        stores.view.set({ ...stores.view.getSnapshot(), workspaceId: null })
      }, [view.workspaceId, workspaces?.items, stores.view])

      const showToast = (message, tone = 'info', extra) => {
        const notice = { message, tone, seq: Date.now() + Math.random(), ...(extra || {}) }
        if (notice.undo) notice.expiresAt = Date.now() + UNDO_TOAST_MS
        stores.toast.set(notice)
      }
      const storageNotice = storageHealthState.notice
      useEffect(() => {
        if (!storageNotice) return
        const messageKey = STORAGE_NOTICE_KEYS[storageNotice.kind]
        const health = stores.storageHealth
        if (!messageKey || !health) return
        showToast(t(messageKey))
        health.clearNotice(storageNotice.id)
      }, [storageNotice])
      const isPinAllowed = (id, pinned) => (
        typeof services.pinAllowed === 'function' ? Boolean(services.pinAllowed(id, Boolean(pinned))) : true
      )
      const isSessionCreateAllowed = workspaceId => (
        typeof services.sessionCreateAllowed === 'function' ? Boolean(services.sessionCreateAllowed(workspaceId)) : true
      )
      const readNativePinnedIds = () => {
        const snapshot = typeof services.workspaces?.list?.getSnapshot === 'function'
          ? services.workspaces.list.getSnapshot()
          : null
        return snapshot && Array.isArray(snapshot.pinnedSessionIds) ? snapshot.pinnedSessionIds : null
      }
      const openSession = (id) => {
        try { services.uiWorkspace?.openSession(id) } catch {}
      }
      const saveSidebarScroll = () => {
        if (config.rememberScroll === false) return
        const node = sidebarScrollRef.current
        if (!node) return
        const current = stores.view.getSnapshot()
        scrollPositionsRef.current.set(workspaceScrollKey(current), node.scrollTop)
      }
      const handleSidebarScroll = () => {
        if (config.rememberScroll === false) return
        const node = sidebarScrollRef.current
        if (!node) return
        scrollPositionsRef.current.set(workspaceScrollKey(stores.view.getSnapshot()), node.scrollTop)
      }
      const openWorkspaceMenu = (workspace, anchor) => {
        if (!workspace) return
        const contextMenus = services?.contextMenus
        if (!contextMenus || typeof contextMenus.open !== 'function') return
        let point = { x: 0, y: 0 }
        try {
          const rect = anchor && typeof anchor.getBoundingClientRect === 'function'
            ? anchor.getBoundingClientRect()
            : null
          if (rect) point = { x: rect.left, y: rect.bottom }
        } catch {}
        const target = {
          kind: 'workspace',
          value: {
            workspaceId: workspace.workspaceId,
            path: workspace.path,
            displayTitle: workspaceTitle(workspace, t),
          },
        }
        setTimeout(() => {
          try {
            contextMenus.open(target, point, { opener: 'session-control-workspace-manage' })
          } catch {}
        }, 0)
      }
      const removePinState = (id) => {
        const current = stores.view.getSnapshot()
        const order = Array.isArray(current.pinnedOrder) ? current.pinnedOrder : []
        const scopes = { ...(current.pinScopes || {}) }
        delete scopes[id]
        stores.view.set({ ...current, pinnedOrder: order.filter(item => item !== id), pinScopes: scopes })
      }
      const addPinState = (id, chosen) => {
        const current = stores.view.getSnapshot()
        const order = Array.isArray(current.pinnedOrder) ? current.pinnedOrder : []
        const nextOrder = order.includes(id) ? order : [id, ...order]
        stores.view.set({
          ...current,
          pinnedOrder: nextOrder,
          pinScopes: { ...(current.pinScopes || {}), [id]: chosen },
        })
      }
      const pinSession = async (id, pinned, scope) => {
        if (!isPinAllowed(id, Boolean(pinned))) {
          showToast(t(pinned ? 'toast.unpinFailed' : 'toast.pinFailed'))
          return
        }
        try {
          const uiWorkspace = services.uiWorkspace
          if (!uiWorkspace) return
          if (pinned) {
            await uiWorkspace.unpinSession(id)
            removePinState(id)
          }
          else {
            await uiWorkspace.pinSession(id)
            const current = stores.view.getSnapshot()
            const chosen = resolvePinScope(scope, defaultPinScopeFor(config, current))
            addPinState(id, chosen)
            showToast(t(chosen === 'global' ? 'toast.pinnedGlobal' : 'toast.pinnedWorkspace'), 'success', {
              undo: { kind: 'unpin', sessionId: id },
            })
          }
        } catch {
          showToast(t(pinned ? 'toast.unpinFailed' : 'toast.pinFailed'))
        }
      }
      const undoPin = async () => {
        const notice = stores.toast.getSnapshot()
        const undo = notice?.undo
        if (!undo || (undo.kind !== 'unpin' && undo.kind !== 'unpin-many')) return
        dismissToast()
        if (undoNoticeExpired(notice)) return
        try {
          const uiWorkspace = services.uiWorkspace
          if (!uiWorkspace || typeof uiWorkspace.unpinSession !== 'function') throw new Error('unpin unavailable')
          const requested = undo.kind === 'unpin-many'
            ? (Array.isArray(undo.sessionIds) ? undo.sessionIds : [])
            : [undo.sessionId]
          const currentOrder = stores.view.getSnapshot().pinnedOrder || []
          const pinnedIds = readNativePinnedIds()
          const targets = [...new Set(requested)].filter(id => (
            pinnedIds ? pinnedIds.includes(id) : currentOrder.includes(id)
          ))
          if (targets.length === 0) {
            showToast(t('toast.undoUnavailable'))
            return
          }
          let allowed = 0
          let failed = 0
          for (const id of targets) {
            if (!isPinAllowed(id, true)) {
              failed++
              continue
            }
            allowed++
            try {
              await uiWorkspace.unpinSession(id)
              removePinState(id)
            } catch {
              failed++
            }
          }
          if (allowed === 0 || failed > 0) showToast(t('toast.undoFailed'))
          else showToast(t('toast.pinUndone'))
        } catch {
          showToast(t('toast.undoFailed'))
        }
      }
      const setPinScope = (id, scope) => {
        if (!id || (scope !== 'global' && scope !== 'workspace')) return
        const current = stores.view.getSnapshot()
        const previous = resolvePinScope(current.pinScopes?.[id], defaultPinScopeFor(config, current))
        if (previous === scope) return
        stores.view.set({
          ...current,
          pinScopes: { ...(current.pinScopes || {}), [id]: scope },
        })
        showToast(t(scope === 'global' ? 'toast.scopeChangedGlobal' : 'toast.scopeChangedWorkspace'), 'success')
      }
      const setSidebarMode = (nextMode) => {
        const next = nextMode === 'native' ? 'native' : 'enhanced'
        setCrashed(false)
        setSidebarRendered(false)
        setRetryKey(value => value + 1)
        stores.view.set({ ...stores.view.getSnapshot(), sidebarMode: next })
      }
      const startSession = (workspaceId) => {
        if (!workspaceId || !isSessionCreateAllowed(workspaceId)) return
        try {
          const uiWorkspace = services.uiWorkspace
          if (!uiWorkspace || typeof uiWorkspace.startSession !== 'function') return
          uiWorkspace.startSession(workspaceId)
        } catch {
          showToast(t('toast.startSessionFailed'))
        }
      }
      const archiveSession = async (id) => {
        try {
          const uiWorkspace = services.uiWorkspace
          if (!uiWorkspace) return
          await uiWorkspace.archiveSession(id)
        } catch {
          showToast(t('toast.archiveFailed'))
        }
      }
      const unarchiveSession = async (id) => {
        try {
          const uiWorkspace = services.uiWorkspace
          if (!uiWorkspace) return
          await uiWorkspace.unarchiveSession(id)
        } catch {
          showToast(t('toast.unarchiveFailed'))
        }
      }
      const notifyArchivedNotOpenable = () => showToast(t('toast.archivedNotOpenable'))
      const renameSession = async (id, nextTitle) => {
        const title = String(nextTitle ?? '').trim()
        if (!id || !title) return
        try {
          const sessionService = services.sessions
          if (typeof sessionService?.using !== 'function') throw new Error('session rename unavailable')
          const result = await sessionService.using(
            id,
            { source: 'workspaceOperation' },
            reference => reference?.binding?.session?.rename?.(title),
          )
          if (result && typeof result === 'object' && result.ok === false) {
            throw new Error(result.error?.message || 'session rename failed')
          }
        } catch {
          showToast(t('toast.renameFailed'))
        }
      }
      const setFilter = (filter) => stores.view.set({ ...stores.view.getSnapshot(), filter })
      const setArchivedFilter = (nextFilter) => {
        if (!ARCHIVED_FILTERS.includes(nextFilter)) return
        const current = stores.view.getSnapshot()
        if (archivedFilterForView(current) === nextFilter) return
        stores.view.set({ ...current, archivedFilter: nextFilter })
      }
      const setViewMode = (viewMode) => {
        const current = stores.view.getSnapshot()
        if (singleWorkspaceIdFor(current)) return
        saveSidebarScroll()
        stores.view.set({ ...current, viewMode })
      }
      const setSortBy = (sortBy) => {
        const current = stores.view.getSnapshot()
        const workspaceId = singleWorkspaceIdFor(current)
        if (workspaceId) {
          stores.view.set({
            ...current,
            workspaceSortBy: { ...(current.workspaceSortBy || {}), [workspaceId]: sortBy },
          })
        }
        else stores.view.set({ ...current, sortBy })
      }
      const moveManualSession = (sourceId, targetId, after = false) => {
        if (!sourceId || !targetId || sourceId === targetId) return
        const current = stores.view.getSnapshot()
        const available = new Set(allRows.filter(row => row.archived !== true).map(row => row.id))
        const order = []
        const seen = new Set()
        for (const id of [...(Array.isArray(current.manualSessionOrder) ? current.manualSessionOrder : []), ...allRows.map(row => row.id)]) {
          if (!available.has(id) || seen.has(id)) continue
          seen.add(id)
          order.push(id)
        }
        const from = order.indexOf(sourceId)
        if (from < 0) return
        order.splice(from, 1)
        const targetIndex = order.indexOf(targetId)
        if (targetIndex < 0) return
        order.splice(targetIndex + (after ? 1 : 0), 0, sourceId)
        stores.view.set({ ...current, manualSessionOrder: order })
      }
      const moveManualWorkspace = (sourceId, targetId, after = false) => {
        if (!sourceId || !targetId || sourceId === targetId) return
        const current = stores.view.getSnapshot()
        const all = (workspaces?.items || []).map(workspace => workspace.workspaceId).filter(Boolean)
        const available = new Set(all)
        const order = []
        const seen = new Set()
        for (const id of [...(Array.isArray(current.manualWorkspaceOrder) ? current.manualWorkspaceOrder : []), ...all]) {
          if (!available.has(id) || seen.has(id)) continue
          seen.add(id)
          order.push(id)
        }
        const from = order.indexOf(sourceId)
        if (from < 0) return
        order.splice(from, 1)
        const targetIndex = order.indexOf(targetId)
        if (targetIndex < 0) return
        order.splice(targetIndex + (after ? 1 : 0), 0, sourceId)
        stores.view.set({ ...current, manualWorkspaceOrder: order })
      }
      const setWorkspace = (workspaceId) => {
        const current = stores.view.getSnapshot()
        const wasSingle = Boolean(singleWorkspaceIdFor(current))
        if (!workspaceId) {
          const restore = current.viewMode === 'grouped' && wasSingle
            ? (current.allViewMode === 'flat' ? 'flat' : 'grouped')
            : (current.viewMode === 'flat' ? 'flat' : 'grouped')
          if (current.workspaceId !== null || current.viewMode !== restore || current.allViewMode !== restore) {
            saveSidebarScroll()
            stores.view.set({ ...current, workspaceId: null, viewMode: restore, allViewMode: restore })
          }
          return
        }
        if (wasSingle && current.workspaceId === workspaceId) return
        const previousAllMode = wasSingle
          ? (current.allViewMode === 'flat' ? 'flat' : 'grouped')
          : (current.viewMode === 'flat' ? 'flat' : 'grouped')
        saveSidebarScroll()
        stores.view.set({
          ...current,
          workspaceId,
          viewMode: 'grouped',
          allViewMode: previousAllMode,
        })
      }
      const pinnedPersisted = config.rememberCollapsed !== false && config.pinPersistCollapsed !== false
      const pinnedCollapsed = config.collapsePinned === false
        ? false
        : pinnedPersisted ? Boolean(view.pinnedAreaCollapsed) : localPinnedCollapsed
      const togglePinnedArea = () => {
        if (config.collapsePinned === false) return
        if (pinnedPersisted) {
          const current = stores.view.getSnapshot()
          stores.view.set({ ...current, pinnedAreaCollapsed: !current.pinnedAreaCollapsed })
        }
        else setLocalPinnedCollapsed(value => !value)
      }
      const movePinned = (sourceId, target) => {
        const current = stores.view.getSnapshot()
        const previous = Array.isArray(current.pinnedOrder) ? current.pinnedOrder : []
        const previousScopes = current.pinScopes || {}
        const next = movePinnedRecord(previous, previousScopes, sourceId, target)
        const orderChanged = next.pinnedOrder.length !== previous.length
          || next.pinnedOrder.some((id, index) => id !== previous[index])
        const scopeChanged = previousScopes[sourceId] !== next.pinScopes[sourceId]
        if (!orderChanged && !scopeChanged) return
        stores.view.set({ ...current, pinnedOrder: next.pinnedOrder, pinScopes: next.pinScopes })
      }
      const toggleGroup = (key) => {
        if (config.collapseIndividualWorkspaces === false) return
        const current = stores.view.getSnapshot()
        const collapsed = { ...(current.collapsed || {}) }
        collapsed[key] = !collapsed[key]
        stores.view.set({ ...current, collapsed })
      }
      const toggleWorkspaces = () => {
        if (config.collapseWorkspaces === false) return
        const current = stores.view.getSnapshot()
        stores.view.set({ ...current, workspacesCollapsed: !current.workspacesCollapsed })
      }
      const toggleSingleWorkspaceCollapse = (workspaceId) => {
        if (!workspaceId || config.collapseWorkspaces === false) return
        const key = singleWorkspaceCollapseKey(workspaceId)
        if (!key) return
        const current = stores.view.getSnapshot()
        const collapsed = { ...(current.collapsed || {}) }
        if (collapsed[key]) delete collapsed[key]
        else collapsed[key] = true
        stores.view.set({ ...current, collapsed })
      }
      const toggleTimeGroup = (key) => {
        if (config.timeGroupsCollapsible !== true || !key) return
        const current = stores.view.getSnapshot()
        const collapsed = { ...(current.collapsed || {}) }
        if (collapsed[key]) delete collapsed[key]
        else collapsed[key] = true
        stores.view.set({ ...current, collapsed })
      }
      const toggleFunctions = () => {
        if (config.collapseFunctions === false) return
        const current = stores.view.getSnapshot()
        stores.view.set({ ...current, functionsCollapsed: !current.functionsCollapsed })
      }
      const togglePlugins = () => {
        if (config.collapsePlugins === false) return
        const current = stores.view.getSnapshot()
        stores.view.set({ ...current, pluginsCollapsed: !current.pluginsCollapsed })
      }
      const toggleWorkspacePin = (workspaceId) => {
        const current = stores.view.getSnapshot()
        const pinned = current.pinnedWorkspaces || []
        const next = pinned.includes(workspaceId)
          ? pinned.filter(id => id !== workspaceId)
          : [workspaceId, ...pinned]
        stores.view.set({ ...current, pinnedWorkspaces: next })
      }
      const toggleSelectionMode = () => {
        const current = stores.selection.getSnapshot()
        if (current.active) {
          stores.selection.set({ active: false, ids: [] })
          showToast(t('toast.multiSelectOff'))
        }
        else {
          stores.selection.set({ active: true, ids: [] })
          showToast(t('toast.multiSelectOn'))
        }
      }
      const toggleSelect = (id) => {
        const current = stores.selection.getSnapshot()
        if (!current.active) return
        const ids = current.ids.includes(id) ? current.ids.filter(item => item !== id) : [...current.ids, id]
        stores.selection.set({ ...current, ids })
      }
      const selectAll = () => {
        const current = stores.selection.getSnapshot()
        stores.selection.set({ ...current, ids: derived.rows.filter(row => row.archived !== true).map(row => row.id) })
      }
      const clearSelection = () => stores.selection.set({ ...stores.selection.getSnapshot(), ids: [] })
      const exitSelection = () => stores.selection.set({ active: false, ids: [] })
      const moveToFolder = (sessionId, folderId) => {
        const current = stores.folders.getSnapshot()
        const next = (current.folders || []).map(folder => ({
          ...folder,
          sessionIds: (folder.sessionIds || []).filter(id => id !== sessionId),
        }))
        if (folderId) {
          const index = next.findIndex(folder => folder.id === folderId)
          if (index >= 0) next[index] = { ...next[index], sessionIds: [...next[index].sessionIds, sessionId] }
        }
        stores.folders.set({ folders: next })
        showToast(t('toast.moved'))
      }
      const createFolder = (name) => {
        const current = stores.folders.getSnapshot()
        const selected = stores.selection.getSnapshot()
        const ids = selected.active ? selected.ids : []
        const id = `folder-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
        const next = (current.folders || []).map(folder => ({
          ...folder,
          sessionIds: (folder.sessionIds || []).filter(item => !ids.includes(item)),
        }))
        next.push({ id, name, sessionIds: ids, createdAt: Date.now() })
        stores.folders.set({ folders: next })
        if (selected.active) stores.selection.set({ active: false, ids: [] })
        showToast(t('toast.folderCreated'))
      }
      const deleteFolder = (folderId) => {
        const current = stores.folders.getSnapshot()
        stores.folders.set({ folders: (current.folders || []).filter(folder => folder.id !== folderId) })
        showToast(t('toast.folderDeleted'))
      }
      const moveSelected = (folderId) => {
        const selected = stores.selection.getSnapshot()
        if (!selected.ids.length) return
        const ids = new Set(selected.ids)
        const current = stores.folders.getSnapshot()
        const next = (current.folders || []).map(folder => ({
          ...folder,
          sessionIds: (folder.sessionIds || []).filter(id => !ids.has(id)),
        }))
        if (folderId) {
          const index = next.findIndex(folder => folder.id === folderId)
          if (index >= 0) next[index] = { ...next[index], sessionIds: [...next[index].sessionIds, ...selected.ids] }
        }
        stores.folders.set({ folders: next })
        stores.selection.set({ active: false, ids: [] })
        showToast(t('toast.moved'))
      }
      const archiveSelected = async () => {
        const ids = stores.selection.getSnapshot().ids
        if (!ids.length) return
        let failed = 0
        for (const id of ids) {
          try { await services.uiWorkspace?.archiveSession(id) } catch { failed++ }
        }
        stores.selection.set({ active: false, ids: [] })
        if (failed > 0) showToast(t('toast.selectArchivePartial', { n: failed }))
      }
      const pinSelected = async () => {
        const ids = [...new Set(stores.selection.getSnapshot().ids)]
        if (!ids.length) return
        let failed = 0
        const succeeded = []
        for (const id of ids) {
          const nativePinned = readNativePinnedIds()
          const localOrder = stores.view.getSnapshot().pinnedOrder || []
          const alreadyPinned = nativePinned ? nativePinned.includes(id) : localOrder.includes(id)
          if (alreadyPinned || !isPinAllowed(id, false)) continue
          const uiWorkspace = services.uiWorkspace
          if (!uiWorkspace || typeof uiWorkspace.pinSession !== 'function') {
            failed++
            continue
          }
          try {
            await uiWorkspace.pinSession(id)
            const current = stores.view.getSnapshot()
            const chosen = resolvePinScope(undefined, defaultPinScopeFor(config, current))
            addPinState(id, chosen)
            succeeded.push(id)
          } catch { failed++ }
        }
        stores.selection.set({ active: false, ids: [] })
        if (failed > 0) {
          showToast(t('toast.selectPinPartial', { n: failed }), 'info', succeeded.length > 0
            ? { undo: { kind: 'unpin-many', sessionIds: succeeded } }
            : undefined)
        }
        else if (succeeded.length > 0) {
          const current = stores.view.getSnapshot()
          const chosen = resolvePinScope(current.pinScopes?.[succeeded[0]], defaultPinScopeFor(config, current))
          showToast(t(chosen === 'global' ? 'toast.pinnedSelectedGlobal' : 'toast.pinnedSelectedWorkspace', { n: succeeded.length }), 'success', {
            undo: { kind: 'unpin-many', sessionIds: succeeded },
          })
        }
      }
      const addWorkspace = async () => {
        try {
          const uiWorkspace = services.uiWorkspace
          const workspaceService = services.workspaces
          if (!uiWorkspace || !workspaceService) return
          const path = await uiWorkspace.pickDirectory()
          if (!path) return
          const workspace = await workspaceService.create({ path })
          await uiWorkspace.openWorkspace(workspace.workspaceId)
          showToast(t('toast.workspaceAdded'), 'success')
        } catch {
          showToast(t('toast.workspaceAddFailed'))
        }
      }
      const openFolderDialog = () => stores.dialog.set({ ...stores.dialog.getSnapshot(), folder: true })
      const openArchivedDialog = () => stores.dialog.set({ ...stores.dialog.getSnapshot(), archived: true })
      const closeFolderDialog = () => stores.dialog.set({ ...stores.dialog.getSnapshot(), folder: false })
      const closeArchivedDialog = () => stores.dialog.set({ ...stores.dialog.getSnapshot(), archived: false })
      const openSettings = () => stores.dialog.set({ ...stores.dialog.getSnapshot(), settings: true })
      const closeSettings = () => stores.dialog.set({ ...stores.dialog.getSnapshot(), settings: false })
      const editAnnotations = (id) => {
        if (id === undefined || id === null || id === '') return
        stores.dialog.set({ ...stores.dialog.getSnapshot(), annotations: id })
      }
      const closeAnnotationsDialog = () => stores.dialog.set({ ...stores.dialog.getSnapshot(), annotations: null })
      const saveAnnotations = (id, patch) => {
        const snapshot = stores.annotations.getSnapshot()
        stores.annotations.set({ items: applyAnnotationChange(snapshot.items, id, patch) })
      }
      const clearFilters = () => {
        const current = stores.view.getSnapshot()
        stores.view.set({
          ...current,
          filter: 'all',
          ...(current.viewMode === 'flat' ? {} : { workspaceId: null }),
        })
        setSearchQuery('')
        setSearchOpen(false)
      }
      const dockPersisted = config.rememberCollapsed !== false && config.dockPersistCollapsed !== false
      const toggleDock = () => {
        if (config.collapseDock === false) return
        if (dockPersisted) {
          stores.dock.set({ collapsed: !stores.dock.getSnapshot().collapsed })
        }
        else setLocalDockCollapsed(value => !value)
      }
      const findLocateRowElement = (request) => {
        const root = sidebarScrollRef.current
        if (!root || !request) return null
        const scope = request.global ? root.querySelector('.dsh-sc-pinned-section') : root
        if (!scope) return null
        const candidates = scope.querySelectorAll('.dsh-sc-row[data-session-id]')
        for (const el of candidates) {
          if (el.getAttribute('data-session-id') === request.id) return el
        }
        return null
      }
      const ensureLocatedRowVisible = (rowEl) => {
        if (!rowEl) return
        let node = rowEl.parentElement
        while (node && node !== document.body) {
          const classes = node.classList
          if (classes && (classes.contains('dsh-sc-pinned-scroll') || classes.contains('dsh-sc-sidebar'))) {
            let containerRect = null
            let rowRect = null
            try {
              containerRect = node.getBoundingClientRect()
              rowRect = rowEl.getBoundingClientRect()
            } catch {}
            if (containerRect && rowRect && containerRect.height > 0 && rowRect.height > 0) {
              const fullyVisible = rowRect.top >= containerRect.top && rowRect.bottom <= containerRect.bottom
              if (!fullyVisible) {
                const margin = 6
                const delta = rowRect.top < containerRect.top
                  ? rowRect.top - containerRect.top - margin
                  : rowRect.bottom - containerRect.bottom + margin
                if (delta !== 0) {
                  try { node.scrollTop = Math.max(0, (Number(node.scrollTop) || 0) + delta) } catch {}
                }
              }
            }
          }
          node = node.parentElement
        }
        saveSidebarScroll()
      }
      const pulseLocatedRow = (request) => {
        setLocateHighlight({ id: request.id, seq: request.seq })
        if (locateHighlightTimerRef.current) clearTimeout(locateHighlightTimerRef.current)
        locateHighlightTimerRef.current = setTimeout(() => {
          locateHighlightTimerRef.current = 0
          setLocateHighlight(current => (current && current.seq === request.seq ? null : current))
        }, 1800)
      }
      useEffect(() => {
        if (!locateRequest) return undefined
        let cancelled = false
        let observer = null
        let waitTimer = 0
        const finishWait = () => {
          if (observer) {
            observer.disconnect()
            observer = null
          }
          if (waitTimer) {
            clearTimeout(waitTimer)
            waitTimer = 0
          }
        }
        const run = () => {
          if (cancelled) return false
          const rowEl = findLocateRowElement(locateRequest)
          if (!rowEl) return false
          ensureLocatedRowVisible(rowEl)
          pulseLocatedRow(locateRequest)
          return true
        }
        const start = () => {
          if (cancelled || run()) return
          const root = sidebarScrollRef.current
          if (!root) return
          if (typeof MutationObserver !== 'undefined') {
            observer = new MutationObserver(() => {
              if (!cancelled && run()) finishWait()
            })
            observer.observe(root, { childList: true, subtree: true })
          }
          waitTimer = setTimeout(() => {
            if (cancelled) return
            finishWait()
            showToast(t('toast.locateNotFound'))
          }, 1200)
        }
        const timer = setTimeout(start, locateRequest.delay || 0)
        return () => {
          cancelled = true
          clearTimeout(timer)
          finishWait()
        }
      }, [locateRequest])
      const locateCurrentSession = () => {
        if (!canLocateCurrent || !locateTargetRow) return false
        const current = stores.view.getSnapshot()
        const targetRow = locateTargetRow
        const autoExpand = config.locateExpandCollapsed !== false
        const autoSwitch = config.locateSwitchWorkspace !== false
        const collapseDelay = config.animations === false ? 0 : 260
        const wholeListCollapsed = config.collapseWorkspaces !== false && Boolean(current.workspacesCollapsed)
        const groupCollapseEnabled = config.collapseIndividualWorkspaces !== false
        const singleCollapseEnabled = config.collapseWorkspaces !== false
        const clearSearch = Boolean(searchQuery && !matchesSearch(targetRow, searchQuery))
        const defaultScope = defaultPinScopeFor(config, current)
        const targetScope = config.pinSessions === true && targetRow.pinnedSession === true
          ? resolvePinScope(current.pinScopes?.[targetRow.id], defaultScope)
          : null
        const globalPin = targetScope === 'global'
        const targetIsWorkspacePin = targetRow.pinnedSession === true && targetScope === 'workspace'
        const clearFilter = !globalPin && config.showFilters !== false && current.filter && current.filter !== 'all'
          && !rowMatchesStatusFilter(targetRow, current.filter, config)
        let expandPinned = false
        let expandAll = false
        const collapsedKeys = []
        let timeGroupKey = null
        let switchWorkspace = false
        let switchWorkspaceTo
        let delay = 0
        const blocked = (key) => {
          showToast(t(key))
          return false
        }
        let targetFolderBucket = null
        let targetGroupPinned = false
        let targetGroupChainKeys = []
        if (!globalPin) {
          const singleId = singleWorkspaceIdFor(current)
          let targetView = current
          let targetSort = activeSortBy
          if (singleId) {
            const targetWorkspaceId = targetRow.workspaceId || null
            if (targetWorkspaceId && targetWorkspaceId !== singleId) {
              targetView = { viewMode: 'grouped', workspaceId: targetWorkspaceId }
              targetSort = sortByForView({ ...current, viewMode: 'grouped', workspaceId: targetWorkspaceId })
            }
            else if (!targetWorkspaceId) {
              const restore = current.allViewMode === 'flat' ? 'flat' : 'grouped'
              targetView = { viewMode: restore, workspaceId: null }
              targetSort = sortByForView({ ...current, viewMode: restore, workspaceId: null })
            }
          }
          const allGroupedTarget = targetView.viewMode === 'grouped' && !targetView.workspaceId
          const folderLevelTime = timeGroupingForView(targetView, config) && allGroupedTarget
          if (allGroupedTarget) {
            const baseSelected = selectRows(allRows, {
              viewMode: 'grouped', workspaceId: null, filter: 'all', sortBy: targetSort,
            }, config, current.pinnedOrder)
            const basePinView = buildPinView(allRows, baseSelected, {
              ...current, viewMode: 'grouped', workspaceId: null, filter: 'all', sortBy: targetSort,
            }, config)
            const fullGroups = groupRows(basePinView.listRows, workspaces, {
              sortBy: targetSort,
              pinnedWorkspaces: current.pinnedWorkspaces,
            }, config, folders, t)
            const lineage = findGroupLineage(fullGroups, rowGroupKey(targetRow))
            if (lineage) {
              targetGroupChainKeys = lineage.map(group => group.key)
              const rootGroup = lineage[0]
              targetGroupPinned = rootGroup.pinned === true
              if (folderLevelTime && !targetGroupPinned) {
              targetFolderBucket = timeGroupForGroup(rootGroup, targetSort, now, undefined, config)
                if (!isTimeDimensionEnabled(targetFolderBucket, config)) {
                  return blocked('toast.locateBlockedTimeDimension')
                }
              }
            }
          }
          else if (!targetIsWorkspacePin
            && sessionTimeGroupingForView(targetView, config)
            && !rowTimeDimensionEnabled(targetRow, targetSort, now, config)) {
            return blocked('toast.locateBlockedTimeDimension')
          }
        }

        if (globalPin) {
          if (pinnedCollapsed) {
            if (!autoExpand) return blocked('toast.locateBlockedCollapsed')
            expandPinned = true
            delay = Math.max(delay, collapseDelay)
          }
        }
        else {
          const singleId = singleWorkspaceIdFor(current)
          const targetGroupKey = rowGroupKey(targetRow)
          if (singleId) {
            const targetWorkspaceId = targetRow.workspaceId || null
            if (targetWorkspaceId !== singleId) {
              if (!autoSwitch) return blocked('toast.locateBlockedWorkspace')
              switchWorkspace = true
              switchWorkspaceTo = targetWorkspaceId
              if (targetWorkspaceId) {
                const key = singleWorkspaceCollapseKey(targetWorkspaceId)
                if (singleCollapseEnabled && key && current.collapsed?.[key]) {
                  if (!autoExpand) return blocked('toast.locateBlockedCollapsed')
                  collapsedKeys.push(key)
                  delay = Math.max(delay, collapseDelay)
                }
                if (sessionTimeGroupingForView({ viewMode: 'grouped', workspaceId: targetWorkspaceId }, config) && config.timeGroupsCollapsible === true && !targetIsWorkspacePin) {
                  const targetSort = sortByForView({ ...current, viewMode: 'grouped', workspaceId: targetWorkspaceId })
                  timeGroupKey = timeGroupCollapseKey(timeGroupForTimestamp(rowSortTime(targetRow, targetSort), now))
                }
              }
              else {
                const restore = current.allViewMode === 'flat' ? 'flat' : 'grouped'
                if (wholeListCollapsed) {
                  if (!autoExpand) return blocked('toast.locateBlockedCollapsed')
                  expandAll = true
                  delay = Math.max(delay, collapseDelay)
                }
                if (restore === 'grouped' && groupCollapseEnabled) {
                  for (const key of (targetGroupChainKeys.length > 0 ? targetGroupChainKeys : [targetGroupKey])) {
                    if (!current.collapsed?.[key]) continue
                    if (!autoExpand) return blocked('toast.locateBlockedCollapsed')
                    collapsedKeys.push(key)
                    delay = Math.max(delay, collapseDelay)
                  }
                }
                if (config.timeGroupsCollapsible === true) {
                  const targetSort = sortByForView({ ...current, viewMode: restore, workspaceId: null })
                  if (restore === 'grouped' && targetFolderBucket && !targetGroupPinned) {
                    timeGroupKey = timeGroupCollapseKey(targetFolderBucket)
                  }
                  else if (!targetIsWorkspacePin && sessionTimeGroupingForView({ viewMode: restore, workspaceId: null }, config)) {
                    timeGroupKey = timeGroupCollapseKey(timeGroupForTimestamp(rowSortTime(targetRow, targetSort), now))
                  }
                }
              }
            }
            else {
              const key = singleWorkspaceCollapseKey(singleId)
              if (singleCollapseEnabled && key && current.collapsed?.[key]) {
                if (!autoExpand) return blocked('toast.locateBlockedCollapsed')
                collapsedKeys.push(key)
                delay = Math.max(delay, collapseDelay)
              }
              if (sessionTimeGroupingForView({ viewMode: 'grouped', workspaceId: singleId }, config) && config.timeGroupsCollapsible === true && !targetIsWorkspacePin) {
                timeGroupKey = timeGroupCollapseKey(timeGroupForTimestamp(rowSortTime(targetRow, activeSortBy), now))
              }
            }
          }
          else {
            if (wholeListCollapsed) {
              if (!autoExpand) return blocked('toast.locateBlockedCollapsed')
              expandAll = true
              delay = Math.max(delay, collapseDelay)
            }
            if (current.viewMode === 'grouped' && groupCollapseEnabled) {
              for (const key of (targetGroupChainKeys.length > 0 ? targetGroupChainKeys : [targetGroupKey])) {
                if (!current.collapsed?.[key]) continue
                if (!autoExpand) return blocked('toast.locateBlockedCollapsed')
                collapsedKeys.push(key)
                delay = Math.max(delay, collapseDelay)
              }
            }
            if (config.timeGroupsCollapsible === true) {
              if (current.viewMode === 'grouped' && targetFolderBucket && !targetGroupPinned) {
                timeGroupKey = timeGroupCollapseKey(targetFolderBucket)
              }
              else if (!targetIsWorkspacePin && sessionTimeGroupingForView(current, config)) {
                timeGroupKey = timeGroupCollapseKey(timeGroupForTimestamp(rowSortTime(targetRow, activeSortBy), now))
              }
            }
          }
        }
        if (timeGroupKey && current.collapsed?.[timeGroupKey]) {
          if (!autoExpand) return blocked('toast.locateBlockedCollapsed')
          collapsedKeys.push(timeGroupKey)
          delay = Math.max(delay, collapseDelay)
        }
        if (clearSearch) setSearchQuery('')
        if (clearFilter) setFilter('all')
        if (expandPinned) {
          if (pinnedPersisted) stores.view.set({ ...stores.view.getSnapshot(), pinnedAreaCollapsed: false })
          else setLocalPinnedCollapsed(false)
        }
        if (expandAll) {
          const snapshot = stores.view.getSnapshot()
          if (snapshot.workspacesCollapsed) stores.view.set({ ...snapshot, workspacesCollapsed: false })
        }
        if (collapsedKeys.length > 0) {
          const snapshot = stores.view.getSnapshot()
          const collapsed = { ...(snapshot.collapsed || {}) }
          let changed = false
          for (const key of collapsedKeys) {
            if (collapsed[key]) {
              delete collapsed[key]
              changed = true
            }
          }
          if (changed) stores.view.set({ ...snapshot, collapsed })
        }
        if (switchWorkspace) setWorkspace(switchWorkspaceTo)
        locateSeqRef.current += 1
        setLocateRequest({ id: targetRow.id, seq: locateSeqRef.current, global: globalPin, delay })
        return true
      }
      const actions = {
        openSession,
        pinSession,
        setPinScope,
        startSession,
        openWorkspaceMenu,
        locateCurrentSession,
        clearFilters,
        openSettings,
        closeSettings,
        editAnnotations,
        closeAnnotationsDialog,
        saveAnnotations,
        archiveSession,
        unarchiveSession,
        notifyArchivedNotOpenable,
        renameSession,
        setFilter,
        setArchivedFilter,
        setViewMode,
        setSortBy,
        moveManualSession,
        moveManualWorkspace,
        setWorkspace,
        togglePinnedArea,
        movePinned,
        toggleGroup,
        toggleWorkspaces,
        toggleSingleWorkspaceCollapse,
        toggleTimeGroup,
        toggleFunctions,
        togglePlugins,
        toggleWorkspacePin,
        toggleSelectionMode,
        toggleSelect,
        selectAll,
        clearSelection,
        exitSelection,
        moveToFolder,
        createFolder,
        deleteFolder,
        moveSelected,
        archiveSelected,
        pinSelected,
        addWorkspace,
        openFolderDialog,
        openArchivedDialog,
      }
      const dockCollapsed = config.collapseDock === false
        ? false
        : dockPersisted ? dock.collapsed : localDockCollapsed
      const mountNode = useNativeSidebarMount(enhancedActive, sidebarRendered)
      const dockMountNode = useNativeDockMount(enhancedActive && config.dockEnabled !== false)
      const onToggleSearch = () => {
        if (config.sessionSearch === false) return
        if (searchOpen) {
          setSearchOpen(false)
          setSearchQuery('')
        }
        else setSearchOpen(true)
      }
      const closeSearch = () => {
        setSearchOpen(false)
        setSearchQuery('')
        try { searchToggleRef.current?.focus?.() } catch {}
      }
      const search = config.sessionSearch === false ? null : {
        open: searchOpen,
        query: searchQuery,
        inputRef: searchInputRef,
        toggleRef: searchToggleRef,
        onToggle: onToggleSearch,
        onChange: setSearchQuery,
        onClear: () => setSearchQuery(''),
        onClose: closeSearch,
        pending: Boolean(normalizedSearchQuery) && typeof services.sessions?.search === 'function'
          && (remoteSearch.query !== normalizedSearchQuery || remoteSearch.status === 'loading'),
        hasMore: Boolean(normalizedSearchQuery) && remoteSearch.query === normalizedSearchQuery && remoteSearch.status === 'ready' && remoteSearch.hasMore,
        error: Boolean(normalizedSearchQuery) && remoteSearch.query === normalizedSearchQuery && remoteSearch.status === 'error',
      }
      const enhancedContent = enhancedActive && mountNode ? createPortal(h(EnhancedErrorBoundary, {
        key: `enhanced-${retryKey}`,
        onError: recoverSidebar,
      },
        h(SidebarReady, { onReady: markSidebarReady },
          h(DailySidebar, {
          config, view, folders, selection, derived, groups, currentSessionId, t, actions,
          useContextMenu, now, compact: config.compact, animations: config.animations, workspaces,
          globalPinnedRows, pinnedCollapsed, visibleRows: listRows,
          scopeCounts: workspaceScopeCounts,
          search, hasAnyRows: archivedFilter === 'only' ? allRows.some(row => row.archived === true) : activeRows.length > 0,
          pinAllowed: isPinAllowed,
          sessionCreateAllowed: isSessionCreateAllowed,
          canLocateCurrent,
          locateHighlightId: locateHighlight?.id || null,
          scrollRef: sidebarScrollRef,
          onScroll: handleSidebarScroll,
        })),
        dockMountNode ? createPortal(h(Dock, {
  config, rows: dockRows, collapsed: dockCollapsed, onToggle: toggleDock, onOpen: openSession, t, now, wide, useContextMenu, compact: config.compact,
        }), dockMountNode) : null,
        h(NativeRegionHeaders, {
          active: enhancedActive,
          functionsEnabled: config.collapseFunctions !== false,
          pluginsEnabled: config.collapsePlugins !== false,
          functionsCollapsed: config.collapseFunctions !== false && Boolean(view.functionsCollapsed),
          pluginsCollapsed: config.collapsePlugins !== false && Boolean(view.pluginsCollapsed),
          onToggleFunctions: toggleFunctions,
          onTogglePlugins: togglePlugins,
          t,
        }),
        toast.message && toast.undo && !undoNoticeExpired(toast) ? h(PinUndoNotice, {
          key: toast.seq,
          notice: toast,
          t,
          onUndo: () => { void undoPin() },
          onDismiss: dismissToast,
        }) : null,
      ), mountNode) : null
      const nativeEntry = wide && !enhancedActive && !searchOverride && (mode === 'native' || crashed)
        ? h(NativeModeEntry, { t, crashed, onRestore: () => setSidebarMode('enhanced') })
        : null
      return h(Fragment, null,
        enhancedContent,
        nativeEntry,
        h(ConfirmDialog, {
          request: confirm.request,
          t,
          onConfirm: () => { void stopController.confirm() },
          onCancel: () => stopController.cancel(),
        }),
        h(FolderDialog, { open: dialog.folder, t, onClose: closeFolderDialog, onCreate: createFolder }),
        h(AnnotationsDialog, {
          target: dialog.annotations != null
            ? {
              id: dialog.annotations,
              title: allRows.find(row => row.id === dialog.annotations)?.title || String(dialog.annotations),
              entry: annotationsEntryFor(annotations, dialog.annotations),
            }
            : null,
          t,
          onClose: closeAnnotationsDialog,
          onSave: saveAnnotations,
        }),
        h(ArchivedDialog, { open: dialog.archived, t, rows: archivedRows, onRestore: unarchiveSession, onClose: closeArchivedDialog }),
        h(SidebarSettingsDialog, { open: Boolean(dialog.settings), form, locale, stores, t, onClose: closeSettings }),
        toast.message && !toast.undo ? h(Toast, {
          key: toast.seq,
          text: toast.message,
          tone: toast.tone === 'success' ? 'success' : undefined,
          onDone: dismissToast,
        }) : null,
      )
    }

    function SessionControlRuntime(props) {
      const { form } = props
      const { snapshot, config } = useConfig(form)
      if (snapshot.status !== 'ready' || !config.enabled) return null
      return h(EnabledRuntime, { ...props, config })
    }

    const CSS_TEXT = `
[data-slot="sidebar.workspaces"][data-dsh-session-control-hidden] { display: none !important; }
nav[data-dsh-sc-native-region="functions"] {
  overflow: hidden;
  max-height: 1200px;
  gap: 1px;
  margin-bottom: 4px;
  transition: max-height 240ms var(--ds-ease-in-out, cubic-bezier(0.2, 0, 0, 1)), opacity 180ms ease;
}
nav[data-dsh-sc-native-region="functions"] > :not([data-dsh-sc-region-header="functions"]) {
  opacity: 1;
  visibility: visible;
  transition: opacity 180ms var(--ds-ease-in-out, cubic-bezier(0.2, 0, 0, 1)), visibility 0s linear 0s;
}
nav[data-dsh-sc-native-region="functions"][data-dsh-sc-native-collapsed="functions"] {
  max-height: 28px;
  opacity: 0.98;
}
nav[data-dsh-sc-native-region="functions"][data-dsh-sc-native-collapsed="functions"] > :not([data-dsh-sc-region-header="functions"]) {
  opacity: 0;
  visibility: hidden;
  transition: opacity 120ms ease, visibility 0s linear 200ms;
}
div[data-dsh-sc-native-region="plugins"] {
  overflow: hidden;
  max-height: 1200px;
  opacity: 1;
  visibility: visible;
  transition: max-height 240ms var(--ds-ease-in-out, cubic-bezier(0.2, 0, 0, 1)), opacity 180ms var(--ds-ease-in-out, cubic-bezier(0.2, 0, 0, 1)), visibility 0s linear 0s;
}
div[data-dsh-sc-native-region="plugins"][data-dsh-sc-native-collapsed="plugins"] {
  max-height: 0;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: max-height 220ms var(--ds-ease-in-out, cubic-bezier(0.2, 0, 0, 1)), opacity 140ms ease, visibility 0s linear 220ms;
}
.dsh-sc-chevron {
  display: inline-flex; flex: none; align-items: center; justify-content: center;
  transition: transform 180ms var(--ds-ease-in-out, cubic-bezier(0.2, 0, 0, 1));
}
.dsh-sc-chevron.is-collapsed { transform: rotate(-90deg); }
.dsh-sc-collapse {
  display: grid; grid-template-rows: 1fr; min-width: 0;
  opacity: 1; visibility: visible;
  transition: grid-template-rows 220ms var(--ds-ease-in-out, cubic-bezier(0.2, 0, 0, 1)), opacity 160ms ease;
}
.dsh-sc-collapse.is-collapsed {
  grid-template-rows: 0fr; opacity: 0; visibility: hidden;
  transition: grid-template-rows 220ms var(--ds-ease-in-out, cubic-bezier(0.2, 0, 0, 1)), opacity 120ms ease, visibility 0s linear 220ms;
}
.dsh-sc-collapse > .dsh-sc-collapse-inner { min-height: 0; overflow: hidden; }
.dsh-sc-dock > .dsh-sc-collapse { flex: 0 1 auto; min-height: 0; }
.dsh-sc-dock > .dsh-sc-collapse > .dsh-sc-collapse-inner { display: flex; flex-direction: column; min-height: 0; }
.dsh-sc-dock > .dsh-sc-collapse .dsh-sc-dock-list { flex: 1 1 auto; min-height: 0; }
.dsh-sc-native-region-head {
  flex: none; display: flex; align-items: center; min-width: 0; box-sizing: border-box;
  color: var(--dsw-alias-label-secondary); font-size: 14px; font-weight: 500;
}
.dsh-sc-native-region-head--functions { width: 100%; padding: 0 8px; }
.dsh-sc-native-region-head--plugins { width: 100%; padding: 0 8px; }
.dsh-sc-native-region-toggle {
  display: flex; flex: 1 1 auto; align-items: center; gap: 5px; min-width: 0; min-height: 26px;
  padding: 0; border: 0; border-radius: 0; background: transparent; color: inherit; font: inherit;
  text-align: left; cursor: pointer;
}
.dsh-sc-native-region-toggle:hover { color: var(--dsw-alias-label-primary); }
.dsh-sc-native-region-icon-spacer { flex: none; width: 12px; height: 12px; }
.dsh-sc-native-region-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sc-portal-root, .dsh-sc-dock-root { background: transparent; }
.dsh-sc-dock-root { display: flex; flex: none; flex-direction: column; width: 100%; min-width: 0; box-sizing: border-box; }
.dsh-sc-dock-root > .dsh-sc-dock { flex: none; }
.dsh-sc-portal-root { display: flex; flex: 1 1 auto; flex-direction: column; min-height: 0; width: 100%; height: 100%; }
.dsh-sc-sidebar {
  display: flex; flex-direction: column; gap: 3px; box-sizing: border-box; container-type: inline-size;
  width: 100%; height: 100%; min-height: 0; padding: 6px 8px 8px;
  overflow-y: auto; scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-tertiary) 42%, transparent) transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 14px; line-height: 1.45;
  --dsh-sc-secondary: color-mix(in srgb, var(--dsw-alias-label-secondary) 90%, var(--dsw-alias-label-primary));
  --dsh-sc-tertiary: color-mix(in srgb, var(--dsw-alias-label-tertiary) 42%, var(--dsw-alias-label-secondary));
  --dsh-sc-time-heading: color-mix(in srgb, var(--dsw-alias-label-secondary) 92%, var(--dsw-alias-label-primary));
}
.dsh-sc-sidebar::-webkit-scrollbar { width: 4px; height: 4px; }
.dsh-sc-sidebar::-webkit-scrollbar-track { background: transparent; }
.dsh-sc-sidebar::-webkit-scrollbar-thumb {
  border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 42%, transparent);
}
.dsh-sc-topbar { display: flex; align-items: center; gap: 4px; min-width: 0; min-height: 34px; padding: 0 1px; }
.dsh-sc-workspace-menu { position: relative; display: flex; flex: 1 1 auto; align-items: center; min-width: 0; }
.dsh-sc-workspace-menu > .dsh-sc-workspace-collapse-toggle {
  position: absolute; left: 1px; top: 50%; transform: translateY(-50%); z-index: 2;
  width: 28px; height: 28px; padding: 0; background: transparent; color: var(--dsh-sc-secondary);
}
.dsh-sc-workspace-menu > .dsh-sc-workspace-collapse-toggle:hover { background: transparent; color: var(--dsh-sc-secondary); }
.dsh-sc-workspace-menu:has(> .dsh-sc-workspace-collapse-toggle:hover) .dsh-sc-workspace-btn,
.dsh-sc-workspace-menu:has(> .dsh-sc-workspace-collapse-toggle:focus-visible) .dsh-sc-workspace-btn { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-sc-workspace-folder-static {
  position: absolute; left: 1px; top: 50%; transform: translateY(-50%); z-index: 1;
  display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px;
  color: var(--dsh-sc-secondary); pointer-events: none;
}
.dsh-sc-folder-fold { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 20px; color: var(--dsh-sc-secondary); }
.dsh-sc-folder-glyph { display: inline-flex; align-items: center; justify-content: center; }
.dsh-sc-folder-glyph > svg { display: block; flex: none; }
.dsh-sc-folder-fold .dsh-sc-chevron { display: none; align-items: center; justify-content: center; width: 14px; height: 14px; color: var(--dsh-sc-secondary); }
@media (hover: hover) {
  .dsh-sc-workspace-menu > .dsh-sc-workspace-collapse-toggle:hover .dsh-sc-folder-glyph { display: none; }
  .dsh-sc-workspace-menu > .dsh-sc-workspace-collapse-toggle:hover .dsh-sc-chevron { display: inline-flex; }
}
.dsh-sc-workspace-menu > .dsh-sc-workspace-collapse-toggle:focus-visible .dsh-sc-folder-glyph { display: none; }
.dsh-sc-workspace-menu > .dsh-sc-workspace-collapse-toggle:focus-visible .dsh-sc-chevron { display: inline-flex; }
.dsh-sc-workspace-btn {
  display: flex; flex: 0 1 auto; align-items: center; gap: 2px; min-width: 0; max-width: 100%;
  height: 28px; padding: 0 6px 0 32px; border: 0; border-radius: 6px; gap: 4px;
  background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.dsh-sc-workspace-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-sc-workspace-btn.is-global .dsh-sc-workspace-name { color: var(--dsh-sc-secondary); }
.dsh-sc-workspace-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 500; }
.dsh-sc-topbar-actions { display: flex; flex: none; align-items: center; gap: 4px; margin-left: auto; }
.dsh-sc-topbar-actions .dsh-sc-icon-btn { width: 28px; height: 28px; }
.dsh-sc-scope-hints { display: inline-flex; flex: none; align-items: center; gap: 8px; margin-left: 2px; color: var(--dsh-sc-secondary); font-size: 12px; line-height: 19px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.dsh-sc-scope-hint { display: inline-flex; align-items: center; gap: 3px; white-space: nowrap; }
.dsh-sc-scope-hint .dsh-sc-dot { width: 6px; height: 6px; }
.dsh-sc-scope-hint-count { font-weight: 500; }
.dsh-sc-scope-hint--running .dsh-sc-scope-hint-count { color: var(--dsw-alias-state-success-primary); }
.dsh-sc-scope-hint--pending .dsh-sc-scope-hint-count { color: var(--dsw-alias-state-error-primary); }
.dsh-sc-scope-hint--unread .dsh-sc-scope-hint-count { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-topbar-hover-action { opacity: 0; pointer-events: none; transition: opacity 120ms ease, background-color 120ms ease, color 120ms ease; }
.dsh-sc-topbar:hover .dsh-sc-topbar-hover-action, .dsh-sc-topbar:focus-within .dsh-sc-topbar-hover-action { opacity: 1; pointer-events: auto; }
.dsh-sc-search-toggle.is-active { color: var(--dsw-alias-state-business-primary); background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent); }
.dsh-sc-search-toggle.has-query:not(.is-active) { color: var(--dsw-alias-label-primary); }
.dsh-sc-search-glyph { display: block; flex: none; }
.dsh-sc-search-row {
  display: flex; align-items: center; gap: 5px; box-sizing: border-box; min-height: 30px;
  padding: 0 5px 0 7px; margin-bottom: 2px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 88%, transparent);
  border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 72%, transparent);
  color: var(--dsh-sc-secondary);
}
.dsh-sc-search-row:focus-within {
  color: var(--dsw-alias-label-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 55%, var(--dsw-alias-border-l1));
}
.dsh-sc-search-input {
  flex: 1 1 auto; min-width: 0; height: 26px; padding: 0; border: 0; outline: none;
  background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 19px;
}
.dsh-sc-search-input::placeholder { color: var(--dsh-sc-tertiary); opacity: 1; }
.dsh-sc-search-status { margin: -1px 4px 2px; color: var(--dsh-sc-secondary); font-size: 12px; line-height: 17px; }
.dsh-sc-search-status.is-error { color: var(--dsw-alias-state-error-primary); }
.dsh-sc-search-clear {
  display: inline-flex; flex: none; align-items: center; justify-content: center; width: 20px; height: 20px;
  padding: 0; border: 0; border-radius: 5px; background: transparent; color: var(--dsh-sc-secondary);
  font: inherit; font-size: 14px; line-height: 1; cursor: pointer;
}
.dsh-sc-search-clear:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-sc-search-clear:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 0; }
.dsh-sc-icon-btn {
  display: inline-flex; flex: none; align-items: center; justify-content: center;
  width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
}
.dsh-sc-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-sc-icon-btn.is-active { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-icon-btn:disabled { opacity: 0.36; color: var(--dsh-sc-secondary); cursor: default; }
.dsh-sc-icon-btn:disabled:hover { background: transparent; color: var(--dsh-sc-secondary); }
.dsh-sc-icon-btn:focus-visible, .dsh-sc-workspace-btn:focus-visible, .dsh-sc-row-open:focus-visible, .dsh-sc-group-toggle:focus-visible, .dsh-sc-time-head:focus-visible, .dsh-sc-section-head:focus-visible, .dsh-sc-link:focus-visible, .dsh-sc-dock-row:focus-visible, .dsh-sc-dock-toggle:focus-visible, .dsh-sc-native-region-toggle:focus-visible, .dsh-sc-empty-clear:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px;
}
.dsh-sc-tabs { display: flex; align-items: center; gap: 2px; min-width: 0; }
.dsh-sc-topbar-view-toggle {
  align-self: center; box-sizing: border-box; width: 28px; height: 28px; margin-right: 2px;
  background: transparent; color: var(--dsw-alias-state-business-primary);
}
.dsh-sc-topbar-view-toggle:hover {
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-state-business-primary);
}
.dsh-sc-topbar-view-toggle .dsh-sc-tab-icon { width: 16px; height: 16px; color: inherit; }
.dsh-sc-tab {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  min-width: 0; height: 24px; padding: 0 8px; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; line-height: 17px; font-weight: 400; white-space: nowrap; cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.dsh-sc-tab:hover { color: var(--dsw-alias-label-primary); }
.dsh-sc-tab:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-sc-tab-icon { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 14px; height: 14px; }
.dsh-sc-filter-icon { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 14px; height: 14px; }
.dsh-sc-tab-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sc-filter-tabs { display: flex; width: 100%; align-items: stretch; gap: 2px; padding: 0; }
.dsh-sc-filter-tabs .dsh-sc-tab {
  position: relative; flex: 1 1 0; min-width: 0; height: 32px; padding: 0 2px; gap: 4px; border-radius: 0;
  background: transparent; font-size: 13px; font-weight: 400;
}
.dsh-sc-filter-tabs .dsh-sc-tab:hover { background: transparent; color: var(--dsw-alias-label-primary); }
.dsh-sc-filter-tabs .dsh-sc-tab.is-active { background: transparent; color: var(--dsw-alias-label-primary); font-weight: 500; }
.dsh-sc-filter-tabs .dsh-sc-tab::after {
  content: ''; position: absolute; left: 50%; bottom: 0; width: 20px; height: 2px; border-radius: 999px;
  background: var(--dsw-alias-state-business-primary); transform: translateX(-50%); opacity: 0;
}
.dsh-sc-filter-tabs .dsh-sc-tab.is-active::after { opacity: 1; }
.dsh-sc-tab-count { flex: none; min-width: 16px; text-align: right; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--dsh-sc-secondary); font-weight: 400; }
.dsh-sc-filter-tabs .dsh-sc-tab.is-active .dsh-sc-tab-count { color: var(--dsw-alias-label-primary); }
.dsh-sc-filter-tabs .dsh-sc-tab.is-emphasized .dsh-sc-tab-label { font-weight: 500; }
.dsh-sc-tab-count.is-emphasized { font-weight: 500; }
.dsh-sc-filter-tab--running .dsh-sc-tab-count.is-emphasized { color: var(--dsw-alias-state-success-primary); }
.dsh-sc-filter-tab--pending .dsh-sc-tab-count.is-emphasized { color: var(--dsw-alias-state-error-primary); }
.dsh-sc-filter-tab--unread .dsh-sc-tab-count.is-emphasized { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-filter-tab--running.is-active .dsh-sc-tab-count.is-emphasized { color: var(--dsw-alias-state-success-primary); }
.dsh-sc-filter-tab--pending.is-active .dsh-sc-tab-count.is-emphasized { color: var(--dsw-alias-state-error-primary); }
.dsh-sc-filter-tab--unread.is-active .dsh-sc-tab-count.is-emphasized { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-tab-count.is-zero { color: var(--dsh-sc-secondary); opacity: 0.58; font-weight: 400; }
.dsh-sc-num { font-variant-numeric: tabular-nums; }
.dsh-sc-num-compact { display: none; }
.dsh-sc-tab-label-short { display: none; }
.dsh-sc-filters { padding: 0 0 2px; margin-bottom: 2px; border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 58%, transparent); }
@container (max-width: 300px) {
  .dsh-sc-topbar { gap: 2px; padding: 0; }
  .dsh-sc-topbar-actions { gap: 2px; }
  .dsh-sc-topbar-view-toggle { margin-right: 1px; }
  .dsh-sc-topbar-actions .dsh-sc-icon-btn { width: 26px; height: 26px; }
  .dsh-sc-workspace-btn { height: 28px; padding: 0 5px 0 30px; }
  .dsh-sc-workspace-menu > .dsh-sc-workspace-collapse-toggle,
  .dsh-sc-workspace-folder-static { width: 26px; height: 28px; left: 1px; }
  .dsh-sc-topbar-actions .dsh-sc-locate-btn,
  .dsh-sc-topbar-actions .dsh-sc-search-toggle { display: none; }
}
@container (max-width: 270px) {
  .dsh-sc-filter-tabs { gap: 0; }
  .dsh-sc-filter-tabs .dsh-sc-tab { gap: 2px; padding-inline: 1px; font-size: 11px; }
  .dsh-sc-filter-tabs .dsh-sc-tab::after { width: 12px; }
  .dsh-sc-filter-tabs .dsh-sc-tab-count { min-width: 10px; font-size: 11px; }
  .dsh-sc-filter-tabs .dsh-sc-tab-label-full { display: none; }
  .dsh-sc-filter-tabs .dsh-sc-tab-label-short { display: inline; }
}
@container (max-width: 235px) {
  .dsh-sc-num.has-compact > .dsh-sc-num-full { display: none; }
  .dsh-sc-num.has-compact > .dsh-sc-num-compact { display: inline; }
  .dsh-sc-row-state.has-short > .dsh-sc-row-state-full { display: none; }
  .dsh-sc-row-state.has-short > .dsh-sc-row-state-short { display: inline; }
  .dsh-sc-filter-tabs { gap: 0; }
  .dsh-sc-filter-tabs .dsh-sc-tab { gap: 2px; padding-inline: 1px; font-size: 11px; }
  .dsh-sc-filter-tabs .dsh-sc-tab::after { width: 12px; }
  .dsh-sc-filter-tabs .dsh-sc-tab-count { min-width: 10px; font-size: 11px; }
  .dsh-sc-filter-tabs .dsh-sc-tab-label-full { display: none; }
  .dsh-sc-filter-tabs .dsh-sc-tab-label-short { display: inline; }
  .dsh-sc-row-open { gap: 6px; }
  .dsh-sc-row-meta { max-width: 52%; gap: 5px; }
  .dsh-sc-row-ws, .dsh-sc-row-folder { display: none; }
  .dsh-sc-row-branch-name { max-width: 52px; }
}
@container (max-width: 190px) {
  .dsh-sc-row-branch-name { display: none; }
}
.dsh-sc-section { display: flex; flex-direction: column; gap: 0; min-width: 0; }
.dsh-sc-group-section + .dsh-sc-group-section { margin-top: 4px; }
.dsh-sc-section-head, .dsh-sc-group-head {
  display: flex; align-items: center; gap: 5px; min-height: 32px; padding: 0;
  color: var(--dsh-sc-secondary); font-size: 14px; font-weight: 500;
}
.dsh-sc-section-head, .dsh-sc-group-toggle {
  border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer;
}
.dsh-sc-section-head.is-static, .dsh-sc-group-toggle.is-static { cursor: default; }
.dsh-sc-section-head { flex: 1 1 auto; text-align: left; padding: 0 12px; }
.dsh-sc-group-toggle { display: flex; flex: 1 1 auto; align-items: center; gap: 2px; min-width: 0; height: 32px; padding: 0 8px 0 9px; text-align: left; border-radius: 6px; }
.dsh-sc-section-title, .dsh-sc-group-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sc-group-toggle .dsh-sc-group-title { margin-right: 4px; }
.dsh-sc-group-head { min-height: 32px; color: var(--dsw-alias-label-primary); font-size: 15px; font-weight: 500; gap: 0; }
.dsh-sc-group-head .dsh-sc-group-title { color: var(--dsw-alias-label-primary); }
.dsh-sc-group-leading { display: inline-flex; flex: none; align-items: center; justify-content: flex-start; gap: 3px; width: 31px; height: 20px; color: var(--dsh-sc-secondary); }
.dsh-sc-group-leading .dsh-sc-chevron { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 12px; height: 12px; opacity: .72; color: var(--dsh-sc-secondary); }
.dsh-sc-group-arrow-placeholder { display: inline-block; flex: none; width: 12px; height: 12px; }
.dsh-sc-group-folder { display: inline-flex; align-items: center; justify-content: center; }
.dsh-sc-group-folder > svg { display: block; flex: none; }
.dsh-sc-group-toggle.is-collapsed .dsh-sc-group-title { font-weight: 400; }
.dsh-sc-group-toggle.is-collapsed .dsh-sc-group-folder { color: var(--dsh-sc-secondary); }
.dsh-sc-group-toggle.is-expanded .dsh-sc-group-title { font-weight: 500; }
.dsh-sc-group-toggle.is-expanded .dsh-sc-group-folder { color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 62%, var(--dsh-sc-secondary)); }
.dsh-sc-count { flex: none; margin-left: 4px; text-align: right; white-space: nowrap; color: var(--dsh-sc-secondary); font-size: 13px; font-weight: 400; font-variant-numeric: tabular-nums; }
.dsh-sc-status-hints { display: inline-flex; flex: none; align-items: center; gap: 5px; color: var(--dsh-sc-secondary); font-size: 12px; font-variant-numeric: tabular-nums; overflow: hidden; }
.dsh-sc-status-hint { display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; }
.dsh-sc-status-name { color: var(--dsh-sc-secondary); }
.dsh-sc-status-count { color: var(--dsw-alias-label-primary); font-weight: 500; }
.dsh-sc-status-count--pending { color: var(--dsw-alias-state-error-primary); }
.dsh-sc-status-count--unread { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-status-count--running { color: var(--dsw-alias-state-success-primary); }
.dsh-sc-status-hint .dsh-sc-dot { width: 6px; height: 6px; }
.dsh-sc-group-actions { display: flex; flex: none; align-items: center; justify-content: flex-end; gap: 2px; width: 46px; height: 32px; }
.dsh-sc-group-action { width: 22px; height: 22px; border-radius: 6px; opacity: 0; pointer-events: none; transition: opacity 120ms ease, background-color 120ms ease, color 120ms ease; }
.dsh-sc-group-head:hover .dsh-sc-group-action, .dsh-sc-group-head:focus-within .dsh-sc-group-action { opacity: 1; pointer-events: auto; }
.dsh-sc-group-pin.is-pinned { opacity: 1; pointer-events: auto; width: 18px; color: var(--dsw-alias-state-business-primary); }
.dsh-sc-plus { display: inline-flex; align-items: center; justify-content: center; font-size: 13px; line-height: 1; font-weight: 500; }
.dsh-sc-rows { display: flex; flex-direction: column; gap: 2px; }
.dsh-sc-show-more {
  display: inline-flex; align-self: flex-start; align-items: center; gap: 5px; min-height: 32px;
  margin: 2px 0 2px 34px; padding: 4px 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsh-sc-secondary);
  font: inherit; font-size: 13px; line-height: 19px; font-weight: 400; text-align: left; cursor: pointer;
}
.dsh-sc-show-more .dsh-sc-chevron { flex: none; width: 13px; height: 13px; opacity: .68; }
.dsh-sc-show-more-label { flex: none; }
.dsh-sc-show-more-count { flex: none; margin-left: -2px; color: var(--dsh-sc-secondary); font-size: 12px; line-height: 18px; font-weight: 400; font-variant-numeric: tabular-nums; opacity: .86; }
.dsh-sc-show-more:hover { background: transparent; color: var(--dsw-alias-label-primary); }
.dsh-sc-show-more:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-sc-single-workspace-list, .dsh-sc-recent-time-list { display: flex; flex-direction: column; gap: 0; min-width: 0; }
.dsh-sc-time-groups { display: flex; flex-direction: column; gap: 0; min-width: 0; }
.dsh-sc-time-group { display: flex; flex-direction: column; gap: 0; min-width: 0; margin-top: 12px; }
.dsh-sc-workspace-group-body { position: relative; display: flex; flex-direction: column; gap: 0; min-width: 0; padding-left: 0; }
.dsh-sc-workspace-group-body::before {
  content: ''; position: absolute; left: 30px; top: 2px; bottom: 4px; width: 1px; z-index: 0; pointer-events: none;
  background: color-mix(in srgb, var(--dsw-alias-border-l1) 72%, transparent);
}
.dsh-sc-workspace-group-body:empty::before { display: none; }
.dsh-sc-collapse.is-collapsed .dsh-sc-workspace-group-body::before { display: none; }
.dsh-sc-workspace-group-body > * { position: relative; z-index: 1; }
.dsh-sc-workspace-group-body .dsh-sc-rows .dsh-sc-row { padding-left: 44px; }
.dsh-sc-workspace-group-body .dsh-sc-show-more { margin-left: 44px; }
.dsh-sc-workspace-children { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding-left: 7px; }
.dsh-sc-workspace-children > .dsh-sc-group-section + .dsh-sc-group-section { margin-top: 0; }
.dsh-sc-workspace-group-body > .dsh-sc-rows + .dsh-sc-workspace-children { margin-top: 2px; }
.dsh-sc-workspace-children + .dsh-sc-rows { margin-top: 2px; }
.dsh-sc-folder-time-list { display: flex; flex-direction: column; gap: 0; min-width: 0; }
.dsh-sc-time-groups.is-nested { gap: 0; margin-top: 0; }
.dsh-sc-time-groups.is-nested .dsh-sc-time-group { margin-top: 12px; }
.dsh-sc-time-head {
  display: flex; align-items: center; gap: 6px; width: 100%; min-height: 20px; margin: 0 0 4px; padding: 0 6px 0 2px;
  border: 0; border-radius: 0; background: transparent;
  color: var(--dsh-sc-time-heading); font: inherit; font-size: 14px; font-weight: 500; line-height: 20px; letter-spacing: 0;
  text-align: left; cursor: default;
}
.dsh-sc-time-head.has-toggle { padding-left: 2px; cursor: pointer; }
.dsh-sc-time-head.is-static { cursor: default; }
.dsh-sc-time-calendar { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 16px; color: var(--dsh-sc-secondary); }
.dsh-sc-calendar-icon { display: block; flex: none; }
.dsh-sc-time-head.has-toggle .dsh-sc-chevron { flex: none; width: 12px; height: 12px; opacity: .68; }
.dsh-sc-time-title { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sc-time-rule { flex: 1 1 auto; height: 1px; min-width: 16px; margin: 0 2px; background: color-mix(in srgb, var(--dsw-alias-border-l1) 58%, transparent); }
.dsh-sc-time-count { flex: none; color: var(--dsh-sc-secondary); font-size: 12px; line-height: 17px; font-weight: 400; font-variant-numeric: tabular-nums; }
button.dsh-sc-time-head.has-toggle:hover { color: var(--dsw-alias-label-primary); }
.dsh-sc-pinned-section { min-width: 0; padding-bottom: 6px; margin-bottom: 2px; border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 56%, transparent); }
.dsh-sc-pinned-scroll { overflow-y: auto; overflow-x: hidden; scrollbar-width: thin; min-height: 0; }
.dsh-sc-pinned-item { display: flex; flex-direction: column; min-width: 0; border-radius: 8px; }
.dsh-sc-pinned-item[draggable="true"] { cursor: grab; }
.dsh-sc-pinned-item[draggable="true"] .dsh-sc-row { cursor: grab; }
.dsh-sc-pinned-item.is-dragging { opacity: 0.5; }
.dsh-sc-pinned-item.is-drop-target .dsh-sc-row { background: var(--dsw-alias-interactive-bg-active); }
.dsh-sc-pin-menu-row {
  order: -1; display: flex; align-items: center; gap: 6px;
  min-height: var(--dsh-menu-row-height, 32px); padding: 4px 6px 4px 4px; box-sizing: border-box;
}
.dsh-sc-pin-menu-action {
  display: flex; flex: 1 1 auto; align-items: center; gap: 6px; min-width: 0; min-height: 24px;
  padding: 4px 4px; border: 0; border-radius: var(--dsw-radius-md, 6px);
  background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px;
  text-align: left; cursor: pointer;
}
.dsh-sc-pin-menu-action:hover, .dsh-sc-pin-menu-action:focus-visible { background: var(--dsw-alias-interactive-bg-hover); outline: none; }
.dsh-sc-pin-menu-icon {
  display: inline-flex; flex: none; align-items: center; justify-content: center; width: 14px; height: 14px;
  color: var(--dsw-alias-menu-icon, var(--dsw-alias-label-secondary));
}
.dsh-sc-pin-menu-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sc-pin-scope {
  display: inline-flex; flex: none; align-items: center; gap: 2px; padding: 2px;
  border-radius: 7px; background: var(--dsw-alias-interactive-bg-hover);
}
.dsh-sc-pin-scope-option {
  height: 20px; padding: 0 6px; border: 0; border-radius: 5px;
  background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 10px; line-height: 20px;
  white-space: nowrap; cursor: pointer;
}
.dsh-sc-pin-scope-option:hover { color: var(--dsw-alias-label-primary); }
.dsh-sc-pin-scope-option.is-active {
  background: var(--dsw-alias-interactive-bg-active); color: var(--dsw-alias-label-primary); font-weight: 600;
}
.dsh-sc-pin-scope-option:focus-visible { outline: 1px solid var(--dsw-alias-state-business-primary); outline-offset: 0; }
.dsh-sc-pin-dropzone {
  display: flex; align-items: center; gap: 6px; min-height: 28px; padding: 0 6px;
  box-sizing: border-box; border-radius: 8px;
  color: var(--dsw-alias-label-secondary); font-size: 11px;
}
.dsh-sc-pin-dropzone.is-drop-target,
.dsh-sc-section-head.is-drop-target,
.dsh-sc-group-head.is-drop-target {
  background: var(--dsw-alias-interactive-bg-active);
  color: var(--dsw-alias-label-primary);
}
.dsh-sc-group-head.is-drop-target { border-radius: 8px; }
.dsh-sc-row {
  position: relative; display: flex; align-items: center; gap: 0; min-height: 32px; padding: 0 8px 0 34px; box-sizing: border-box;
  border-radius: 7px; background: transparent; box-shadow: none;
  cursor: pointer; user-select: none; color: var(--dsw-alias-label-primary);
}
.dsh-sc-pinned-section .dsh-sc-row, .dsh-sc-pinned-item .dsh-sc-row {
  min-height: 32px; padding: 0 8px 0 34px; background: transparent;
}
.dsh-sc-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-sc-row.is-current, .dsh-sc-row.is-selected { background: var(--dsw-alias-interactive-bg-active); box-shadow: none; }
.dsh-sc-row.is-located {
  background: var(--dsw-alias-interactive-bg-active);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-state-business-primary);
  transition: background-color 180ms ease, box-shadow 180ms ease;
}
.dsh-sc-row-open {
  display: flex; flex: 1 1 auto; align-items: center; gap: 8px; min-width: 0; width: 100%;
  padding: 0; border: 0; border-radius: 5px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.dsh-sc-row-main { display: flex; flex: 1 1 auto; flex-direction: row; align-items: center; gap: 0; min-width: 0; }
.dsh-sc-row-title {
  display: block; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--dsw-alias-label-primary); font-size: 15px; line-height: 21px; font-weight: 400;
}
.dsh-sc-rename-input {
  flex: 1 1 auto; min-width: 0; width: 100%; height: 26px; padding: 0 5px; border-radius: 5px; outline: none;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 58%, var(--dsw-alias-border-l1));
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit;
  font-size: 15px; line-height: 21px;
}
.dsh-sc-row:has(.dsh-sc-rename-input) .dsh-sc-row-aux { opacity: 0; }
.dsh-sc-row-meta {
  display: flex; flex: 0 1 auto; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; max-width: 60%; overflow: hidden;
  color: var(--dsh-sc-secondary); font-size: 12px; line-height: 18px; white-space: nowrap; transition: opacity 120ms ease;
}
.dsh-sc-row-meta > span { flex: none; }
.dsh-sc-row-meta > .dsh-sc-row-ws, .dsh-sc-row-meta > .dsh-sc-row-folder { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.dsh-sc-row.is-archived .dsh-sc-row-title { color: var(--dsh-sc-tertiary); }
.dsh-sc-row.is-archived .dsh-sc-row-aux { opacity: .72; }
.dsh-sc-row.is-archived .dsh-sc-row-open { cursor: default; }
.dsh-sc-row.is-archived .dsh-sc-row-unarchive { color: var(--dsh-sc-secondary); }
.dsh-sc-row.is-manual-dragging, .dsh-sc-group-head.is-manual-dragging { opacity: .45; }
.dsh-sc-row.is-drop-before::before, .dsh-sc-row.is-drop-after::after,
.dsh-sc-group-head.is-drop-before::before, .dsh-sc-group-head.is-drop-after::after {
  content: ''; position: absolute; left: 34px; right: 8px; height: 2px; z-index: 3; border-radius: 2px;
  background: var(--dsw-alias-state-business-primary); pointer-events: none;
}
.dsh-sc-row.is-drop-before::before, .dsh-sc-group-head.is-drop-before::before { top: -2px; }
.dsh-sc-row.is-drop-after::after, .dsh-sc-group-head.is-drop-after::after { bottom: -2px; }
.dsh-sc-group-head { position: relative; }
.dsh-sc-group-head.is-drop-before::before, .dsh-sc-group-head.is-drop-after::after { left: 12px; }
.dsh-sc-row-ws { max-width: 76px; }
.dsh-sc-row-folder { max-width: 72px; }
.dsh-sc-row-snippet { flex: 0 1 auto; min-width: 0; max-width: 132px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sc-row-branch { display: inline-flex; flex: 0 1 auto; align-items: center; gap: 3px; min-width: 0; color: var(--dsh-sc-secondary); }
.dsh-sc-row-flag { display: inline-flex; flex: none; align-items: center; font-size: 12px; line-height: 1; color: var(--dsh-sc-secondary); }
.dsh-sc-row-flag--favorite { color: var(--dsw-alias-state-warning-primary, #d9a013); }
.dsh-sc-row-flag--todo { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-row-tags { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 140px; color: var(--dsh-sc-secondary); }
.dsh-sc-ann-switches { display: flex; gap: 16px; margin-bottom: 4px; }
.dsh-sc-field-label { display: block; margin: 8px 0 4px; font-size: 12px; color: var(--dsh-sc-secondary); }
.dsh-sc-ann-note { resize: vertical; min-height: 64px; font-family: inherit; }
.dsh-sc-ann-hint { margin-top: 6px; font-size: 12px; color: var(--dsh-sc-secondary); }
.dsh-sc-ann-hint.is-over { color: var(--dsw-alias-state-error-primary); }
.dsh-sc-row-branch-name { flex: 0 1 auto; min-width: 0; max-width: 64px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sc-branch-icon { flex: none; opacity: .72; }
.dsh-sc-row-time { flex: none; color: var(--dsh-sc-secondary); font-variant-numeric: tabular-nums; }
.dsh-sc-row-status { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 14px; height: 20px; }
.dsh-sc-meta-sep { flex: none; margin: 0 3px; color: var(--dsh-sc-tertiary); }
.dsh-sc-row-state {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
  clip: rect(0 0 0 0); clip-path: inset(50%); border: 0; white-space: nowrap;
  font-size: 12px; line-height: 17px; font-weight: 500;
}
.dsh-sc-row-state-short { display: none; }
.dsh-sc-row-state--running { color: var(--dsw-alias-state-success-primary); }
.dsh-sc-row-state--pending { color: var(--dsw-alias-state-error-primary); }
.dsh-sc-row-state--unread { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-row-actions {
  position: absolute; right: 4px; top: 50%; transform: translateY(-50%);
  display: inline-flex; align-items: center; gap: 0; padding: 0; border-radius: 6px;
  background: transparent; box-shadow: none;
  opacity: 0; pointer-events: none; transition: opacity 120ms ease;
}
.dsh-sc-row:hover .dsh-sc-row-actions, .dsh-sc-row:focus-within .dsh-sc-row-actions { opacity: 1; pointer-events: auto; }
@media (hover: hover) and (pointer: fine) {
  .dsh-sc-row:hover .dsh-sc-row-aux, .dsh-sc-row:focus-within .dsh-sc-row-aux { opacity: 0; }
}
.dsh-sc-row-action { opacity: 0; pointer-events: none; width: 24px; height: 24px; border-radius: 6px; transition: opacity 120ms ease, background-color 120ms ease, color 120ms ease; }
.dsh-sc-row-action:hover { background: color-mix(in srgb, var(--dsw-alias-interactive-bg-hover) 86%, transparent); color: var(--dsw-alias-label-primary); }
.dsh-sc-row:hover .dsh-sc-row-action, .dsh-sc-row:focus-within .dsh-sc-row-action { opacity: 1; pointer-events: auto; }
.dsh-sc-row-pin.is-active { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-row-more[aria-expanded="true"] { opacity: 1; pointer-events: auto; color: var(--dsw-alias-label-primary); }
@media (hover: none) and (pointer: coarse) {
  .dsh-sc-row-actions {
    position: static; flex: none; align-self: center; margin-left: 2px;
    padding: 0; gap: 2px; border-radius: 0; background: transparent; box-shadow: none;
    opacity: 1; pointer-events: auto;
  }
  .dsh-sc-row-action { opacity: 1; pointer-events: auto; }
  .dsh-sc-group-action { opacity: 1; pointer-events: auto; }
  .dsh-sc-topbar-hover-action { opacity: 1; pointer-events: auto; }
}
.dsh-sc-dot { display: inline-block; flex: none; box-sizing: border-box; width: 7px; height: 7px; border-radius: 50%; background: transparent; }
.dsh-sc-dot--running { background: var(--dsw-alias-state-success-primary); }
.dsh-sc-dot--pending { border: 1.5px solid var(--dsw-alias-state-error-primary); background: transparent; }
.dsh-sc-dot--unread { border-radius: 2px; background: var(--dsw-alias-state-business-primary); }
.dsh-sc-dot--idle { background: transparent; }
.dsh-sc-check { flex: none; align-self: center; width: 13px; height: 13px; margin: 0 4px 0 0; accent-color: var(--dsw-alias-state-business-primary); }
.dsh-sc-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 18px 8px; color: var(--dsh-sc-secondary); font-size: 12px; text-align: center; }
.dsh-sc-empty-clear {
  display: inline-flex; align-items: center; justify-content: center; height: 26px; padding: 0 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 86%, transparent); border-radius: 7px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 72%, transparent); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px; font-weight: 500; cursor: pointer;
}
.dsh-sc-empty-clear:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-sc-selection-banner {
  position: sticky; top: 0; z-index: 3;
  display: flex; align-items: center; gap: 8px; padding: 6px 8px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 35%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 8%, transparent);
  font-size: 12px;
}
.dsh-sc-selection-banner-title { flex: none; color: var(--dsw-alias-state-business-primary); font-weight: 600; }
.dsh-sc-selection-banner-count { flex: 1 1 auto; min-width: 0; color: var(--dsw-alias-label-secondary); }
.dsh-sc-sidebar.is-selecting .dsh-sc-row { cursor: pointer; }
.dsh-sc-selection-bar {
  position: sticky; bottom: 0; z-index: 2;
  display: flex; flex-direction: column; gap: 6px; margin-top: auto; padding: 8px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-sc-menu-option { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; }
.dsh-sc-workspace-menu-label { display: inline-flex; align-items: baseline; min-width: 0; max-width: 240px; overflow: hidden; }
.dsh-sc-workspace-menu-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-sc-workspace-menu-suffix { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsh-sc-secondary); font-size: 11px; opacity: .8; }
.dsh-sc-menu-option svg { flex: none; color: var(--dsw-alias-state-business-primary); }
.dsh-sc-selection-info { display: flex; align-items: center; gap: 8px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-sc-selection-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.dsh-sc-link { padding: 0; border: 0; background: transparent; color: var(--dsw-alias-state-business-primary); font: inherit; font-size: 12px; cursor: pointer; }
.dsh-sc-dock {
  display: flex; flex: 0 0 100%; flex-direction: column; gap: 4px; box-sizing: border-box; container-type: inline-size;
  width: 100%; max-height: min(28vh, 200px); padding: 8px 0 0;
  border: 0; border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 58%, transparent); border-radius: 0;
  background: transparent; box-shadow: none;
  color: var(--dsw-alias-label-primary);
  font-size: 13px; line-height: 1.4;
  --dsh-sc-secondary: color-mix(in srgb, var(--dsw-alias-label-secondary) 90%, var(--dsw-alias-label-primary));
}
.dsh-sc-dock-head { display: flex; align-items: center; gap: 5px; min-height: 32px; }
.dsh-sc-dock-toggle { flex: 1 1 auto; width: 100%; min-width: 0; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.dsh-sc-dock-toggle:hover .dsh-sc-dock-title { color: var(--dsw-alias-label-primary); }
.dsh-sc-dock-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); }
.dsh-sc-dock-dot.is-idle { background: var(--dsw-alias-state-idle-primary); }
.dsh-sc-dock-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 500; }
.dsh-sc-dock-counts { display: flex; flex: none; align-items: center; gap: 7px; }
.dsh-sc-dock-count { display: inline-flex; align-items: center; justify-content: center; gap: 2px; min-width: 0; height: 21px; padding: 0; border-radius: 0; font-size: 12px; line-height: 19px; font-variant-numeric: tabular-nums; white-space: nowrap; background: transparent; }
.dsh-sc-dock-count-name { font-weight: 500; }
.dsh-sc-dock-count-num { font-weight: 600; }
.dsh-sc-dock-count--running { color: var(--dsw-alias-state-success-primary); }
.dsh-sc-dock-count--pending { color: var(--dsw-alias-state-error-primary); }
.dsh-sc-dock-count--unread { color: var(--dsw-alias-state-business-primary); }
.dsh-sc-dock-list { display: flex; flex-direction: column; gap: 2px; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
.dsh-sc-dock-row { display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 5px 2px; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.dsh-sc-dock-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-sc-dock-row .dsh-sc-dot { margin-top: 5px; }
.dsh-sc-dock-row-main { display: flex; flex: 1 1 auto; flex-direction: column; gap: 1px; min-width: 0; }
.dsh-sc-dock-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 19px; }
.dsh-sc-dock-row-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsh-sc-secondary); font-size: 12px; line-height: 16px; }
.dsh-sc-settings { display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; width: 100%; max-width: 720px; padding: 20px 24px; color: var(--dsw-alias-label-primary); }
.dsh-sc-settings-head h1 { margin: 0 0 6px; font-size: 20px; font-weight: 600; }
.dsh-sc-settings-head p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.dsh-sc-settings-group { display: flex; flex-direction: column; gap: 8px; }
.dsh-sc-settings-group h2 { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; }
.dsh-sc-settings-card { overflow: hidden; border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 82%, transparent); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.dsh-sc-settings-master { padding-bottom: 8px; border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 72%, transparent); }
.dsh-sc-settings-master .dsh-sc-setting-row { min-height: 36px; padding: 2px 2px; }
.dsh-sc-settings-master .dsh-sc-setting-label { font-size: 13px; font-weight: 600; }
.dsh-sc-settings-nav { display: flex; min-width: 0; }
.dsh-sc-settings-nav .dsh-sc-settings-tabs { flex: 1 1 auto; width: 100%; }
.dsh-sc-setting-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; padding: 6px 12px; box-sizing: border-box; }
.dsh-sc-setting-row + .dsh-sc-setting-row { border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 58%, transparent); }
.dsh-sc-setting-row.is-child .dsh-sc-setting-copy { padding-left: 14px; }
.dsh-sc-setting-row .dsh-sc-setting-segmented { flex: 0 0 auto; max-width: min(360px, 52%); }
.dsh-sc-setting-action { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: flex-end; }
.dsh-sc-setting-copy { display: flex; flex: 1 1 auto; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-sc-setting-label { font-size: 12.5px; font-weight: 500; line-height: 18px; }
.dsh-sc-setting-desc { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.45; }
.dsh-sc-settings-select-wrap { position: relative; display: inline-flex; align-items: center; min-width: 0; }
.dsh-sc-settings-select {
  appearance: none; -webkit-appearance: none; box-sizing: border-box; height: 28px; min-width: 132px; max-width: min(260px, 52vw);
  padding: 0 26px 0 9px; border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 88%, transparent); border-radius: 7px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 26px; cursor: pointer;
}
.dsh-sc-settings-select:hover { border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 38%, var(--dsw-alias-border-l1)); }
.dsh-sc-settings-select:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-sc-settings-select:disabled { opacity: .5; cursor: default; }
.dsh-sc-settings-select-chevron { position: absolute; right: 8px; display: inline-flex; pointer-events: none; color: var(--dsw-alias-label-secondary); }
.dsh-sc-settings-select option { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.dsh-sc-setting-dimensions { align-items: center; gap: 10px; }
.dsh-sc-dimension-toggles { flex-wrap: wrap; justify-content: flex-end; gap: 4px; max-width: 72%; }
.dsh-sc-dimension-chip {
  display: inline-flex; align-items: center; justify-content: center; height: 26px; padding: 0 9px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 86%, transparent); border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 40%, transparent);
  color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; line-height: 1; font-weight: 500;
  white-space: nowrap; cursor: pointer; transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}
.dsh-sc-dimension-chip:hover {
  color: var(--dsw-alias-label-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 34%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 56%, transparent);
}
.dsh-sc-dimension-chip.is-active {
  color: var(--dsw-alias-label-primary); font-weight: 600;
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 48%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 16%, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 54%, transparent));
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent);
}
.dsh-sc-dimension-chip.is-active::before {
  content: '✓'; margin-right: 3px; color: var(--dsw-alias-state-business-primary); font-size: 9px; line-height: 1; font-weight: 700;
}
.dsh-sc-dimension-chip:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-sc-dimension-chip:disabled { opacity: .45; cursor: default; }
.dsh-sc-dimension-chip[aria-disabled="true"] { cursor: default; }
.dsh-sc-setting-reset { min-height: 42px; }
.dsh-sc-note { padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-sc-error { padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); color: var(--dsw-alias-state-error-primary); font-size: 12px; }
.dsh-sc-input { box-sizing: border-box; width: 100%; height: 34px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }
.dsh-sc-input:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-sc-archive-list { display: flex; flex-direction: column; gap: 2px; max-height: 50vh; overflow-y: auto; }
.dsh-sc-archive-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 2px; }
.dsh-sc-archive-row + .dsh-sc-archive-row { border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-sc-archive-main { display: flex; flex: 1 1 auto; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-sc-archive-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.dsh-sc-archive-meta { color: var(--dsw-alias-label-tertiary); font-size: 10px; }
.dsh-sc-native-entry {
  display: flex; flex-direction: column; gap: 6px; box-sizing: border-box; width: 100%; padding: 7px 8px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 78%, transparent); border-radius: 9px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 72%, transparent);
  color: var(--dsw-alias-label-primary); font-size: 11px; line-height: 1.4;
}
.dsh-sc-native-entry.is-fallback { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l1)); }
.dsh-sc-native-entry-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.dsh-sc-native-entry-title { color: var(--dsw-alias-label-primary); font-size: 11px; font-weight: 600; }
.dsh-sc-native-entry-desc { color: color-mix(in srgb, var(--dsw-alias-label-secondary) 88%, var(--dsw-alias-label-primary)); font-size: 10px; line-height: 1.45; }
.dsh-sc-native-entry-action {
  display: inline-flex; align-self: flex-start; align-items: center; justify-content: center; height: 24px; padding: 0 9px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 42%, var(--dsw-alias-border-l1));
  border-radius: 7px; background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; font-weight: 600; white-space: nowrap; cursor: pointer;
}
.dsh-sc-native-entry-action:hover { background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 20%, transparent); }
.dsh-sc-native-entry-action:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-sc-undo-toast {
  position: fixed; left: 50%; bottom: 22px; z-index: 80; transform: translateX(-50%);
  display: flex; align-items: center; gap: 8px; box-sizing: border-box;
  max-width: min(420px, calc(100vw - 32px)); padding: 8px 9px 8px 11px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 82%, transparent); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font-size: 12px; line-height: 18px; box-shadow: 0 8px 26px rgba(0, 0, 0, 0.22);
}
.dsh-sc-undo-icon { display: inline-flex; flex: none; color: var(--dsw-alias-state-success-primary); }
.dsh-sc-undo-message { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.dsh-sc-undo-action {
  flex: none; height: 24px; padding: 0 9px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 42%, var(--dsw-alias-border-l1));
  border-radius: 6px; background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 13%, transparent);
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; font-weight: 700; cursor: pointer;
}
.dsh-sc-undo-action:hover { background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 22%, transparent); }
.dsh-sc-undo-close {
  display: inline-flex; flex: none; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0;
  border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 14px; line-height: 1; cursor: pointer;
}
.dsh-sc-undo-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-sc-undo-action:focus-visible, .dsh-sc-undo-close:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dsh-sc-settings-modal { max-height: min(70vh, 640px); overflow-y: auto; margin: -8px -4px; padding: 0 4px; }
.dsh-sc-settings-modal .dsh-sc-settings { max-width: none; gap: 10px; padding: 2px 2px 10px; }
.dsh-sc-settings-modal .dsh-sc-settings-head { display: none; }
.dsh-sc-row.is-recent-row { min-height: 32px; }
.dsh-sc-sidebar .dsh-sc-row.is-compact-row { min-height: 32px; padding: 0 8px 0 34px; }
.dsh-sc-row.is-compact-row .dsh-sc-row-open { align-items: center; }
.dsh-sc-row.is-compact-row .dsh-sc-row-open .dsh-sc-dot { margin-top: 0; }
.dsh-sc-row.is-compact-row .dsh-sc-row-main.is-compact { flex: 1 1 auto; flex-direction: row; align-items: center; gap: 0; }
.dsh-sc-row.is-compact-row .dsh-sc-row-title { flex: 1 1 auto; min-width: 0; line-height: 21px; }
.dsh-sc-sidebar.dsh-sc-compact { gap: 2px; padding: 4px 8px 8px; }
.dsh-sc-compact .dsh-sc-topbar { gap: 2px; min-height: 32px; }
.dsh-sc-compact .dsh-sc-native-region-head { font-size: 13px; }
.dsh-sc-compact .dsh-sc-native-region-toggle { min-height: 24px; }
.dsh-sc-compact .dsh-sc-workspace-btn { height: 26px; padding: 0 5px 0 29px; }
.dsh-sc-compact .dsh-sc-workspace-menu > .dsh-sc-workspace-collapse-toggle,
.dsh-sc-compact .dsh-sc-workspace-folder-static { width: 26px; height: 26px; }
.dsh-sc-compact .dsh-sc-workspace-name { font-size: 14px; }
.dsh-sc-compact .dsh-sc-scope-hints { gap: 6px; font-size: 11px; }
.dsh-sc-compact .dsh-sc-topbar-actions { gap: 2px; }
.dsh-sc-compact .dsh-sc-topbar-actions .dsh-sc-icon-btn { width: 26px; height: 26px; }
.dsh-sc-compact .dsh-sc-filter-tabs .dsh-sc-tab { height: 28px; }
.dsh-sc-compact .dsh-sc-filters { padding-bottom: 2px; margin-bottom: 1px; }
.dsh-sc-compact .dsh-sc-group-section + .dsh-sc-group-section { margin-top: 4px; }
.dsh-sc-compact .dsh-sc-section-head { min-height: 30px; }
.dsh-sc-compact .dsh-sc-group-head { min-height: 30px; font-size: 14px; }
.dsh-sc-compact .dsh-sc-time-head { font-size: 13px; line-height: 19px; }
.dsh-sc-compact .dsh-sc-group-toggle { height: 30px; }
.dsh-sc-compact .dsh-sc-group-actions { height: 30px; }
.dsh-sc-compact .dsh-sc-time-group, .dsh-sc-compact .dsh-sc-time-groups.is-nested .dsh-sc-time-group { margin-top: 10px; }
.dsh-sc-compact .dsh-sc-show-more { min-height: 26px; margin: 2px 0 2px 32px; }
.dsh-sc-compact .dsh-sc-workspace-group-body .dsh-sc-show-more { margin-left: 44px; }
.dsh-sc-compact .dsh-sc-row { min-height: 30px; padding: 0 8px 0 32px; }
.dsh-sc-compact .dsh-sc-workspace-group-body .dsh-sc-rows .dsh-sc-row { padding-left: 44px; }
.dsh-sc-compact .dsh-sc-row-main { gap: 1px; }
.dsh-sc-compact .dsh-sc-row-title { font-size: 14px; line-height: 19px; }
.dsh-sc-compact .dsh-sc-rename-input { height: 24px; font-size: 14px; line-height: 19px; }
.dsh-sc-compact .dsh-sc-row-meta { font-size: 12px; line-height: 16px; }
.dsh-sc-compact .dsh-sc-row.is-recent-row { min-height: 30px; }
.dsh-sc-compact .dsh-sc-pinned-section .dsh-sc-row, .dsh-sc-compact .dsh-sc-pinned-item .dsh-sc-row { min-height: 30px; padding: 0 8px 0 32px; }
.dsh-sc-compact .dsh-sc-row.is-compact-row { min-height: 30px; padding: 0 8px 0 32px; }
.dsh-sc-compact .dsh-sc-row.is-compact-row .dsh-sc-row-title { font-size: 14px; line-height: 19px; }
.dsh-sc-compact .dsh-sc-dock { gap: 2px; padding-top: 6px; }
.dsh-sc-compact .dsh-sc-dock-head { min-height: 24px; }
.dsh-sc-compact .dsh-sc-dock-title { font-size: 12px; }
.dsh-sc-compact .dsh-sc-dock-row { padding-block: 3px; }
.dsh-sc-compact .dsh-sc-dock-row-title { font-size: 12px; }
@media (hover: hover) and (pointer: fine) {
  .dsh-sc-row.is-compact-row .dsh-sc-row-actions { top: 50%; bottom: auto; transform: translateY(-50%); }
}
.dsh-sc-no-anim *, .dsh-sc-no-anim *::before, .dsh-sc-no-anim *::after { animation: none !important; transition: none !important; }
html[data-dsh-sc-animations="off"] .dsh-sc-collapse,
html[data-dsh-sc-animations="off"] .dsh-sc-chevron,
html[data-dsh-sc-animations="off"] [data-dsh-sc-native-region],
html[data-dsh-sc-animations="off"] .dsh-sc-native-region-toggle { transition: none !important; }
@media (prefers-reduced-motion: reduce) {
  .dsh-sc-sidebar *, .dsh-sc-dock *, [data-dsh-sc-native-region], .dsh-sc-native-region-toggle, .dsh-sc-chevron, .dsh-sc-collapse, .dsh-sc-undo-toast * { animation: none !important; transition: none !important; }
}
`

    function safeGet(ctx, name) {
      try { return ctx.get(name) } catch { return undefined }
    }

    function apply(ctx) {
      const locale = safeGet(ctx, 'locale')
      const form = ctx.configForms.get(CONFIG_ID)
      const initialConfig = normalizeConfig(form.getSnapshot().value, form.getSnapshot().user)
      const collapsePrefs = {
        remember: initialConfig.rememberCollapsed !== false,
        dockPersist: initialConfig.dockPersistCollapsed !== false,
        pinPersist: initialConfig.pinPersistCollapsed !== false,
      }
      const viewSerialize = (state) => {
        if (collapsePrefs.remember && collapsePrefs.pinPersist) return state
        const { collapsed, pinnedAreaCollapsed, workspacesCollapsed, functionsCollapsed, pluginsCollapsed, ...rest } = state
        if (collapsePrefs.remember) {
          return { ...rest, collapsed, workspacesCollapsed, functionsCollapsed, pluginsCollapsed }
        }
        return rest
      }
      const dockSerialize = state => (collapsePrefs.remember && collapsePrefs.dockPersist ? state : {})
      const stores = {
        view: createStore(STORAGE.view, {
          viewMode: 'grouped',
          sortBy: 'updated',
          archivedFilter: 'hide',
          filter: 'all',
          workspaceId: null,
          sidebarMode: 'enhanced',
          allViewMode: 'grouped',
          workspaceSortBy: {},
          manualSessionOrder: [],
          manualWorkspaceOrder: [],
          collapsed: {},
          pinnedOrder: [],
          pinScopes: {},
          pinnedWorkspaces: [],
          pinnedAreaCollapsed: false,
          workspacesCollapsed: false,
          functionsCollapsed: false,
          pluginsCollapsed: false,
        }, { serialize: viewSerialize }),
        folders: createStore(STORAGE.folders, { folders: [] }),
        selection: createStore(null, { active: false, ids: [] }),
        dock: createStore(STORAGE.dock, { collapsed: false }, { serialize: dockSerialize }),
        firstSeen: createStore(STORAGE.firstSeen, { seen: {} }),
        visited: createStore(STORAGE.visited, { seen: {} }),
        unread: createStore(STORAGE.unread, { ids: [] }),
        annotations: createStore(STORAGE.annotations, { items: {} }, { deserialize: sanitizeAnnotations }),
        confirm: createStore(null, { request: null }),
        dialog: createStore(null, { folder: false, archived: false, settings: false, annotations: null }),
        toast: createStore(null, { message: null, tone: 'info', seq: 0 }),
        runtime: createStore(null, { fallbackNative: false }),
        storageHealth,
      }
      stores.collapsePrefs = collapsePrefs
      stores.syncCollapsePrefs = (config) => {
        const remember = config.rememberCollapsed !== false
        const dockPersist = config.dockPersistCollapsed !== false
        const pinPersist = config.pinPersistCollapsed !== false
        if (collapsePrefs.remember === remember
          && collapsePrefs.dockPersist === dockPersist
          && collapsePrefs.pinPersist === pinPersist) return
        collapsePrefs.remember = remember
        collapsePrefs.dockPersist = dockPersist
        collapsePrefs.pinPersist = pinPersist
        if (!remember) {
          stores.view.set(current => ({
            ...current,
            collapsed: {},
            pinnedAreaCollapsed: false,
            workspacesCollapsed: false,
            functionsCollapsed: false,
            pluginsCollapsed: false,
          }))
          stores.dock.set({ collapsed: false })
          return
        }
        if (!pinPersist) stores.view.set(current => ({ ...current, pinnedAreaCollapsed: false }))
        else stores.view.set(current => ({ ...current }))
        if (!dockPersist) stores.dock.set({ collapsed: false })
        else stores.dock.set(current => ({ ...current }))
      }
      if (!collapsePrefs.remember) {
        stores.view.set(current => ({
          ...current,
          collapsed: {},
          pinnedAreaCollapsed: false,
          workspacesCollapsed: false,
          functionsCollapsed: false,
          pluginsCollapsed: false,
        }))
        stores.dock.set({ collapsed: false })
      } else {
        if (!collapsePrefs.dockPersist) stores.dock.set({ collapsed: false })
        if (!collapsePrefs.pinPersist) stores.view.set(current => ({ ...current, pinnedAreaCollapsed: false }))
      }
      const remoteAccessService = safeGet(ctx, 'remoteAccess')
      let originalRemoteSource = null
      let pinSourceControl = null
      let pinSourceRegistry = null
      if (remoteAccessService && typeof remoteAccessService.source === 'function') {
        const registryKey = Symbol.for('dsh-session-sidebar.pin-source-controls')
        let registry = globalThis[registryKey]
        if (!(registry instanceof WeakMap)) {
          registry = new WeakMap()
          try { Object.defineProperty(globalThis, registryKey, { value: registry, configurable: true }) } catch {}
        }
        pinSourceRegistry = registry
        pinSourceControl = registry.get(remoteAccessService) || null
        if (!pinSourceControl) {
          const baseSource = remoteAccessService.source
          const control = { base: baseSource, active: null, dispatcher: null }
          control.dispatcher = function (kind, id, action) {
            const source = control.base.call(remoteAccessService, kind, id, action)
            return control.active ? control.active(kind, id, action, source) : source
          }
          try {
            remoteAccessService.source = control.dispatcher
            registry.set(remoteAccessService, control)
            pinSourceControl = control
          } catch {
            pinSourceControl = null
          }
        }
        if (pinSourceControl) originalRemoteSource = pinSourceControl.base
      }
      const pinActionFor = pinned => (pinned ? 'workspace/unpinSession' : 'workspace/pinSession')
      const nativePinSource = (sessionId, pinned) => {
        if (!remoteAccessService || typeof originalRemoteSource !== 'function') return null
        try { return originalRemoteSource.call(remoteAccessService, 'session', sessionId, pinActionFor(pinned)) } catch { return null }
      }
      const nativeWorkspaceSource = (workspaceId, action = 'session/create') => {
        if (!remoteAccessService || typeof originalRemoteSource !== 'function') return null
        try { return originalRemoteSource.call(remoteAccessService, 'workspace', workspaceId, action) } catch { return null }
      }
      const isArchivedSession = (sessionId) => {
        const workspaceService = safeGet(ctx, 'workspaces')
        const snapshot = typeof workspaceService?.list?.getSnapshot === 'function'
          ? workspaceService.list.getSnapshot()
          : (typeof workspaceService?.getSnapshot === 'function' ? workspaceService.getSnapshot() : null)
        return Array.isArray(snapshot?.archivedSessionIds) && snapshot.archivedSessionIds.includes(sessionId)
      }
      const pinAllowed = (sessionId, pinned) => {
        if (isArchivedSession(sessionId)) return false
        if (!remoteAccessService || typeof remoteAccessService.source !== 'function') return true
        const source = nativePinSource(sessionId, pinned)
        return Boolean(source && typeof source.getSnapshot === 'function' && source.getSnapshot())
      }
      const sessionCreateAllowed = (workspaceId) => {
        if (!remoteAccessService || typeof remoteAccessService.source !== 'function') return true
        const source = nativeWorkspaceSource(workspaceId, 'session/create')
        return Boolean(source && typeof source.getSnapshot === 'function' && source.getSnapshot())
      }
      const services = {
        get uiWorkspace() { return safeGet(ctx, 'uiWorkspace') },
        get workspaces() { return safeGet(ctx, 'workspaces') },
        get sessions() { return safeGet(ctx, 'sessions') },
        get remote() { return safeGet(ctx, 'remote') },
        get contextMenus() {
          try { return ctx.contextMenus ?? safeGet(ctx, 'contextMenus') } catch { return safeGet(ctx, 'contextMenus') }
        },
        pinAllowed,
        sessionCreateAllowed,
        pinSource: nativePinSource,
        workspaceSource: nativeWorkspaceSource,
      }
      const boundT = () => {
        const bound = locale && typeof locale.bind === 'function' ? locale.bind(NS) : null
        return (key, vars) => translate(key, vars, bound)
      }
      const stopGuard = createStopGuard()
      const stopController = {
        state(sessionId) {
          const sessions = safeGet(ctx, 'sessions')
          const uiSession = safeGet(ctx, 'uiSession')
          const list = sessions?.list?.getSnapshot?.()
          const statuses = uiSession?.sessionStatus?.getSnapshot?.()
          const summary = list?.byId?.[sessionId]
          const status = statuses && typeof statuses.get === 'function' ? statuses.get(sessionId) : undefined
          const mainRunning = status && status.running !== undefined
            ? status.running === true
            : summary?.running === true
          return { mainRunning, childIds: runningChildIds(list, sessionId, statuses) }
        },
        runningChildren(sessionId) {
          return this.state(sessionId).childIds
        },
        isBusy(sessionId) {
          return stopGuard.isBusy(sessionId)
        },
        request(sessionId, title) {
          const state = this.state(sessionId)
        const config = normalizeConfig(form.getSnapshot().value, form.getSnapshot().user)
          if (!stopSessionAvailable(state, config)) {
            stores.toast.set({ message: boundT()('stop.none'), tone: 'info', seq: Date.now() + Math.random() })
            return
          }
          const key = sessionId
          if (!stopGuard.reserve(key)) return
          const request = {
            sessionId,
            title: title || sessionId,
            childIds: state.childIds,
            mainRunning: state.mainRunning,
            key,
          }
          const previous = stores.confirm.getSnapshot().request
          if (previous && previous.key !== key) {
            stopGuard.cancel(previous.key)
            if (!config.confirmStop) stores.confirm.set({ request: null })
          }
          if (config.confirmStop) {
            stores.confirm.set({ request })
          }
          else {
            void this.execute(request)
          }
        },
        async execute(request) {
          if (!stopGuard.start(request.key)) return
          try {
        const config = normalizeConfig(form.getSnapshot().value, form.getSnapshot().user)
            const state = this.state(request.sessionId)
            if (!config.enabled || !stopSessionAvailable(state, config)) {
              stores.toast.set({ message: boundT()('stop.none'), tone: 'info', seq: Date.now() + Math.random() })
              return
            }
            stores.toast.set({
              message: boundT()('toast.stopping'),
              tone: 'info',
              seq: Date.now() + Math.random(),
            })
            const remote = safeGet(ctx, 'remote')
            const result = await executeStop(request.sessionId, state, remote)
            const formatted = formatStopResult(result, boundT())
            stores.toast.set({
              message: formatted.message,
              tone: formatted.ok ? 'success' : 'info',
              seq: Date.now() + Math.random(),
            })
          } catch (error) {
            stores.toast.set({
              message: boundT()('confirm.failedReasons', { reasons: errorMessage(error) }),
              tone: 'info',
              seq: Date.now() + Math.random(),
            })
          } finally {
            stopGuard.finish(request.key)
          }
        },
        async confirm() {
          const request = stores.confirm.getSnapshot().request
          if (!request) return
          stopGuard.cancel(request.key)
          stores.confirm.set({ request: null })
          await this.execute(request)
        },
        cancel() {
          const request = stores.confirm.getSnapshot().request
          if (request) stopGuard.cancel(request.key)
          stores.confirm.set({ request: null })
        },
      }

      if (locale && typeof locale.register === 'function') {
        ctx.effect(() => locale.register(NS, DICTS), 'session-control: dictionaries')
      }
      if (typeof document !== 'undefined') {
        ctx.effect(() => {
          const style = document.createElement('style')
          style.id = 'dsh-session-control-style'
          style.textContent = CSS_TEXT
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'session-control: styles')
      }

      const pinMenuOwned = Boolean(pinSourceControl)
      ctx.effect(() => {
        if (!pinSourceControl) return undefined
        const blocked = Object.freeze({
          getSnapshot: () => false,
          subscribe: () => () => {},
        })
        const pinActions = new Set(['workspace/pinSession', 'workspace/unpinSession'])
        const ownsPinMenu = () => {
        const current = normalizeConfig(form.getSnapshot().value, form.getSnapshot().user)
          if (current.enabled === false || current.pinSessions === false) return false
          if (stores.view.getSnapshot().sidebarMode === 'native') return false
          if (stores.runtime.getSnapshot().fallbackNative) return false
          return true
        }
        const active = function (kind, id, action, source) {
          if (kind === 'session' && pinActions.has(action) && ownsPinMenu()) {
            // Only replace the native entry when the original permission source
            // allows the action and the session is not archived. Otherwise the
            // original source is returned unchanged (still denied/hidden).
            const allowedByHost = source && typeof source.getSnapshot === 'function' && Boolean(source.getSnapshot())
            if (allowedByHost && !isArchivedSession(id)) return blocked
          }
          return source
        }
        pinSourceControl.active = active
        return () => {
          if (pinSourceControl.active !== active) return
          pinSourceControl.active = null
          if (remoteAccessService.source === pinSourceControl.dispatcher) {
            try {
              remoteAccessService.source = pinSourceControl.base
              pinSourceRegistry?.delete(remoteAccessService)
            } catch {}
          }
        }
      }, 'session-control: own pin menu entry')

      if (pinMenuOwned) {
        ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
          name: 'sidebar.workspaces.session.menu.item',
          id: 'session-control-pin',
          order: 50,
          inject: () => ({ scForm: form, scLocale: locale, scServices: services, scStores: stores }),
        }, PinMenuItem))
      }
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'session-control',
        order: 80,
        label: () => boundT()('settings.title'),
        inject: () => ({ form, locale, stores }),
      }, SettingsPage))

      ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
        name: 'sidebar.footer.action',
        id: 'session-control',
        order: -20,
        label: () => boundT()('settings.title'),
        inject: () => ({ form, locale, services, stores, stopController }),
      }, SessionControlRuntime))

      ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({
        name: 'contextMenu.icon',
        key: 'sessionControl.stop',
      }, () => h(IconStopFillRegular, { size: 16 })))

      const contextMenus = ctx.contextMenus ?? safeGet(ctx, 'contextMenus')
      ctx.effect(() => {
        let dispose
        const sync = () => {
        const config = normalizeConfig(form.getSnapshot().value, form.getSnapshot().user)
          const active = config.enabled && config.stopSession
          if (active && !dispose && contextMenus && typeof contextMenus.register === 'function') {
            dispose = contextMenus.register({
              id: 'session-control.stop-session.v2',
              target: 'session',
              order: 550,
              resolve: (target) => {
        const current = normalizeConfig(form.getSnapshot().value, form.getSnapshot().user)
                if (!current.enabled) return []
                const state = stopController.state(target.sessionId)
                const busy = typeof stopController.isBusy === 'function' && stopController.isBusy(target.sessionId)
                const action = buildStopMenuAction(state, current, boundT(), busy)
                if (!action) return []
                return [{
                  id: 'stop-session',
                  label: action.label,
                  icon: { key: 'sessionControl.stop' },
                  danger: true,
                  disabled: !action.available,
                  separatorBefore: true,
                  failureLabel: boundT()('stop.failure'),
                  run: () => stopController.request(target.sessionId, target.displayTitle),
                }]
              },
            })
          }
          else if (!active && dispose) {
            dispose()
            dispose = undefined
          }
        }
        const off = form.subscribe(sync)
        sync()
        return () => {
          off()
          if (dispose) dispose()
        }
      }, 'session-control: context menu')

    }

    return {
      inject: [
        'slots',
        'locale',
        'configForms',
        'contextMenus',
        'remote',
        'remoteAccess',
        'sessions',
        'uiSession',
        'uiSession.sessionStatus',
        'workspaces',
        'uiWorkspace',
      ],
      apply,
      __test: {
        DEFAULTS,
        STORAGE,
        SORT_MODES,
        TIME_GROUP_BUCKETS,
        TIME_GROUPS_MODES,
        TIME_GROUPS_MODE_OPTIONS,
        TIME_GROUP_DIMENSIONS,
        SESSION_TIME_DISPLAY_MODES,
        SETTINGS_GROUPS,
        SETTINGS_CATEGORIES,
        CONFIG_FIELDS,
        normalizeConfig,
        resolvedTimeGroupsMode,
        rowTimeDisplayFor,
        pendingKind,
        runningChildIds,
        sessionState,
        primaryState,
        normalizeSearchQuery,
        matchesSearch,
        filterRowsBySearch,
        ANNOTATION_LIMITS,
        EMPTY_ANNOTATION,
        splitTagInput,
        normalizeTagList,
        sanitizeAnnotationEntry,
        sanitizeAnnotations,
        annotationsEntryFor,
        applyAnnotationChange,
        AnnotationsDialog,
        formatCompactCount,
        effectiveWorkspaceId,
        archivedFilterForView,
        singleWorkspaceIdFor,
        sortByForView,
        sortLabelKey,
        rowSortTime,
        timeGroupCollapseKey,
        timeGroupingForView,
        sessionTimeGroupingForView,
        timeGroupForGroup,
        localTimeGroupBounds,
        timeGroupForTimestamp,
        effectiveTimeGroupForTimestamp,
        buildTimeGroups,
        isTimeDimensionEnabled,
        rowTimeDimensionEnabled,
        timeDimensionSignature,
        formatExactTime,
        workspaceScrollKey,
        singleWorkspaceCollapseKey,
        normalizeWorkspacePath,
        workspaceParentMap,
        findGroupLineage,
        rowMatchesStatusFilter,
        rowGroupKey,
        buildWorkspaceMaps,
        workspaceTitle,
        distinguishingPathSuffixes,
        sortRows,
        reconcilePinnedOrder,
        orderPinnedRows,
        reorderPinnedOrder,
        resolvePinScope,
        recommendPinScope,
        defaultPinScopeFor,
        reconcilePinScopes,
        movePinnedRecord,
        buildPinView,
        sessionBranchLabel,
        uniqueRowsById,
        PIN_MAX_HEIGHT_CSS,
        groupSortValue,
        compareGroupOrder,
        buildAllRows,
        selectRows,
        deriveRows,
        groupRows,
        formatRelativeTime,
        errorMessage,
        remoteResult,
        interruptChildrenDetailed,
        interruptChildren,
        cancelMain,
        clearPendingQueue,
        executeStop,
        stopSessionAvailable,
        buildStopMenuAction,
        createStopGuard,
        formatStopResult,
        createStore,
        storageHealth,
        STORAGE_NOTICE_KEYS,
        countRowStates,
        renderCountNumber,
        renderStatusHints,
        translate,
        DICTS,
        SettingsPage,
        PinMenuItem,
        SessionRow,
        Dock,
        DailySidebar,
        EnabledRuntime,
        SessionControlRuntime,
        ConfirmDialog,
        FolderDialog,
        ArchivedDialog,
        SidebarSettingsDialog,
        EnhancedErrorBoundary,
        NativeModeEntry,
        PinUndoNotice,
        useNativeSearchOverride,
      },
    }
  },
})
