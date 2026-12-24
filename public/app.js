const $ = (id) => document.getElementById(id);
const narrow = matchMedia('(max-width:740px)');
function fitLandscape() {
  document
    .querySelector('.landscape')
    .setAttribute('viewBox', narrow.matches ? '278 0 460 195' : '0 0 760 195');
}
narrow.addEventListener('change', fitLandscape);
fitLandscape();
const labels = {
  waiting_user: '待澄清',
  waiting_approval: '待确认',
  cancelling: '取消中',
  cancelled: '已取消',
  blocked: '受阻',
  pending: '待处理',
  in_progress: '进行中',
  done: '已完成',
  queued: '排队中',
  running: '执行中',
  completed: '已回复',
  failed: '失败',
  interrupted: '中断，需核查',
  task: '任务',
  ticket: '工单',
  normal: '普通',
  low: '低',
  high: '高',
  candidate: '待确认',
  activeMemory: '已记录',
};
const icons = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  chats: 'M8 20l-5 2 1.4-5A9 9 0 1 1 8 20z M8 10h8M8 14h5',
  work: 'M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8 12h8M8 16h6',
  library: 'M3 4h4v16H3zM10 4h3v16h-3zM16 5l3-1 3 15-3 1z',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  next: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  plus: 'M5 12h14M12 5v14',
  up: 'M12 20V4m-7 7 7-7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 6-6 14 0 20 6-6 6-14 0-20',
  square: 'M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10M8 11l4 4 9-10',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  process: 'M12 3a9 9 0 1 1-9 9M4 8l1-1.5M7.5 4.3l1.3-.5M10 9l5 3-5 3z',
  approval: 'M12 2l10 5v6q-2 6-10 9Q4 19 2 13V7z M9 12l2 2 4-5',
  check: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  flag: 'M5 21V4q4-2 7 0t7 0v10q-4 2-7 0t-7 0',
  ticket: 'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM15 6v2m0 3v2m0 3v2',
  pin: 'M15 3l6 6-3 1-4 5v4l-9-9h4l5-4zM9 15l-6 6',
  more: 'M5 12a1 1 0 1 0 0 .1M12 12a1 1 0 1 0 0 .1M19 12a1 1 0 1 0 0 .1',
  file: 'M6 2h8l5 5v15H5V2zM14 2v6h5M9 12h6M9 16h6',
  memory: 'M12 2Q12 11 2 12Q12 13 12 22Q12 13 22 12Q12 11 12 2Z',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',
};
function icon(key) {
  const i = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({
    width: 19,
    height: 19,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.75,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': true,
  }))
    i.setAttribute(k, v);
  const path = document.createElementNS(i.namespaceURI, 'path');
  path.setAttribute('d', icons[key]);
  i.append(path);
  return i;
}
document.querySelectorAll('[data-icon]').forEach((i) => i.replaceWith(icon(i.dataset.icon)));
for (let n = 0; n < 65; n++) {
  const pine = document.createElementNS('http://www.w3.org/2000/svg', 'use'),
    x = 515 + n * 3.7;
  pine.setAttribute('href', '#pine');
  pine.setAttribute(
    'transform',
    'translate(' +
      x +
      ' ' +
      (116 - n * 0.79 - Math.sin(n * 5) * 4) +
      ') scale(' +
      (0.38 + 0.27 * Math.sin(n * 4) + n / 100) +
      ')',
  );
  $('forest').append(pine);
}
const drawer = $('drawer'),
  modal = $('modal'),
  storage = localStorage,
  uuid = () => crypto.randomUUID();
