import { useState, type FormEvent } from "react";
import { Hammer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { importLocalBackup } from "@/db/hardwarepro";
import { loginSchema, passwordChangeSchema } from "@/lib/schemas";
import { passwordPolicyError } from "@/lib/local-auth";
import { userFacingError } from "@/lib/user-message";

export function LoginScreen() {
  const { signIn, error, setLocalError, refresh, hasSnapshot, restoreFromSnapshot } = useHardwarePro();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = loginSchema.safeParse({ username, password });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        next[key] = issue.message;
      }
      setFieldError(next);
      return;
    }
    setFieldError({});
    setBusy(true);
    setFormError(null);
    try {
      const ok = await signIn(parsed.data.username, parsed.data.password);
      if (!ok) setFormError("The username or password is incorrect.");
    } catch (caught) {
      setFormError(userFacingError(caught, "Sign-in could not be completed."));
    } finally {
      setBusy(false);
    }
  }

  async function onRestore(file: File | undefined) {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      await importLocalBackup(parsed);
      await refresh();
      setLocalError(null);
    } catch (caught) {
      setFormError(userFacingError(caught, "The backup file could not be restored."));
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 shadow-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Hammer className="h-6 w-6" aria-hidden />
          </div>
          <p className="text-sm font-medium tracking-wide text-muted-foreground">HARDWAREPRO</p>
          <h1 className="mt-1 text-2xl font-semibold">HardwarePro</h1>
          <p className="mt-2 text-sm text-muted-foreground">Sign in to manage inventory on this device.</p>
        </div>
        {error ? (
          <div className="mb-4 rounded-md border border-danger/40 bg-danger-muted px-3 py-2 text-sm text-danger">
            {error}
            {hasSnapshot ? (
              <Button
                type="button"
                variant="outline"
                className="mt-2"
                onClick={() =>
                  void restoreFromSnapshot().then((ok) => {
                    if (!ok) setFormError("No snapshot was available to restore.");
                  })
                }
              >
                Restore latest snapshot
              </Button>
            ) : null}
            <Label className="mt-2 block text-danger">
              Restore backup
              <Input
                className="mt-1"
                type="file"
                accept=".json,.hwp"
                onChange={(event) => void onRestore(event.target.files?.[0])}
              />
            </Label>
          </div>
        ) : null}
        <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
          <div>
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-1"
            />
            {fieldError["username"] ? <p className="mt-1 text-sm text-danger">{fieldError["username"]}</p> : null}
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1"
            />
            {fieldError["password"] ? <p className="mt-1 text-sm text-danger">{fieldError["password"]}</p> : null}
          </div>
          {formError ? <p className="text-sm text-danger">{formError}</p> : null}
          <Button type="submit" className="w-full" disabled={busy}>
            Sign in
          </Button>
        </form>
      </div>
    </div>
  );
}

export function PasswordChangeScreen() {
  const { changePassword, signOut } = useHardwarePro();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldError, setFieldError] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const policy = passwordPolicyError(password);
    if (policy) {
      setFieldError({ password: policy });
      return;
    }
    const parsed = passwordChangeSchema.safeParse({ password, confirm });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        next[key] = issue.message;
      }
      setFieldError(next);
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await changePassword(parsed.data.password);
    } catch (caught) {
      setFormError(userFacingError(caught, "The password could not be updated."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <form onSubmit={(event) => void onSubmit(event)} className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-8 shadow-sm">
        <h1 className="text-xl font-semibold">Change password</h1>
        <p className="text-sm text-muted-foreground">
          You must set a new password before using HardwarePro on this device.
        </p>
        <div>
          <Label htmlFor="new-password">New password</Label>
          <Input id="new-password" type="password" className="mt-1" value={password} onChange={(event) => setPassword(event.target.value)} />
          {fieldError["password"] ? <p className="mt-1 text-sm text-danger">{fieldError["password"]}</p> : null}
        </div>
        <div>
          <Label htmlFor="confirm-password">Confirm password</Label>
          <Input id="confirm-password" type="password" className="mt-1" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
          {fieldError["confirm"] ? <p className="mt-1 text-sm text-danger">{fieldError["confirm"]}</p> : null}
        </div>
        {formError ? <p className="text-sm text-danger">{formError}</p> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy} className="flex-1">
            Save password
          </Button>
          <Button type="button" variant="outline" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </form>
    </div>
  );
}

export function AccessDenied({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <h1 className="text-2xl font-semibold">Access denied</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        This area is restricted to administrators. Return to your workspace to continue.
      </p>
      <Button className="mt-6" onClick={onBack}>
        Return to home
      </Button>
    </div>
  );
}
