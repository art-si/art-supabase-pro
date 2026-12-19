# 独立项目复用管理界面

企业后台和独立项目使用同一份工作区、表格、弹窗和布局。独立项目提供自己的身份、权限、菜单、字段、请求与保存逻辑。所有写入仍由业务后端校验。

## 接入运行时

1. 固定 Pro 的提交和锁文件。通过 `scripts/module-vite-config.mjs` 的 `createSessionViteConfig({ appCode, appName, applicationRoot, platformRoot, defaultPort, mode })` 创建 Vite 配置。它只读取本应用环境，绑定本地 `src/router/index.ts`，保留 Pro 的路由子模块。可在 HTML 的 `#app` 前加入 `<!-- art-startup -->` 显示启动反馈。
2. 业务路由入口导出 `router`、`initRouter` 和 `HOME_PAGE_PATH`。用 `@/router/session` 的 `createSessionRouter` 传入 `views`、`login`、`account` 和 `session(router)`。单独动态导入登录页和账号页。用 `import.meta.glob(['/src/views/**/index.vue', '!/src/views/auth/**', '!/src/views/**/modules/**', '!/src/views/**/components/**'])` 递归收集业务页面。按初始菜单路径建目录，例如应用 `demo` 的 `/system/roles` 对应 `src/views/system/roles/index.vue`。服务端下发的 `component` 为 `/demo/system/roles`，目录使用 `/index/index`。仅注册服务端授权的记录。移动菜单或修改访问地址时保留已发布组件的实际位置。
3. `session` 中的 `restore` 恢复当前会话，`authenticated` 判断是否登录。无管理权限时 `sessionKey` 返回空字符串，已登录用户可进入账号页。管理权限生效时返回包含账号和授权版本的稳定标识，不传令牌。通过 `load(signal)` 返回扁平菜单，`home` 指向授权首页，`clear` 清理业务状态。可在 `prepare` 加载字典，并用 `shouldRevalidate` 控制切回标签页时重新检查会话。
4. `subscribe({closed, refreshed})` 订阅业务登录事件，在退出、身份过期、授权变化时通知框架。订阅由业务方随其 Store 生命周期清理。Pro 负责移除失效路由和页签、注册新路由、恢复深层链接和处理加载失败。
5. 调用 `@/bootstrap-session` 导出的 `bootstrapSessionApp({website, installRouter:initRouter, authContext})`。传入站点名称和品牌，以及 `authContext.hasAuth`、`account.user()`、`account.logout()`。可选的角色检查默认拒绝，字典默认空。登录布局、渠道和表单从 `@/components/core/views/login` 导入。

如已提供个人中心页面，在 `authContext.account.userCenter` 传入本应用的路由地址或命名路由。右上角头像菜单会在退出登录上方显示个人中心。省略该配置时，独立应用只显示退出登录。

## 按需选择公共组件

下列导出来自 `@/management`。企业后台继续使用自己的路由页组装企业业务。独立项目直接引用公共组件，无需实现租户、员工和企业身份接口。

| 用途 | 组件或函数 | 业务提供 |
| --- | --- | --- |
| 管理列表 | ManagementWorkspace | 标题、指标、搜索项和 ArtTableQuery 配置。组件的 table 引用支持刷新；scope 和 context 插槽可放目录筛选，feedback 放列表提示，默认插槽放业务弹窗 |
| 切换列表 | ManagementSectionSwitcher | 当前分区、可见选项和切换事件。窄屏自动切换为下拉选择 |
| 用户与组织 | UserIdentityCell、OrganizationIdentityCell | 名称、账号、头像、层级等展示字段 |
| 个人中心 | UserCenterWorkspace、UserCenterPanel | 资料摘要、标签页、编辑状态和操作回调。绑定与验证走应用自己的接口 |
| 表单和站点设置 | BusinessRecordEditor、createWebsiteDisplayFields | ArtForm 数据、校验和保存逻辑。可分别取 identity、login、seo 字段 |
| 字典 | DictionaryWorkspace、DictionaryEditor | 通过 dictionarySourceKey 注入 DictionarySource。类型和字典项共用编辑器，应用提供字段、校验与提交逻辑 |
| 角色 | RoleWorkspace、roleColumns、RoleDefinitionDialog、RolePermissionDialog、RoleUserDialog | 提供角色字段、RolePermissionSource 与 RoleMemberSource。应用决定可选菜单、成员范围、保存版本和变更原因 |
| 菜单 | MenuWorkspace、menuMetrics、MenuDetailDrawer、MenuEditor、createMenuEditorItems、MenuSortDialog | 提供 MenuActions、菜单树、表单数据与 MenuOrderSource。编辑时传入同一表单模型和父级树，复用基础定义、路由字段和页面行为。应用按模型声明支持的字段，用 route.readonly 和 disabled 约束编辑权限。后端校验组件、合法父级、排序范围和版本 |

## 保持同一套交互

先查 Pro 原页面使用的工作区、子弹窗和表格操作。缺少数据接口时，在原组件提取数据源或保存回调，让 Pro 本身和独立项目使用同一份模板。已有专用编辑器时优先复用。后端决定哪些操作合法，前端保留对应的原因提示、只读和失败状态。

- 字典树在悬停、键盘聚焦和触屏下使用同一处节点按钮。`canManageType` 决定类型维护权限，`canDeleteType` 处理关联约束。`typeLockReason` 用于向有维护权限的用户说明固定类型的限制。只允许新增选项时，可直接在固定类型上添加。只读用户无需传入锁定提示。
- 角色成员由 `RoleMemberSource.load` 返回选项、原选择和保存回调。回调捕获读取时的版本，保存前再次校验权限。成员选择器、人数统计和加载重试由 Pro 维护。
- 菜单排序始终呈现完整树。使用 `MenuOrderSource.scope` 限制为 `siblings` 或允许整树调整 `tree`。需要说明时设置 `requiresReason`，拖放后确认。取消或提交失败会还原顺序。菜单和角色操作沿用 Pro 默认的桌面悬停与触屏点按。

接入后，在相同视口对照两端的鼠标、键盘和触屏操作，实际打开弹窗、保存与取消，并检查只读、撤权、冲突和刷新。新项目的接入与验收步骤随包内的 `art-supabase-pro-conventions`、`project-code-quality` 和 `professional-ui-quality` 技能分发。

## 拆分边界

租户与应用注册、字段权限、列配置、单据编号、围栏、参数策略、消息提醒、笔记和 AI 相关页面保留各自的数据模型与业务流程。独立项目如有相似展示需求，可复用工作区、表单和已有 Art 控件。不要为了套用页面而模拟企业权限或启用企业数据源。
