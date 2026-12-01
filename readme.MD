# 出海漂流

个人导航站 + 便签。Cloudflare Workers + 静态资源 + D1（自动开通）。

## 创建应用时怎么填

| 项 | 填什么 |
|---|---|
| 项目名称 | `chuhai-me` |
| 构建命令 | `npm run build` |
| 部署命令 | `npx wrangler deploy` |
| 预览命令 | 保持默认 |
| 根目录 | `/` |

依赖里已锁定 **wrangler ≥ 4.45**。部署时会按 `wrangler.toml` 里的 `[[d1_databases]]` **自动创建并绑定 D1**，不用手动贴 `database_id`，也不用在控制台再点一次 Bindings。

仍需在项目环境变量里配置：

- `ADMIN_PASSWORD`
- `ADMIN_SECRET`

首次请求会自动建空表。

## 本地开发

```bash
npm install
npm run build
npm run dev:api
```

另开终端：`npm run dev`
