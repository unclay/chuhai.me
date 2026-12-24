# Chuhai Data Engine 开发需求与技术设计文档

**项目名称：** Chuhai Data Engine\
**服务域名：** `chuhai.cyou`\
**文档版本：** 1.0\
**项目定位：** 面向个人自用、多项目隔离的 API 数据引擎，内置 MCP 服务。

------------------------------------------------------------------------

## 1. 项目概述

### 1.1 项目目标

建设一个独立的数据引擎，为个人项目、自动化程序和 AI Agent
提供统一的数据存储与访问能力。

数据引擎本身负责：

-   动态数据表的创建、修改、删除和查询。
-   多项目数据隔离。
-   每个项目独立的访问 Token。
-   REST API 数据读写服务。
-   内置 MCP Server，让支持 MCP 的 AI Agent 能直接操作授权项目的数据。
-   单管理员密码登录及管理接口。
-   基础操作日志、错误处理和安全控制。

本项目是**数据后端引擎**，不是网站建站系统，也不是面向公众的 SaaS
用户平台。现有建站引擎继续负责网站和未来的管理界面；前端可在后续通过本数据引擎的管理
API 或其他受控接口开发。

### 1.2 明确的产品边界

本项目采用单人自用模式：

-   只有一个管理员。
-   不提供用户注册。
-   不提供用户中心、会员体系或多用户权限系统。
-   管理员通过一个管理密码登录。
-   管理员在后台创建和管理多个数据项目。
-   每个数据项目拥有独立的 Project Token。
-   程序或 AI Agent 使用对应项目的 Token 访问数据。
-   不同项目之间必须严格隔离。

### 1.3 系统组成

系统由以下部分组成：

1.  **数据存储层**：保存项目、动态表结构、记录、Token 元数据及操作日志。
2.  **核心数据服务层**：实现项目隔离、表管理、记录
    CRUD、批量操作和查询。
3.  **REST API 层**：为普通程序提供 HTTP/JSON 接口。
4.  **MCP Server 层**：把核心数据能力封装为 MCP Tools。
5.  **管理员认证与管理 API 层**：提供单管理员登录、项目管理、Token
    管理和系统管理能力。

管理网页不属于本项目的必要交付内容。后续可由独立前端调用管理 API。

------------------------------------------------------------------------

## 2. 核心设计原则

### 2.1 单管理员，不做用户系统

系统初始化时设置一个管理员密码。系统不开放注册入口，也不需要用户邮箱、手机号或第三方登录。

管理员密码只用于访问管理接口，不能用来访问项目数据 API。

### 2.2 项目隔离

管理员可以创建多个项目，例如：

-   `content-sync`
-   `research-agent`
-   `customer-data`
-   `automation`

每个项目拥有自己的数据表、记录和 Token。项目之间不能互相读取或修改数据。

### 2.3 Token 按项目授权

每个项目可以创建一个或多个 Token。Token 只对所属项目有效。

例如：

-   项目 A 的 Token 只能访问项目 A。
-   项目 B 的 Token 只能访问项目 B。
-   撤销项目 A 的 Token，不影响项目 B。

API 服务必须从已验证的 Token 记录中确定项目身份。**不得信任请求正文、URL
参数或 MCP 参数中客户端自行传入的 `project_id` 来决定数据归属。**

### 2.4 动态数据表

用户不需要预先定义固定业务模型。管理员或获授权的程序可以在项目内创建数据表，并按需写入不同字段的数据。

建议使用 PostgreSQL 的 JSONB
保存动态记录，配合独立的表元数据管理表结构。

### 2.5 REST API 与 MCP 共用核心服务

REST API 和 MCP
不应分别实现一套数据逻辑。两者都调用同一组核心服务方法，确保权限、校验、隔离和业务规则一致。

------------------------------------------------------------------------

## 3. 建议技术架构

