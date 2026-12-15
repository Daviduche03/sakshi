import { createElement, useEffect, useState, type MouseEvent, type ReactNode } from 'react';

export interface RouteState {
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
}

function normalizePath(pathname: string): string {
  if (!pathname) return '/';
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function parseRoute(): RouteState {
  const path = normalizePath(window.location.pathname);
  const params: Record<string, string> = {};
  const match = path.match(/^\/cases\/([^/]+)$/);
  if (match) params.id = decodeURIComponent(match[1]);
  return { path, params, query: new URLSearchParams(window.location.search) };
}

export function navigate(to: string, opts?: { replace?: boolean }): void {
  if (typeof window === 'undefined') return;
  let url: URL;
  try {
    url = new URL(to, window.location.href);
  } catch {
    return;
  }
  const nextPath = normalizePath(url.pathname);
  const currentPath = normalizePath(window.location.pathname);
  const dest = `${url.pathname}${url.search}${url.hash}`;
  if (opts?.replace) window.history.replaceState(null, '', dest);
  else window.history.pushState(null, '', dest);
  window.dispatchEvent(new PopStateEvent('popstate'));
  if (nextPath !== currentPath) window.scrollTo(0, 0);
}

export function useRoute(): RouteState {
  const [route, setRoute] = useState<RouteState>(() => parseRoute());
  useEffect(() => {
    const onPop = () => setRoute(parseRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return route;
}

export function Link({
  to,
  children,
  className,
  title,
  onClick,
  ...rest
}: {
  to: string;
  children: ReactNode;
  className?: string;
  title?: string;
} & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  // createElement (not JSX) so this stays a .ts file per contract.
  return createElement(
    'a',
    {
      href: to,
      ...rest,
      className,
      title,
      onClick: (e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        if (/^https?:\/\//i.test(to)) return;
        e.preventDefault();
        navigate(to);
      },
    },
    children,
  );
}
