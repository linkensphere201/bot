// Reuses the exact application database, project cwd, and saved Codex thread.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { Assistant } from '../src/assistant.mjs';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const lock = createServer();
await new Promise((resolve, reject) => {
  lock.once('error', reject);
  lock.listen(18787, '127.0.0.1', resolve);
});
const store = new Store(join(root, '.local/assistant.sqlite'));
const prompt = process.argv.slice(2).join(' ');
const assistant = new Assistant(store, root, { diagnostic: !prompt });
try {
  await assistant.start();
  console.log(JSON.stringify(assistant.health()));

  if (prompt) {
    const run = assistant.submit({ requestId: randomUUID(), text: prompt });
    assistant.pump();
    const deadline = Date.now() + 330000;
    while (Date.now() < deadline) {
      const current = store.run(run.id);
      if (!['queued', 'running'].includes(current.status)) {
        console.log(JSON.stringify(current, null, 2));
        if (current.status !== 'completed') process.exitCode = 1;
        break;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (['queued', 'running'].includes(store.run(run.id).status)) throw new Error('验证等待超时');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await assistant.close();
  store.close();
  lock.close();
}
