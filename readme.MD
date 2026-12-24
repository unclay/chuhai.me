# Chuhai Data Engine

个人自用、多项目隔离的 API 数据引擎，内置 MCP。自带一个极简管理页。

部署仍使用原来的 Cloudflare Workers + D1 配置：`wrangler.toml` 里绑定名是 `DB`，数据库名是 `chuhai-me`。环境变量继续用 `ADMIN_PASSWORD`、`ADMIN_SECRET`。

## 地址

| 服务 | 路径 |
|---|---|
| 健康检查 | `/health` |
| REST API | `/v1` |
| MCP | `/mcp` |
| 图标 | `/favicon.svg`，源文件 `assets/icon.svg` |
| 管理页 | `/` 或 `/admin` |
| 管理 API | `/admin/*` |

## 本地开发

```bash
npm install
npm run dev
```

默认：`http://127.0.0.1:8788`  
管理页：`http://127.0.0.1:8788/admin`

`.dev.vars` 示例：

```
ADMIN_PASSWORD=admin123
ADMIN_SECRET=local-dev-secret-change-me
```

## 管理接口

```bash
curl -c cookies.txt -X POST http://127.0.0.1:8788/admin/login \
  -H "Content-Type: application/json" \
  -d "{\"password\":\"admin123\"}"

# 登录响应里的 csrf_token，后续写操作放到 X-CSRF-Token
curl -b cookies.txt -X POST http://127.0.0.1:8788/admin/projects \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <csrf_token>" \
  -d "{\"name\":\"Content Sync\",\"slug\":\"content-sync\",\"user_note\":\"同步站点内容\"}"
```

管理页可以创建全局 Token 和项目用表 Token。登录后可以随时复制完整 MCP 地址。撤销后的 Token 可以删除。每个项目只保留最近 10000 条操作日志。

全局 Token 格式为 `chg_...`，用来管理所有项目。项目用表 Token 格式仍为 `ch_...`，只对所属项目有效。

## REST API

```bash
curl -H "Authorization: Bearer ch_..." http://127.0.0.1:8788/v1/project

curl -X POST http://127.0.0.1:8788/v1/tables \
  -H "Authorization: Bearer ch_..." \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Todos\",\"slug\":\"todos\",\"schema\":{\"title\":{\"type\":\"string\",\"required\":true},\"kind\":{\"type\":\"string\"}}}"

curl -X POST http://127.0.0.1:8788/v1/tables/todos/records \
  -H "Authorization: Bearer ch_..." \
  -H "Content-Type: application/json" \
  -d "{\"data\":{\"title\":\"背单词\",\"kind\":\"daily\"}}"
```

## MCP

```json
{
  "mcpServers": {
    "chuhai": {
      "url": "https://你的域名/mcp",
      "headers": {
        "Authorization": "Bearer ch_..."
      }
    }
  }
}
```

管理员使用一个全局 MCP 即可：

```text
/mcp?token=chg_...
```

全局 MCP 可以管项目、管项目表、生成项目用表 Token。用途说明会按数据表自动汇总，建表改表后会更新。你也可以再写一段补充说明。MCP 会先读这些说明和表摘要，自己判断该改哪个项目；操作某个项目的表时，工具参数里要传 `project`，值为项目 slug 或 id。

项目用表 Token 仍可单独创建，给网站或单独 MCP 使用：

```text
/mcp?token=ch_...
/mcp?token=ch_...&catalog=tables
```

`catalog=tables` 会按该项目已建表生成专用工具。每个项目最多 12 张表。建完表后可调用 `get_api_docs` 获取网页读写说明。网站不要写入全局 Token。

## 部署

```bash
npx wrangler deploy
```

如果用 Cloudflare Git 自动部署，构建命令可以留空，也可以继续用原来的 `npm run build`。现在没有前端打包，这个命令只会做类型检查。部署命令保持 `npx wrangler deploy`。

D1 仍按原来的 `[[d1_databases]]` 自动绑定，不用改 database_id。首次请求会自动建新引擎表。旧导航/便签表如果还在库里，不会再被使用。
