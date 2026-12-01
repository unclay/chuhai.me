# 出海漂流

个人导航站 + 便签。适配 Cloudflare 新版统一应用（Workers + 静态资源 + D1）。

## Dashboard 创建应用时怎么填

| 项 | 填什么 |
|---|---|
| 项目名称 | `chuhai-me` |
| 构建命令 | `npm run build` |
| 部署命令 | `npx wrangler deploy` |
| 预览命令 | 保持默认即可（如 `npx wrangler versions upload` / `npx wrangler preview`） |
| 根目录 | `/` |

建好后到项目设置里：

1. **Bindings** → D1，变量名必须是 `DB`（可新建空库）
2. **Variables / Secrets** → `ADMIN_PASSWORD`、`ADMIN_SECRET`
3. 重新部署

首次请求会自动建空表，不用跑迁移。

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

- 前台：http://127.0.0.1:5173
- 便签：http://127.0.0.1:5173/notes
- 后台：http://127.0.0.1:5173/admin
