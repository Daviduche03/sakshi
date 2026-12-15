const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export type ChatWidgetType =
  | 'case'
  | 'token-chart'
  | 'price-changes'
  | 'actor'
  | 'findings'
  | 'holders'
  | 'exit';

/**
 * A widget returned by the chat backend. `data` carries the payload the
 * widget component renders; unknown fields are tolerated so flat payloads
 * from the backend can be passed through as `data` by the panel.
 */
export interface ChatWidget {
  type: ChatWidgetType;
  data?: any;
  [key: string]: any;
}

export type ChatAction =
  | { type: 'openCase'; caseId: string; tab?: string }
  | { type: 'switchTab'; tab: string }
  | { type: 'navigate'; path: string };

export interface ChatReasoningStep {
  tool: string;
  summary: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: ChatReasoningStep[];
  widgets?: ChatWidget[];
  actions?: ChatAction[];
  /** Raw mid-stream error message; the panel renders it as a muted note. */
  errorNote?: string;
}

export interface ChatResponse {
  reply: string;
  reasoning: ChatReasoningStep[];
  widgets: ChatWidget[];
  actions: ChatAction[];
}

export interface ChatStreamHandlers {
  onReasoning?: (step: ChatReasoningStep) => void;
  onDelta?: (text: string) => void;
  onWidgets?: (widgets: ChatWidget[]) => void;
  onActions?: (actions: ChatAction[]) => void;
}

/**
 * Thrown when the backend sends an SSE `error` event mid-stream. Carries the
 * partial reply assembled from deltas so far, so callers can keep it on
 * screen and append a note instead of discarding the streamed text.
 */
export class ChatStreamError extends Error {
  readonly reply: string;
  readonly reasoning: ChatReasoningStep[];
  readonly widgets: ChatWidget[];
  readonly actions: ChatAction[];

  constructor(
    message: string,
    partial: {
      reply?: string;
      reasoning?: ChatReasoningStep[];
      widgets?: ChatWidget[];
      actions?: ChatAction[];
    } = {},
  ) {
    super(message);
    this.name = 'ChatStreamError';
    this.reply = partial.reply ?? '';
    this.reasoning = partial.reasoning ?? [];
    this.widgets = partial.widgets ?? [];
    this.actions = partial.actions ?? [];
  }
}

/**
 * POST /api/chat and consume the SSE stream. Events:
 * `reasoning` {tool,summary} · `delta` {text} · `widgets` {widgets} ·
 * `actions` {actions} · `done` {reply} · `error` {error}.
 *
 * Pre-stream validation failures come back as plain JSON `{error}` — those
 * throw a regular `Error`. An SSE `error` event throws `ChatStreamError`
 * with the partial reply attached. Resolves with the assembled response
 * (reply from `done`, falling back to accumulated deltas).
 */
export async function streamChatMessage(
  caseId: string | null | undefined,
  messages: ChatMessage[],
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
): Promise<ChatResponse> {
  const res = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify({
      caseId: caseId ?? null,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    }),
    signal,
  });

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    const json = await res.json().catch(() => ({}));
    throw new Error((json as any).error ?? `request failed (${res.status})`);
  }
  if (!res.ok) throw new Error(`request failed (${res.status})`);
  if (!res.body) throw new Error('Chat stream unavailable');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  let doneReply: string | undefined;
  let reasoning: ChatReasoningStep[] = [];
  let widgets: ChatWidget[] = [];
  let actions: ChatAction[] = [];

  const processFrame = (frame: string) => {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of frame.split(/\r\n|\n|\r/)) {
      if (!line || line.startsWith(':')) continue;
      const idx = line.indexOf(':');
      const field = idx >= 0 ? line.slice(0, idx) : line;
      let value = idx >= 0 ? line.slice(idx + 1) : '';
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') event = value.trim();
      else if (field === 'data') dataLines.push(value);
    }
    if (dataLines.length === 0) return;

    let parsed: any;
    try {
      parsed = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    switch (event) {
      case 'reasoning': {
        const step: ChatReasoningStep = {
          tool: typeof parsed?.tool === 'string' ? parsed.tool : '',
          summary: typeof parsed?.summary === 'string' ? parsed.summary : '',
        };
        reasoning = [...reasoning, step];
        handlers?.onReasoning?.(step);
        break;
      }
      case 'delta': {
        const text = typeof parsed?.text === 'string' ? parsed.text : '';
        if (text) {
          accumulated += text;
          handlers?.onDelta?.(text);
        }
        break;
      }
      case 'widgets':
        widgets = Array.isArray(parsed?.widgets) ? parsed.widgets : [];
        handlers?.onWidgets?.(widgets);
        break;
      case 'actions':
        actions = Array.isArray(parsed?.actions) ? parsed.actions : [];
        handlers?.onActions?.(actions);
        break;
      case 'done':
        doneReply = typeof parsed?.reply === 'string' ? parsed.reply : accumulated;
        break;
      case 'error':
        throw new ChatStreamError(
          typeof parsed?.error === 'string' && parsed.error ? parsed.error : 'Chat stream error',
          { reply: doneReply ?? accumulated, reasoning, widgets, actions },
        );
      default:
        break;
    }
  };

  const drainFrames = (flush = false) => {
    let sep: RegExpMatchArray | null;
    while ((sep = buffer.match(/\r\n\r\n|\n\n|\r\r/)) !== null && sep.index !== undefined) {
      const frame = buffer.slice(0, sep.index);
      buffer = buffer.slice(sep.index + sep[0].length);
      processFrame(frame);
      if (doneReply !== undefined) return;
    }
    if (flush && buffer.trim()) {
      const frame = buffer;
      buffer = '';
      processFrame(frame);
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      drainFrames(false);
      if (doneReply !== undefined) break;
    }
    buffer += decoder.decode();
    if (doneReply === undefined) drainFrames(true);
  } finally {
    reader.releaseLock();
  }

  return {
    reply: doneReply ?? accumulated,
    reasoning,
    widgets,
    actions,
  };
}
