import { requireThat } from './domain.ts';

export function validateTitle(value: unknown) {
  requireThat(
    typeof value === 'string' && !/[\r\n]/.test(value) && value.trim() && [...value.trim()].length <= 20,
    '任务标题应为 1 到 20 个字，不能换行',
  );
  return value.trim();
}

export function splitTitle(output: string) {
  const match = /\n【任务主题】[ \t]*([^\r\n]*)\s*$/u.exec(output);
  if (!match || !output.slice(0, match.index).trim()) return { output };
  const title = match[1].trim();
  return {
    output: output.slice(0, match.index).trimEnd(),
    title:
      title &&
      [...title].length <= 20 &&
      !/https?:|[|<>]|^(标题|任务主题|动作和核心对象|日常交流|以下为.*)$/i.test(title)
        ? title
        : undefined,
  };
}

// Older replies and replies without metadata still work offline.
export function extractTitle(question: string, answer: string) {
  const heading = answer.match(/^#{1,4}\s+(.+)$/m)?.[1];
  const clean = (s: string) =>
    s
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[*#_~\x60]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const clauses = clean(question)
    .split(/[，,。！？!?：:；;]/)
    .map((s) =>
      s
        .trim()
        .replace(
          /^(?:(?:你好|请问|麻烦|请|帮我|帮忙|现在|我想要|我想|我|需要|希望|想要|你|能否|可以|一下|做一个|做个|关于)\s*)+/,
          '',
        ),
    )
    .filter((s) => s && !/^(继续|这个|看看|好的|同意|详细点|再来一次)$/.test(s));
  const action = /对比|比较/.test(question)
    ? '对比'
    : question.match(/调研|分析|整理|修复|调查|优化|设计|查询|制定|总结|评估/)?.[0];
  const subjects = clauses
    .map((s) =>
      s.replace(
        /^(?:(?:调研|分析|整理|对比|比较|修复|调查|优化|设计|查询|制定|总结|评估|一下|下)\s*)+/,
        '',
      ),
    )
    .filter((s) => s.length >= 2);
  const subject =
    subjects.find((s) => !/^有?\d+个|^以下|^要求/.test(s)) ||
    clean(
      heading || answer.split('\n').find((s) => s.trim() && !/^(以下|截至|根据|这里|\|)/.test(s)) || '',
    ) ||
    '跟进聊天事项';
  const title = action && !subject.includes(action) ? action + subject : subject;
  if ([...title].length <= 20) return title;
  const compact = title.replace(
    /(?:的)?(?:具体|详细|相关|分别|包括|主要包括|并且|以及|并给出|重点关注).*$/,
    '',
  );
  if (compact.length >= 5 && [...compact].length <= 20) return compact;
  const words = new Intl.Segmenter('zh', { granularity: 'word' }).segment(title);
  let result = '';
  for (const { segment } of words) {
    if ([...(result + segment)].length > 20) break;
    result += segment;
  }
  return result.trim() || '跟进聊天事项';
}
