import { useEffect, useRef, useState } from 'react';
import {
  ChevronDownIcon,
  Loader2Icon,
  MessageSquareIcon,
  SendHorizonalIcon,
  Settings2Icon,
  WrenchIcon,
  XIcon,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  ChatStreamError,
  streamChatMessage,
  type ChatAction,
  type ChatMessage,
  type ChatWidget,
} from '@/lib/chat';
import { actionLabel, executeChatAction } from '@/lib/chatActions';
import { useRoute } from '@/lib/router';
import CaseWidget from '@/components/chat/CaseWidget';
import TokenChartWidget from '@/components/chat/TokenChartWidget';
import PriceChangesWidget from '@/components/chat/PriceChangesWidget';
import ActorWidget from '@/components/chat/ActorWidget';
import FindingsWidget from '@/components/chat/FindingsWidget';
import HoldersWidget from '@/components/chat/HoldersWidget';
import ExitWidget from '@/components/chat/ExitWidget';

const CASE_SUGGESTIONS = [
  'Summarize this case',
  'What are the top risks?',
  'Who funded the early wallets?',
  'Show me the chart',
  'Can I exit $2,000?',
];

const NO_CASE_SUGGESTIONS = ['What can you do?', 'Open the latest flagged case', 'How does tracing work?'];

/**
 * Chat side panel. Answers are grounded in the stored evidence of the open
 * case (see POST /api/chat). Width: w-[calc(var(--sidebar-width)+4rem)].
 */
