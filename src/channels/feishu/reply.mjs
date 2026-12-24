// Only retry when Feishu explicitly rejects the message format. A timeout can mean it was delivered.
export async function replyMarkdown(client, id, body, uuid) {
  const text = body.replace(/<(?=\s*\/?\s*at\b)/gi, '＜');
  const send = async (msg_type, content) => {
    const result = await client.im.v1.message.reply({
      path: { message_id: id },
      data: { msg_type, content: JSON.stringify(content), uuid },
    });
    if (!result?.data?.message_id) throw Object.assign(Error('未确认送达'), { code: result?.code });
  };
  try {
    await send('post', { zh_cn: { content: [[{ tag: 'md', text }]] } });
  } catch (error) {
    if (Number(error.response?.data?.code ?? error.code) !== 230001) throw error;
    const plain = text
      .replace(/^\|[ :|\-]+\|\s*$/gm, '')
      .replace(/^\|(.+)\|$/gm, '$1')
      .replace(/ \| /g, ' · ')
      .replace(/\*\*/g, '');
    await send('text', { text: plain });
  }
}
