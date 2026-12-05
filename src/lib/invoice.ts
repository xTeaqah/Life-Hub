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
        <td>${escapeHtml(line.date)}</td>
        <td>${escapeHtml(line.description)}</td>
        <td class="num">${line.quantity}</td>
        <td>${escapeHtml(line.unit)}</td>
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
  <p class="muted">Issued ${escapeHtml(doc.issueDate)} · Due ${escapeHtml(doc.dueDate)}</p>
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
        <th class="num">Qty</th>
        <th>Unit</th>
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

export function buildMailto(doc: InvoiceDocument): string {
  const money = moneyLabel(doc.total, doc.currency);
  const lines = doc.lines
    .map(
      (line) =>
        `- ${line.date}: ${line.description} (${line.quantity} ${line.unit} × ${moneyLabel(line.rate, doc.currency)} = ${moneyLabel(line.amount, doc.currency)})`,
    )
    .join("\n");

  const body = [
    `Hi,`,
    ``,
    `Please find invoice ${doc.number} for ${money}.`,
    ``,
    `Issue date: ${doc.issueDate}`,
    `Due date: ${doc.dueDate}`,
    ``,
    `Line items:`,
    lines,
    ``,
    doc.paymentDetails ? `Payment details:\n${doc.paymentDetails}\n` : null,
    doc.notes ? `Notes:\n${doc.notes}\n` : null,
    `Thanks,`,
    doc.fromName || "",
  ]
    .filter((part) => part !== null)
    .join("\n");

  const params = new URLSearchParams();
  params.set("subject", `Invoice ${doc.number} — ${money}`);
  params.set("body", body);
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
