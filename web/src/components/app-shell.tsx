import { Suspense, useLayoutEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { ErrorBoundary } from "@/components/error-boundary";
import { LoggedBannerProvider } from "@/components/logged-banner";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";

/** Fallback while a lazily loaded page's code downloads. */
function PageLoading() {
  return (
    <div className="space-y-4 pt-16" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-36 rounded-[var(--radius)] bg-group" />
      <Skeleton className="h-48 rounded-[var(--radius)] bg-group" />
    </div>
  );
}

/**
 * The frame every page sits in: a phone-width column inside the safe areas. Pages draw their own large title;
 * the logged banner and toasts float above everything.
 */
export function AppShell() {
  const { pathname } = useLocation();
  // Each page opens at the top. Without this a page inherits the last one's scroll offset.
  // Stepping between days in /day/:date is handled by the Day page itself.
  const section = pathname.split("/")[1];
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [section]);

  return (
    <LoggedBannerProvider>
      <div className="pt-safe px-safe min-h-dvh">
        <main className="mx-auto w-full max-w-md px-4">
          {/* Keyed by the first path segment so a failed page recovers when you go elsewhere, but /day/:date keeps its state. */}
          <ErrorBoundary key={section}>
            <Suspense fallback={<PageLoading />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      {/* Top of the screen so toasts never cover the dock or the keyboard. */}
      <Toaster position="top-center" offset={{ top: "calc(1rem + env(safe-area-inset-top))" }} mobileOffset={{ top: "calc(1rem + env(safe-area-inset-top))" }} />
    </LoggedBannerProvider>
  );
}
