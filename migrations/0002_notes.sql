CREATE TABLE notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE note_tags (
  note_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  PRIMARY KEY (note_id, tag_id),
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE INDEX idx_notes_updated ON notes(updated_at DESC);
CREATE INDEX idx_note_tags_tag ON note_tags(tag_id);
CREATE INDEX idx_tags_name ON tags(name);

INSERT INTO notes (id, content, created_at, updated_at) VALUES
  (1, '先把关键词研究工具串起来，选词比写文更决定结果。', datetime('now'), datetime('now')),
  (2, '域名尽调别急着买，先查历史站点和外链质量。', datetime('now'), datetime('now'));

INSERT INTO tags (id, name) VALUES
  (1, 'SEO'),
  (2, '域名'),
  (3, '碎碎念');

INSERT INTO note_tags (note_id, tag_id) VALUES
  (1, 1),
  (1, 3),
  (2, 2),
  (2, 3);
