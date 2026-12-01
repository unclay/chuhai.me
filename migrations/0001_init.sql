CREATE TABLE categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'link',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

CREATE INDEX idx_links_category ON links(category_id);
CREATE INDEX idx_categories_sort ON categories(sort_order);
CREATE INDEX idx_links_sort ON links(category_id, sort_order);

INSERT INTO categories (id, name, description, sort_order) VALUES
  (1, '关键词研究', '选词是出海 SEO 的第一步，也是最值得花时间的一步。', 1),
  (2, '域名与网站尽调', '起名、买域名、看站、买外链——出手之前，先把底细查清楚。', 2);

INSERT INTO links (category_id, name, description, url, icon, sort_order) VALUES
  (1, '需求翻译器', '把中文需求翻成可搜索的英文关键词表达', 'https://translate.google.com', 'languages', 1),
  (1, '关键词拓展', '从一个种子词挖出长尾与变体', 'https://ads.google.com/home/tools/keyword-planner/', 'waypoints', 2),
  (1, '谷歌趋势查询', '看关键词热度走势与地区兴趣', 'https://trends.google.com', 'trending-up', 3),
  (1, '关键词规划工具', '估算搜索量、竞争度与出价建议', 'https://ads.google.com/home/tools/keyword-planner/', 'gem', 4),
  (1, '关键词难度查询', '评估排名难度，筛出值得做的词', 'https://ahrefs.com/keyword-difficulty', 'chart-column', 5),
  (1, '竞争对手分析', '拆解对手站点的流量与关键词布局', 'https://ahrefs.com', 'swords', 6),
  (1, '搜索意图分析', '判断信息/导航/交易意图，对齐内容形态', 'https://www.google.com', 'scan-search', 7),
  (2, '网站起名 AI', '用 AI 快速生成可用的品牌与站名', 'https://namelix.com', 'sparkles', 1),
  (2, '域名批量查询', '一次查多个域名是否可注册', 'https://instantdomainsearch.com', 'globe', 2),
  (2, '站点出词', '从竞品站点反推关键词与主题', 'https://ahrefs.com/keywords-explorer', 'radar', 3);
