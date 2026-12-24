// Only task fields enter local replies. No private context goes to the group model.
const labels = {
  pending: '待处理',
  in_progress: '进行中',
  done: '已完成',
  blocked: '受阻',
  waiting_user: '待澄清',
  cancelled: '已取消',
};
const execution = {
  queued: '排队中',
  running: '执行中',
  cancelling: '取消中',
  completed: '已交付',
  failed: '失败',
  interrupted: '中断',
  cancelled: '已取消',
};
const priorities = { normal: '普通', high: '高', low: '低' };
const select =
  "SELECT i.id,i.title,i.description,i.status,i.priority,i.due_date,i.updated_at, (SELECT status FROM runs WHERE delegated_item=i.id ORDER BY rowid DESC LIMIT 1) AS execution FROM items i WHERE i.kind='task'";
const time = (value) =>
  new Date(value).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(0, 16);
const icons = {
  pending: '⏳',
  in_progress: '🔄',
  done: '✅',
  blocked: '⚠️',
  waiting_user: '❓',
  cancelled: '⛔',
};
const taskNumber = (id) => String(id).padStart(2, '0');
function summary(row, table = false, showDue = false) {
  const state = row.execution
    ? '委派' + execution[row.execution]
    : row.status === 'pending'
      ? '未委派'
      : '个人待办';
  const number = '`' + taskNumber(row.id) + '` ';
  const title = row.title
    .replace(/\s+/g, ' ')
    .replaceAll('|', '｜')
    .replace(/([\\*_[\]~`])/g, '\\$1');
  const status = icons[row.status] + ' ' + labels[row.status];
  if (table) {
    const cells = [number + title, status, state];
    if (showDue) cells.push(row.due_date || '—');
    return '| ' + cells.join(' | ') + ' |';
  }
  return (
    number + '**' + title + '**\n\n' + status + ' · ' + state + (row.due_date ? ' · 截止 ' + row.due_date : '')
  );
}

export function taskAnswer(core, question) {
  const q = question.trim().replace(/[？?！!。]+$/, '');
  const id = q.match(/[#＃]\s*(\d+)|任务\s*(?:编号|第)?\s*(\d+)(?:号)?/);
  const task = /任务|待办|委派进度|^\/tasks?\b/i.test(q);
  if (!task && !(id && /进度|进展|状态|详情|完成|怎么样|^[#＃]\s*\d+$/.test(q))) return null;
  if (/修改|删除|取消任务|标记|标为|新建|创建|开始执行|重新委派/.test(q))
    return '这个群只支持查询任务。请在 Web 中执行变更。';
  if (id) {
    const n = Number(id[1] ?? id[2]);
    if (!Number.isSafeInteger(n)) return '任务编号无效。';
    const row = core.one(select + ' AND i.id=?', n);
    if (!row) return '未找到任务 `' + taskNumber(n) + '`。';
    const notes = core.all(
      "SELECT json_extract(data,'$.note') note FROM item_events WHERE item_id=? AND action='note' ORDER BY id DESC LIMIT 3",
      n,
    );
    return [
      summary(row),
      '优先级 ' + priorities[row.priority] + ' · 更新于 ' + time(row.updated_at) + '（北京时间）',
      row.description && '任务描述\n' + row.description,
      ...notes.map((x) => '备注 · ' + x.note),
    ]
      .filter(Boolean)
      .join('\n');
  }
  const search =
    q.match(
      /^(?:搜索任务|查找任务|任务搜索|\/tasks?\s+search)\s*[:：]?\s*(.+?)(?:\s+第\s*\d+\s*页)?$/i,
    )?.[1] ?? '';
  if (
    !search &&
    !/进度|进展|状态|当前|目前|待办|哪些|什么任务|多少|所有|全部|完成|待处理|进行中|受阻|列表|清单|汇总|概览|看看|查看|查询|列出|有什么|怎么样|^任务$|^\/tasks?\b/i.test(
      q,
    )
  )
    return null;
  const page = Number(q.match(/第\s*(\d+)\s*页/)?.[1] ?? 1);
  const status = search ? '' : (Object.keys(labels).find((k) => q.includes(labels[k])) ?? '');
  const open = !search && !status && /未完成|没完成|尚未结束/.test(q);
  const where =
    " AND (?='' OR i.status=?) AND (?=0 OR i.status NOT IN ('done','cancelled')) AND instr(lower(i.title),lower(?))";
  const args = [status, status, +open, search];
  const total = core.one("SELECT count(*) n FROM items i WHERE i.kind='task'" + where, ...args).n;
  if (!total) return '没有符合条件的任务。';
  const pages = Math.ceil(total / 10);
  if (page < 1 || page > pages) return '共有 ' + pages + ' 页，请指定有效页码。';
  const rows = core.all(
    select +
      where +
      " ORDER BY i.status IN ('done','cancelled'),i.updated_at DESC,i.id DESC LIMIT 10 OFFSET ?",
    ...args,
    (page - 1) * 10,
  );
  const showDue = rows.some((row) => row.due_date);
  return [
    '📋 **任务进度 · 共 ' + total + ' 项**' + (pages > 1 ? ' · 第 ' + page + '/' + pages + ' 页' : ''),
    '',
    '| 任务 | 状态 | 执行 |' + (showDue ? ' 截止 |' : ''),
    '| --- | --- | --- |' + (showDue ? ' --- |' : ''),
    ...rows.map((row) => summary(row, true, showDue)),
    '',
    '发送「任务 ' + taskNumber(rows[0].id) + '」查看首条详情' +
      (page < pages ? '，在查询末尾加「第 ' + (page + 1) + ' 页」翻页' : ''),
  ].join('\n');
}