### 3.1 技术选型

  模块         建议方案                         说明
  ------------ -------------------------------- --------------------------
  数据库       PostgreSQL                       稳定的关系型数据库
  动态记录     JSONB                            支持灵活字段和 JSON 查询
  后端语言     TypeScript / Node.js 或 Python   根据团队熟悉程度选择
  REST API     REST + JSON                      对外提供标准 HTTP 接口
  MCP          MCP Streamable HTTP              支持远程 MCP 客户端
  管理员认证   安全密码哈希 + Session Cookie    单管理员登录
  部署         Docker                           便于迁移和维护
  反向代理     Caddy / Nginx                    HTTPS、路由和基础防护

以上为推荐架构，不限定具体框架。实现时应优先保证 API
契约、数据隔离和安全行为一致。

### 3.2 服务结构

``` text
客户端程序 / AI Agent
        |
        | Project Token
        v
+-----------------------------+
|       Chuhai Data Engine    |
|                             |
|  REST API       MCP Server |
|      \             /       |
|       \           /        |
|       Core Data Services   |
|               |            |
|       Authentication       |
|               |            |
|        PostgreSQL           |
+-----------------------------+

管理员
  |
  | 管理员密码登录
  v
Admin API
  |
  +-- 项目管理
  +-- Token 管理
  +-- 表结构管理
  +-- 操作日志
```

### 3.3 服务地址规划

建议统一使用主域名：

  服务         地址
  ------------ ------------------------------
  REST API     `https://chuhai.cyou/v1`
  MCP Server   `https://chuhai.cyou/mcp`
  管理 API     `https://chuhai.cyou/admin`
  健康检查     `https://chuhai.cyou/health`

如果未来需要拆分部署，也可以将 MCP 或管理 API
迁移到独立子域名，但第一版不必增加部署复杂度。

------------------------------------------------------------------------

## 4. 数据模型设计

### 4.1 总体数据关系

``` text
projects
  |
  +-- project_tokens
  |
  +-- data_tables
          |
          +-- data_records
```

### 4.2 projects：项目表

保存管理员创建的数据项目。

建议字段：

  字段          类型           说明
  ------------- -------------- ----------------------
  id            UUID           项目唯一 ID
  name          VARCHAR(120)   项目名称
  slug          VARCHAR(80)    项目标识，项目内唯一
  description   TEXT           按数据表自动汇总的用途说明
  user_note     TEXT           用户补充说明
  status        VARCHAR(20)    active / disabled
  created_at    TIMESTAMPTZ    创建时间
  updated_at    TIMESTAMPTZ    更新时间

约束：

-   `id` 为主键。
-   `slug` 全局唯一，便于识别项目。
-   禁用项目后，该项目的所有 Project Token 均不得继续访问数据。

### 4.3 project_tokens：项目 Token 表

保存项目 Token 的元数据。认证只使用不可逆哈希。管理后台可为已登录管理员解密展示 Token，便于复制 MCP 地址。

  字段           类型           说明
  -------------- -------------- ------------------------
  id             UUID           Token ID
  project_id     UUID           所属项目
  name           VARCHAR(120)   Token 名称
  token_prefix   VARCHAR(24)    用于管理界面识别的前缀
  token_hash     VARCHAR(255)   Token 哈希
  status         VARCHAR(20)    active / revoked
  expires_at     TIMESTAMPTZ    过期时间，可为空
  last_used_at   TIMESTAMPTZ    最近使用时间
  created_at     TIMESTAMPTZ    创建时间
  revoked_at     TIMESTAMPTZ    撤销时间

Token 生成要求：

-   使用密码学安全随机数生成器。
-   建议格式：`ch_<随机高熵字符串>`。
-   Token 明文在创建时展示一次。管理页登录后仍可复制完整 MCP 地址。
-   接口认证只使用不可逆哈希，建议使用适合高熵 Token 的
    SHA-256/HMAC-SHA-256，并使用服务端密钥进行域隔离。
