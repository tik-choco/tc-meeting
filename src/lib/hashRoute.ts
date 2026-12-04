export type HashState = { page: 'home' } | { page: 'settings'; returnMeetingId?: string } | { page: 'sample' } | { page: 'meeting'; id: string };
export function parseHash(hash: string): HashState {
  const body = hash.replace(/^#/, '');
  if (body === '/settings' || body === '/settings/') return { page: 'settings' };
  if (body === '/sample' || body === '/sample/') return { page: 'sample' };
  const match = /^\/(settings\?meeting=|m\/)([^/]+)\/?$/.exec(body);
  if (match) {
    try {
      const id = decodeURIComponent(match[2]);
      if (id.trim() && !/[\x00-\x1f/]/.test(id)) return match[1] === 'm/' ? { page: 'meeting', id } : { page: 'settings', returnMeetingId: id };
    } catch { /* Malformed links return home. */ }
  }
  return { page: 'home' };
}
export function readHash(): HashState { return parseHash(location.hash); }
export function routeHash(route: HashState): string {
  if (route.page === 'sample') return '#/sample';
  if (route.page === 'meeting') return `#/m/${encodeURIComponent(route.id)}`;
  if (route.page === 'settings') return route.returnMeetingId
    ? `#/settings?meeting=${encodeURIComponent(route.returnMeetingId)}`
    : '#/settings';
  return '#/';
}
export function writeHash(route: HashState): void { location.hash = routeHash(route); }
export function onHashChange(cb: (route: HashState) => void): () => void {
  const listener = () => cb(readHash());
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}
