import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "./db";
import { createAndRecordInvoice, loadInvoiceProfile, saveInvoiceProfile } from "./invoice-store";
import type { FinanceTransaction, WorkSession } from "./types";

const owner = () => `invoice-${crypto.randomUUID()}`;

async function seedOwner(sub: string) {
  await sql(
    `insert into user_settings (owner_sub, display_name, currency)
     values ($1, 'Jack', 'GBP')
     on conflict (owner_sub) do nothing`,
    [sub],
  );
}

function shift(overrides: Partial<WorkSession>): WorkSession {
  return {
    id: crypto.randomUUID(),
    client: "Harbour Health",
    project: "Portal",
    notes: "Forms",
    hourlyRate: 68,
    clockIn: "2026-12-01T09:00:00.000Z",
    clockOut: "2026-12-01T13:00:00.000Z",
    durationMinutes: 240,
    earnings: 272,
    paidAt: null,
    isSample: false,
    ...overrides,
  };
}

function expense(overrides: Partial<FinanceTransaction> = {}): FinanceTransaction {
  return {
    id: crypto.randomUUID(),
    type: "expense",
    source: "work_expense",
    workSessionId: null,
    category: "Travel",
    description: "Train",
    amount: 18.5,
    txDate: "2026-12-02",
    taxDeductible: true,
    reimbursedAt: null,
    countsTowardOwed: false,
    paidFrom: "bank",
    isSample: false,
    ...overrides,
  };
}

describe("invoice store", () => {
  it("saves profile details and remembers client emails", async () => {
    const sub = owner();
    await seedOwner(sub);
    const saved = await saveInvoiceProfile(sub, {
      fromName: "Jack Amos",
      fromEmail: "jack@example.com",
      paymentDetails: "Sort 00-00-00 Acc 12345678",
      clientEmail: { client: "Harbour Health", email: "accounts@harbour.test" },
    });
    expect(saved.fromName).toBe("Jack Amos");
    expect(saved.clientEmails["Harbour Health"]).toBe("accounts@harbour.test");

    const loaded = await loadInvoiceProfile(sub);
    expect(loaded.paymentDetails).toContain("Sort");
    expect(loaded.clientEmails["Harbour Health"]).toBe("accounts@harbour.test");
  });

  it("records an invoice, returns mailto/html, and bumps the next number", async () => {
    const sub = owner();
    await seedOwner(sub);
    await saveInvoiceProfile(sub, {
      fromName: "Jack",
      fromEmail: "jack@example.com",
      paymentDetails: "Pay by bank transfer",
    });

    const first = await createAndRecordInvoice({
      ownerSub: sub,
      sessions: [shift({})],
      transactions: [expense()],
      client: "Harbour Health",
      includeExpenses: true,
      includeExtras: false,
      toEmail: "accounts@harbour.test",
      currency: "GBP",
      issueDate: "2026-12-05",
    });

    expect(first.invoice.number).toBe("INV-0001");
    expect(first.invoice.total).toBe(290.5);
    expect(first.html).toContain("Invoice INV-0001");
    expect(first.mailto).toContain("mailto:accounts%40harbour.test");
    expect(first.profile.nextNumber).toBe(2);
    expect(first.profile.clientEmails["Harbour Health"]).toBe("accounts@harbour.test");

    const second = await createAndRecordInvoice({
      ownerSub: sub,
      sessions: [shift({ id: crypto.randomUUID(), earnings: 100, durationMinutes: 60, hourlyRate: 100 })],
      transactions: [],
      client: "Harbour Health",
      includeExpenses: false,
      includeExtras: false,
      toEmail: "accounts@harbour.test",
      currency: "GBP",
      issueDate: "2026-12-05",
    });
    expect(second.invoice.number).toBe("INV-0002");
  });
});
