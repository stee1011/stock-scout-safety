import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { createOwnerMessage, setOwnerMessageStatus } from "@/db/hardwarepro";
import { openWhatsApp } from "@/services/whatsappService";
import { userFacingError } from "@/lib/user-message";
import { toast } from "sonner";

export function WhatsAppPrompt({
  title,
  message,
  onClose,
}: {
  title: string;
  message: string;
  onClose: () => void;
}) {
  const { user, data, refresh } = useHardwarePro();
  const [body, setBody] = useState(message);
  const [busy, setBusy] = useState(false);

  if (!user) return null;
  const actor = user;

  async function send() {
    setBusy(true);
    try {
      const queued = await createOwnerMessage(title, body, actor);
      if (navigator.onLine && data.settings.ownerPhone && openWhatsApp(data.settings.ownerPhone, body)) {
        await setOwnerMessageStatus(queued.id, "sent", actor);
        toast.success("WhatsApp opened with the owner update.");
      } else {
        toast.success("Message queued. It will be ready to send when a connection is available.");
      }
      await refresh();
      onClose();
    } catch (caught) {
      toast.error(userFacingError(caught, "The owner update could not be prepared."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div className="w-full max-w-lg rounded-xl border bg-card p-5 shadow-lg">
        <h2 className="text-lg font-semibold">Send update to owner on WhatsApp?</h2>
        <p className="mt-1 text-sm text-muted-foreground">Review the message. You can skip this step.</p>
        <Textarea className="mt-4 min-h-40" value={body} onChange={(event) => setBody(event.target.value)} />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Skip
          </Button>
          <Button onClick={() => void send()} disabled={busy || !body.trim()}>
            Send
          </Button>
        </div>
      </div>
    </div>
  );
}
