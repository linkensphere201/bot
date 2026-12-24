import { Core } from './core.ts';
import { prepareReply } from './response.ts';
import { ContextBuilder } from './context.ts';
import { CodexRuntime } from './runtime.ts';
import { selectExecutor } from './executor.ts';
import { keys, requireThat } from './domain.ts';

export class Assistant {
  constructor(store, root, options = {}) {
    this.store = store;
    this.core = new Core(store);
    this.context = new ContextBuilder(this.core);
    this.diagnostic = options.diagnostic;
    this.runtime =
      options.runtime ??
      new CodexRuntime(
        root,
        (msg) => {
          this.status = 'disconnected';
          this.lastError = msg;
        },
        options.client,
      );
    this.status = 'starting';
  }
  async start() {
    if (!this.diagnostic) this.store.recover();
    try {
      this.threadId = this.store.get('thread_id');
      if (this.runtime instanceof CodexRuntime)
        this.runtime.override = JSON.parse(this.store.get('executor') || 'null');
      const resumed = await this.runtime.resume(this.threadId);
      this.model = this.runtime.selection?.model ?? resumed;
      this.authenticated = true;
      this.status = 'ready';
      if (!this.diagnostic) this.pump();
    } catch (e) {
      await this.runtime.close();
      this.status = 'error';
      this.lastError = e.message;
      throw e;
    }
  }
  executor(input) {
    const rt = this.runtime;
    requireThat(rt.models?.length && rt.defaults, '执行器暂不可配置', 409);
    const locked = !!(process.env.BOT_MODEL || process.env.BOT_REASONING_EFFORT);
    if (input) {
      requireThat(
        !locked && !this.active && this.status === 'ready',
        '请等待空闲或检查环境变量覆盖',
        409,
      );
      keys(input, ['model', 'reasoningEffort', 'reset']);
      const next =
        input.reset === true ? null : { model: input.model, reasoningEffort: input.reasoningEffort };
      if (next) requireThat(next.model && next.reasoningEffort, '请选择模型及推理强度');
      const selected = selectExecutor(rt.models, rt.defaults, next);
      this.store.set('executor', JSON.stringify(next));
      rt.selection = selected;
      rt.override = next;
      this.model = selected.model;
    }
    return {
      ...rt.selection,
      models: rt.models,
      locked,
      custom: !!rt.override,
      webSearch: rt.defaults.webSearch,
    };
  }
  health() {
    return {
      status: this.status,
      authenticated: !!this.authenticated,
      model: this.model ?? null,
      reasoningEffort: this.runtime.selection?.reasoningEffort ?? null,
      threadId: this.threadId ?? null,
      error: this.lastError ?? null,
    };
  }
  submit(input) {
    const run = this.core.submit(input, this.status === 'ready' && !this.stopping);
    this.pump();
    return run;
  }
  pump() {
    if (this.active || this.diagnostic || this.stopping || this.status !== 'ready') return;
    const run = this.store.next();
    if (!run) return;
    this.active = run.id;
    this.working = this.execute(run).finally(() => {
      this.active = null;
      queueMicrotask(() => this.pump());
    });
    return this.working;
  }
  async execute(run) {
    const { store, core } = this;
    const runId = run.id;
    let proposal, choices;
    try {
      store.running(runId, this.threadId);
      store.event(runId, 'started', {});
      const snapshot = this.context.capture(run, this.model, this.runtime.selection?.reasoningEffort);
      const outcome = await this.runtime.start(snapshot.prompt, {
        bound: (turn) =>
          store.transaction(() => {
            store.turn(runId, turn);
            core.write('UPDATE context_snapshots SET turn_id=? WHERE id=?', turn, snapshot.id);
            core.write('INSERT INTO steps(run_id,turn_id,model) VALUES(?,?,?)', runId, turn, this.model);
          }),
        event: (item) => store.event(runId, 'item/completed', item),
        tool: (callId, args) => {
          const result = core.tool(runId, callId, args);
          if (result.proposal) {
            if (proposal && JSON.stringify(proposal) !== JSON.stringify(result.proposal))
              throw Error('请逐项确认操作');
            proposal = result.proposal;
          }
          if (result.choices) choices = result.choices;
          store.event(runId, 'tool', { action: args.action, proposed: !!result.proposal });
          return result;
        },
      });
      store.transaction(() => {
        if (store.run(runId).status === 'cancelling') {
          store.finish(
            runId,
            run.delegated_item || outcome.status === 'interrupted' ? 'cancelled' : 'interrupted',
            null,
            run.delegated_item ? '委派已停止，未保存成果' : '取消期间已停止，未提交提案',
          );
          return;
        }
        if (outcome.status !== 'completed') {
          store.finish(runId, 'failed', null, outcome.error ?? outcome.status);
          return;
        }
        const reply = prepareReply(run.delegated_item ? 'delivery' : 'personal', run.input, outcome.output);
        if (run.delegated_item) {
          const delivered = /^【已交付】\s*\n/.test(reply.output.trimStart());
          const body = reply.output
            .trim()
            .replace(/^【(?:已交付|受阻)】\s*/, '')
            .trim();
          if (!delivered || !body) {
            store.finish(
              runId,
              'failed',
              body || null,
              body ? '未确认交付，请查看回复并补充要求' : '未收到交付内容',
            );
            return;
          }
          store.finish(runId, 'completed', body);
          const message = core.one("SELECT id FROM messages WHERE run_id=? AND role='assistant'", runId);
          const task = core.get('items', run.delegated_item);
          const version = core.saveVersion({ messageId: message.id, title: task.title });
          core.write(
            'INSERT INTO links(item_id,message_id,version_id) VALUES(?,?,?)',
            task.id,
            message.id,
            version.id,
          );
          store.event(runId, 'completed', { itemId: task.id, versionId: version.id });
          return;
        }
        core.capture(runId, reply.output);
        if (choices || proposal) {
          core.propose(
            runId,
            choices ? { type: 'clarify', choices } : proposal,
            choices ? 'waiting_user' : 'waiting_approval',
          );
          store.event(runId, 'waiting', {});
          return;
        }
        if (!reply.output.trim()) {
          store.finish(runId, 'failed', null, '未收到最终答复');
          return;
        }
        let output = reply.output;
        core.nameDefaultTopic(run, output, reply.title);
        if (reply.title) store.event(runId, 'task_title', { title: reply.title });
        let memory;
        store.db.exec('SAVEPOINT extract');
        try {
          memory = core.extract(run);
          store.db.exec('RELEASE extract');
        } catch {
          store.db.exec('ROLLBACK TO extract; RELEASE extract');
          store.event(runId, 'memory_failed', {});
          output += '\n记忆未保存，请手动核对。';
        }
        if (memory)
          output +=
            '\n\n' +
            (memory.status === 'active'
              ? memory.scope === 'user'
                ? '已记录全局记忆'
                : '已记录项目记忆'
              : '待确认记忆') +
            ' #' +
            memory.id +
            ' · ' +
            memory.content;
        store.finish(runId, 'completed', output);
        store.event(runId, 'completed', {});
      });
      try {
        this.context.summarize(run.conversation_id);
      } catch {
        store.event(runId, 'summary_failed', {});
      }
    } catch (e) {
      store.finish(runId, 'interrupted', null, e.message);
      this.status = 'error';
      this.lastError = e.message;
    }
  }
  async cancel(id) {
    const run = this.core.cancel(id);
    if (this.active === id && run.status === 'cancelling') await this.runtime.interrupt();
    return run;
  }
  async close() {
    this.stopping = true;
    await this.runtime.close();
    await this.working;
    this.status = 'stopped';
  }
}
