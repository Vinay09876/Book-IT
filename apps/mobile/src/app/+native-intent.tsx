/** Links that open the app. The return from Google is handled by the login screen, so it opens no page of its own. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return /^(bookit:\/\/)?\/?google(\?|$)/.test(path) ? null : path;
}