function node(tag, text = '', cls = '') {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
}
function group(cls, ...children) {
  const n = node('div', '', cls);
  n.append(...children);
  return n;
}
function glyph(key, text = '', cls = '') {
  const el = node('span', '', cls);
  el.append(icon(key), text);
  return el;
}
function btn(label, fn, cls = '', symbol) {
  const b = node('button', label, cls);
  b.type = 'button';
  if (symbol) b.prepend(icon(symbol));
  b.onclick = async () => {
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      error(e.message);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
let notice;
function error(msg = '') {
  if (modal.open) {
    $('modalError').textContent = msg;
    return;
  }
  const e = $('error');
  (drawer.open ? drawer : document.body).append(e);
  clearTimeout(notice);
  e.hidden = !msg;
  e.textContent = msg;
  if (msg) notice = setTimeout(() => (e.hidden = true), 4500);
}
function form(title, fields, submit, action = '保存', intro = '') {
  $('modalTitle').textContent = title;
  $('modalError').textContent = '';
  $('commit').textContent = action;
  const box = $('fields');
  box.replaceChildren();
  if (intro) box.append(node('div', intro, 'rich'));
  for (const [name, label, value = '', options] of fields) {
    const field = node(Array.isArray(options) ? 'select' : options === 'long' ? 'textarea' : 'input');
    field.name = name;
    if (Array.isArray(options)) for (const [v, l] of options) field.add(new Option(l, v));
    else if (options === 'date') field.type = 'date';
    if (options === 'long') field.rows = 4;
    field.value = value ?? '';
    field.required = !['description', 'due_date'].includes(name);
    const row = node('label', label);
    row.append(field);
    box.append(row);
  }
  const key = uuid();
  $('sheet').onsubmit = async (e) => {
    e.preventDefault();
    if ($('commit').disabled) return;
    $('commit').disabled = true;
    $('cancel').disabled = true;
    try {
      await submit(Object.fromEntries(new FormData(e.target)), key);
      modal.close();
    } catch (e) {
      error(e.message);
    } finally {
      $('commit').disabled = false;
      $('cancel').disabled = false;
    }
  };
  modal.showModal();
  (box.querySelector('input,textarea,select') || $('cancel')).focus();
}
$('cancel').onclick = () => modal.close();
$('status').onclick = async () => {
  try {
    const info = await api('executor');
    const options = info.models.map((m) => [m.model, m.model]);
    options.push(['', '恢复文件默认值']);
    form(
      '执行器设置',
      [
        ['model', '模型', info.model, options],
        ['reasoningEffort', '推理强度', info.reasoningEffort, []],
      ],
      async (values) => {
        await api('executor', values.model ? values : { reset: true });
        await sync(true);
      },
      '保存',
      info.locked
        ? '环境变量已指定执行参数，只能查看。'
        : 'Codex · 联网搜索 ' +
            info.webSearch +
            ' · ' +
            (info.custom ? '使用本机设置' : '使用文件默认值') +
            '。保存后下次执行生效。',
    );
    const model = $('fields').querySelector('[name=model]');
    const effort = $('fields').querySelector('[name=reasoningEffort]');
    model.required = false;
    const names = {
      none: '无',
      minimal: '最低',
      low: '低',
      medium: '中',
      high: '高',
      xhigh: '很高',
      max: '最高',
    };
    model.onchange = () => {
      const levels = info.models.find((m) => m.model === model.value)?.efforts || [];
      const current = effort.value || info.reasoningEffort;
      effort.replaceChildren(...levels.map((v) => new Option((names[v] || v) + ' · ' + v, v)));
      if (levels.includes(current)) effort.value = current;
      effort.disabled = !model.value || info.locked;
    };
    model.onchange();
    model.disabled = info.locked;
    if (info.locked) $('commit').textContent = '关闭';
    if (info.locked)
      $('sheet').onsubmit = (e) => {
        e.preventDefault();
        modal.close();
      };
  } catch (e) {
    error(e.message);
  }
};
modal.oncancel = (e) => {
  if ($('commit').disabled) e.preventDefault();
};
const opts = (keys) => keys.map((k) => [k, labels[k]]);
const dateOf = (s) => new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
const stamp = (s) =>
  dateOf(s).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
function relative(s) {
  const d = dateOf(s),
    mins = Math.floor((Date.now() - d) / 60000);
  if (mins >= 0 && mins < 60) return mins ? mins + ' 分钟前' : '刚刚';
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
}
const pages = { overview: '总览', chats: '聊天', work: '工单', library: '资料库' };
const statuses = ['pending', 'in_progress', 'done', 'blocked', 'waiting_user', 'cancelled'];
let state,
  online = false,
  page = 'overview',
  tab = '',
  view = null,
  trail = [],
  seq = 0,
  topic = 2,
  refs = {},
  historyRows = [],
  pending = JSON.parse(storage.pending || 'null'),
  busy = false,
  refreshing,
  searchSeq = 0;
const summary = (text) =>
  (text || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const badge = (s) => node('span', labels[s] || s, 'badge ' + s);
function card(title, meta, preview, open, extra) {
  const b = btn('', open, 'card');
  b.append(title);
  if (preview) b.append(node('span', summary(preview), 'preview'));
  if (extra) b.append(extra);
  if (meta) b.append(meta);
  return b;
}
const byTopic = (n) => state.topics.find((t) => t.id === n);
const byItem = (n) => state.items.find((i) => i.id === n);
const linked = (t) => (t.related ? t.related.split(',').map(Number) : []);
const waiting = (r) => ['waiting_approval', 'waiting_user'].includes(r.status);
function chatCard(t) {
  const row = group('row', glyph('chats', '', 'tile'), node('strong', t.title));
  if (t.pinned) row.append(icon('pin'));
  row.append(node('small', relative(t.updated)));
  const meta = group(
    'meta',
    glyph('chats', t.messages + ' 条消息'),
    glyph('work', linked(t).length + ' 个关联事项'),
  );
  const status = state.waiting.find((r) => r.conversation_id === t.id);
  if (status) meta.append(badge(status.status));
  return card(row, meta, t.preview || '还没有消息', () => openDetail({ kind: 'chat', id: t.id }));
}
function workCard(i) {
  const head = group(
    'row',
    glyph(
      i.kind === 'task' ? 'square' : 'ticket',
      '',
      'tile ' + (i.kind === 'task' ? 'blue' : 'purple'),
    ),
    node(
      'span',
      (i.kind === 'task'
        ? i.delegation && i.delegation !== 'cancelled'
          ? '委派任务'
          : '个人待办'
        : labels[i.kind]) +
        ' #' +
        i.id,
      'sub',
    ),
    badge(['queued', 'cancelling'].includes(i.delegation) ? i.delegation : i.status),
  );
  const meta = group(
    'meta',
    glyph('flag', labels[i.priority] + '优先级', i.priority),
    i.due_date
      ? glyph('calendar', i.due_date + ' 截止')
      : glyph('clock', relative(i.updated_at) + ' 更新', 'end'),
  );
  return card(head, meta, '', () => openDetail({ kind: 'item', id: i.id }), node('strong', i.title));
}
function artifactCard(a) {
  return card(
    group(
      'row',
      glyph('file', '', 'tile blue'),
      node('strong', a.title),
      node('small', 'v' + a.version),
    ),
    null,
    stamp(a.created_at) + ' · ' + (byTopic(a.conversation_id)?.title || '成果'),
    () => openDetail({ kind: 'artifact', id: a.id }),
  );
}
function memoryCard(m) {
  return card(
    group(
      'row',
      glyph('memory', '', 'tile purple'),
      node('strong', m.key),
      badge(m.status === 'active' ? 'activeMemory' : m.status),
    ),
    null,
    m.preview,
    () => openDetail({ kind: 'memory', id: m.id }),
  );
}
const empty = (text) => node('div', text, 'empty');
function list(box, entries, placeholder = '暂无匹配记录') {
  box.replaceChildren(...(entries.length ? entries : [empty(placeholder)]));
}
function dashboard() {
  const d = new Date(),
    h = d.getHours();
  $('greeting').textContent =
    h < 6 ? '夜深了' : h < 12 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
  $('date').textContent = d.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  const topics = state.topics.filter((t) => !t.archived && (t.messages || t.id > 2 || t.pinned));
  list($('chats'), topics.slice(0, 3).map(chatCard), '发送第一条消息，开始聊天');
  list($('items'), state.items.slice(0, 3).map(workCard), '还没有工单或任务');
  const queue =
    state.waiting.filter(waiting).length + state.memories.filter((m) => m.status === 'candidate').length;
  $('stats').replaceChildren(
    ...[
      ['pending', 'clock', 'amber', '待处理'],
      ['in_progress', 'process', 'blue', '进行中'],
      ['waiting_approval', 'approval', 'purple', '待确认'],
      ['done', 'check', 'green', '已完成'],
    ].map(([s, key, color, label]) => {
      const b = btn('', () => (s === 'waiting_approval' ? go('review') : go('work', '全部', s)));
      b.append(
        glyph(key, '', 'tile ' + color),
        node('span', label, 'statLabel'),
        node('b', s === 'waiting_approval' ? queue : state.items.filter((i) => i.status === s).length),
      );
      return b;
    }),
  );
}
for (const key in pages) $('navigation').append(btn(pages[key], () => go(key), '', key));
$('home').onclick = () => go('overview');
$('search').onclick = () => go('search');
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !modal.open) {
    e.preventDefault();
    go('search');
  }
});
function tabs(el, names, selected, select) {
  el.replaceChildren(
    ...names.map((name) => {
      const b = btn(name, () => select(name), selected === name ? 'active' : '');
      b.setAttribute('aria-pressed', selected === name);
      return b;
    }),
  );
}
function go(next, filter, status = '') {
  if (!state) return;
  drawer.close();
  page = next;
  tab = filter || { chats: '最近', library: '工作成果' }[page] || '全部';
  $('workStatus').value = status;
  $('keyword').value = '';
  window.scrollTo(0, 0);
  render();
  if (next === 'search') $('keyword').focus();
}
function render() {
  dashboard();
  $('overview').hidden = page !== 'overview';
  $('page').hidden = page === 'overview';
  [...$('navigation').children].forEach((b, i) =>
    b.classList.toggle('active', Object.keys(pages)[i] === page),
  );
  if (page === 'overview') return;
  $('pageTitle').textContent = pages[page] || { review: '待确认', search: '搜索' }[page];
  const actions = {
    chats: ['新主题', newTopic],
    work: ['新建事项', () => workForm()],
    library: tab === '工作成果' ? null : ['新增记忆', () => memoryForm()],
  };
  const action = actions[page];
  $('pageAction').hidden = !action;
  if (action) {
    $('pageAction').replaceChildren(icon('plus'), action[0]);
    $('pageAction').onclick = action[1];
  }
  const names =
    {
      chats: ['最近', '已置顶', '已归档'],
      work: ['全部', '工单', '任务'],
      library: ['工作成果', '长期记忆', '待确认'],
    }[page] || [];
  tabs($('tabs'), names, tab, (t) => {
    tab = t;
    render();
  });
  $('workStatus').hidden = page !== 'work';
  $('keyword').parentElement.hidden = page === 'review';
  $('keyword').placeholder = page === 'search' ? '搜索聊天记录、工单和资料' : '搜索' + pages[page];
  results();
}
$('workStatus').add(new Option('全部状态', ''));
for (const [v, l] of opts(statuses)) $('workStatus').add(new Option(l, v));
$('workStatus').onchange = () => results();
let delay;
$('keyword').oninput = () => {
  clearTimeout(delay);
  searchSeq++;
  $('results').replaceChildren();
  delay = setTimeout(results, 150);
};
async function results() {
  const token = ++searchSeq,
    box = $('results'),
    q = $('keyword').value.trim().toLowerCase();
  const match = (...fields) => fields.join(' ').toLowerCase().includes(q);
  const rows = [];
  if (page === 'review') {
    for (const r of state.waiting.filter(waiting))
      rows.push(
        card(
          group('row', node('strong', byTopic(r.conversation_id).title), badge(r.status)),
          null,
          r.input,
          () => openDetail({ kind: 'chat', id: r.conversation_id, run: r.id }),
        ),
      );
  }
  if (page === 'chats' || page === 'search') {
    rows.push(
      ...state.topics
        .filter(
          (t) =>
            (page === 'search' ||
              (tab === '已归档' ? t.archived : !t.archived && (tab !== '已置顶' || t.pinned))) &&
            match(t.title, t.preview),
        )
        .map(chatCard),
    );
  }
  if (page === 'work' || page === 'search') {
    rows.push(
      ...state.items
        .filter(
          (i) =>
            (page === 'search' ||
              ((tab === '全部' || labels[i.kind] === tab) &&
                (!$('workStatus').value || i.status === $('workStatus').value))) &&
            match(i.title, i.description, '#' + i.id),
        )
        .map(workCard),
    );
  }
  if (page === 'search' || (page === 'library' && tab === '工作成果'))
    rows.push(...state.artifacts.filter((a) => match(a.title)).map(artifactCard));
  if (page === 'review' || page === 'search' || (page === 'library' && tab !== '工作成果'))
    rows.push(
      ...state.memories
        .filter(
          (m) =>
            (page === 'search' ||
              (m.status === 'candidate') === (page === 'review' || tab === '待确认')) &&
            match(m.key, m.preview),
        )
        .map(memoryCard),
    );
  list(box, rows, page === 'review' ? '目前没有待确认的操作' : '暂无匹配记录');
  if (q && ['search', 'chats'].includes(page)) {
    try {
      const hits = await api('find?q=' + encodeURIComponent(q));
      if (token !== searchSeq) return;
      for (const m of hits) {
        const t = byTopic(m.conversation_id);
        if (!t) continue;
        if (
          page === 'chats' &&
          (tab === '已归档' ? !t.archived : t.archived || (tab === '已置顶' && !t.pinned))
        )
          continue;
        rows.push(
          card(group('row', glyph('search', '', 'tile'), node('strong', t.title)), null, m.preview, () =>
            openDetail({ kind: 'chat', id: t.id, message: m.id }),
          ),
        );
      }
      list(box, rows);
    } catch (e) {
      error(e.message);
    }
  }
}
async function api(path, body, headers = {}) {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    headers: { 'X-Assistant': 'web', 'Content-Type': 'application/json', ...headers },
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (response.status === 401) {
    drawer.close();
    modal.close();
    state = null;
    online = false;
    $('pair').hidden = false;
    $('overview').hidden = $('page').hidden = $('loading').hidden = true;
  }
  if (!response.ok) throw Object.assign(Error(result.error), { status: response.status });
  return result;
}
async function command(command, key = uuid()) {
  const r = await api('commands', { requestId: key, command });
  await sync(true);
  return r;
}
function sync(force = false) {
  if (refreshing) return force ? refreshing.then(() => sync(true)) : refreshing;
  if ((document.hidden && !force) || !$('pair').hidden) return;
  refreshing = (async () => {
    try {
      const next = await api(
        'dashboard' + (!force && online && state ? '?since=' + state.revision : ''),
      );
      if (next.unchanged) return;
      const changed = state?.revision !== next.revision;
      state = next;
      online = true;
      $('loading').hidden = true;
      $('status').textContent =
        state.health.status === 'ready'
          ? '在线 ⚙'
          : state.health.status === 'starting'
            ? '连接中'
            : '模型离线';
      $('status').className = state.health.status;
      $('status').title = ['执行器设置', state.health.model, state.health.reasoningEffort]
        .filter(Boolean)
        .join(' · ');
      render();
      if (
        changed &&
        drawer.open &&
        view?.kind === 'item' &&
        view.progress !== byItem(view.id)?.delegation
      )
        openDetail(view, true);
      if (changed && drawer.open && view?.kind === 'chat') {
        const current = byTopic(topic);
        if (current) {
          $('drawerTitle').textContent = current.title;
          if ($('topic').selectedOptions[0]) $('topic').selectedOptions[0].text = current.title;
        }
        if (view.tab === '对话') await loadChat(false);
      }
      if (pending && !busy) {
        const request = pending;
        const found = await api('requests/' + request.requestId);
        if (!busy && request === pending && found.run?.input === request.text) accepted(request);
        else if (!drawer.open && pending) openDetail({ kind: 'chat', id: request.conversationId ?? 2 });
      }
    } catch (e) {
      online = false;
      $('status').textContent = '离线';
      $('status').className = '';
      if ($('pair').hidden) error('连接已断开，恢复后会自动同步');
    } finally {
      controls();
      refreshing = null;
    }
  })();
  return refreshing;
}
function controls() {
  const locked = busy || !!pending || !online || state?.health.status !== 'ready';
  $('send').disabled = locked;
  $('quickSend').disabled = locked;
  $('pending').hidden = !pending;
  $('retry').disabled = busy || !online;
  $('pendingText').textContent = pending
    ? busy
      ? '正在发送…'
      : '送达状态未知 · ' + pending.text.slice(0, 32)
    : '';
}
function chooseReference(r = {}) {
  refs = r;
  const label = r.artifactVersionId
    ? '成果版本 #' + r.artifactVersionId
    : r.itemId
      ? '事项 #' + r.itemId
      : r.replyToMessageId
        ? '回答 #' + r.replyToMessageId
        : '';
  $('reference').hidden = !label;
  $('reference').replaceChildren(
    '引用 ' + label,
    btn('取消引用', () => {
      chooseReference();
      saveDraft();
    }),
  );
}
function saveDraft() {
  storage['draft:' + topic] = JSON.stringify({ text: $('input').value, refs });
}
function accepted(req) {
  const n = req.conversationId ?? 2,
    k = 'draft:' + n;
  const draft = JSON.parse(storage[k] || 'null');
  if (draft?.text.trim() === req.text && JSON.stringify(draft.refs) === JSON.stringify(req.refs))
    storage[k] = '';
  if (
    topic === n &&
    $('input').value.trim() === req.text &&
    JSON.stringify(req.refs) === JSON.stringify(refs)
  ) {
    $('input').value = '';
    chooseReference();
  }
  if (storage.quickRequest === req.requestId) {
    storage.quickRequest = '';
    storage.quickDraft = '';
    $('quickText').value = '';
    $('web').setAttribute('aria-pressed', 'false');
  }
  pending = null;
  storage.pending = '';
  controls();
}
async function send() {
  if (!pending || busy) return;
  const req = pending;
  busy = true;
  controls();
  try {
    await api('messages', req);
    accepted(req);
    await sync(true);
    if (view?.kind === 'chat' && topic === req.conversationId)
      $('messages').scrollTop = $('messages').scrollHeight;
  } catch (e) {
    if ([400, 404, 409, 413].includes(e.status)) {
      pending = null;
      storage.pending = '';
    }
    error(e.message);
  } finally {
    busy = false;
    controls();
  }
}
function submit(text, conversationId, ref = {}, quick = false) {
  if (!text || busy || pending) return;
  pending = { requestId: uuid(), text, conversationId, refs: ref };
  storage.pending = JSON.stringify(pending);
  if (quick) storage.quickRequest = pending.requestId;
  return send();
}
$('web').onclick = () =>
  $('web').setAttribute('aria-pressed', $('web').getAttribute('aria-pressed') !== 'true');
