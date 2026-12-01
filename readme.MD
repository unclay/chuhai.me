# 出海漂流

个人导航站 + 便签。Cloudflare 新版统一应用（Workers + 静态资源 + D1）。

## 创建应用时怎么填

| 项 | 填什么 |
|---|---|
| 项目名称 | `chuhai-me` |
| 构建命令 | `npm run build` |
| 部署命令 | `npx wrangler deploy` |
| 预览命令 | 保持默认 |
| 根目录 | `/` |

## 部署后点选绑定（不用改代码贴 ID）

1. 打开项目 → **Settings → Bindings**
2. 添加 **D1**，Variable name 填 **`DB`**，新建空库或选已有库
3. 添加环境变量：`ADMIN_PASSWORD`、`ADMIN_SECRET`
4. 重新部署一次

仓库里的 `wrangler.toml` **故意不写**生产 `database_id`，避免假 ID 把部署搞挂；库在控制台绑定即可。首次请求会自动建空表。

## 本地开发

```bash
npm install
npm run build
npm run dev:api
```

另开终端：`npm run dev`

- 前台：http://127.0.0.1:5173
- 便签：`/notes`
- 后台：`/admin`
