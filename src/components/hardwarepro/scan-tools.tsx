import { Html5Qrcode } from "html5-qrcode";
import { Camera, Keyboard } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isLikelyScannerBurst } from "@/lib/barcode";

export function KeyboardScanField({
  onScan,
  placeholder = "Scan or type a barcode",
}: {
  onScan: (code: string) => void;
  placeholder?: string;
}) {
  const [value, setValue] = useState("");
  const times = useRef<number[]>([]);

  return (
    <div className="flex gap-2">
      <Input
        aria-label="Barcode scan input"
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          times.current.push(Date.now());
          setValue(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          const code = value.trim();
          if (!code) return;
          onScan(code);
          setValue("");
          times.current = [];
        }}
      />
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          const code = value.trim();
          if (!code) return;
          onScan(code);
          setValue("");
        }}
      >
        <Keyboard className="h-4 w-4" />
        Enter
      </Button>
      {isLikelyScannerBurst(times.current) ? (
        <span className="sr-only">Hardware scanner input detected</span>
      ) : null}
    </div>
  );
}

export function CameraScanner({ onScan }: { onScan: (code: string) => void }) {
  const hostId = useRef(`scanner-${crypto.randomUUID()}`);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const scanner = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    return () => {
      void scanner.current?.stop().catch(() => undefined);
    };
  }, []);

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support camera scanning. Enter the barcode manually.");
      return;
    }
    try {
      const instance = new Html5Qrcode(hostId.current, false);
      scanner.current = instance;
      await instance.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 140 } },
        (decoded) => {
          onScan(decoded);
          void stop();
        },
        () => undefined,
      );
      setActive(true);
    } catch (caught) {
      const name = caught instanceof Error ? caught.name : "";
      if (name === "NotAllowedError") setError("Camera permission was denied. Enter the barcode manually.");
      else if (name === "NotFoundError") setError("No camera is available on this device. Enter the barcode manually.");
      else setError("The camera could not be started. Enter the barcode manually.");
      setActive(false);
    }
  }

  async function stop() {
    try {
      await scanner.current?.stop();
    } catch {
      /* scanner may already be stopped */
    }
    setActive(false);
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={() => void (active ? stop() : start())}>
          <Camera className="h-4 w-4" />
          {active ? "Stop camera" : "Scan with camera"}
        </Button>
      </div>
      <div id={hostId.current} className="overflow-hidden rounded-lg bg-black/80" />
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Label className="text-xs text-muted-foreground">Supported: EAN-13, UPC, Code 128, QR</Label>
    </div>
  );
}