-   管理端复制地址所需的 Token 使用服务端密钥加密保存，不得以明文落库。
-   支持手动撤销和设置过期时间。
-   每次认证时校验 Token
    是否存在、未撤销、未过期，且所属项目处于启用状态。

### 4.4 data_tables：动态数据表元数据

每个项目可以创建多个逻辑数据表。

  字段            类型           说明
  --------------- -------------- ------------------------
  id              UUID           表 ID
  project_id      UUID           所属项目
  name            VARCHAR(120)   表名
  slug            VARCHAR(120)   API 使用的表标识
  description     TEXT           表说明
  schema_json     JSONB          可选字段定义与校验规则
  settings_json   JSONB          表级设置
  created_at      TIMESTAMPTZ    创建时间
  updated_at      TIMESTAMPTZ    更新时间

约束：

-   同一项目内 `slug` 唯一。
-   不同项目可以使用相同的表名或 slug。
-   表必须归属于一个项目。
-   删除表时应明确采用软删除还是物理删除；建议第一版默认软删除，避免误操作造成不可恢复的数据丢失。

### 4.5 data_records：动态数据记录

  字段         类型          说明
  ------------ ------------- -------------
  id           UUID          记录唯一 ID
  project_id   UUID          所属项目
  table_id     UUID          所属逻辑表
  data         JSONB         业务数据
  created_at   TIMESTAMPTZ   创建时间
  updated_at   TIMESTAMPTZ   更新时间

建议索引：

-   `(project_id, table_id)`
-   `(table_id, created_at)`
-   对常用 JSONB 查询场景按需增加 GIN 索引。
-   所有查询都必须同时限制 `project_id` 和 `table_id`。

第一版不建议为每个动态数据表创建真实 PostgreSQL 物理表。采用统一
`data_records` 表更容易实现动态表管理、项目隔离和维护。

### 4.6 admin_settings：管理员配置

系统只有一个管理员。可以通过环境变量初始化管理员密码，或在数据库中保存密码哈希。

建议配置项：

-   管理员密码哈希。
-   Session 签名密钥。
-   Token 哈希密钥。
-   初始化完成标记。
-   系统配置版本。

不得在日志或 API 响应中输出管理员密码、密码哈希、Session 密钥或完整
Token。

### 4.7 operation_logs：操作日志

建议记录：

-   时间。
-   操作来源（admin / REST / MCP）。
-   项目 ID（如适用）。
-   Token ID（不记录 Token 明文）。
-   操作类型。
-   目标表和记录 ID（如适用）。
-   请求 ID。
-   成功或失败状态。
-   错误代码。

默认不要记录完整业务数据，避免日志意外保存敏感信息。

每个项目只保留最近 10000 条操作日志，超出后删除更早的记录。

------------------------------------------------------------------------

## 5. 认证与权限设计

### 5.1 管理员登录

管理员通过一个固定管理密码登录。

接口：

``` http
POST /admin/login
Content-Type: application/json

{
  "password": "管理员密码"
}
```

成功后：

-   创建服务端 Session。
-   通过 `HttpOnly`、`Secure`、适当 `SameSite` 属性的 Cookie 返回会话。
-   管理 API 后续请求通过 Cookie 认证。
-   不向浏览器长期暴露管理员密码。

退出登录：

``` http
POST /admin/logout
```

获取登录状态：

``` http
GET /admin/session
```

安全要求：

-   密码使用 Argon2id 或 bcrypt 等专用密码哈希算法保存。
-   登录失败实施速率限制和短暂锁定策略。
-   全站强制 HTTPS。
-   Session 应支持过期、退出失效和服务端撤销。
-   对 Cookie Session 的写操作实施 CSRF 防护。
-   不提供注册、找回密码或多管理员功能。密码重置通过安全的服务器配置或运维流程完成。

### 5.2 Project Token 认证

REST API 和 MCP 使用 Project Token 认证。

建议请求头：

``` http
Authorization: Bearer ch_xxxxxxxxx
```

认证流程：

