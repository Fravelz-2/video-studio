"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { StudioConfirmDialog } from "@/components/editor/StudioConfirmDialog";
import {
  destinationLeavesSession,
  isBlockingSaveStatus,
} from "@/lib/unsaved-leave";
import { useProjectStore } from "@/stores/project-store";

type RequestNavigate = (
  action: () => void,
  opts?: { force?: boolean },
) => void;

const UnsavedLeaveContext = createContext<RequestNavigate | null>(null);

/** Run `action` immediately, or after Spanish leave confirm when dirty. */
export function useRequestNavigate(): RequestNavigate {
  const ctx = useContext(UnsavedLeaveContext);
  return (
    ctx ??
    ((action, opts) => {
      void opts;
      action();
    })
  );
}

type Props = {
  /** Route param id when on `/edit/[id]`; omit on home draft. */
  routeProjectId?: string;
  children: ReactNode;
};

export function UnsavedLeaveGuard({ routeProjectId, children }: Props) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [pending, setPending] = useState<(() => void) | null>(null);
  const pendingRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  const requestNavigate = useCallback<RequestNavigate>((action, opts) => {
    if (opts?.force) {
      action();
      return;
    }
    const status = useProjectStore.getState().saveStatus;
    if (!isBlockingSaveStatus(status)) {
      action();
      return;
    }
    setPending(() => action);
  }, []);

  const shouldBlockHref = useEffectEvent((href: string) => {
    if (!isBlockingSaveStatus(useProjectStore.getState().saveStatus)) {
      return false;
    }
    return destinationLeavesSession(href, {
      currentPathname: pathname,
      routeProjectId,
      storeProjectId: useProjectStore.getState().project?.id,
      origin: window.location.origin,
    });
  });

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!isBlockingSaveStatus(useProjectStore.getState().saveStatus)) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  useEffect(() => {
    function onDocumentClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href || !shouldBlockHref(href)) return;

      e.preventDefault();
      e.stopPropagation();

      const absolute = new URL(href, window.location.href);
      const next =
        absolute.origin === window.location.origin
          ? `${absolute.pathname}${absolute.search}${absolute.hash}`
          : absolute.href;

      setPending(() => () => {
        useProjectStore.getState().closeProjectsModal();
        if (absolute.origin === window.location.origin) {
          router.push(next);
        } else {
          window.location.assign(absolute.href);
        }
      });
    }

    document.addEventListener("click", onDocumentClick, true);
    return () => document.removeEventListener("click", onDocumentClick, true);
  }, [router, shouldBlockHref]);

  return (
    <UnsavedLeaveContext.Provider value={requestNavigate}>
      {children}
      <StudioConfirmDialog
        open={pending !== null}
        title="¿Salir sin guardar?"
        message="Es posible que no se guarden los cambios que has hecho."
        cancelLabel="Permanecer en la página"
        confirmLabel="Salir de la página"
        danger
        onConfirm={() => {
          const action = pendingRef.current;
          action?.();
        }}
        onClose={() => setPending(null)}
      />
    </UnsavedLeaveContext.Provider>
  );
}
