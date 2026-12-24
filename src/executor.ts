import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { requireThat, keys, type Data } from './domain.ts';

export function executorDefaults(root: string) {
  const local = join(root, 'executor.json');
  const file = existsSync(local) ? local : join(root, 'executor.example.json');
  const config = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  keys(config, ['provider', 'model', 'reasoningEffort', 'webSearch']);
  requireThat(
    config.provider === 'codex' &&
      typeof config.model === 'string' &&
      config.model.trim() &&
      typeof config.reasoningEffort === 'string' &&
      ['live', 'cached', 'disabled'].includes(config.webSearch),
    'executor.json 配置无效',
  );
  return config;
}

export function catalog(models: Data[]) {
  return models.map((m) => ({
    model: String(m.model),
    efforts: (m.supportedReasoningEfforts?.map((e: Data) => e.reasoningEffort) ?? [
      m.defaultReasoningEffort || 'low',
    ]) as string[],
    isDefault: !!m.isDefault,
  }));
}

export function selectExecutor(
  models: ReturnType<typeof catalog>,
  config: Data,
  override: Data | null,
  env = process.env,
) {
  const model = env.BOT_MODEL || override?.model || config.model;
  const effort = env.BOT_REASONING_EFFORT || override?.reasoningEffort || config.reasoningEffort;
  const selected =
    model === 'auto'
      ? (models.find((m) => m.isDefault) ?? models[0])
      : models.find((m) => m.model === model);
  requireThat(selected, '未找到可用模型，请检查执行器设置');
  requireThat(selected.efforts.includes(effort), '当前模型不支持所选推理强度');
  return { model: selected.model, reasoningEffort: effort };
}
