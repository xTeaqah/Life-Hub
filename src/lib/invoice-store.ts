import crypto from "node:crypto";
import { sql } from "./db";
import {
  assembleInvoice,
  buildInvoiceDrafts,
  emptyInvoiceProfile,
  formatInvoiceNumber,
  renderInvoiceHtml,
  buildMailto,
  type InvoiceDocument,
  type InvoiceDrafts,
  type InvoiceProfile,
} from "./invoice";
import type { CurrencyCode, FinanceTransaction, WorkSession } from "./types";

interface ProfileRow {
  from_name: string;
  from_email: string;
  from_address: string;
  payment_details: string;
  next_number: number | string;
  client_emails: Record<string, string> | string | null;
}

function parseEmails(value: ProfileRow["client_emails"]): Record<string, string> {
  if (!value) return {};
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (!parsed || typeof parsed !== "object") return {};
      return Object.fromEntries(
        Object.entries(parsed as Record<string, unknown>).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      );
    } catch {
      return {};
    }
  }
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

function mapProfile(row: ProfileRow | undefined, fallback: InvoiceProfile): InvoiceProfile {
  if (!row) return fallback;
  return {
    fromName: row.from_name || fallback.fromName,
    fromEmail: row.from_email || fallback.fromEmail,
    fromAddress: row.from_address || "",
    paymentDetails: row.payment_details || "",
    nextNumber: Math.max(1, Number(row.next_number) || 1),
    clientEmails: parseEmails(row.client_emails),
  };
}

export async function loadInvoiceProfile(
  ownerSub: string,
  fallbackName = "",
  fallbackEmail = "",
): Promise<InvoiceProfile> {
  const rows = await sql<ProfileRow>(
    `select from_name, from_email, from_address, payment_details, next_number, client_emails
     from invoice_profile where owner_sub = $1`,
    [ownerSub],
  );
  return mapProfile(rows[0], emptyInvoiceProfile(fallbackName, fallbackEmail));
}

export async function saveInvoiceProfile(
  ownerSub: string,
  patch: Partial<InvoiceProfile> & { clientEmail?: { client: string; email: string } },
): Promise<InvoiceProfile> {
  const current = await loadInvoiceProfile(ownerSub);
  const clientEmails = { ...current.clientEmails };
  if (patch.clientEmails) Object.assign(clientEmails, patch.clientEmails);
  if (patch.clientEmail) {
    const email = patch.clientEmail.email.trim();
    if (email) clientEmails[patch.clientEmail.client] = email;
    else delete clientEmails[patch.clientEmail.client];
  }

  const next: InvoiceProfile = {
    fromName: patch.fromName ?? current.fromName,
    fromEmail: patch.fromEmail ?? current.fromEmail,
    fromAddress: patch.fromAddress ?? current.fromAddress,
    paymentDetails: patch.paymentDetails ?? current.paymentDetails,
    nextNumber: patch.nextNumber ?? current.nextNumber,
    clientEmails,
  };

  await sql(
    `insert into invoice_profile (owner_sub, from_name, from_email, from_address, payment_details, next_number, client_emails, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb, now())
     on conflict (owner_sub) do update set
       from_name = excluded.from_name,
       from_email = excluded.from_email,
       from_address = excluded.from_address,
       payment_details = excluded.payment_details,
       next_number = excluded.next_number,
       client_emails = excluded.client_emails,
       updated_at = now()`,
    [
      ownerSub,
      next.fromName,
      next.fromEmail,
      next.fromAddress,
      next.paymentDetails,
      next.nextNumber,
      JSON.stringify(next.clientEmails),
    ],
  );
  return next;
}

export interface SavedInvoice {
  id: string;
  number: string;
  client: string;
  toEmail: string;
  currency: CurrencyCode;
  issueDate: string;
  dueDate: string;
  total: number;
  status: "draft" | "sent";
  createdAt: string;
  sentAt: string | null;
}

export async function listRecentInvoices(ownerSub: string, limit = 10): Promise<SavedInvoice[]> {
  const rows = await sql<{
    id: string;
    number: string;
    client: string;
    to_email: string;
    currency: string;
    issue_date: string;
    due_date: string;
    total: string | number;
    status: string;
    created_at: string;
    sent_at: string | null;
  }>(
    `select id, number, client, to_email, currency,
            to_char(issue_date, 'YYYY-MM-DD') as issue_date,
            to_char(due_date, 'YYYY-MM-DD') as due_date,
            total, status, created_at, sent_at
     from invoices
     where owner_sub = $1
     order by created_at desc
     limit $2`,
    [ownerSub, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    client: row.client,
    toEmail: row.to_email,
    currency: (row.currency === "USD" || row.currency === "EUR" ? row.currency : "GBP") as CurrencyCode,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    total: Number(row.total),
    status: row.status === "draft" ? "draft" : "sent",
    createdAt: new Date(row.created_at).toISOString(),
    sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
  }));
}

export async function createAndRecordInvoice(input: {
  ownerSub: string;
  sessions: WorkSession[];
  transactions: FinanceTransaction[];
  client: string;
  includeExpenses: boolean;
  includeExtras: boolean;
  toEmail: string;
  currency: CurrencyCode;
  issueDate: string;
  dueDays?: number;
  notes?: string;
  profilePatch?: Partial<InvoiceProfile>;
}): Promise<{
  invoice: InvoiceDocument;
  saved: SavedInvoice;
  html: string;
  mailto: string;
  drafts: InvoiceDrafts;
  profile: InvoiceProfile;
}> {
  let profile = await loadInvoiceProfile(input.ownerSub);
  if (input.profilePatch) {
    profile = await saveInvoiceProfile(input.ownerSub, {
      ...input.profilePatch,
      clientEmail: { client: input.client, email: input.toEmail },
    });
  } else {
    profile = await saveInvoiceProfile(input.ownerSub, {
      clientEmail: { client: input.client, email: input.toEmail },
    });
  }

  const drafts = buildInvoiceDrafts(input.sessions, input.transactions);
  const invoice = assembleInvoice({
    drafts,
    client: input.client,
    includeExpenses: input.includeExpenses,
    includeExtras: input.includeExtras,
    profile,
    toEmail: input.toEmail,
    currency: input.currency,
    issueDate: input.issueDate,
    dueDays: input.dueDays,
    notes: input.notes,
  });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await sql(
    `insert into invoices (
       id, owner_sub, number, client, to_email, currency, issue_date, due_date,
       total, line_items, notes, status, created_at, sent_at
     ) values (
       $1, $2, $3, $4, $5, $6, $7::date, $8::date,
       $9, $10::jsonb, $11, 'sent', now(), now()
     )`,
    [
      id,
      input.ownerSub,
      invoice.number,
      invoice.client,
      invoice.toEmail,
      invoice.currency,
      invoice.issueDate,
      invoice.dueDate,
      invoice.total,
      JSON.stringify(invoice.lines),
      invoice.notes,
    ],
  );

  profile = await saveInvoiceProfile(input.ownerSub, {
    nextNumber: profile.nextNumber + 1,
  });

  return {
    invoice,
    saved: {
      id,
      number: invoice.number,
      client: invoice.client,
      toEmail: invoice.toEmail,
      currency: invoice.currency,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      total: invoice.total,
      status: "sent",
      createdAt: now,
      sentAt: now,
    },
    html: renderInvoiceHtml(invoice),
    mailto: buildMailto(invoice),
    drafts,
    profile,
  };
}

export { formatInvoiceNumber, buildInvoiceDrafts, renderInvoiceHtml, buildMailto };
