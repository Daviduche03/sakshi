import { navigate } from '@/lib/router';

export type ChatAction =
  | { type: 'openCase'; caseId: string; tab?: string }
  | { type: 'switchTab'; tab: string }
  | { type: 'navigate'; path: string };

const VALID_TABS: ReadonlySet<string> = new Set([
  'findings',
  'holders',
  'traders',
  'graph',
  'actors',
  'exit',
  'trades',
  'trace',
]);

const NAVIGATE_PATH_PREFIXES: readonly string[] = [
  '/',
  '/cases',
  '/actors',
  '/watcher',
  '/saved',
];

export function isValidTab(tab: unknown): tab is string {
  return typeof tab === 'string' && VALID_TABS.has(tab);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isAllowedNavigatePath(path: unknown): path is string {
  if (!isNonEmptyString(path)) return false;
  // Reject protocol-relative URLs (e.g. '//evil.example') despite the '/'
  // prefix: they would resolve cross-origin in the router.
  if (path.startsWith('//') || path.startsWith('/\\')) return false;
  return NAVIGATE_PATH_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function tabLabel(tab: string): string {
  return tab.charAt(0).toUpperCase() + tab.slice(1).toLowerCase();
}

function matchesPathPrefix(path: string, prefix: string): boolean {
  return (
    path === prefix ||
    path.startsWith(`${prefix}/`) ||
    path.startsWith(`${prefix}?`) ||
    path.startsWith(`${prefix}#`)
  );
}

function navigateLabel(path: unknown): string {
  if (!isNonEmptyString(path)) return 'Go';
  if (path === '/') return 'Home';
  if (matchesPathPrefix(path, '/cases')) return 'Open cases';
  if (matchesPathPrefix(path, '/actors')) return 'View actors';
  if (matchesPathPrefix(path, '/watcher')) return 'Open watcher';
  if (matchesPathPrefix(path, '/saved')) return 'View saved';
  return 'Go';
}

export function executeChatAction(
  action: ChatAction,
  ctx?: { caseId?: string | null },
): void {
  try {
    if (!action || typeof action !== 'object') return;

    switch (action.type) {
      case 'openCase': {
        const { caseId, tab } = action;
        if (!isNonEmptyString(caseId)) return;
        navigate(`/cases/${caseId}` + (isValidTab(tab) ? `?tab=${tab}` : ''));
        return;
      }
      case 'switchTab': {
        const { tab } = action;
        if (!isValidTab(tab)) return;
        const caseId = ctx?.caseId;
        if (!isNonEmptyString(caseId)) return;
        navigate(`/cases/${caseId}?tab=${tab}`);
        return;
      }
      case 'navigate': {
        const { path } = action;
        if (!isAllowedNavigatePath(path)) return;
        navigate(path);
        return;
      }
      default:
        return;
    }
  } catch {
    return;
  }
}

export function actionLabel(action: ChatAction): string {
  if (!action || typeof action !== 'object') return 'Go';

  switch (action.type) {
    case 'openCase':
      return isValidTab(action.tab)
        ? `Open case · ${tabLabel(action.tab)}`
        : 'Open case';
    case 'switchTab':
      return isValidTab(action.tab)
        ? `Show ${tabLabel(action.tab)}`
        : 'Show tab';
    case 'navigate':
      return navigateLabel(action.path);
    default:
      return 'Go';
  }
}
