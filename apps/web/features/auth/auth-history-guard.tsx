"use client";

import { useEffect } from "react";

const authScreens = new Set([
  "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/verify-email", "/resend-confirmation",
  "/admin/sign-in", "/admin/forgot-password", "/admin/reset-password",
]);

export function AuthHistoryGuard() {
  useEffect(() => {
    let reloading = false;
    const isAuthScreen = () => authScreens.has(window.location.pathname);

    function hideAuthScreen() {
      document.querySelector<HTMLElement>("[data-auth-screen]")?.style.setProperty("visibility", "hidden");
    }

    function revalidate() {
      if (reloading) return;
      reloading = true;
      hideAuthScreen();
      window.location.reload();
    }

    function pageHide(event: PageTransitionEvent) {
      if (event.persisted && isAuthScreen()) hideAuthScreen();
    }

    function pageShow(event: PageTransitionEvent) {
      if (event.persisted && isAuthScreen()) revalidate();
    }

    function popState(event: PopStateEvent) {
      if (!event.state || !isAuthScreen()) return;
      // Bypass the App Router's cached page when traversing same-document auth history.
      event.stopImmediatePropagation();
      revalidate();
    }

    window.addEventListener("pagehide", pageHide);
    window.addEventListener("pageshow", pageShow);
    window.addEventListener("popstate", popState, true);
    return () => {
      window.removeEventListener("pagehide", pageHide);
      window.removeEventListener("pageshow", pageShow);
      window.removeEventListener("popstate", popState, true);
    };
  }, []);

  return null;
}
