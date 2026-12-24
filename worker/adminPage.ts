export const ADMIN_PAGE = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>数据引擎管理</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon.ico">
</head>
<body bgcolor="#ffffff" text="#000000">
  <h1>数据引擎管理</h1>
  <p id="msg"></p>
  <hr>

  <div id="loginBox">
    <h2>登录</h2>
    <form id="loginForm">
      <p>管理密码 <input id="password" type="password" required></p>
      <p><button type="submit">登录</button></p>
    </form>
  </div>

  <div id="appBox" hidden>
    <p><button id="logoutBtn" type="button">退出登录</button></p>
    <hr>

    <h2>全局 Token</h2>
    <p>管理员用一个全局 MCP 管理所有项目。管某个项目的表时要带项目 key（slug）。不要把全局 Token 写进网站。</p>
    <form id="globalTokenForm">
      <p>Token 名称 <input id="globalTokenName" value="admin"></p>
      <p><button type="submit">创建全局 Token</button></p>
    </form>
    <p id="newGlobalMcp"></p>
    <table border="1" cellpadding="6" cellspacing="0">
      <thead>
        <tr>
          <th>名称</th>
          <th>前缀</th>
          <th>状态</th>
          <th>最近使用</th>
          <th>MCP 地址</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody id="globalTokenRows"></tbody>
    </table>
    <hr>

    <h2>新建项目</h2>
    <form id="projectForm">
      <p>名称 <input id="projectName" required></p>
      <p>标识 slug <input id="projectSlug" required placeholder="content-sync"></p>
      <p>补充说明 <input id="projectDesc" placeholder="可选。强调这个项目特别用来做什么"></p>
      <p>用途说明会按数据表自动汇总。这里只写你要强调的补充。</p>
      <p><button type="submit">创建项目</button></p>
    </form>
    <hr>

    <h2>项目列表</h2>
    <table border="1" cellpadding="6" cellspacing="0">
      <thead>
        <tr>
          <th>名称</th>
          <th>slug</th>
          <th>用途说明</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody id="projectRows"></tbody>
    </table>

    <div id="detailBox" hidden>
      <hr>
      <h2 id="detailTitle">项目详情</h2>
      <p id="projectAutoDesc"></p>
      <form id="projectDescForm">
        <p>补充说明 <input id="projectDetailDesc" placeholder="可选。强调这个项目特别用来做什么"></p>
        <p>
          <button type="submit">保存补充说明</button>
          <button id="refreshProjectDescBtn" type="button">按数据表重新汇总</button>
        </p>
      </form>
      <p>
        <button id="disableBtn" type="button">禁用 / 启用</button>
        <button id="deleteProjectBtn" type="button">删除项目</button>
      </p>

      <h3>用表 Token</h3>
      <p>给网站或单独 MCP 使用。这个 Token 只能访问当前项目，适合读写该项目的数据表。</p>
      <form id="tokenForm">
        <p>Token 名称 <input id="tokenName" value="default"></p>
        <p><button type="submit">创建用表 Token</button></p>
      </form>
      <p id="newToken"></p>
      <p id="newMcp"></p>
      <table border="1" cellpadding="6" cellspacing="0">
        <thead>
          <tr>
            <th>名称</th>
            <th>前缀</th>
            <th>状态</th>
            <th>最近使用</th>
            <th>MCP 地址</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody id="tokenRows"></tbody>
      </table>

      <h3>数据表</h3>
      <p>每个项目最多 12 张表。建表改表用全局 MCP，并传入项目 key。用表 Token 可复制数据表 MCP。</p>
      <table border="1" cellpadding="6" cellspacing="0">
        <thead>
          <tr>
            <th>名称</th>
            <th>slug</th>
            <th>说明</th>
          </tr>
        </thead>
        <tbody id="tableRows"></tbody>
      </table>

      <h3>操作日志</h3>
      <table border="1" cellpadding="6" cellspacing="0">
        <thead>
          <tr>
            <th>时间</th>
            <th>来源</th>
            <th>动作</th>
            <th>结果</th>
          </tr>
        </thead>
        <tbody id="logRows"></tbody>
      </table>
    </div>
  </div>

  <script>
    let csrf = '';
    let current = null;
    const plainTokens = {};

    const msg = document.getElementById('msg');
    const loginBox = document.getElementById('loginBox');
    const appBox = document.getElementById('appBox');
    const detailBox = document.getElementById('detailBox');

    function show(text) { msg.textContent = text || ''; }

    function mcpUrl(token, catalog) {
      const url = location.origin + '/mcp?token=' + encodeURIComponent(token);
      return catalog === 'tables' ? url + '&catalog=tables' : url;
    }

    function globalMcpCell(token) {
      const wrap = document.createElement('div');
      const line = document.createElement('p');
      line.textContent = mcpUrl(token) + ' ';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '复制全局 MCP';
      btn.onclick = () => copyText(mcpUrl(token), '全局 MCP 地址');
      line.appendChild(btn);
      wrap.appendChild(line);
      return wrap;
    }

    async function copyText(text, label) {
      try {
        await navigator.clipboard.writeText(text);
        show('已复制' + (label || ' MCP 地址'));
      } catch (err) {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', '');
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
        show('已复制' + (label || ' MCP 地址'));
      }
    }

    function copyButton(token, catalog) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isTables = catalog === 'tables';
      btn.textContent = isTables ? '复制数据表 MCP' : '复制引擎 MCP';
      btn.onclick = () => copyText(mcpUrl(token, catalog), isTables ? '数据表 MCP 地址' : '引擎 MCP 地址');
      return btn;
    }

    function mcpAddressCell(token) {
      const wrap = document.createElement('div');
      const engine = document.createElement('p');
      engine.textContent = '引擎：' + mcpUrl(token) + ' ';
      engine.appendChild(copyButton(token));
      const tables = document.createElement('p');
      tables.textContent = '数据表：' + mcpUrl(token, 'tables') + ' ';
      tables.appendChild(copyButton(token, 'tables'));
      wrap.appendChild(engine);
      wrap.appendChild(tables);
      return wrap;
    }

    async function api(path, options = {}) {
      const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
      if (csrf && options.method && options.method !== 'GET') headers['X-CSRF-Token'] = csrf;
      const res = await fetch(path, Object.assign({ credentials: 'include' }, options, { headers }));
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error((data.error && data.error.message) || ('请求失败 ' + res.status));
      }
      return data.data;
    }

    function setAuthed(ok) {
      loginBox.hidden = ok;
      appBox.hidden = !ok;
      if (!ok) {
        current = null;
        detailBox.hidden = true;
      }
    }

    async function refreshSession() {
      const data = await api('/admin/session');
      if (data.csrf_token) csrf = data.csrf_token;
      setAuthed(!!data.authenticated);
      if (data.authenticated) {
        await loadGlobalTokens();
        await loadProjects();
      }
    }

    async function loadGlobalTokens() {
      const data = await api('/admin/global-tokens');
      const rows = document.getElementById('globalTokenRows');
      rows.innerHTML = '';
      data.tokens.forEach((token) => {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td></td><td></td><td></td><td></td><td></td><td></td>';
        tr.children[0].textContent = token.name;
        tr.children[1].textContent = token.token_prefix;
        tr.children[2].textContent = token.status;
        tr.children[3].textContent = token.last_used_at || '-';
        if (token.status === 'active' && token.token) {
          tr.children[4].appendChild(globalMcpCell(token.token));
        } else if (token.status === 'active') {
          tr.children[4].textContent = '无法还原完整地址，请重新创建';
        } else {
          tr.children[4].textContent = '-';
        }
        if (token.status === 'active') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = '撤销';
          btn.onclick = async () => {
            if (!confirm('撤销后该全局 Token 立即失效，确认？')) return;
            await api('/admin/global-tokens/' + token.id + '/revoke', { method: 'POST', body: '{}' });
            show('全局 Token 已撤销');
            await loadGlobalTokens();
          };
          tr.children[5].appendChild(btn);
        } else if (token.status === 'revoked') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = '删除';
          btn.onclick = async () => {
            if (!confirm('删除后这条 Token 记录会从列表中移除，确认？')) return;
            try {
              await api('/admin/global-tokens/' + token.id, { method: 'DELETE' });
              show('全局 Token 已删除');
              await loadGlobalTokens();
            } catch (err) {
              show(err.message);
            }
          };
          tr.children[5].appendChild(btn);
        }
        rows.appendChild(tr);
      });
    }

    async function loadProjects() {
      const data = await api('/admin/projects');
      const rows = document.getElementById('projectRows');
      rows.innerHTML = '';
      data.projects.forEach((project) => {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td></td><td></td><td></td><td></td><td></td>';
        tr.children[0].textContent = project.name;
        tr.children[1].textContent = project.slug;
        tr.children[2].textContent = project.purpose || project.description || '尚未汇总用途说明';
        tr.children[3].textContent = project.status;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = '管理';
        btn.onclick = () => openProject(project);
        tr.children[4].appendChild(btn);
        rows.appendChild(tr);
      });
    }

    async function openProject(project, keepNewToken) {
      current = project;
      detailBox.hidden = false;
      document.getElementById('detailTitle').textContent = project.name + ' / ' + project.slug;
      document.getElementById('projectAutoDesc').textContent = '用途说明：' + (project.description || '尚未汇总');
      document.getElementById('projectDetailDesc').value = project.user_note || '';
      if (!keepNewToken) {
        document.getElementById('newToken').textContent = '';
        document.getElementById('newMcp').textContent = '';
      }
      const [tokens, tables, logs] = await Promise.all([
        api('/admin/projects/' + project.id + '/tokens'),
        api('/admin/projects/' + project.id + '/tables'),
        api('/admin/projects/' + project.id + '/logs'),
      ]);
      const tokenRows = document.getElementById('tokenRows');
      tokenRows.innerHTML = '';
      tokens.tokens.forEach((token) => {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td></td><td></td><td></td><td></td><td></td><td></td>';
        tr.children[0].textContent = token.name;
        tr.children[1].textContent = token.token_prefix;
        tr.children[2].textContent = token.status;
        tr.children[3].textContent = token.last_used_at || '-';
        const plain = token.token || plainTokens[token.id];
        if (token.status === 'active' && plain) {
          tr.children[4].appendChild(mcpAddressCell(plain));
        } else if (token.status === 'active') {
          tr.children[4].textContent = '旧 Token 无法还原完整地址，请重新创建';
        } else {
          tr.children[4].textContent = '-';
        }
        if (token.status === 'active') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = '撤销';
          btn.onclick = async () => {
            if (!confirm('撤销后该 Token 立即失效，确认？')) return;
            delete plainTokens[token.id];
            await api('/admin/projects/' + project.id + '/tokens/' + token.id + '/revoke', { method: 'POST', body: '{}' });
            show('Token 已撤销');
            await openProject(current);
          };
          tr.children[5].appendChild(btn);
        } else if (token.status === 'revoked') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = '删除';
          btn.onclick = async () => {
            if (!confirm('删除后这条 Token 记录会从列表中移除，确认？')) return;
            try {
              delete plainTokens[token.id];
              await api('/admin/projects/' + project.id + '/tokens/' + token.id, { method: 'DELETE' });
              show('Token 已删除');
              await openProject(current);
            } catch (err) {
              show(err.message);
            }
          };
          tr.children[5].appendChild(btn);
        }
        tokenRows.appendChild(tr);
      });
      const tableRows = document.getElementById('tableRows');
      tableRows.innerHTML = '';
      tables.tables.forEach((table) => {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td></td><td></td><td></td>';
        tr.children[0].textContent = table.name;
        tr.children[1].textContent = table.slug;
        tr.children[2].textContent = table.description || '';
        tableRows.appendChild(tr);
      });
      const logRows = document.getElementById('logRows');
      logRows.innerHTML = '';
      logs.logs.forEach((log) => {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td></td><td></td><td></td><td></td>';
        tr.children[0].textContent = log.created_at;
        tr.children[1].textContent = log.source;
        tr.children[2].textContent = log.action;
        tr.children[3].textContent = log.success ? '成功' : (log.error_code || '失败');
        logRows.appendChild(tr);
      });
    }

    document.getElementById('loginForm').onsubmit = async (e) => {
      e.preventDefault();
      show('');
      try {
        const data = await api('/admin/login', {
          method: 'POST',
          body: JSON.stringify({ password: document.getElementById('password').value }),
        });
        csrf = data.csrf_token;
        document.getElementById('password').value = '';
        setAuthed(true);
        await loadGlobalTokens();
        await loadProjects();
        show('登录成功');
      } catch (err) {
        show(err.message);
      }
    };

    document.getElementById('logoutBtn').onclick = async () => {
      await api('/admin/logout', { method: 'POST', body: '{}' });
      csrf = '';
      setAuthed(false);
      show('已退出');
    };

    document.getElementById('globalTokenForm').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const data = await api('/admin/global-tokens', {
          method: 'POST',
          body: JSON.stringify({ name: document.getElementById('globalTokenName').value }),
        });
        const box = document.getElementById('newGlobalMcp');
        box.innerHTML = '';
        box.appendChild(globalMcpCell(data.token.token));
        await loadGlobalTokens();
        show('全局 Token 已创建');
      } catch (err) {
        show(err.message);
      }
    };

    document.getElementById('projectForm').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/admin/projects', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('projectName').value,
            slug: document.getElementById('projectSlug').value,
            user_note: document.getElementById('projectDesc').value,
          }),
        });
        e.target.reset();
        await loadProjects();
        show('项目已创建');
      } catch (err) {
        show(err.message);
      }
    };

    document.getElementById('tokenForm').onsubmit = async (e) => {
      e.preventDefault();
      if (!current) return;
      try {
        const data = await api('/admin/projects/' + current.id + '/tokens', {
          method: 'POST',
          body: JSON.stringify({ name: document.getElementById('tokenName').value }),
        });
        plainTokens[data.token.id] = data.token.token;
        document.getElementById('newToken').textContent = '请立即保存 Token（只显示一次）：' + data.token.token;
        const newMcp = document.getElementById('newMcp');
        newMcp.innerHTML = '';
        newMcp.appendChild(mcpAddressCell(data.token.token));
        await openProject(current, true);
      } catch (err) {
        show(err.message);
      }
    };

    document.getElementById('projectDescForm').onsubmit = async (e) => {
      e.preventDefault();
      if (!current) return;
      try {
        current = (await api('/admin/projects/' + current.id, {
          method: 'PATCH',
          body: JSON.stringify({ user_note: document.getElementById('projectDetailDesc').value }),
        })).project;
        await loadProjects();
        await openProject(current, true);
        show('补充说明已保存');
      } catch (err) {
        show(err.message);
      }
    };

    document.getElementById('refreshProjectDescBtn').onclick = async () => {
      if (!current) return;
      try {
        current = (await api('/admin/projects/' + current.id + '/refresh-description', {
          method: 'POST',
          body: '{}',
        })).project;
        await loadProjects();
        await openProject(current, true);
        show('用途说明已按数据表重新汇总');
      } catch (err) {
        show(err.message);
      }
    };

    document.getElementById('disableBtn').onclick = async () => {
      if (!current) return;
      const next = current.status === 'active' ? 'disabled' : 'active';
      current = (await api('/admin/projects/' + current.id, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      })).project;
      await loadProjects();
      await openProject(current);
      show('项目状态已更新');
    };

    document.getElementById('deleteProjectBtn').onclick = async () => {
      if (!current || !confirm('删除项目后其 Token 将失效，确认？')) return;
      await api('/admin/projects/' + current.id, { method: 'DELETE' });
      detailBox.hidden = true;
      current = null;
      await loadProjects();
      show('项目已删除');
    };

    refreshSession().catch((err) => show(err.message));
  </script>
</body>
</html>
`