$('quickText').value = storage.quickDraft || '';
$('quickText').oninput = () => {
  storage.quickDraft = $('quickText').value;
  storage.quickRequest = '';
};
$('quick').onsubmit = (e) => {
  e.preventDefault();
  let text = $('quickText').value.trim();
  if (!text || $('quickSend').disabled) return;
  if ($('web').getAttribute('aria-pressed') === 'true') text = '请联网搜索并附来源：' + text;
  openDetail({ kind: 'chat', id: 2 });
  submit(text, 2, {}, true);
};
$('input').oninput = saveDraft;
$('form').onsubmit = (e) => {
  e.preventDefault();
  if (!$('send').disabled) submit($('input').value.trim(), topic, { ...refs });
};
for (const el of [$('input'), $('quickText')])
  el.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) {
      e.preventDefault();
      el.form.requestSubmit();
    }
  };
$('retry').onclick = send;
$('login').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('pair', {}, { 'X-Pair-Code': $('code').value.trim() });
    $('code').value = '';
    $('pair').hidden = true;
    await sync(true);
  } catch (e) {
    error(e.message);
  }
};
$('resize').onclick = () => {
  drawer.style.width = '';
  drawer.classList.toggle('wide');
};
$('grip').onpointerdown = (e) => {
  e.target.setPointerCapture(e.pointerId);
  e.target.onpointermove = (event) => {
    drawer.style.width = Math.min(innerWidth * 0.96, Math.max(440, innerWidth - event.clientX)) + 'px';
  };
  e.target.onlostpointercapture = () => {
    e.target.onpointermove = null;
  };
};
narrow.addEventListener('change', () => (drawer.style.width = ''));
$('dismiss').onclick = () => drawer.close();
drawer.onclick = (e) => {
  if (e.target === drawer && e.clientX < drawer.getBoundingClientRect().left) drawer.close();
};
drawer.onclose = () => {
  if (!drawer.open) {
    seq++;
    view = null;
    trail = [];
    error();
  }
};
$('back').onclick = () => openDetail(trail.pop(), true);
function openDetail(next, replace = false) {
  if (drawer.open && view && !replace) trail.push(view);
  if (!drawer.open) {
    trail = [];
    drawer.showModal();
  }
  view = next;
  seq++;
  $('back').hidden = !trail.length;
  $('chat').hidden = next.kind !== 'chat';
  $('detail').hidden = !$('chat').hidden;
  $('edit').hidden = next.kind !== 'item';
  if (next.kind === 'chat') {
    topic = next.id;
    $('drawerTitle').textContent = byTopic(topic).title;
    $('topic').replaceChildren(
      ...state.topics.filter((t) => !t.archived || t.id === topic).map((t) => new Option(t.title, t.id)),
    );
    $('topic').value = String(topic);
    const draft = JSON.parse(storage['draft:' + topic] || 'null');
    $('input').value = draft?.text || '';
    chooseReference(draft?.text ? draft.refs : next.refs || {});
    if (draft?.text && next.refs) error('已保留原草稿及引用，请先处理草稿');
    historyRows = [];
    showTab(next.tab || '对话');
  } else loadDetail(next);
}
function showTab(name) {
  view.tab = name;
  seq++;
  tabs($('chatTabs'), ['对话', '关联工单', '成果'], name, showTab);
  $('form').hidden = name !== '对话';
  $('reference').hidden = name !== '对话' || !Object.keys(refs).length;
  $('messages').replaceChildren();
  if (name === '对话') loadChat(true);
  else {
    const work = name === '关联工单';
    const rows = work
      ? linked(byTopic(topic)).map(byItem).filter(Boolean).map(workCard)
      : state.artifacts.filter((a) => a.conversation_id === topic).map(artifactCard);
    const box = group('cards');
    list(box, rows, work ? '还没有关联事项' : '还没有保存的成果');
    $('messages').append(box);
  }
}
function rich(text) {
  const box = node('div', '', 'rich');
  function inline(el, line) {
    let start = 0;
    for (const m of line.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g)) {
      el.append(line.slice(start, m.index));
      if (m[2]) {
        const link = node('a', m[1]);
        link.href = m[2];
        link.rel = 'noopener noreferrer';
        link.target = '_blank';
        el.append(link);
      } else el.append(node(m[3] ? 'strong' : 'code', m[3] || m[4]));
      start = m.index + m[0].length;
    }
    el.append(line.slice(start));
  }
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const code = [];
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]);
      box.append(node('pre', code.join('\n')));
    } else if (
      line.includes('|') &&
      /^\s*\|?\s*:?-{3}/.test(lines[i + 1] || '') &&
      lines[i + 1].includes('|')
    ) {
      const table = node('table');
      const add = (s, tag) => {
        const tr = node('tr');
        for (const part of s
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')) {
          const td = node(tag);
          inline(td, part.trim());
          tr.append(td);
        }
        table.append(tr);
      };
      add(line, 'th');
      i++;
      while (lines[i + 1]?.includes('|')) add(lines[++i], 'td');
      box.append(table);
    } else {
      const el = node(/^#{1,6} /.test(line) ? 'h3' : 'span');
      inline(el, line.replace(/^#{1,6} /, ''));
      box.append(el);
      if (i < lines.length - 1) box.append('\n');
    }
  }
  return box;
}
async function loadChat(reset, earlier = false) {
  const token = ++seq,
    box = $('messages'),
    height = box.scrollHeight,
    top = box.scrollTop;
  const follow = reset || height - top - box.clientHeight < 80;
  const current = view;
  try {
    const before = earlier ? historyRows[0]?.id : undefined;
    const rows = await api(
      'conversations/' + topic + '/messages?limit=50' + (before ? '&before=' + before : ''),
    );
    if (token !== seq) return;
    const map = new Map((reset ? [] : historyRows).map((m) => [m.id, m]));
    for (const m of rows) map.set(m.id, m);
    historyRows = [...map.values()].sort((a, b) => a.id - b.id);
    if (
      (current.message || current.run) &&
      !historyRows.some((m) => m.id === current.message || m.run_id === current.run) &&
      rows.length === 50
    )
      return loadChat(false, true);
    box.replaceChildren();
    if (historyRows.length < byTopic(topic).messages)
      box.append(btn('加载更早的消息', () => loadChat(false, true)));
    if (!historyRows.length) box.append(empty('在这里开始对话'));
    let target;
    for (const m of historyRows) {
      const row = group('message ' + m.role, m.role === 'user' ? m.text : rich(m.text));
      if (m.id === current.message || (!target && m.run_id === current.run)) {
        target = row;
        row.classList.add('focus');
      }
      const contextButton = btn('上下文详情', () => {
        view = { ...current, message: m.id, run: undefined };
        openDetail({ kind: 'context', id: m.run_id });
      });
      if (m.role === 'assistant') {
        row.append(
          group(
            'actions',
            btn('引用', () => {
              chooseReference({ replyToMessageId: m.id });
              saveDraft();
              $('input').focus();
            }),
            btn('转任务', async () => {
              const r = await api('messages', {
                text: '把这条转为任务',
                requestId: uuid(),
                conversationId: m.conversation_id,
                refs: { replyToMessageId: m.id },
              });
              await sync(true);
              await review(r.id);
            }),
            btn('存成果', () =>
              form('保存成果', [['title', '成果标题', summary(m.text).slice(0, 30)]], async (f, k) => {
                const v = await command({ type: 'artifact.save', messageId: m.id, title: f.title }, k);
                openDetail({ kind: 'artifact', id: v.artifact_id });
              }),
            ),
            btn('复制', async () => {
              await navigator.clipboard.writeText(m.text);
              error('已复制');
            }),
            contextButton,
          ),
        );
      } else if (m.status !== 'completed') {
        row.append(node('div', labels[m.status] + (m.error ? ' · ' + m.error : ''), 'label'));
        row.append(contextButton);
        if (waiting(m)) row.append(btn('核对操作', () => review(m.run_id)));
        if (waiting(m) || ['queued', 'running'].includes(m.status))
          row.append(
            btn('取消执行', async () => {
              await api('runs/' + m.run_id + '/cancel', {});
              await sync(true);
            }),
          );
        if (m.delegated_item)
          row.append(btn('查看任务', () => openDetail({ kind: 'item', id: m.delegated_item })));
        if (!m.delegated_item && ['failed', 'interrupted', 'cancelled'].includes(m.status))
          row.append(
            btn('重试执行', () =>
              form(
                '确认重新执行',
                [],
                async (_, key) => {
                  await api('runs/' + m.run_id + '/retry', { requestId: key });
                  await sync(true);
                },
                '重试',
                m.text,
              ),
            ),
          );
      }
      box.append(row);
    }
    if (target && (reset || earlier)) box.scrollTop = target.offsetTop - box.offsetTop - 12;
    else box.scrollTop = earlier ? box.scrollHeight - height + top : follow ? box.scrollHeight : top;
  } catch (e) {
    if (token === seq) error(e.message);
  }
}
$('topic').onchange = () => openDetail({ kind: 'chat', id: Number($('topic').value) }, true);
$('newTopic').onclick = newTopic;
function newTopic() {
  form(
    '新主题',
    [['title', '主题名称']],
    async (f, k) => {
      const result = await command({ type: 'conversation.create', title: f.title }, k);
      openDetail({ kind: 'chat', id: result.id }, true);
    },
    '创建',
  );
}
$('manage').onclick = () => {
  const t = byTopic(topic);
  const fields = [
    ['title', '主题名称', t.title],
    [
      'pinned',
      '排序',
      Number(t.pinned),
      [
        ['0', '按最近活动'],
        ['1', '置顶'],
      ],
    ],
  ];
  if (topic !== 2)
    fields.push([
      'archived',
      '可见范围',
      Number(t.archived),
      [
        ['0', '正常显示'],
        ['1', '归档'],
      ],
    ]);
  form('管理主题', fields, async (f, k) => {
    await command(
      {
        type: 'conversation.update',
        id: t.id,
        title: f.title,
        pinned: f.pinned === '1',
        archived: f.archived === '1',
      },
      k,
    );
    if (f.archived === '1') drawer.close();
    else openDetail({ kind: 'chat', id: t.id }, true);
  });
};
$('library').onclick = () => go('library');
const executionField = [
  'execution',
  '处理方式',
  'personal',
  [
    ['personal', '个人待办 · 自己跟进'],
    ['delegate', '委派助理 · 立即排队执行'],
  ],
];
function workForm(item, kind = 'task', title = '') {
  const fields = item ? [] : [['kind', '类型', kind, opts(['task', 'ticket'])]];
  fields.push(
    ['title', '标题', item?.title || title],
    ['description', '描述', item?.description, 'long'],
    ['priority', '优先级', item?.priority || 'normal', opts(['high', 'normal', 'low'])],
    ['due_date', '截止日期', item?.due_date, 'date'],
  );
  if (item) fields.push(['status', '状态', item.status, opts(statuses)]);
  else fields.push(executionField);
  form(
    item ? '编辑事项' : '新建事项',
    fields,
    async (f, k) => {
      const { execution, ...values } = f;
      const r = await command(
        {
          type: 'item',
          ...(execution === 'delegate' && f.kind === 'task'
            ? { delegate: [f.title, f.description].filter(Boolean).join('\n') }
            : {}),
          args: {
            ...values,
            due_date: f.due_date || null,
            ...(item ? { action: 'update', id: item.id } : { action: 'create' }),
          },
          expectedRevision: item?.revision,
        },
        k,
      );
      if (title && title === $('quickText').value) {
        storage.quickDraft = '';
        $('quickText').value = '';
      }
      openDetail({ kind: 'item', id: r.item.id }, true);
    },
    item ? '保存' : '创建',
  );
  if (!item) {
    const type = $('fields').querySelector('[name=kind]');
    const mode = $('fields').querySelector('[name=execution]');
    type.onchange = () => {
      mode.parentElement.hidden = type.value !== 'task';
      if (type.value !== 'task') mode.value = 'personal';
    };
    type.onchange();
  }
}
$('create').onclick = () => workForm(null, 'ticket');
$('quickTask').onclick = () => workForm(null, 'task', $('quickText').value);
function memoryForm(m) {
  form(
    m ? '纠正记忆' : '新增项目记忆',
    m
      ? [['content', m.key, m.content, 'long']]
      : [
          ['key', '名称'],
          ['content', '内容', '', 'long'],
        ],
    async (f, k) => {
      await command(
        {
          type: 'memory.save',
          ...f,
          key: m?.key ?? f.key,
          previousId: m?.id,
          scope: m?.scope,
          kind: m?.kind,
        },
        k,
      );
      if (m) drawer.close();
    },
  );
}
function renderContext(el, { snapshots, legacy }) {
  if (!snapshots.length && !legacy) {
    el.append(empty('这次执行没有可查看的上下文记录'));
    return;
  }
  const fold = (title, text) => {
    const d = node('details');
    d.append(node('summary', title), node('pre', text));
    return d;
  };
  const entries = (box, list, prompt) => {
    for (const m of list) {
      const title = [
        m.kind + ' #' + m.key,
        m.source,
        m.truncated
          ? (m.length ? '已裁剪' : '未加入') +
            ' ' +
            m.length +
            (m.originalLength ? '/' + m.originalLength : '') +
            ' · ' +
            (m.reason || '原因未记录')
          : m.length + ' 字符',
      ]
        .filter(Boolean)
        .join(' · ');
      if (prompt && m.length) {
        const d = fold(title, prompt.slice(m.start, m.start + m.length));
        if (m.kind === '有效记忆') d.open = true;
        box.append(d);
      } else box.append(node('p', title, 'sub'));
    }
  };
  for (const [i, s] of snapshots.entries()) {
    const used = s.manifest.filter((m) => m.length);
    const count = (kind) => used.filter((m) => m.kind === kind).length;
    const box = group(
      'box trace',
      node(
        'div',
        [
          stamp(s.created_at),
          s.model,
          s.effort && '推理 ' + s.effort,
          s.turn_id ? 'Codex 已接收' : '未确认接收',
        ]
          .filter(Boolean)
          .join(' · '),
        'sub',
      ),
      node('h2', '约 ' + s.estimated_tokens + ' Token · ' + s.chars + ' 字符'),
      node(
        'p',
        '长期记忆 ' +
          count('有效记忆') +
          ' 条 · 历史消息 ' +
          count('最近消息') +
          ' 条 · 裁剪或跳过 ' +
          s.manifest.filter((m) => m.truncated).length +
          ' 条',
        'sub',
      ),
    );
    if (s.prompt) {
      const raw = fold(s.turn_id ? '查看发送原文' : '查看准备好的原文', s.prompt);
      raw.className = 'trace-raw';
      raw.append(
        btn('复制原文', async () => {
          await navigator.clipboard.writeText(s.prompt);
          error('已复制');
        }),
      );
      box.append(raw);
    } else box.append(node('p', '命中敏感或临时内容规则，快照未保存原文。'));
    entries(box, s.manifest, s.prompt);
    if (i === 0) el.append(box);
    else {
      const previous = node('details');
      previous.append(node('summary', '较早的调用 · ' + stamp(s.created_at)), box);
      el.append(previous);
    }
  }
  if (legacy) {
    const box = group(
      'box trace',
      node('h2', '旧版记录'),
      node('p', '当时只保存了引用清单，无法还原原文或估算 Token。', 'sub'),
    );
    entries(box, legacy);
    el.append(box);
  }
  if (snapshots.length)
    el.append(
      node(
        'p',
        '仅统计助理本轮组装的文本。背景正文上限为 18,000 个 UTF-16 单元。每 4 个 ASCII 字符或 1 个其他字符粗估为 1 Token。未计入 Codex 自带的会话历史、系统指令和工具结果，实际用量可能不同。',
        'sub',
      ),
    );
}
async function loadDetail(v) {
  const el = $('item'),
    token = seq;
  el.replaceChildren();
  el.scrollTop = 0;
  $('edit').disabled = true;
  $('drawerTitle').textContent = {
    context: '上下文详情',
    item: '事项详情',
    artifact: '成果详情',
    memory: '记忆详情',
  }[v.kind];
  try {
    if (v.kind === 'context') {
      const data = await api('runs/' + v.id + '/context');
      if (seq === token) renderContext(el, data);
      return;
    }
    if (v.kind === 'item') {
      const { item: i, events, links, delegation: d } = await api('items/' + v.id);
      if (seq !== token) return;
      v.progress = d?.status ?? null;
      const id = i.id;
      $('drawerTitle').textContent = labels[i.kind] + ' #' + id;
      const box = group(
        'box',
        group(
          'row',
          node('h2', i.title),
          badge(['queued', 'cancelling'].includes(d?.status) ? d.status : i.status),
        ),
        node('p', labels[i.priority] + '优先级' + (i.due_date ? ' · 截止 ' + i.due_date : ''), 'sub'),
        rich(i.description || ''),
      );
      const change = async (args) => {
        await command({ type: 'item', args: { ...args, id }, expectedRevision: i.revision });
        openDetail(v, true);
      };
      box.append(
        group(
          'actions',
          btn('编辑', () => workForm(i)),
          btn('添加备注', () =>
            form('添加备注', [['note', '备注', '', 'long']], (f) => change({ action: 'note', ...f })),
          ),
          btn(i.status === 'done' ? '重新打开' : '标记完成', () =>
            change({ action: 'update', status: i.status === 'done' ? 'in_progress' : 'done' }),
          ),
        ),
      );
      const active = ['queued', 'running', 'cancelling'].includes(d?.status);
      if (i.status === 'pending' && !active) {
        box
          .querySelector('.actions')
          .prepend(btn('标为进行中', () => change({ action: 'update', status: 'in_progress' })));
        if (i.kind === 'task')
          box.append(node('p', '待处理表示这条待办还未开始。更改状态不会自动调用助理。', 'sub'));
      }
      const actions = box.querySelector('.actions');
      if (active) {
        actions.replaceChildren();
        if (d.status !== 'cancelling')
          actions.append(
            btn('停止委派', async () => {
              await api('runs/' + d.id + '/cancel', {});
              await sync(true);
            }),
          );
      } else if (i.kind === 'task' && !['done', 'cancelled'].includes(i.status)) {
        actions.prepend(
          btn(d ? '重新委派' : '委派助理', () =>
            form(
              '委派助理',
              [
                [
                  'instructions',
                  '执行要求和期望成果',
                  d?.input || [i.title, i.description].filter(Boolean).join('\n'),
                  'long',
                ],
              ],
              async (f, k) => {
                await command(
                  { type: 'delegate', id, expectedRevision: i.revision, instructions: f.instructions },
                  k,
                );
                openDetail(v, true);
              },
              '确认委派',
              '助理将进行查询、分析并保存文字成果，不会发送消息或操作外部系统。',
            ),
          ),
        );
      }
      if (d) {
        box.append(
          node(
            'p',
            (active ? '当前委派' : '上次委派') +
              ' · ' +
              (d.status === 'completed' ? '已交付' : labels[d.status]) +
              (d.error ? ' · ' + d.error : ''),
            'sub',
          ),
        );
        actions.append(
          btn('查看执行', () => openDetail({ kind: 'chat', id: d.conversation_id, run: d.id })),
        );
      }
      el.append(box);
      const assoc = group('cards');
      const topics = state.topics.filter((t) => linked(t).includes(id));
      for (const t of topics)
        assoc.append(
          btn(
            '聊天 · ' + t.title,
            () =>
              openDetail({
                kind: 'chat',
                id: t.id,
                message: links.find((l) => l.conversation_id === t.id)?.message_id,
              }),
            'card',
            'chats',
          ),
        );
      for (const l of links) {
        const n = l.item_id === id ? l.related_id : l.item_id;
        if (n && byItem(n)) assoc.append(workCard(byItem(n)));
        if (l.artifact_id)
          assoc.append(
            btn(
              '成果 · ' + l.artifact_title + ' v' + l.version,
              () => openDetail({ kind: 'artifact', id: l.artifact_id, version: l.version }),
              'card',
              'file',
            ),
          );
      }
      if (assoc.childElementCount) el.append(node('h3', '关联记录'), assoc);
      el.append(node('h3', '活动记录'));
      const log = group('box');
      for (const e of events.reverse()) {
        const a = JSON.parse(e.data);
        const info = e.action === 'create' ? '已创建' : e.action === 'note' ? a.note : describe(a);
        log.append(node('small', stamp(e.created_at)), node('p', info));
      }
      el.append(log);
      $('edit').disabled = false;
      $('edit').onclick = () => {
        openDetail({
          kind: 'chat',
          id: topics[0]?.id ?? 2,
          refs: { itemId: id, expectedRevision: i.revision },
        });
        $('input').focus();
      };
    } else if (v.kind === 'artifact') {
      const a = await api('artifacts/' + v.id + (v.version ? '/versions/' + v.version : ''));
      if (token !== seq) return;
      const version = node('select');
      version.setAttribute('aria-label', '成果版本');
      for (let n = state.artifacts.find((x) => x.id === v.id).version; n >= 1; n--)
        version.add(new Option('版本 ' + n, n));
      version.value = a.version;
      version.onchange = () => openDetail({ ...v, version: +version.value }, true);
      const actions = group(
        'actions',
        btn('回到原对话', () =>
          openDetail({ kind: 'chat', id: a.conversation_id, message: a.message_id }),
        ),
        btn('引用', () =>
          openDetail({
            kind: 'chat',
            id: a.conversation_id,
            refs: { artifactVersionId: a.id, replyToMessageId: a.message_id },
          }),
        ),
      );
      if (refs.replyToMessageId && refs.replyToMessageId !== a.message_id)
        actions.append(
          btn('更新版本', () =>
            form(
              '保存新版本',
              [],
              async (_, k) => {
                await command(
                  {
                    type: 'artifact.save',
                    messageId: refs.replyToMessageId,
                    artifactId: v.id,
                    expectedVersion: a.version,
                  },
                  k,
                );
                openDetail({ kind: 'artifact', id: v.id }, true);
              },
              '保存',
              '使用已引用的回答 #' + refs.replyToMessageId + ' 更新成果。',
            ),
          ),
        );
      el.append(group('box', group('row', node('h2', a.title), version), actions, rich(a.body)));
      if (a.items.length)
        el.append(
          node('h3', '关联事项'),
          group('cards', ...a.items.map((i) => workCard(byItem(i.item_id)))),
        );
      if (a.sources.length) el.append(node('h3', '资料来源'));
      for (const s of a.sources) {
        const link = node('a', s.url);
        link.href = s.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        el.append(
          group(
            'box',
            node(
              'small',
              { answer_link: '回答链接', open_requested: '请求打开', search: '搜索结果' }[s.evidence] +
                ' · ' +
                stamp(s.created_at),
            ),
            node('br'),
            link,
          ),
        );
      }
    } else {
      const versions = await api('memories/' + v.id + '/history');
      if (token !== seq) return;
      const m = versions.find((m) => m.id === v.id);
      if (!m) throw Error('记忆版本已变化，请刷新');
      const actions = group('actions');
      const reviewMemory = (type, title) =>
        form(
          title,
          [],
          async (_, k) => {
            await command({ type, id: m.id }, k);
            drawer.close();
          },
          title,
          m.content,
        );
      actions.append(
        m.status === 'candidate'
          ? btn('接受', () => reviewMemory('memory.accept', '接受记忆'))
          : btn('纠正', () => memoryForm(m)),
        btn(m.status === 'candidate' ? '拒绝' : '停用', () =>
          reviewMemory('memory.stop', m.status === 'candidate' ? '拒绝候选' : '停用记忆'),
        ),
      );
      el.append(
        group(
          'box',
          node('h2', m.key),
          node('small', { user: '全局', project: '项目' }[m.scope] || m.scope),
          node('p', m.content),
          actions,
        ),
        node('h3', '版本记录'),
      );
      for (const x of versions)
        el.append(
          group(
            'box',
            node(
              'small',
              stamp(x.created_at) +
                ' · ' +
                {
                  active: '生效',
                  candidate: '待确认',
                  superseded: '已替代',
                  accepted: '已接受',
                  archived: '已停用',
                }[x.status],
            ),
            node('p', x.content),
          ),
        );
    }
  } catch (e) {
    if (seq === token) el.textContent = e.message;
  }
}
function describe(a) {
  const fields = {
    title: '标题',
    kind: '类型',
    description: '描述',
    note: '备注',
    priority: '优先级',
    status: '状态',
    due_date: '截止日期',
    id: '事项编号',
  };
  return Object.entries(a)
    .filter(([k, v]) => fields[k] && v !== undefined)
    .map(
      ([k, v]) =>
        fields[k] + '：' + (['status', 'kind', 'priority'].includes(k) ? labels[v] : v || '清空'),
    )
    .join('\n');
}
async function review(runId) {
  const r = await api('runs/' + runId),
    p = r.proposal;
  if (p?.status !== 'pending') return;
  const c = p.command,
    clarify = c.type === 'clarify';
  const fields = clarify
    ? [['itemId', '请选择事项', '', c.choices.map((id) => [id, '#' + id + ' ' + byItem(id)?.title])]]
    : [];
  const transfer =
    !clarify && c.args.action === 'create' && c.args.kind === 'task' && c.refs?.replyToMessageId;
  const lines = clarify ? [] : [describe(transfer ? { ...c.args, title: undefined } : c.args)];
  if (transfer) {
    fields.push(['taskTitle', '任务标题（最多 20 字）', c.args.title]);
    fields.push(executionField, ['instructions', '执行要求（委派时填写）', '', 'long']);
    lines.push('个人待办由你跟进。委派后助理会参考原回复执行，并将文字成果保存到资料库。');
  }
  if (c.refs?.replyToMessageId) lines.push('来源消息 #' + c.refs.replyToMessageId);
  if (c.refs?.artifactVersionId) lines.push('成果版本 #' + c.refs.artifactVersionId);
  if (c.refs?.itemId) lines.push('关联事项 #' + c.refs.itemId);
  form(
    clarify
      ? '确认目标'
      : '确认' + { create: '新建事项', note: '添加备注', update: '更新事项' }[c.args.action],
    fields,
    async (f, k) => {
      await api('runs/' + runId + '/respond', {
        requestId: k,
        proposalId: p.id,
        ...(transfer
          ? {
              taskTitle: f.taskTitle,
              ...(f.execution === 'delegate' ? { delegate: f.instructions } : {}),
            }
          : {}),
        ...(clarify ? { itemId: Number(f.itemId) } : { approve: true, command: c }),
      });
      await sync(true);
    },
    '确认',
    lines.join('\n'),
  );
  if (transfer) {
    const mode = $('fields').querySelector('[name=execution]');
    const instructions = $('fields').querySelector('[name=instructions]');
    mode.onchange = () => {
      instructions.disabled = mode.value !== 'delegate';
      instructions.parentElement.hidden = instructions.disabled;
      if (!instructions.disabled && !instructions.value)
        instructions.value = $('fields').querySelector('[name=taskTitle]').value;
    };
    mode.onchange();
  }
}
document.addEventListener('visibilitychange', () => sync());
window.addEventListener('online', () => sync(true));
async function poll() {
  await sync();
  setTimeout(poll, 2500);
}
controls();
poll();
