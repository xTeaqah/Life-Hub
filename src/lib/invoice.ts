import { toISODate } from "./format";
import type { CurrencyCode, FinanceTransaction, WorkSession } from "./types";

export interface InvoiceLine {
  date: string;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  sessionId?: string;
  expenseId?: string;
  incomeId?: string;
}

export interface InvoiceClientDraft {
  client: string;
  total: number;
  hours: number;
  shifts: number;
  lines: InvoiceLine[];
  sessionIds: string[];
}

export interface InvoiceExtrasDraft {
  total: number;
  lines: InvoiceLine[];
  expenseIds: string[];
  incomeIds: string[];
}

export interface InvoiceDrafts {
  clients: InvoiceClientDraft[];
  expenses: InvoiceExtrasDraft;
  extras: InvoiceExtrasDraft;
}

export interface InvoiceDocument {
  number: string;
  client: string;
  toEmail: string;
  fromName: string;
  fromEmail: string;
  fromAddress: string;
  paymentDetails: string;
  currency: CurrencyCode;
  issueDate: string;
  dueDate: string;
  notes: string;
  lines: InvoiceLine[];
  total: number;
  sessionIds: string[];
  expenseIds: string[];
  incomeIds: string[];
}

export interface InvoiceProfile {
  fromName: string;
  fromEmail: string;
  fromAddress: string;
  paymentDetails: string;
  nextNumber: number;
  clientEmails: Record<string, string>;
}

const toCents = (value: number) => Math.round(value * 100);
const money = (cents: number) => cents / 100;

function isOwedExpense(tx: FinanceTransaction) {
  return tx.source === "work_expense" && tx.type === "expense" && tx.reimbursedAt === null;
}

function isOwedIncome(tx: FinanceTransaction) {
  return (
    tx.type === "income" &&
    tx.source !== "work_session" &&
    tx.countsTowardOwed &&
    tx.reimbursedAt === null
  );
}