1.  读取 Authorization Header。
2.  检查 Token 格式。
3.  计算 Token 哈希并查找 Token 记录。
4.  检查 Token 状态和过期时间。
5.  检查项目状态。
6.  从数据库中的 Token 记录确定 `project_id`。
7.  将已认证项目上下文传递给核心服务。
8.  后续所有数据操作强制使用该项目上下文。

严禁仅凭客户端传入的 `project_id` 授权访问。

### 5.3 权限模型

第一版可采用简单的项目级权限：

-   管理员：管理所有项目、Token、数据表和系统配置。
-   Project Token：访问所属项目的数据。
-   未认证请求：不得访问任何项目数据。

如果未来确实需要只读 Token，可在 Token 表中增加 `scopes` 字段，例如：

-   `data:read`
-   `data:write`
-   `tables:read`
-   `tables:write`

第一版可以先实现读写权限统一的 Token，但建议预留 scopes 扩展能力。

------------------------------------------------------------------------

## 6. REST API 设计

REST API 基础路径：

``` text
https://chuhai.cyou/v1
```

所有项目数据 API 使用 Project Token 认证。

### 6.1 通用约定

请求头：

``` http
Authorization: Bearer ch_xxxxxxxxx
Content-Type: application/json
```

统一成功响应建议：

``` json
{
  "success": true,
  "data": {},
  "request_id": "req_xxxxx"
}
```

统一错误响应建议：

``` json
{
  "success": false,
  "error": {
    "code": "RECORD_NOT_FOUND",
    "message": "Record not found"
  },
  "request_id": "req_xxxxx"
}
```

分页参数建议：

-   `limit`：每页数量，默认 20，最大 100。
-   `cursor`：游标分页位置。
-   排序字段必须经过白名单校验。

### 6.2 项目信息

``` http
GET /v1/project
```

返回当前 Token 对应的项目基本信息，不接受客户端指定项目 ID。

### 6.3 数据表管理

  方法     路径                   说明
  -------- ---------------------- --------------------------
  GET      `/v1/tables`           获取当前项目的数据表列表
  POST     `/v1/tables`           创建数据表
  GET      `/v1/tables/{table}`   获取数据表详情
  PATCH    `/v1/tables/{table}`   修改数据表信息
  DELETE   `/v1/tables/{table}`   删除或归档数据表

创建表示例：

``` http
POST /v1/tables
```

``` json
{
  "name": "Articles",
  "slug": "articles",
  "description": "文章数据",
  "schema": {
    "title": {
      "type": "string",
      "required": true
    },
    "url": {
      "type": "string"
    },
    "status": {
      "type": "string"
    }
  }
}
```

`schema` 用于可选的数据校验和字段描述。若第一版不实现完整 JSON
Schema，也应定义清晰、稳定的简化字段规则。

### 6.4 记录管理

  方法     路径                                      说明
  -------- ----------------------------------------- --------------
  GET      `/v1/tables/{table}/records`              分页查询记录
  POST     `/v1/tables/{table}/records`              创建记录
  GET      `/v1/tables/{table}/records/{recordId}`   获取单条记录
  PATCH    `/v1/tables/{table}/records/{recordId}`   局部更新记录
  PUT      `/v1/tables/{table}/records/{recordId}`   完整替换记录
  DELETE   `/v1/tables/{table}/records/{recordId}`   删除记录
  GET      `/v1/tables/{table}/count`                获取记录数量

创建记录示例：

``` http
POST /v1/tables/articles/records
```

``` json
{
  "data": {
    "title": "Example article",
    "url": "https://example.com/article",
    "status": "draft",
    "tags": ["research", "content"]
  }
}
```

查询记录示例：

``` http
GET /v1/tables/articles/records?limit=20
```

建议支持受限过滤语法，例如：

``` http
GET /v1/tables/articles/records?filter[status]=draft&limit=20
```

过滤字段和操作符必须经过校验，不允许将用户输入直接拼接为 SQL。

