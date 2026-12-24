import { splitTitle } from './task-title.ts';

export const resultOnly =
  '本轮只回答用户所问的结果，不主动附加操作提示、下一步建议、邀约或追问。保留必要的来源和限制说明。仅在无法作答时提出必要的澄清问题。';

type Source = 'personal' | 'group' | 'task' | 'delivery';
type Reply = { source: Source; output: string; title?: string };

// Only strip recognizable closing sentences. Never scan arbitrary substrings for keywords.
const closings = [
  /^发送[「“]任务\s*#?(?:编号|\d+)[」”](?:即可|可)?查看(?:首条)?详情(?:，在查询末尾加「第\s*\d+\s*页」翻页)?$/,
  /^(?:如果|若)(?:你|您)?(?:有需要|需要|愿意)[，, ]*我(?:还|也)?可以(?:再|继续|帮你|帮您|为你|为您|进一步)[^。！？!?；;]{0,80}$/,
  /^(?:还需要我(?:继续)?(?:帮忙|帮你|帮您)|需要我(?:继续|再帮你|再帮您))[^。！？!?；;]{0,50}吗$/,
  /^(?:还有)?(?:其他|其它)问题(?:吗|可以随时问我)$/,
  /^希望(?:以上内容|这)?对(?:你|您)有帮助$/,
];
const verbatim =
  /翻译|转述|原样|原文|逐字|照抄|复述|改写|润色|文案|话术|示例|模板|撰写|写一|邮件|教程|操作步骤|如何查看|怎么查看|下一步|后续建议|translate|verbatim|rewrite/i;

function answerBody(question: string, text: string) {
  if (verbatim.test(question)) return text;
  const lines = text.split('\n');
  let fence = '';
  let protectedEnd = 0;
  for (const [i, line] of lines.entries()) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (!fence && mark) fence = mark;
    else if (fence && mark?.startsWith(fence) && line.trim() === mark) fence = '';
    if (fence || mark || /^(?: {4}|\t|\s*[>|#*+`-]|\s*\d+[.)、])/.test(line)) protectedEnd = i + 1;
  }
  while (lines.length > protectedEnd) {
    const line = lines.at(-1)!;
    if (!line.trim()) {
      lines.pop();
      continue;
    }
    const sentence = line.trimEnd().replace(/[。！？!?]$/, '');
    const start = Math.max(...['。', '！', '？'].map((mark) => sentence.lastIndexOf(mark))) + 1;
    const tail = sentence.slice(start).trim();
    if (/https?:|\[|\||`/i.test(tail) || !closings.some((rule) => rule.test(tail))) break;
    if (start) lines[lines.length - 1] = line.slice(0, start);
    else lines.pop();
  }
  return lines.join('\n').trimEnd();
}

export function prepareReply(source: Source, question: string, raw: unknown): Reply {
  const text = typeof raw === 'string' ? raw.replace(/\r\n?/g, '\n').trimEnd() : '';
  const { output, title } =
    source === 'personal' || source === 'delivery'
      ? splitTitle(text)
      : { output: text, title: undefined };
  // Local task data and deliverables may themselves contain example conversations.
  const body = source === 'personal' || source === 'group' ? answerBody(question, output) : output;
  return { source, output: body, title };
}