function hoursFromMinutes(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

/** Groups unpaid shifts by client, and keeps claimable expenses / extra pay separate. */
export function buildInvoiceDrafts(
  sessions: WorkSession[],
  transactions: FinanceTransaction[],
): InvoiceDrafts {
  const unpaid = sessions.filter((s) => s.clockOut !== null && s.paidAt === null);
  const byClient = new Map<string, InvoiceClientDraft>();

  for (const session of unpaid) {
    const client = session.client.trim() || "General";
    const draft = byClient.get(client) ?? {
      client,
      total: 0,
      hours: 0,
      shifts: 0,
      lines: [],
      sessionIds: [],
    };
    const hours = hoursFromMinutes(session.durationMinutes);
    const date = toISODate(new Date(session.clockIn));
    const project = session.project.trim();
    draft.lines.push({
      date,
      description: project
        ? `${project}${session.notes.trim() ? ` — ${session.notes.trim()}` : ""}`
        : session.notes.trim() || "Work",
      quantity: hours,
      unit: "hours",
      rate: session.hourlyRate,
      amount: session.earnings,
      sessionId: session.id,
    });
    draft.total = money(toCents(draft.total) + toCents(session.earnings));
    draft.hours = Math.round((draft.hours + hours) * 100) / 100;
    draft.shifts += 1;
    draft.sessionIds.push(session.id);
    byClient.set(client, draft);
  }

  const expenseLines: InvoiceLine[] = [];
  const expenseIds: string[] = [];
  let expenseCents = 0;
  for (const tx of transactions.filter(isOwedExpense)) {
    expenseIds.push(tx.id);
    expenseCents += toCents(tx.amount);
    expenseLines.push({
      date: tx.txDate,
      description: tx.description.trim() || tx.category || "Expense to claim",
      quantity: 1,
      unit: "item",
      rate: tx.amount,
      amount: tx.amount,
      expenseId: tx.id,
    });
  }

  const extraLines: InvoiceLine[] = [];
  const incomeIds: string[] = [];
  let extraCents = 0;
  for (const tx of transactions.filter(isOwedIncome)) {
    incomeIds.push(tx.id);
    extraCents += toCents(tx.amount);
    extraLines.push({
      date: tx.txDate,
      description: tx.description.trim() || tx.category || "Extra pay",
      quantity: 1,
      unit: "item",
      rate: tx.amount,
      amount: tx.amount,
      incomeId: tx.id,
    });
  }

  return {
    clients: [...byClient.values()].sort((a, b) => a.client.localeCompare(b.client)),
    expenses: { total: money(expenseCents), lines: expenseLines, expenseIds, incomeIds: [] },
    extras: { total: money(extraCents), lines: extraLines, expenseIds: [], incomeIds },
  };
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return toISODate(date);
}

export function formatInvoiceNumber(n: number): string {
  return `INV-${String(Math.max(1, Math.floor(n))).padStart(4, "0")}`;
}

export function assembleInvoice(input: {
  drafts: InvoiceDrafts;
  client: string;
  includeExpenses: boolean;
  includeExtras: boolean;
  profile: InvoiceProfile;
  toEmail: string;
  currency: CurrencyCode;
  issueDate: string;
  dueDays?: number;
  notes?: string;
  number?: string;
}): InvoiceDocument {
  const clientDraft = input.drafts.clients.find((c) => c.client === input.client);
  if (!clientDraft && !(input.includeExpenses || input.includeExtras)) {
    throw new Error("Nothing to invoice for that client");
  }

  const lines = [
    ...(clientDraft?.lines ?? []),
    ...(input.includeExpenses ? input.drafts.expenses.lines : []),
    ...(input.includeExtras ? input.drafts.extras.lines : []),
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  if (lines.length === 0) throw new Error("Nothing to invoice");

  const total = money(lines.reduce((sum, line) => sum + toCents(line.amount), 0));
  const number = input.number ?? formatInvoiceNumber(input.profile.nextNumber);

  return {
    number,
    client: input.client || "Work",
    toEmail: input.toEmail.trim(),
    fromName: input.profile.fromName.trim(),
    fromEmail: input.profile.fromEmail.trim(),
    fromAddress: input.profile.fromAddress.trim(),
    paymentDetails: input.profile.paymentDetails.trim(),
    currency: input.currency,
    issueDate: input.issueDate,
    dueDate: addDays(input.issueDate, input.dueDays ?? 14),
    notes: (input.notes ?? "").trim(),
    lines,
    total,
    sessionIds: clientDraft?.sessionIds ?? [],
    expenseIds: input.includeExpenses ? input.drafts.expenses.expenseIds : [],
    incomeIds: input.includeExtras ? input.drafts.extras.incomeIds : [],
  };
}

function moneyLabel(amount: number, currency: CurrencyCode): string {
  const locale = currency === "GBP" ? "en-GB" : currency === "EUR" ? "de-DE" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/** e.g. 2026-12-05 → 5 December 2026 */
export function formatDisplayDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Shorter date for line items, e.g. 30 Nov 2026 */
export function formatLineDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function quantityLabel(quantity: number, unit: string): string {
  if (unit === "hours") {
    const rounded = Number.isInteger(quantity) ? String(quantity) : String(quantity);
    return `${rounded} ${quantity === 1 ? "hour" : "hours"}`;
  }
  if (unit === "item") return quantity === 1 ? "1 item" : `${quantity} items`;
  return `${quantity} ${unit}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** A printable HTML invoice you can download or open and save as PDF. */
export function renderInvoiceHtml(doc: InvoiceDocument): string {
  const rows = doc.lines
    .map(
      (line) => `<tr>
        <td>${escapeHtml(formatLineDate(line.date))}</td>
        <td>${escapeHtml(line.description)}</td>
        <td class="num">${escapeHtml(quantityLabel(line.quantity, line.unit))}</td>
        <td class="num">${escapeHtml(moneyLabel(line.rate, doc.currency))}</td>
        <td class="num">${escapeHtml(moneyLabel(line.amount, doc.currency))}</td>
      </tr>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<title>Invoice ${escapeHtml(doc.number)}</title>
<style>
  :root { color-scheme: light; }
  body { font-family: Georgia, "Times New Roman", serif; margin: 40px; color: #111; }
  h1 { font-size: 28px; margin: 0 0 4px; }
  .muted { color: #555; font-size: 14px; }
  .grid { display: flex; justify-content: space-between; gap: 24px; margin: 28px 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th, td { border-bottom: 1px solid #ddd; padding: 8px 6px; text-align: left; font-size: 14px; vertical-align: top; }
  th { font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: #555; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .total { font-size: 18px; font-weight: 700; margin-top: 16px; text-align: right; }
  .box { white-space: pre-wrap; border: 1px solid #ddd; padding: 12px; border-radius: 8px; margin-top: 20px; font-size: 14px; }
  @media print { body { margin: 16px; } }
</style>
</head>
<body>
  <h1>Invoice ${escapeHtml(doc.number)}</h1>
  <p class="muted">Issued ${escapeHtml(formatDisplayDate(doc.issueDate))} · Due ${escapeHtml(formatDisplayDate(doc.dueDate))}</p>
  <div class="grid">
    <div>
      <p class="muted">From</p>
      <p><strong>${escapeHtml(doc.fromName || "Your name")}</strong></p>
      ${doc.fromEmail ? `<p>${escapeHtml(doc.fromEmail)}</p>` : ""}
      ${doc.fromAddress ? `<p class="muted">${escapeHtml(doc.fromAddress)}</p>` : ""}
    </div>
    <div>
      <p class="muted">Bill to</p>
      <p><strong>${escapeHtml(doc.client)}</strong></p>
      ${doc.toEmail ? `<p>${escapeHtml(doc.toEmail)}</p>` : ""}
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Description</th>
        <th class="num">Quantity</th>
        <th class="num">Rate</th>
        <th class="num">Amount</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <p class="total">Total due ${escapeHtml(moneyLabel(doc.total, doc.currency))}</p>
  ${doc.paymentDetails ? `<div class="box"><strong>Payment details</strong>\n${escapeHtml(doc.paymentDetails)}</div>` : ""}
  ${doc.notes ? `<div class="box"><strong>Notes</strong>\n${escapeHtml(doc.notes)}</div>` : ""}
</body>
</html>`;
}

/** Plain-text invoice email. Mail apps opened via mailto cannot show HTML. */
export function buildInvoiceEmailBody(doc: InvoiceDocument): string {
  const total = moneyLabel(doc.total, doc.currency);
  const rule = "----------------------------------------";
  const greeting = doc.client.trim() ? `Dear ${doc.client.trim()},` : "Hello,";

  const items = doc.lines
    .map((line) => {
      const qty = quantityLabel(line.quantity, line.unit);
      const rate = moneyLabel(line.rate, doc.currency);
      const amount = moneyLabel(line.amount, doc.currency);
      return [
        `${formatLineDate(line.date)}  ${line.description}`,
        `  ${qty} @ ${rate}`.padEnd(28, " ") + amount,
      ].join("\n");
    })
    .join("\n\n");

  return [
    greeting,
    ``,
    `Please find invoice ${doc.number} for the work detailed below.`,
    ``,
    `Invoice number:  ${doc.number}`,
    `Bill to:         ${doc.client}`,
    `Issue date:      ${formatDisplayDate(doc.issueDate)}`,
    `Due date:        ${formatDisplayDate(doc.dueDate)}`,
    `Amount due:      ${total}`,
    ``,
    `Summary of work`,
    rule,
    items,
    rule,
    `Total due`.padEnd(28, " ") + total,
    ``,
    doc.paymentDetails ? `Payment details\n${rule}\n${doc.paymentDetails}\n` : null,
    doc.notes ? `Notes\n${rule}\n${doc.notes}\n` : null,
    `A printable copy of this invoice has been downloaded — please attach it if helpful.`,
    ``,
    `Kind regards,`,
    doc.fromName || "",
    doc.fromEmail || null,
  ]
    .filter((part) => part !== null && part !== undefined)
    .join("\n")
    .trimEnd();
}

export function buildMailto(doc: InvoiceDocument): string {
  const total = moneyLabel(doc.total, doc.currency);
  const subject = doc.client.trim()
    ? `Invoice ${doc.number} for ${doc.client.trim()} — ${total}`
    : `Invoice ${doc.number} — ${total}`;

  const params = new URLSearchParams();
  params.set("subject", subject);
  params.set("body", buildInvoiceEmailBody(doc));
  const email = encodeURIComponent(doc.toEmail);
  // URLSearchParams encodes spaces as +, which mailto clients mishandle.
  return `mailto:${email}?${params.toString().replaceAll("+", "%20")}`;
}

export function emptyInvoiceProfile(displayName = "", email = ""): InvoiceProfile {
  return {
    fromName: displayName,
    fromEmail: email,
    fromAddress: "",
    paymentDetails: "",
    nextNumber: 1,
    clientEmails: {},
  };
}