### 6.5 批量操作

  方法    路径                                        说明
  ------- ------------------------------------------- ----------
  POST    `/v1/tables/{table}/records/batch`          批量创建
  PATCH   `/v1/tables/{table}/records/batch`          批量更新
  POST    `/v1/tables/{table}/records/batch-delete`   批量删除

批量操作需要：

-   限制单次最大记录数。
-   在事务中执行，或明确返回逐条执行结果。
-   防止超大请求耗尽资源。
-   返回成功数、失败数和失败记录索引。

### 6.6 API 版本与兼容性

-   第一版统一使用 `/v1`。
-   破坏性变更通过新版本路径发布。
-   新增可选字段尽量保持向后兼容。
-   错误码应稳定，客户端不应依赖错误文案做程序判断。

------------------------------------------------------------------------

## 7. MCP Server 设计

### 7.1 目标

内置 MCP Server，使支持 MCP 的 AI Agent 可以直接读取和操作当前 Project
Token 所授权项目的数据。

建议协议传输方式：**MCP Streamable HTTP**。

服务地址：

``` text
https://chuhai.cyou/mcp
```

MCP 与 REST API 共用核心服务，不单独绕过数据权限。

Token 分为两类：

-   全局 Token：`chg_...`。一个 MCP 地址即可管理全部项目。每个项目的用途说明按数据表自动汇总，用户可再写补充说明。全局 MCP 应先列出项目，按用途、补充说明和表摘要自行选择目标项目，再传 `project`（slug 或 id）操作该项目的表。全局 Token 还可生成、列出、撤销项目用表 Token，并可用 `refresh_project_description` 重新汇总用途说明。
-   项目用表 Token：`ch_...`。只绑定一个项目，给网站或单独 MCP 使用。

项目用表 Token 可通过 `catalog` 选择工具目录：

-   `/mcp?token=ch_...` 或 `catalog=engine`：底层引擎工具，负责建表、改表和通用记录读写。
-   `/mcp?token=ch_...&catalog=tables`：按当前项目已创建的数据表动态生成专用工具。

`catalog` 只切换工具目录，不改变 Token 权限。每个项目最多 12 张数据表，数据表目录最多为 12 张表生成专用工具。全局 Token 不要写入公开网站。

### 7.2 MCP 认证

MCP 客户端连接时使用 Project Token 认证。具体 Header 传递方式应遵循所选
MCP SDK 和客户端的远程连接规范。

认证成功后，MCP 会话绑定到对应项目上下文。每个 Tool
调用只能操作该项目的数据。

### 7.3 MCP Tools 清单

#### 项目工具

  Tool            说明
  --------------- ------------------------
  `get_project`   获取当前授权项目的信息
  `get_api_docs`  返回网页调用 REST 接口的说明。不传 table 时返回项目总览；传入 table 时返回该表的读写示例

#### 数据表工具

  Tool             说明
  ---------------- -------------------------------
  `list_tables`    列出当前项目所有数据表
  `get_table`      获取指定数据表详情
  `create_table`   创建数据表
  `update_table`   修改数据表名称、描述或 Schema
  `delete_table`   删除或归档数据表

#### 记录工具

  Tool              说明
  ----------------- --------------
  `list_records`    分页查询记录
  `get_record`      获取单条记录
  `create_record`   创建记录
  `update_record`   更新记录
  `delete_record`   删除记录
  `count_records`   统计记录数量

#### 批量工具

  Tool                     说明
  ------------------------ --------------
  `batch_create_records`   批量创建记录
  `batch_update_records`   批量更新记录
  `batch_delete_records`   批量删除记录

#### 数据表目录工具

`catalog=tables` 时，不再返回建表、改表工具。服务端按当前项目已有表动态生成：

  Tool 形态              说明
  ---------------------- --------------------------------
  `list_tables`          列出当前项目数据表
  `{slug}_list`          查询该表记录
  `{slug}_get`           获取该表单条记录
  `{slug}_create`        在该表创建记录
  `{slug}_update`        更新该表记录
  `{slug}_delete`        删除该表记录
  `{slug}_count`         统计该表记录数

