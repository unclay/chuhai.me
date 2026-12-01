# 出海漂流

个人导航站。前台按分类展示工具卡片，右上角进入后台管理分类与链接。

## 技术栈

- 前端：Vite + React + TypeScript + lucide-react
- API：Cloudflare Pages Functions（Hono）
- 数据库：Cloudflare D1（SQLite）
- 部署：Cloudflare Pages（免费额度）

## 本地开发

### 1. 安装依赖

```bash
npm install
```

### 2. 本地环境变量

项目已提供 `.dev.vars`（已被 gitignore）：

```
ADMIN_PASSWORD=admin123
ADMIN_SECRET=local-dev-secret-change-me
```

### 3. 初始化本地 D1

```bash
npm run db:migrate:local
```

### 4. 启动

先构建并启动 Pages（含 Functions + D1），再开 Vite 前端：

```bash
npm run build
npm run dev:api
```

另开一个终端：

```bash
npm run dev
```

- 前台导航：http://127.0.0.1:5173
- 便签：http://127.0.0.1:5173/notes
- 后台：http://127.0.0.1:5173/admin
- API 由 Vite 代理到 http://127.0.0.1:8788

默认后台密码：`admin123`

改前端后 Vite 会热更新；改 `functions/` 后需重启 `dev:api`（必要时先 `npm run build`）。

## 部署到 Cloudflare Pages

### 1. 创建 D1 数据库

```bash
npx wrangler login
npx wrangler d1 create chuhai-nav
```

把输出的 `database_id` 写进 `wrangler.toml` 里 `[[d1_databases]]` 的 `database_id`。

### 2. 执行远程迁移

```bash
npm run db:migrate:remote
```

### 3. 配置密钥

在 Cloudflare Dashboard → Pages 项目 → Settings → Environment variables，或用 CLI：

```bash
npx wrangler pages secret put ADMIN_PASSWORD --project-name=chuhai-nav
npx wrangler pages secret put ADMIN_SECRET --project-name=chuhai-nav
```

`ADMIN_SECRET` 用一段足够长的随机字符串即可。

### 4. 绑定 D1 并部署

确保 Pages 项目绑定了名为 `DB` 的 D1（`wrangler.toml` 已声明）。然后：

```bash
npm run deploy
```

也可以用 Dashboard 连接 Git：构建命令 `npm run build`，输出目录 `dist`。

### 5. 自定义域名

在 Pages 项目里绑定 `chuhai.me` 即可。

## 后台管理

路径：`/admin`

可管理：

- 便签：内容、标签（逗号/空格分隔，支持筛选；暂无分类）
- 分类：名称、描述、排序
- 链接：所属分类、名称、描述、URL、lucide icon、排序

图标从内置 lucide 名称里选（如 `search` 风格的 `globe`、`sparkles` 等）。

## 目录说明

```
chuhai.me/
  functions/api/[[route]].ts   # Hono API
  migrations/                  # D1 迁移与种子数据
  src/                         # React 前台/后台
  wrangler.toml                # Pages + D1 配置
  .dev.vars                    # 本地密钥（勿提交）
```
