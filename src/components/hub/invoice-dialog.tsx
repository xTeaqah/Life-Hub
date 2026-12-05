"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatCurrencyExact } from "@/lib/format";
import type { InvoiceDrafts, InvoiceProfile } from "@/lib/invoice";
import type { CurrencyCode } from "@/lib/types";

interface InvoiceState {
  today: string;
  currency: CurrencyCode;
  profile: InvoiceProfile;
  drafts: InvoiceDrafts;
}

interface InvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
}

function downloadHtml(filename: string, html: string) {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function InvoiceDialog({ open, onOpenChange, busy }: InvoiceDialogProps) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<InvoiceState | null>(null);
  const [client, setClient] = useState("");
  const [toEmail, setToEmail] = useState("");
  const [fromName, setFromName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [paymentDetails, setPaymentDetails] = useState("");
  const [notes, setNotes] = useState("");
  const [includeExpenses, setIncludeExpenses] = useState(false);
  const [includeExtras, setIncludeExtras] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch("/api/invoices", { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as
          | (InvoiceState & { error?: string })
          | null;
        if (!res.ok || !data?.profile || !data.drafts) {
          throw new Error(data?.error ?? "Could not load invoice details");
        }
        if (cancelled) return;
        const firstClient = data.drafts.clients[0]?.client ?? "";
        const onlyOneClient = data.drafts.clients.length <= 1;
        setState(data);
        setClient(firstClient);
        setToEmail(firstClient ? data.profile.clientEmails[firstClient] ?? "" : "");
        setFromName(data.profile.fromName);
        setFromEmail(data.profile.fromEmail);
        setPaymentDetails(data.profile.paymentDetails);
        setNotes("");
        setIncludeExpenses(onlyOneClient && data.drafts.expenses.total > 0);
        setIncludeExtras(onlyOneClient && data.drafts.extras.total > 0);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setState(null);
          setError(err instanceof Error ? err.message : "Could not load invoice details");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

  const previewTotal = useMemo(() => {
    if (!state) return 0;
    const clientTotal = state.drafts.clients.find((c) => c.client === client)?.total ?? 0;
    return (
      clientTotal +
      (includeExpenses ? state.drafts.expenses.total : 0) +
      (includeExtras ? state.drafts.extras.total : 0)
    );
  }, [state, client, includeExpenses, includeExtras]);

  const lineCount = useMemo(() => {
    if (!state) return 0;
    const clientLines = state.drafts.clients.find((c) => c.client === client)?.lines.length ?? 0;
    return (
      clientLines +
      (includeExpenses ? state.drafts.expenses.lines.length : 0) +
      (includeExtras ? state.drafts.extras.lines.length : 0)
    );
  }, [state, client, includeExpenses, includeExtras]);

  function pickClient(next: string) {
    setClient(next);
    setToEmail(state?.profile.clientEmails[next] ?? "");
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      setState(null);
      setError(null);
      setSending(false);
    }
    onOpenChange(next);
  }

  async function createInvoice(): Promise<{ html: string; mailto: string; number: string } | null> {
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client,
          toEmail,
          includeExpenses,
          includeExtras,
          notes,
          fromName,
          fromEmail,
          paymentDetails,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        html?: string;
        mailto?: string;
        invoice?: { number: string };
        error?: string;
      } | null;
      if (!res.ok || !data?.html || !data.mailto || !data.invoice) {
        throw new Error(data?.error ?? "Could not create invoice");
      }
      return { html: data.html, mailto: data.mailto, number: data.invoice.number };
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create invoice");
      return null;
    } finally {
      setSending(false);
    }
  }

  async function handleEmail() {
    const created = await createInvoice();
    if (!created) return;
    downloadHtml(`${created.number}.html`, created.html);
    window.location.href = created.mailto;
    handleOpenChange(false);
  }

  async function handleDownload() {
    const created = await createInvoice();
    if (!created) return;
    downloadHtml(`${created.number}.html`, created.html);
    handleOpenChange(false);
  }

  const currency = state?.currency ?? "GBP";
  const loading = open && !state && !error;
  const disabled = busy || loading || sending || !client || !toEmail.trim() || lineCount === 0;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Send invoice</DialogTitle>
          <DialogDescription>
            Builds an invoice from unpaid work. Email opens in your mail app with the details filled
            in, and a printable file downloads so you can attach it.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground" role="status">
            Loading unpaid work...
          </p>
        ) : error && !state ? (
          <p className="py-6 text-center text-sm text-red-600 dark:text-red-400" role="alert">
            {error}
          </p>
        ) : !state ? null : state.drafts.clients.length === 0 &&
          state.drafts.expenses.total <= 0 &&
          state.drafts.extras.total <= 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nothing unpaid to invoice yet.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="invoice-client">Client</Label>
                <Select value={client} onValueChange={(value) => value && pickClient(value)}>
                  <SelectTrigger id="invoice-client" className="w-full" aria-label="Invoice client">
                    <SelectValue>{client || "Choose a client"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {state.drafts.clients.map((entry) => (
                      <SelectItem key={entry.client} value={entry.client}>
                        {entry.client} · {formatCurrencyExact(entry.total, currency)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="invoice-to">Send to</Label>
                <Input
                  id="invoice-to"
                  type="email"
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="accounts@client.com"
                  aria-label="Invoice recipient email"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="invoice-from-name">Your name</Label>
                <Input
                  id="invoice-from-name"
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  aria-label="Invoice from name"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="invoice-from-email">Your email</Label>
                <Input
                  id="invoice-from-email"
                  type="email"
                  value={fromEmail}
                  onChange={(e) => setFromEmail(e.target.value)}
                  aria-label="Invoice from email"
                />
              </div>
            </div>

            {(state.drafts.expenses.total > 0 || state.drafts.extras.total > 0) && (
              <div className="space-y-2 rounded-lg border p-3">
                {state.drafts.expenses.total > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Include expenses to claim</p>
                      <p className="text-xs text-muted-foreground">
                        {formatCurrencyExact(state.drafts.expenses.total, currency)}
                      </p>
                    </div>
                    <Switch
                      checked={includeExpenses}
                      onCheckedChange={setIncludeExpenses}
                      aria-label="Include expenses"
                    />
                  </div>
                )}
                {state.drafts.extras.total > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Include extra pay</p>
                      <p className="text-xs text-muted-foreground">
                        {formatCurrencyExact(state.drafts.extras.total, currency)}
                      </p>
                    </div>
                    <Switch
                      checked={includeExtras}
                      onCheckedChange={setIncludeExtras}
                      aria-label="Include extra pay"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <Label htmlFor="invoice-payment">Payment details</Label>
              <textarea
                id="invoice-payment"
                value={paymentDetails}
                onChange={(e) => setPaymentDetails(e.target.value)}
                rows={3}
                placeholder="Bank name, sort code, account number..."
                className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring flex w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                aria-label="Payment details"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <Label htmlFor="invoice-notes">Notes (optional)</Label>
              <Input
                id="invoice-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Payment terms, PO number..."
                aria-label="Invoice notes"
              />
            </div>

            <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
              <p className="font-medium tabular-nums" data-testid="invoice-preview-total">
                {formatCurrencyExact(previewTotal, currency)}
              </p>
              <p className="text-xs text-muted-foreground">
                {lineCount} line{lineCount === 1 ? "" : "s"} · invoice{" "}
                {`INV-${String(state.profile.nextNumber).padStart(4, "0")}`}
              </p>
            </div>
          </div>
        )}

        {error && state && (
          <p className="text-sm text-red-600 dark:text-red-400" role="alert">
            {error}
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => void handleDownload()}
            className="gap-1.5"
          >
            <Download className="size-4" />
            Download
          </Button>
          <Button
            type="button"
            disabled={disabled}
            onClick={() => void handleEmail()}
            className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            {sending ? <Send className="size-4" /> : <Mail className="size-4" />}
            {sending ? "Preparing..." : "Email invoice"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
