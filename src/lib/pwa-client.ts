/// <reference types="vite-plugin-pwa/client" />
import { registerSW } from "virtual:pwa-register";

type UpdateHandler = (reloadPage?: boolean) => Promise<void>;

export function registerHardwarePwa(onUpdate: () => void): UpdateHandler {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh: onUpdate,
  });

  if ("serviceWorker" in navigator) {
    void navigator.serviceWorker.ready
      .then(async (registration) => {
        const runtimeCache = await caches.open(`workbox-runtime-${registration.scope}`);
        const currentPage = window.location.pathname;
        if (!(await runtimeCache.match(currentPage))) await runtimeCache.add(currentPage);
      })
      .catch(() => undefined);
  }

  return updateSW;
}