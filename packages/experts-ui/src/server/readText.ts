/** The text of `stream`, or `null` once it passes `maxBytes`, reading no further. */
export const readText = async (
  stream: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<string | null> => {
  if (!stream) return '';
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
};