export default function ChatPanel({
  contextLabel,
  onClose,
}: {
  contextLabel: string;
  onClose: () => void;
}) {
  const route = useRoute();
  const currentCaseId = /^\/cases\/[^/]+$/.test(route.path) ? (route.params.id ?? null) : null;

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Ask me anything about a case. I answer only from its stored evidence — findings, wallets, chart and exit data traced for that case.',
    },
  ]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Abort any in-flight stream when the panel unmounts.
  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, pending]);

  const suggestions = currentCaseId ? CASE_SUGGESTIONS : NO_CASE_SUGGESTIONS;

  // The in-flight placeholder is always the last message while pending.
  // Hide the "Thinking…" bubble once text starts streaming into it.
  const streamingMessage = pending ? messages[messages.length - 1] : undefined;
  const showThinking = pending && !streamingMessage?.content;

  function handleAction(action: ChatAction) {
    executeChatAction(action, { caseId: currentCaseId });
  }

  function renderWidget(widget: ChatWidget, index: number) {
    const data = widget.data ?? widget;
    switch (widget.type) {
      case 'case':
        return <CaseWidget key={index} data={data} onAction={handleAction} />;
      case 'token-chart':
        return <TokenChartWidget key={index} data={data} onAction={handleAction} />;
      case 'price-changes':
        return <PriceChangesWidget key={index} data={data} onAction={handleAction} />;
      case 'actor':
        return <ActorWidget key={index} data={data} onAction={handleAction} />;
      case 'findings':
        return <FindingsWidget key={index} data={data} onAction={handleAction} />;
      case 'holders':
        return <HoldersWidget key={index} data={data} onAction={handleAction} />;
      case 'exit':
        return <ExitWidget key={index} data={data} onAction={handleAction} />;
      default:
        return null;
    }
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;
    const userMessage: ChatMessage = { role: 'user', content };
    const historyMessages: ChatMessage[] = [...messages, userMessage];
    const placeholderIndex = historyMessages.length;
    const placeholder: ChatMessage = {
      role: 'assistant',
      content: '',
      reasoning: [],
      widgets: undefined,
      actions: undefined,
    };
    setMessages([...historyMessages, placeholder]);
    setDraft('');
    setPending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    // All stream updates go through this functional setter keyed by the
    // placeholder's index, so deltas never append to a stale closure copy.
    const updatePlaceholder = (update: (m: ChatMessage) => ChatMessage) => {
      setMessages((prev) => prev.map((m, idx) => (idx === placeholderIndex ? update(m) : m)));
    };

    try {
      const history = historyMessages.map((m) => ({ role: m.role, content: m.content }));
      const res = await streamChatMessage(
        currentCaseId,
        history,
        {
          onReasoning: (step) =>
            updatePlaceholder((m) => ({ ...m, reasoning: [...(m.reasoning ?? []), step] })),
          onDelta: (delta) => updatePlaceholder((m) => ({ ...m, content: m.content + delta })),
          onWidgets: (widgets) => updatePlaceholder((m) => ({ ...m, widgets })),
          onActions: (actions) => updatePlaceholder((m) => ({ ...m, actions })),
        },
        controller.signal,
      );
      // Done: reconcile against the assembled final response (canonical
      // done-event reply wins over the accumulated deltas).
      updatePlaceholder((m) => ({
        ...m,
        content: res.reply,
        reasoning: res.reasoning,
        widgets: res.widgets,
        actions: res.actions,
      }));
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof ChatStreamError || (err instanceof Error && err.name === 'ChatStreamError')) {
        const streamErr = err as ChatStreamError;
        updatePlaceholder((m) => ({
          ...m,
          content: streamErr.reply || m.content,
          reasoning: streamErr.reasoning?.length ? streamErr.reasoning : m.reasoning,
          widgets: streamErr.widgets?.length ? streamErr.widgets : m.widgets,
          actions: streamErr.actions?.length ? streamErr.actions : m.actions,
          errorNote: streamErr.message,
        }));
      } else {
        const message = err instanceof Error ? err.message : String(err);
        updatePlaceholder((m) => ({
          ...m,
          content: `Chat unavailable: ${message} — is the API running?`,
        }));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <aside
      aria-label="Chat panel"
      className="fixed inset-y-0 right-0 z-40 flex w-[calc(var(--sidebar-width)+4rem)] shrink-0 flex-col bg-sidebar text-sidebar-foreground xl:sticky xl:top-0 xl:h-svh"
    >
      <div className="flex items-center gap-2 px-3 py-3">
        <MessageSquareIcon className="size-4" />
        <span className="text-sm font-medium">Chat</span>
        <span className="truncate text-xs text-muted-foreground">{contextLabel}</span>
        <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={onClose} aria-label="Close chat panel">
          <XIcon />
        </Button>
      </div>
      <Separator />

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div
              key={i}
              className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground"
            >
              {m.content}
            </div>
          ) : (
            <div key={i} className="mr-auto flex w-full max-w-[92%] flex-col gap-2">
              {m.reasoning && m.reasoning.length > 0 && (
                <details
                  open={pending && i === messages.length - 1}
                  className="group rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium [&::-webkit-details-marker]:hidden">
                    <WrenchIcon className="size-3.5 shrink-0" />
                    <span>
                      Agent worked · {m.reasoning.length} step{m.reasoning.length === 1 ? '' : 's'}
                    </span>
                    <ChevronDownIcon className="ml-auto size-3.5 shrink-0 transition-transform group-open:rotate-180" />
                  </summary>
                  <ul className="mt-2 space-y-1.5">
                    {m.reasoning.map((step, si) => (
                      <li key={si} className="flex items-start gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-background px-1.5 py-0.5 font-medium text-foreground">
                          <Settings2Icon className="size-3" />
                          {step.tool}
                        </span>
                        <span className="min-w-0">{step.summary}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {m.content && (
                <div className="whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 text-sm text-foreground">
                  {m.content}
                </div>
              )}
              {m.errorNote && (
                <p className="px-1 text-xs text-muted-foreground">Stream interrupted: {m.errorNote}</p>
              )}
              {m.widgets && m.widgets.length > 0 && m.widgets.map((w, wi) => renderWidget(w, wi))}
              {m.actions && m.actions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {m.actions.map((action, ai) => (
                    <Button
                      key={ai}
                      variant="secondary"
                      size="sm"
                      className="h-8 rounded-full border-0 px-3 text-xs"
                      onClick={() => executeChatAction(action, { caseId: currentCaseId })}
                    >
                      {actionLabel(action)}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          ),
        )}
        {showThinking && (
          <div
            role="status"
            className="mr-auto flex max-w-[85%] items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground"
          >
            <Loader2Icon className="size-4 animate-spin" />
            <span className="animate-pulse">Thinking…</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="flex flex-wrap gap-2 px-3 pb-2">
        {suggestions.map((s) => (
          <Button
            key={s}
            variant="secondary"
            size="sm"
            className="h-9 rounded-full border-0 px-3 text-sm"
            disabled={pending}
            onClick={() => {
              void send(s);
            }}
          >
            {s}
          </Button>
        ))}
      </div>

      <Separator />
      <form
        className="flex items-center gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about this case…"
          aria-label="Chat message"
          disabled={pending}
          className="h-11 min-w-0 flex-1 rounded-full border-0 text-sm focus-visible:ring-0"
        />
        <Button
          type="submit"
          size="icon"
          className="size-11 shrink-0 rounded-full bg-[#38bdf8] text-[#04222f] hover:bg-[#38bdf8]/90"
          disabled={!draft.trim() || pending}
          aria-label="Send message"
        >
          <SendHorizonalIcon />
        </Button>
      </form>
    </aside>
  );
}
