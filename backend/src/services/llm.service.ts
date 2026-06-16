import OpenAI from 'openai';
import { getSettings } from '../db/index.js';

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail: 'auto' | 'high' } };

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string | ContentPart[];
}

function makeClient(settings: Record<string, string>): OpenAI {
  return new OpenAI({
    baseURL: settings.base_url || 'https://api.openai.com/v1',
    apiKey: settings.api_key || 'no-key',
  });
}

export async function describeImageWithVisionModel(
  imageDataUrl: string,
  visionModel: string,
  settings: Record<string, string>
): Promise<string> {
  const client = makeClient(settings);
  const res = await client.chat.completions.create({
    model: visionModel,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'Analyze this image thoroughly. Transcribe all visible text, tables, data, code, charts, or structured information exactly as shown. Describe all visual elements in detail.',
          },
          { type: 'image_url', image_url: { url: imageDataUrl, detail: 'high' } },
        ],
      },
    ] as OpenAI.Chat.ChatCompletionMessageParam[],
    max_tokens: 4096,
  });
  return res.choices[0]?.message?.content ?? '[No description generated]';
}

export async function* streamChat(messages: ChatMessage[]): AsyncGenerator<string> {
  const s = getSettings();
  const client = makeClient(s);

  const response = await client.chat.completions.create({
    model: s.model || 'gpt-4o-mini',
    temperature: parseFloat(s.temperature ?? '0.7'),
    stream: true,
    messages: [
      { role: 'system', content: s.system_prompt || 'You are a helpful assistant.' },
      ...messages,
    ] as OpenAI.Chat.ChatCompletionMessageParam[],
  });

  for await (const chunk of response) {
    const delta = chunk.choices[0]?.delta?.content ?? '';
    if (delta) yield delta;
  }
}

export interface ToolCallResult {
  id: string;
  name: string;
  arguments: string;
}

// Stream như streamChat nhưng hỗ trợ tool/function calling.
// Gom dần các mảnh tool_call theo index, đẩy content qua onDelta.
// Trả về toàn bộ content + danh sách tool call đã hoàn chỉnh.
export async function streamChatCompletion(
  messages: ChatMessage[],
  opts: { onDelta: (delta: string) => void; tools?: unknown[]; toolChoice?: 'auto' | 'none' }
): Promise<{ content: string; toolCalls: ToolCallResult[] }> {
  const s = getSettings();
  const client = makeClient(s);

  const response = await client.chat.completions.create({
    model: s.model || 'gpt-4o-mini',
    temperature: parseFloat(s.temperature ?? '0.7'),
    stream: true,
    tools: opts.tools as OpenAI.Chat.ChatCompletionTool[] | undefined,
    tool_choice: opts.tools ? (opts.toolChoice ?? 'auto') : undefined,
    messages: [
      { role: 'system', content: s.system_prompt || 'You are a helpful assistant.' },
      ...messages,
    ] as OpenAI.Chat.ChatCompletionMessageParam[],
  });

  let content = '';
  const acc: Record<number, { id: string; name: string; args: string }> = {};

  for await (const chunk of response) {
    const delta = chunk.choices[0]?.delta;
    if (!delta) continue;
    if (delta.content) {
      content += delta.content;
      opts.onDelta(delta.content);
    }
    for (const tc of delta.tool_calls ?? []) {
      const idx = tc.index ?? 0;
      acc[idx] ??= { id: '', name: '', args: '' };
      if (tc.id) acc[idx].id = tc.id;
      if (tc.function?.name) acc[idx].name = tc.function.name;
      if (tc.function?.arguments) acc[idx].args += tc.function.arguments;
    }
  }

  const toolCalls = Object.values(acc)
    .filter((t) => t.name)
    .map((t) => ({ id: t.id, name: t.name, arguments: t.args }));
  return { content, toolCalls };
}