建表、改表、删表仍使用默认引擎目录。表结构变化后，数据表目录的工具列表会随之变化。

引擎目录在 `create_table`、`update_table`、`get_table` 的结果中附带 `api_docs`，说明网页如何用 `/v1` 读写该表。文档中的 Token 只保留占位符，不返回明文。

### 7.4 Tool 参数设计原则

-   不要求模型传入 `project_id`。
-   所有 Tool 自动使用当前 MCP 会话绑定的项目。
-   `table` 使用表 slug 或稳定表 ID。
-   `record_id` 使用记录 ID。
-   查询参数必须有最大数量限制。
-   批量操作必须限制单次数量。
-   对删除、批量删除等破坏性操作，Tool 描述中必须明确说明影响范围。
-   参数 Schema 应明确 required、类型、长度和枚举约束。

### 7.5 MCP 工具结果格式

建议返回结构化内容，并附带简明文本说明。错误时使用稳定错误代码，例如：

-   `AUTHENTICATION_FAILED`
-   `PROJECT_DISABLED`
-   `TABLE_NOT_FOUND`
-   `RECORD_NOT_FOUND`
-   `VALIDATION_ERROR`
-   `RATE_LIMITED`
-   `INTERNAL_ERROR`

### 7.6 MCP 能力边界

MCP 只是数据引擎的另一种访问入口，不是额外的权限系统。

-   MCP 不能访问 Token 所属项目之外的数据。
-   MCP 不能管理管理员密码。
-   MCP 不能创建或查看其他项目的 Token。
-   项目管理能力默认只开放给管理员管理 API。
-   如果未来要允许 Agent 创建表或删除数据，可通过 Token scopes
    或服务端策略限制。

------------------------------------------------------------------------

## 8. 管理 API 设计

管理 API 只接受管理员 Session，不接受普通 Project Token。

基础路径：

``` text
https://chuhai.cyou/admin
```

### 8.1 认证接口

  方法   路径               说明
  ------ ------------------ ------------------
  POST   `/admin/login`     管理员登录
  POST   `/admin/logout`    管理员退出
  GET    `/admin/session`   获取当前登录状态

### 8.2 项目管理

  方法     路径                     说明
  -------- ------------------------ ----------------
  GET      `/admin/projects`        项目列表
  POST     `/admin/projects`        创建项目
  GET      `/admin/projects/{id}`   项目详情
  PATCH    `/admin/projects/{id}`   修改项目
  DELETE   `/admin/projects/{id}`   删除或归档项目

### 8.3 Token 管理

  方法   路径                                             说明
  ------ ------------------------------------------------ ------------
  GET    `/admin/projects/{id}/tokens`                    Token 列表
  POST   `/admin/projects/{id}/tokens`                    创建 Token
  POST   `/admin/projects/{id}/tokens/{tokenId}/revoke`   撤销 Token
  DELETE `/admin/projects/{id}/tokens/{tokenId}`          删除已撤销 Token

Token
创建响应中返回明文。管理页登录后，Token 列表可以解密并复制完整 MCP 地址。对外接口认证仍只使用哈希。

### 8.4 数据管理

  方法   路径                            说明
  ------ ------------------------------- ------------------
  GET    `/admin/projects/{id}/tables`   查看项目的数据表
  GET    `/admin/projects/{id}/logs`     查看项目操作日志

管理 API
可以提供必要的数据检查和维护接口，但不要求本阶段开发完整网页管理界面。

------------------------------------------------------------------------

## 9. 安全要求

### 9.1 必须实现

-   全站 HTTPS。
-   管理员密码安全哈希存储。
-   Project Token 高熵随机生成。
-   Token 明文只展示一次。
-   Token 撤销和过期机制。
-   管理员 Session 安全属性。
-   登录速率限制。
-   API 请求体大小限制。
-   分页和批量数量限制。
-   SQL 参数化查询。
-   JSON 字段与过滤条件校验。
-   项目隔离的自动化测试。
-   错误响应不得泄露数据库连接、密钥或内部堆栈。
-   日志不得记录完整 Token、密码或 Session Cookie。

