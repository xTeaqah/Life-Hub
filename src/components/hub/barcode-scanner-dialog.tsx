"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { Camera, Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface BarcodeScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (barcode: string) => void;
}

const FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
];

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onDetected,
}: BarcodeScannerDialogProps) {
  const [manual, setManual] = useState("");
  const [showManual, setShowManual] = useState(false);

  function handleOpenChange(next: boolean) {
    if (!next) {
      setManual("");
      setShowManual(false);
    }
    onOpenChange(next);
  }

  function submitManual(e: React.FormEvent) {
    e.preventDefault();
    const digits = manual.replace(/\s+/g, "");
    if (!/^\d{8,14}$/.test(digits)) return;
    onDetected(digits);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Scan barcode</DialogTitle>
          <DialogDescription>
            Point the camera at the barcode on the packet. It fills in the macros for you.
          </DialogDescription>
        </DialogHeader>

        {showManual ? (
          <form onSubmit={submitManual} className="space-y-3 pt-1">
            <div className="space-y-1">
              <Label htmlFor="manual-barcode">Barcode number</Label>
              <Input
                id="manual-barcode"
                inputMode="numeric"
                autoComplete="off"
                placeholder="e.g. 5000159461122"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">8 to 14 digits, found under the barcode.</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowManual(false)}>
                <Camera className="size-4" />
                Use camera
              </Button>
              <Button type="submit" disabled={!/^\d{8,14}$/.test(manual.replace(/\s+/g, ""))}>
                Look up
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3 pt-1">
            {open && <CameraScanner onDetected={onDetected} />}
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowManual(true)}>
                <Keyboard className="size-4" />
                Type barcode instead
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CameraScanner({ onDetected }: { onDetected: (barcode: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const hints = new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, FORMATS]]);
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
    let controls: IScannerControls | null = null;
    let stopped = false;

    reader
      .decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        video,
        (result, _err, scanner) => {
          if (!result || stopped) return;
          stopped = true;
          scanner.stop();
          onDetectedRef.current(result.getText());
        },
      )
      .then((c) => {
        if (stopped) {
          c.stop();
          return;
        }
        controls = c;
      })
      .catch((err: unknown) => {
        const name = err instanceof Error ? err.name : "";
        setError(
          name === "NotAllowedError"
            ? "Camera access was blocked. Allow camera access for this site, or type the barcode instead."
            : "No camera found on this device. Type the barcode instead.",
        );
      });

    return () => {
      stopped = true;
      controls?.stop();
    };
  }, []);

  return (
    <div className="space-y-2">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-black">
        <video
          ref={videoRef}
          className="size-full object-cover"
          muted
          playsInline
          autoPlay
        />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80 shadow-[0_0_12px_2px_rgba(239,68,68,0.6)]" />
      </div>
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : (
        <p className="text-center text-xs text-muted-foreground">Hold steady, the code will be picked up automatically.</p>
      )}
    </div>
  );
}
