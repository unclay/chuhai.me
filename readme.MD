# 出海漂流

个人导航站 + 便签。前台展示分类链接，另有便签页；右上角进后台管理。

## 技术栈

- 前端：Vite + React + TypeScript + lucide-react
- API：Cloudflare Pages Functions（Hono）
- 数据库：Cloudflare D1（SQLite，首次请求自动建空表）
- 部署：Cloudflare Pages

## 推荐：Dashboard 导入部署（不用跑迁移命令）

1. 把代码推到 GitHub / GitLab
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → 导入仓库
3. 构建设置：
   - Build command：`npm run build`
   - Build output directory：`dist`
4. **Settings → Bindings** 里加 D1：
   - Variable name：`DB`
   - 选「Create new」建一个空库即可（不用自己执行 SQL）
5. **Settings → Environment variables**（Production）加：
   - `ADMIN_PASSWORD`：后台密码
   - `ADMIN_SECRET`：一长串随机字符（签 Cookie 用）
6. 保存后重新部署一次

打开站点：`/` 导航、`/notes` 便签、`/admin` 后台。库是空的，内容全在后台填。

> `wrangler.toml` 里的 `database_id` 占位不影响 Dashboard 绑定；用界面绑 `DB` 即可。

## 本地开发

```bash
npm install
npm run build
npm run dev:api
```

另开终端：

```bash
npm run dev
```

本地密钥在 `.dev.vars`。可选：`npm run db:migrate:local`（不跑也行，API 会自动建表）。

- 前台：http://127.0.0.1:5173
- 便签：http://127.0.0.1:5173/notes
- 后台：http://127.0.0.1:5173/admin  
  默认密码见 `.dev.vars` 的 `ADMIN_PASSWORD`

## 后台能管什么

- 便签：内容、标签（逗号/空格分隔，可筛选）
- 链接：分类、名称、描述、URL、icon、排序
- 分类：名称、描述、排序