### 9.2 项目隔离的关键要求

这是整个系统最重要的安全要求之一。

所有数据访问必须遵循：

``` text
请求
  -> 验证 Project Token
  -> 从 Token 记录获取 project_id
  -> 核心服务接收可信 project_id
  -> SQL 查询同时限制 project_id
  -> 返回当前项目的数据
```

不得出现以下情况：

-   只根据客户端提供的项目 ID 查询数据。
-   只根据 table slug 查询记录而不限制项目。
-   允许通过修改 record ID 读取其他项目记录。
-   MCP Tool 接受任意 project_id 并据此切换项目。

### 9.3 删除保护

建议第一版采用以下保护：

-   删除项目默认软删除或归档。
-   删除数据表默认软删除。
-   对批量删除设置数量上限。
-   重要删除操作记录审计日志。
-   预留备份和恢复能力。

------------------------------------------------------------------------

## 10. 非功能需求

### 10.1 性能

第一版建议目标：

-   普通 API 请求在正常负载下保持低延迟。
-   查询接口必须分页。
-   批量接口必须限制最大条数和请求体大小。
-   为常用查询字段提供可扩展索引机制。
-   数据库连接使用连接池。

不应在没有实际负载测试的情况下承诺固定吞吐量或 SLA。

### 10.2 可维护性

-   REST、MCP、Admin API 共用核心业务层。
-   数据库迁移必须版本化。
-   配置通过环境变量或安全配置文件管理。
-   提供健康检查接口。
-   提供结构化日志。
-   重要错误具备 request ID，便于排查。

### 10.3 备份

至少提供：

-   PostgreSQL 定期备份。
-   备份文件保留策略。
-   恢复操作说明。
-   定期进行恢复验证。

------------------------------------------------------------------------

## 11. 部署规划

### 11.1 建议部署组件

``` text
Reverse Proxy (Caddy / Nginx)
          |
          v
Chuhai Data Engine
  |       |        |
 REST    MCP     Admin API
          |
          v
      PostgreSQL
```

### 11.2 环境变量示例

以下为配置名称示例，实际密钥必须由部署环境生成，不得使用示例值上线。

``` env
APP_ENV=production
APP_BASE_URL=https://chuhai.cyou
PORT=3000

DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/chuhai

ADMIN_PASSWORD_HASH=...
SESSION_SECRET=...
TOKEN_HASH_SECRET=...

LOG_LEVEL=info
```

生产环境注意：

-   不要把 `.env` 提交到代码仓库。
-   不要在容器镜像中写入生产密钥。
-   数据库不应直接暴露到公网。
-   定期轮换必要的服务端密钥。
-   生产数据库启用自动备份。

------------------------------------------------------------------------

## 12. 开发阶段与验收标准

### 第一阶段：数据库与核心数据服务

开发内容：

-   数据库 Schema 和迁移。
-   项目、Token、数据表、记录模型。
-   项目隔离上下文。
-   动态表 CRUD。
-   记录 CRUD。
-   分页、过滤和计数。
-   批量操作。

验收标准：

-   可以创建多个项目。
-   每个项目可以创建多个动态数据表。
-   每个表可以保存不同结构的 JSON 数据。
-   项目之间的数据无法互相访问。
-   CRUD 和批量操作均有自动化测试。

### 第二阶段：管理员认证与管理 API

开发内容：

-   单管理员密码初始化。
-   登录、退出和 Session。
-   项目管理接口。
-   Token 创建、查看元数据和撤销。
-   表管理和操作日志查询接口。

验收标准：

-   没有注册功能。
-   只有管理员密码可以登录管理接口。
-   管理员可以创建、禁用和管理多个项目。
-   Token 只在创建时显示明文。
-   被撤销或过期的 Token 无法继续访问。

