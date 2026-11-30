import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

type UpdateHandler = (reloadPage?: boolean) => Promise<void>;

function isPwaRegistrationAllowed(): boolean {
  const hostname = window.location.hostname.toLowerCase();
  const firstLabel = hostname.split(".")[0] ?? "";
  const previewDomains = ["lovable.app", "gpt-eng.com", "gptengineer.run"];
  const isEditorPreview = previewDomains.some((domain) =>
    hostname.endsWith(`.${domain}`) && /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(firstLabel),
  );
  const isDevPreview = /^project--[^.]+-dev\.(?:lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(hostname);
  const isLovableProjectDomain =
    hostname === "lovableproject.com" ||
    hostname.endsWith(".lovableproject.com") ||
    hostname === "lovableproject-dev.com" ||
    hostname.endsWith(".lovableproject-dev.com") ||
    hostname === "beta.lovable.dev" ||
    hostname.endsWith(".beta.lovable.dev");
  const insideFrame = window.self !== window.top;
  const disabledByQuery = new URLSearchParams(window.location.search).get("sw") === "off";
  const delegatedPreviewHost = "";
  const isDelegatedPreview = Boolean(delegatedPreviewHost && hostname === delegatedPreviewHost);
  return (
    import.meta.env.PROD &&
    !insideFrame &&
    !isEditorPreview &&
    !isDevPreview &&
    !isLovableProjectDomain &&
    !isDelegatedPreview &&
    !disabledByQuery
  );
}

async function unregisterAppWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  const matching = registrations.filter((registration) => {
    const scriptUrl = registration.active?.scriptURL ?? registration.waiting?.scriptURL ?? registration.installing?.scriptURL;
    if (!scriptUrl) return false;
    try {
      return new URL(scriptUrl).pathname === "/sw.js";
    } catch {
      return false;
    }
  });
  await Promise.allSettled(matching.map((registration) => registration.unregister()));
}

export function PwaStatus() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const updateHandler = useRef<UpdateHandler | null>(null);

  useEffect(() => {
    let active = true;
    if (!isPwaRegistrationAllowed()) {
      void unregisterAppWorker();
      return () => {
        active = false;
      };
    }

    void import("@/lib/pwa-client").then(({ registerHardwarePwa }) => {
      if (!active) return;
      updateHandler.current = registerHardwarePwa(() => {
        if (active) setUpdateAvailable(true);
      });
    });

    return () => {
      active = false;
    };
  }, []);

  if (!updateAvailable) return null;
  return (
    <div className="no-print fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 border border-border bg-card px-4 py-3 shadow-lg">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">Update available</p>
        <p className="text-xs text-muted-foreground">Install the latest HardwarePro version.</p>
      </div>
      <Button
        size="sm"
        onClick={() => {
          void updateHandler.current?.(true);
        }}
      >
        Update
      </Button>
    </div>
  );
}