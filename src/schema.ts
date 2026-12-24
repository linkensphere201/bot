import type { DatabaseSync } from 'node:sqlite';

// v0 is the original seven-table schema. All additions are transactional.
export function migrate(db: DatabaseSync) {
  db.exec('PRAGMA foreign_keys=ON');
  const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
  if (version === 4) return;
  if (![0, 1, 2, 3].includes(version)) throw Error('未知数据库版本，拒绝降级');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (version === 0)
      db.exec(`
      CREATE TABLE conversations(id INTEGER PRIMARY KEY,title TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO conversations(id,title) VALUES(1,'历史对话'),(2,'日常交流');
      ALTER TABLE runs ADD COLUMN conversation_id INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE runs ADD COLUMN payload TEXT;
      ALTER TABLE runs ADD COLUMN refs TEXT NOT NULL DEFAULT '{}';
      ALTER TABLE runs ADD COLUMN retry_of TEXT REFERENCES runs(id);
      ALTER TABLE messages ADD COLUMN conversation_id INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE messages ADD COLUMN reply_to_id INTEGER REFERENCES messages(id);
      CREATE INDEX message_topic ON messages(conversation_id,id);
      CREATE INDEX run_progress ON run_events(run_id,id);
      ALTER TABLE items ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
      CREATE INDEX item_history ON item_events(item_id,id);
      CREATE TABLE operations(id TEXT PRIMARY KEY,payload TEXT NOT NULL,result TEXT NOT NULL,run_id TEXT REFERENCES runs(id),created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE proposals(id TEXT PRIMARY KEY,run_id TEXT REFERENCES runs(id),command TEXT NOT NULL,expires INTEGER NOT NULL,status TEXT NOT NULL);
      CREATE UNIQUE INDEX pending_proposal ON proposals(run_id) WHERE status='pending';
      CREATE TABLE steps(id INTEGER PRIMARY KEY,run_id TEXT REFERENCES runs(id),turn_id TEXT UNIQUE,model TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE artifacts(id INTEGER PRIMARY KEY,title TEXT NOT NULL);
      CREATE TABLE versions(id INTEGER PRIMARY KEY,artifact_id INTEGER NOT NULL REFERENCES artifacts(id),version INTEGER NOT NULL,
        message_id INTEGER NOT NULL REFERENCES messages(id),created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(artifact_id,version));
      CREATE TABLE sources(id INTEGER PRIMARY KEY,run_id TEXT REFERENCES runs(id),url TEXT NOT NULL,evidence TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(run_id,url));
      CREATE TABLE links(item_id INTEGER NOT NULL REFERENCES items(id),message_id INTEGER REFERENCES messages(id),
        version_id INTEGER REFERENCES versions(id),related_id INTEGER REFERENCES items(id),CHECK(item_id<>related_id));
      CREATE TABLE memories(id INTEGER PRIMARY KEY,scope TEXT NOT NULL,key TEXT NOT NULL,content TEXT NOT NULL,
        status TEXT NOT NULL,previous_id INTEGER REFERENCES memories(id),message_id INTEGER REFERENCES messages(id),
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,kind TEXT NOT NULL);
      CREATE UNIQUE INDEX active_key ON memories(scope,key) WHERE status='active';
      CREATE VIRTUAL TABLE recall USING fts5(content,tokenize='trigram');
      CREATE TABLE contexts(run_id TEXT PRIMARY KEY REFERENCES runs(id),manifest TEXT NOT NULL);
      CREATE TABLE summaries(conversation_id INTEGER PRIMARY KEY REFERENCES conversations(id),through_id INTEGER,summary TEXT NOT NULL);
    `);
    if (version < 2)
      db.exec(`
      CREATE TABLE context_snapshots(id INTEGER PRIMARY KEY,run_id TEXT NOT NULL REFERENCES runs(id),
        turn_id TEXT UNIQUE,model TEXT,manifest TEXT NOT NULL,prompt TEXT,estimated_tokens INTEGER NOT NULL,
        chars INTEGER NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE INDEX snapshots_run ON context_snapshots(run_id,id);
      PRAGMA user_version=2;
    `);
    if (version < 3)
      db.exec('ALTER TABLE context_snapshots ADD COLUMN effort TEXT; PRAGMA user_version=3;');
    db.exec(`
      ALTER TABLE runs ADD COLUMN delegated_item INTEGER REFERENCES items(id);
      CREATE INDEX task_runs ON runs(delegated_item);
      CREATE UNIQUE INDEX active_task ON runs(delegated_item)
        WHERE delegated_item IS NOT NULL AND status IN ('queued','running','cancelling');
      PRAGMA user_version=4;`);
    if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('迁移后存在无效关联');
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
