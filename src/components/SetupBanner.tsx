type Props = {
  adminConfigured: boolean
  dbConfigured?: boolean
}

export function SetupBanner({ adminConfigured, dbConfigured = true }: Props) {
  if (adminConfigured && dbConfigured) return null

  return (
    <div className="setup-banner" role="status">
      <strong>站点尚未完成配置</strong>
      <ul>
        {!dbConfigured && <li>D1 数据库未就绪（绑定名应为 <code>DB</code>）</li>}
        {!adminConfigured && (
          <li>
            请到 Cloudflare 项目 <code>Settings → Variables and Secrets</code> 配置
            <code>ADMIN_PASSWORD</code>、<code>ADMIN_SECRET</code>（建议用 Secrets），保存后重新部署
          </li>
        )}
      </ul>
    </div>
  )
}
