import { createFileRoute } from "@tanstack/react-router";

import { AppWorkspace, LoadingScreen } from "@/components/hardwarepro/app-workspace";
import { LoginScreen, PasswordChangeScreen } from "@/components/hardwarepro/login-screen";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { pageHead } from "@/lib/route-meta";

export const Route = createFileRoute("/")({
  head: () => pageHead("Workspace", "Offline-ready inventory management for HardwarePro."),
  component: Index,
});

function Index() {
  const { ready, user } = useHardwarePro();
  if (!ready) return <LoadingScreen />;
  if (!user) return <LoginScreen />;
  if (user.mustChangePassword) return <PasswordChangeScreen />;
  return <AppWorkspace />;
}
