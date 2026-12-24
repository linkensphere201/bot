import { Repository, requireThat, id, str, keys, type Data } from './domain.ts';

export const privateText =
  /(?:不要记住|临时|不保存|不要保存|密码|密钥|令牌|password|api[_ -]?key|bearer\s+|sk-[\w-]{12,})/i;

export class Knowledge extends Repository {
  scope(scope = 'project') {
    requireThat(
      typeof scope === 'string' && /^(project|user|conversation:\d+|item:\d+)$/.test(scope),
      '记忆范围无效',
    );
    if (scope.includes(':')) {
      const [kind, n] = scope.split(':');
      this.get(kind === 'item' ? 'items' : 'conversations', Number(n));
    }
    return scope;
  }
  memory(c: Data): Data {
    keys(c, ['type', 'scope', 'key', 'content', 'kind', 'previousId', 'messageId', 'candidate']);
    const scope = this.scope(c.scope),
      key = str(c.key, 120),
      content = str(c.content, 2000);
    const kind = c.kind ?? 'fact';
    requireThat(['fact', 'decision', 'preference', 'procedure'].includes(kind), '记忆类型无效');
    requireThat(!privateText.test(content + ' ' + key), '临时内容或敏感信息不写入记忆');
    if (c.messageId != null) {
      const m = this.get('messages', c.messageId);
      requireThat(
        m.role === 'user' && !privateText.test(m.text) && m.text.includes(content),
        '需要可核对的用户原话',
      );
    }
    const old = this.one(
      "SELECT * FROM memories WHERE scope=? AND key=? AND status='active'",
      scope,
      key,
    );
    if (!c.candidate) {
      requireThat(old?.id === c.previousId, '该记忆已变更，请核对原版本', 409);
      if (old) this.deactivate(old, 'superseded');
    }
    const result = this.write(
      'INSERT INTO memories(scope,key,content,status,previous_id,message_id,kind) VALUES(?,?,?,?,?,?,?)',
      scope,
      key,
      content,
      c.candidate ? 'candidate' : 'active',
      old?.id ?? null,
      c.messageId ?? null,
      kind,
    );
    const mid = Number(result.lastInsertRowid);
    if (!c.candidate) this.write('INSERT INTO recall(rowid,content) VALUES(?,?)', mid, content);
    return this.get('memories', mid);
  }
  deactivate(m: Data, status: string) {
    this.write('UPDATE memories SET status=? WHERE id=?', status, m.id);
    this.write('DELETE FROM recall WHERE rowid=?', m.id);
    this.write("UPDATE summaries SET summary='' WHERE summary<>''");
  }
  review(c: Data) {
    const m = this.get('memories', c.id);
    if (c.type === 'memory.stop') {
      requireThat(['active', 'candidate'].includes(m.status), '已失效', 409);
      this.deactivate(m, 'archived');
      return this.get('memories', m.id);
    }
    requireThat(m.status === 'candidate', '候选已处理', 409);
    const next = this.memory({
      type: 'memory.save',
      key: m.key,
      kind: m.kind,
      content: m.content,
      scope: m.scope,
      previousId: m.previous_id ?? undefined,
      messageId: m.message_id ?? undefined,
    });
    this.deactivate(m, 'accepted');
    return next;
  }
  extract(run: Data) {
    const text = run.input.trim();
    if (privateText.test(text) || text.length > 1500 || /[?？]/.test(text)) return;
    const explicit = text.match(/^(?:请)?记住[，,:： ]+(.+)/);
    const decision = text.match(/^(?:本项目|这个项目|第一阶段)(?:只用|仅用|优先|采用|决定|暂停).+/);
    const preference = /^我(?:更)?(?:喜欢|习惯|偏好)/.test(text);
    if (!explicit && !decision && !preference) return;
    const m = this.one(
      "SELECT id FROM messages WHERE run_id=? AND role='user' ORDER BY id LIMIT 1",
      run.id,
    );
    if (!m || this.one('SELECT id FROM memories WHERE message_id=?', m.id)) return;
    const content = explicit?.[1]?.trim() || text;
    const scope = /^(?:请)?记住[，,:： ]+(?:全局|所有项目)/.test(text) ? 'user' : 'project';
    const key = decision
      ? (text.match(/^.*?(?:优先|采用|只用|仅用|暂停|决定)/)?.[0] ?? text).slice(0, 100)
      : content.slice(0, 100);
    const old = this.one(
      "SELECT * FROM memories WHERE scope=? AND key=? AND status='active'",
      scope,
      key,
    );
    if (old?.content === content) return;
    if (
      this.one(
        "SELECT id FROM memories WHERE status='archived' AND scope=? AND content=? AND message_id=?",
        scope,
        content,
        m.id,
      )
    )
      return;
    return this.memory({
      type: 'memory.save',
      scope,
      key,
      content,
      messageId: m.id,
      kind: decision ? 'decision' : preference ? 'preference' : 'fact',
      candidate: preference || !!old,
    });
  }
  recall(q: string, scopes: string[], status = 'active', before = Number.MAX_SAFE_INTEGER, limit = 50) {
    const terms = q.trim().split(/\s+/).filter(Boolean).slice(0, 8);
    const args: (string | number)[] = [status, before, ...scopes.map((s) => this.scope(s))];
    const tests = terms.map((t) => {
      args.push(t);
      if (status === 'active' && Array.from(t).length >= 3) {
        args.push('"' + t.replaceAll('"', '""') + '"');
        return '(instr(lower(key),lower(?)) OR id IN (SELECT rowid FROM recall WHERE recall MATCH ?))';
      }
      args.push(t);
      return '(instr(lower(key),lower(?)) OR instr(lower(content),lower(?)))';
    });
    return this.all(
      `SELECT * FROM memories WHERE status=? AND id<? AND scope IN (${scopes.map(() => '?')})
      ${tests.length ? ' AND (' + tests.join(' OR ') + ')' : ''} ORDER BY id DESC LIMIT ?`,
      ...args,
      limit,
    );
  }
  capture(runId: string, output: string) {
    const add = (url: string, kind: string, at: string) => {
      try {
        if (!['http:', 'https:'].includes(new URL(url).protocol)) return;
      } catch {
        return;
      }
      this.write(
        'INSERT OR IGNORE INTO sources(run_id,url,evidence,created_at) VALUES(?,?,?,?)',
        runId,
        url,
        kind,
        at,
      );
    };
    const events = this.all(
      "SELECT data,created_at FROM run_events WHERE run_id=? AND json_extract(data,'$.type')='webSearch' ORDER BY id",
      runId,
    );
    for (const { data, created_at } of events) {
      const action = JSON.parse(data).action;
      for (const match of data.matchAll(/https?:\/\/[^"\s<>]+/g))
        add(
          match[0],
          action?.type === 'openPage' && action.url === match[0] ? 'open_requested' : 'search',
          created_at,
        );
    }
    for (const match of output.matchAll(/https?:\/\/[^\s)<>]+/g))
      add(match[0], 'answer_link', new Date().toISOString());
  }
  saveVersion(c: Data) {
    const message = this.get('messages', c.messageId);
    requireThat(
      message.role === 'assistant' &&
        this.one("SELECT id FROM runs WHERE id=? AND status='completed'", message.run_id),
      '只能保存已完成的回答',
    );
    let artifactId = c.artifactId,
      version = 1;
    if (artifactId !== undefined) {
      this.get('artifacts', artifactId);
      version = this.one('SELECT max(version) v FROM versions WHERE artifact_id=?', artifactId)!.v + 1;
      requireThat(c.expectedVersion === version - 1, '成果版本已更新', 409);
    } else
      artifactId = Number(
        this.write('INSERT INTO artifacts(title) VALUES(?)', str(c.title, 200)).lastInsertRowid,
      );
    this.capture(message.run_id, message.text);
    const v = this.write(
      'INSERT INTO versions(artifact_id,version,message_id) VALUES(?,?,?)',
      artifactId,
      version,
      message.id,
    );
    return this.version(Number(v.lastInsertRowid));
  }
  version(n: number) {
    const v = this.get('versions', id(n)),
      m = this.get('messages', v.message_id);
    return {
      ...v,
      conversation_id: m.conversation_id,
      title: this.get('artifacts', v.artifact_id).title,
      body: m.text,
      sources: this.all('SELECT * FROM sources WHERE run_id=?', m.run_id),
      items: this.all('SELECT item_id FROM links WHERE version_id=?', n),
    };
  }
}
