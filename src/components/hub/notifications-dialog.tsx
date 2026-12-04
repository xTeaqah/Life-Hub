"use client";

import { useState } from "react";
import { Bell, BellOff, BellRing, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReminderSettingsPanel } from "@/components/hub/reminder-settings-panel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  disablePush,
  enablePush,
  getCurrentSubscription,
  getPushSupport,
  type PushSupport,
  sendTestNotification,
} from "@/lib/push-client";

interface NotificationsDialogProps {
  trigger?: React.ReactNode;
}

type Status = "checking" | PushSupport;

export function NotificationsDialog({ trigger }: NotificationsDialogProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>("checking");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function refresh() {
    const support = getPushSupport();
    setStatus(support);
    setSubscribed(support === "ready" ? (await getCurrentSubscription()) !== null : false);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setNotice(null);
      setStatus("checking");
      void refresh();
    }
  }

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      setNotice({ tone: "ok", text: success });
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Something went wrong.",
      });
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  return (
    <>
      {trigger ? (
        <span onClick={() => handleOpenChange(true)} className="inline-flex">
          {trigger}
        </span>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => handleOpenChange(true)}
          className="w-full justify-start gap-2"
        >
          <Bell className="size-4" />
          Notifications
        </Button>
      )}

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Notifications</DialogTitle>
            <DialogDescription>
              Choose what to be reminded about and when. Tapping a reminder opens the right screen.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            {status === "checking" && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Checking this device…
              </p>
            )}

            {status === "needs-install" && (
              <div className="rounded-lg border bg-muted/50 p-3 text-muted-foreground">
                <p className="font-medium text-foreground">Add Life Hub to your Home Screen first</p>
                <p className="mt-1">
                  iPhone only allows notifications for apps added to the Home Screen. In Safari tap
                  Share, then Add to Home Screen, open Life Hub from the new icon, and come back
                  here.
                </p>
              </div>
            )}

            {status === "unsupported" && (
              <div className="rounded-lg border bg-muted/50 p-3 text-muted-foreground">
                This browser does not support push notifications. On iPhone you need iOS 16.4 or
                later.
              </div>
            )}

            {status === "ready" && !subscribed && (
              <Button
                type="button"
                className="w-full gap-2"
                disabled={busy}
                onClick={() =>
                  void run(enablePush, "Notifications are on for this device. Send a test to check.")
                }
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}
                Turn on notifications
              </Button>
            )}

            {status === "ready" && subscribed && (
              <div className="space-y-2">
                <p className="flex items-center gap-2 font-medium text-emerald-600 dark:text-emerald-400">
                  <BellRing className="size-4" /> On for this device
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    disabled={busy}
                    onClick={() => void run(sendTestNotification, "Test sent. It should arrive in a moment.")}
                  >
                    Send test
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="flex-1 gap-2"
                    disabled={busy}
                    onClick={() => void run(disablePush, "Notifications are off for this device.")}
                  >
                    <BellOff className="size-4" /> Turn off
                  </Button>
                </div>
                <ReminderSettingsPanel />
              </div>
            )}

            {notice && (
              <p
                role="status"
                className={
                  notice.tone === "ok"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-destructive"
                }
              >
                {notice.text}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
