import type { Core } from './core.ts';

// One card per local conversation. Do not derive counts from the legacy snapshot window.
export function dashboard(core: Core) {
  const topics = core.all(`
    WITH activity AS (
      SELECT conversation_id, count(*) AS messages,max(id) AS last_id
      FROM messages GROUP BY conversation_id
    ), associated AS (
      SELECT DISTINCT m.conversation_id,l.item_id FROM links l JOIN messages m ON m.id=l.message_id
      UNION SELECT r.conversation_id,e.item_id FROM item_events e JOIN runs r ON e.run_id=r.id
      UNION SELECT conversation_id,json_extract(refs,'$.itemId') FROM runs WHERE json_extract(refs,'$.itemId') IS NOT NULL
    )
    SELECT c.id,c.title,coalesce(a.messages,0) messages,coalesce(m.created_at,c.created_at) updated,
      substr(m.text,1,320) preview,m.role,r.status,
      coalesce(json_extract(s.value,'$.pinned'),0) pinned,coalesce(json_extract(s.value,'$.archived'),0) archived,
      (SELECT group_concat(item_id) FROM associated WHERE conversation_id=c.id) related
    FROM conversations c LEFT JOIN activity a ON a.conversation_id=c.id
    LEFT JOIN messages m ON m.id=a.last_id LEFT JOIN runs r ON r.id=m.run_id
    LEFT JOIN settings s ON s.key='topic:'||c.id
    ORDER BY pinned DESC,datetime(updated) DESC,c.id DESC`);
  const items = core.all(`SELECT id,title,kind,status,priority,due_date,updated_at,
    substr(description,1,160) description,
    (SELECT r.status FROM runs r WHERE r.delegated_item=items.id ORDER BY r.rowid DESC LIMIT 1) delegation FROM items
    ORDER BY status IN ('done','cancelled'),priority='high' DESC,due_date IS NULL,due_date,updated_at DESC`);
  const waiting = core.all(`SELECT id,conversation_id,status,substr(input,1,140) input FROM runs
    WHERE status IN ('waiting_user','waiting_approval','running','queued','cancelling') ORDER BY rowid DESC`);
  const artifacts = core.all(`SELECT a.id,a.title,v.version,v.message_id,m.conversation_id,v.created_at
    FROM artifacts a JOIN versions v ON v.artifact_id=a.id JOIN messages m ON m.id=v.message_id
    WHERE v.version=(SELECT max(version) FROM versions WHERE artifact_id=a.id) ORDER BY v.id DESC`);
  const memories = core.all(
    "SELECT id,key,scope,kind,status,substr(content,1,150) preview FROM memories WHERE status IN ('candidate','active') ORDER BY id DESC",
  );
  return { topics, items, waiting, artifacts, memories };
}