### 第三阶段：REST API

开发内容：

-   项目身份接口。
-   动态表接口。
-   记录 CRUD。
-   查询、分页、计数。
-   批量操作。
-   统一错误响应和 request ID。

验收标准：

-   程序可以仅凭 Project Token 完成所属项目的数据读写。
-   API 不允许客户端通过传入其他 project_id 越权。
-   所有接口具备参数校验和访问限制。

### 第四阶段：MCP Server

开发内容：

-   MCP Streamable HTTP 入口。
-   Project Token 认证。
-   项目上下文绑定。
-   项目、数据表、记录和批量操作 Tools。
-   Tool 参数 Schema 和错误映射。

验收标准：

-   常见 MCP 客户端能够连接服务。
-   Agent 能列出授权项目的数据表。
-   Agent 能按权限读取、创建、更新和删除记录。
-   MCP 与 REST API 的数据结果一致。
-   MCP 无法跨项目访问数据。

### 第五阶段：部署与安全测试

开发内容：

-   Docker 部署。
-   HTTPS 和反向代理。
-   数据库备份。
-   日志和健康检查。
-   权限、越权和异常请求测试。

验收标准：

-   服务可以稳定部署和重启。
-   备份可以恢复。
-   Token 撤销即时生效或在明确的短缓存周期内生效。
-   通过项目隔离、认证和输入校验测试。

------------------------------------------------------------------------

## 13. 第一版暂不开发的内容

为控制项目复杂度，以下功能不列入第一版范围：

-   用户注册。
-   多用户账号。
-   团队和组织管理。
-   会员或计费系统。
-   公共用户管理界面。
-   独立前端网页管理后台。
-   OAuth 第三方登录。
-   复杂角色权限系统。
-   每个动态数据表创建独立物理 SQL 表。
-   任意 SQL 执行接口。
-   文件对象存储（可在后续按需扩展）。

------------------------------------------------------------------------

## 14. 后续扩展方向

在核心 API 和 MCP 稳定后，可以考虑：

-   只读 Token 和细粒度 scopes。
-   Webhook。
-   文件存储与文件引用。
-   更丰富的 JSONB 查询过滤器。
-   数据导入导出。
-   数据表字段校验增强。
-   操作日志检索和导出。
-   管理网页前端。
-   MCP Resources 和 Prompts。
-   数据库备份管理 API。

所有扩展都应保持单管理员、多项目、项目 Token
隔离的基本架构，不应无必要地引入用户注册系统。

------------------------------------------------------------------------

## 15. 最终交付清单

后端工程交付至少应包括：

1.  可部署的 Chuhai Data Engine 服务。
2.  PostgreSQL 数据库 Schema 与迁移文件。
3.  单管理员初始化和登录认证。
4.  项目管理 API。
5.  Project Token 创建、撤销和验证机制。
6.  动态数据表管理能力。
7.  动态记录 CRUD、查询、分页和批量操作。
8.  完整 REST API。
9.  MCP Streamable HTTP Server。
10. MCP Tools 定义与参数 Schema。
11. 统一错误码和 API 文档。
12. 项目隔离与安全自动化测试。
13. Docker 部署配置和环境变量说明。
14. 数据备份与恢复说明。

## 16. 项目定位总结

**Chuhai Data Engine 是一个供个人使用的、多项目隔离的 API 数据引擎，内置
MCP 服务。**

它不负责建站，也不提供用户注册。管理员只通过一个密码登录管理接口；管理员创建多个项目，并为每个项目签发独立
Token。程序和 AI Agent 使用项目 Token，通过 REST API 或 MCP
访问对应项目的动态数据表。

未来的网页管理界面由现有建站引擎或其他前端项目独立开发，通过管理 API
与数据引擎通信。数据引擎本身应保持独立、稳定、可部署，并将数据隔离和
Token 安全作为最高优先级。
