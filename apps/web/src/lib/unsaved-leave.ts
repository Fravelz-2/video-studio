export function isBlockingSaveStatus(
  status: "idle" | "dirty" | "saving" | "saved" | "error",
): boolean {
  return status === "dirty" || status === "error" || status === "saving";
}

/**
 * True if navigating to `href` abandons the current editor session.
 * Same `/edit/:id` (any query) is not leaving. Draft on `/` → `/edit/:storeId`
 * after persist is not leaving.
 */
export function destinationLeavesSession(
  href: string,
  opts: {
    currentPathname: string;
    routeProjectId?: string;
    storeProjectId?: string | null;
    origin?: string;
  },
): boolean {
  if (!href || href.startsWith("#")) return false;

  const origin = opts.origin ?? "http://local.invalid";
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return true;
  }

  if (opts.origin && url.origin !== opts.origin) return true;

  const destEdit = /^\/edit\/([^/]+)/.exec(url.pathname);
  const destIsHome = url.pathname === "/";

  if (opts.routeProjectId && destEdit?.[1] === opts.routeProjectId) {
    return false;
  }

  if (!opts.routeProjectId && opts.currentPathname === "/") {
    if (destIsHome) return false;
    if (destEdit && opts.storeProjectId && destEdit[1] === opts.storeProjectId) {
      return false;
    }
  }

  return true;
}
