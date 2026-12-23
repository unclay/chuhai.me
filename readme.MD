# 出海漂流

个人导航站 + 便签。Cloudflare Workers + 静态资源 + D1（自动开通）。

数据按**项目**隔离。内置导航站继续用公开接口读写默认项目；其他平台用各自 Token 调用同一套 HTTP 接口或 MCP。HTTP 接口默认用 Header 传 Token，特殊情况再用 URL 参数。MCP 可直接把 Token 拼在地址后面。接口和 MCP 都支持读写，日常改数据可以直接走 MCP。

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

建议加成 **Secrets**（加密变量）。普通 Variables 在未开启保留时，会被 `wrangler deploy` 清掉，所以每次重新部署都要再填一遍。仓库已设置 `keep_vars = true`，之后 Dashboard 里配过的 Variables 会保留。

首次请求会自动建空表，并创建默认项目 `default`（本站导航/便签）。登录后台 → **MCP 项目** 可复制默认项目的 MCP 地址，也可新建其他项目。

## 多项目怎么用

| 入口 | 鉴权 | 数据范围 |
|---|---|---|
| 内置站点 `/`、`/notes` | 无 | 默认项目，公开接口 `/api/nav`、`/api/notes` |
| 后台 `/admin` | 管理密码 Cookie | 默认项目内容 + MCP 项目管理 |
| HTTP 接口 `/api/v1/*` | 默认 `Authorization: Bearer <token>`，特殊情况可用 `?token=` | Token 对应的项目，可读写 |
| MCP `/mcp?token=` | URL 上的 Token | Token 对应的项目，可读写 |

后台「MCP 项目」里可以直接复制某个项目的完整 MCP 地址，已经带好 Token。

### Cursor 配置示例

```json
{
  "mcpServers": {
    "chuhai-default": {
      "url": "https://你的域名/mcp?token=cht_你的Token"
    }
  }
}
```

多个平台就配多项，换 Token 就是换项目数据。

### HTTP 接口示例

```bash
curl -H "Authorization: Bearer cht_你的Token" https://你的域名/api/v1/nav

curl -X POST https://你的域名/api/v1/notes \
  -H "Authorization: Bearer cht_你的Token" \
  -H "Content-Type: application/json" \
  -d "{\"content\":\"随手记一条\",\"tags\":[\"备忘\"]}"
```

特殊情况也可以把 Token 放在 URL 上：`/api/v1/nav?token=cht_你的Token`。

`/api/v1` 提供项目信息、导航、分类、链接、便签的读写。

### 动态集合

导航和便签仍用固定表。待办这类自定义数据用集合：先定义字段，再写入记录。MCP 可用 `create_collection`、`create_record`、`list_records` 等工具。

```bash
curl -X POST https://你的域名/api/v1/collections \
  -H "Authorization: Bearer cht_你的Token" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"todos\",\"title\":\"待办\",\"fields\":[{\"name\":\"title\",\"type\":\"text\",\"required\":true},{\"name\":\"kind\",\"type\":\"enum\",\"options\":[\"once\",\"daily\"],\"required\":true},{\"name\":\"due_date\",\"type\":\"date\"},{\"name\":\"done\",\"type\":\"boolean\"},{\"name\":\"done_dates\",\"type\":\"json\"}]}"

curl -X POST https://你的域名/api/v1/collections/todos/records \
  -H "Authorization: Bearer cht_你的Token" \
  -H "Content-Type: application/json" \
  -d "{\"data\":{\"title\":\"背单词\",\"kind\":\"daily\",\"done_dates\":[]}}"
```

## 本地开发

```bash
npm install
npm run build
npm run dev:api
```

另开终端：`npm run dev`

本地 MCP 地址在后台「MCP 项目」里复制，形如 `http://127.0.0.1:8788/mcp?token=cht_...`。
