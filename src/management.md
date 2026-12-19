# 独立项目复用管理界面

企业后台和独立项目使用同一份工作区、表格、弹窗和布局。独立项目提供自己的身份、权限、菜单、字段、请求与保存逻辑。所有写入仍由业务后端校验。

## 接入运行时

1. 固定 Pro 的提交和锁文件。通过 `scripts/module-vite-config.mjs` 的 `createSessionViteConfig({ appCode, appName, applicationRoot, platformRoot, defaultPort, mode })` 创建 Vite 配置。它只读取本应用环境，绑定本地 `src/router/index.ts`，保留 Pro 的路由子模块。可在 HTML 的 `#app` 前加入 `<!-- art-startup -->` 显示启动反馈。
2. 业务路由入口导出 `router`、`initRouter` 和 `HOME_PAGE_PATH`。用 `@/router/session` 的 `createSessionRouter` 传入 `views`、`login`、`account` 和 `session(router)`。前两类页面入口使用动态 import，视图表使用 `import.meta.glob('/src/views/*/index.vue')`。菜单的组件路径以应用编码为前缀，目录使用 `/index/index`。仅注册服务端授权的记录。
3. `session` 中的 `restore` 恢复当前会话，`authenticated` 判断是否登录。无管理权限时 `sessionKey` 返回空字符串，已登录用户可进入账号页。管理权限生效时返回包含账号和授权版本的稳定标识，不传令牌。通过 `load(signal)` 返回扁平菜单，`home` 指向授权首页，`clear` 清理业务状态。可在 `prepare` 加载字典，并用 `shouldRevalidate` 控制切回标签页时重新检查会话。
4. `subscribe({closed, refreshed})` 订阅业务登录事件，在退出、身份过期、授权变化时通知框架。订阅由业务方随其 Store 生命周期清理。Pro 负责移除失效路由和页签、注册新路由、恢复深层链接和处理加载失败。
5. 调用 `@/bootstrap-session` 导出的 `bootstrapSessionApp({website, installRouter:initRouter, authContext})`。传入站点名称和品牌，以及 `authContext.hasAuth`、`account.user()`、`account.logout()`。可选的角色检查默认拒绝，字典默认空。登录布局、渠道和表单从 `@/components/core/views/login` 导入。

## 按需选择公共组件

下列导出来自 `@/management`。企业后台继续使用自己的路由页组装企业业务。独立项目直接引用公共组件，无需实现租户、员工和企业身份接口。

| 用途 | 组件或函数 | 业务提供 |
| --- | --- | --- |
| 管理列表 | ManagementWorkspace | 标题、指标、搜索项和 ArtTableQuery 配置。组件的 table 引用支持刷新；scope 和 context 插槽可放目录筛选，feedback 放列表提示，默认插槽放业务弹窗 |
| 切换列表 | ManagementSectionSwitcher | 当前分区、可见选项和切换事件。窄屏自动切换为下拉选择 |
| 用户与组织 | UserIdentityCell、OrganizationIdentityCell | 名称、账号、头像、层级等展示字段 |
| 个人中心 | UserCenterWorkspace、UserCenterPanel | 资料摘要、标签页、编辑状态和操作回调。绑定与验证走应用自己的接口 |
| 表单和站点设置 | BusinessRecordEditor、createWebsiteDisplayFields | ArtForm 数据、校验和保存逻辑。可分别取 identity、login、seo 字段 |
| 字典 | DictionaryWorkspace | 祖先组件通过 dictionarySourceKey 提供 DictionarySource，含目录、当前类型、条目和操作权限 |
| 角色 | RoleWorkspace、roleColumns、RolePermissionDialog | 列和动作、RolePermissionSource。授权树使用打开时的版本保存，必选项与可选项由业务定义 |
| 菜单 | MenuWorkspace、menuMetrics、MenuDetailDrawer、MenuSortDialog | MenuActions 与菜单树。同级排序传 SiblingOrderSource，跨层拖放传 saveOrder，业务决定合法修改和版本校验 |

## 拆分边界

租户与应用注册、字段权限、列配置、单据编号、围栏、参数策略、消息提醒、笔记和 AI 相关页面保留各自的数据模型与业务流程。独立项目如有相似展示需求，可复用工作区、表单和已有 Art 控件。不要为了套用页面而模拟企业权限或启用企业数据源。
