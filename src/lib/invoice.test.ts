import { describe, expect, it } from "vitest";
import {
  addDays,
  assembleInvoice,
  buildInvoiceDrafts,
  buildMailto,
  emptyInvoiceProfile,
  formatInvoiceNumber,
  renderInvoiceHtml,
} from "./invoice";
import type { FinanceTransaction, WorkSession } from "./types";

function shift(overrides: Partial<WorkSession>): WorkSession {
  return {
    id: "s1",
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

function tx(overrides: Partial<FinanceTransaction>): FinanceTransaction {
  return {
    id: "t1",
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

describe("invoice drafts", () => {
  it("groups unpaid shifts by client and keeps expenses separate", () => {
    const drafts = buildInvoiceDrafts(
      [
        shift({ id: "a" }),
        shift({
          id: "b",
          client: "Northstar Studio",
          project: "Brand",
          notes: "",
          earnings: 144,
          durationMinutes: 120,
          hourlyRate: 72,
          clockIn: "2026-12-03T10:00:00.000Z",
        }),
        shift({ id: "paid", paidAt: "2026-12-04T10:00:00.000Z" }),
      ],
      [tx({ id: "e1" }), tx({ id: "done", reimbursedAt: "2026-12-04T10:00:00.000Z" })],
    );

    expect(drafts.clients.map((c) => c.client)).toEqual(["Harbour Health", "Northstar Studio"]);
    expect(drafts.clients[0]?.total).toBe(272);
    expect(drafts.clients[0]?.hours).toBe(4);
    expect(drafts.expenses.total).toBe(18.5);
    expect(drafts.expenses.expenseIds).toEqual(["e1"]);
  });

  it("assembles an invoice with optional expenses and a due date", () => {
    const drafts = buildInvoiceDrafts([shift({ id: "a" })], [tx({ id: "e1" })]);
    const doc = assembleInvoice({
      drafts,
      client: "Harbour Health",
      includeExpenses: true,
      includeExtras: false,
      profile: emptyInvoiceProfile("Jack", "jack@example.com"),
      toEmail: "accounts@harbour.test",
      currency: "GBP",
      issueDate: "2026-12-05",
      dueDays: 14,
      notes: "Thanks",
    });

    expect(doc.number).toBe("INV-0001");
    expect(doc.dueDate).toBe("2026-12-19");
    expect(doc.total).toBe(290.5);
    expect(doc.lines).toHaveLength(2);
    expect(doc.toEmail).toBe("accounts@harbour.test");
  });

  it("rejects an empty invoice", () => {
    const drafts = buildInvoiceDrafts([], []);
    expect(() =>
      assembleInvoice({
        drafts,
        client: "Nobody",
        includeExpenses: false,
        includeExtras: false,
        profile: emptyInvoiceProfile(),
        toEmail: "a@b.c",
        currency: "GBP",
        issueDate: "2026-12-05",
      }),
    ).toThrow(/Nothing to invoice/);
  });
});

describe("invoice helpers", () => {
  it("formats numbers and dates", () => {
    expect(formatInvoiceNumber(7)).toBe("INV-0007");
    expect(addDays("2026-12-05", 14)).toBe("2026-12-19");
  });

  it("renders HTML without leaking unescaped tags", () => {
    const drafts = buildInvoiceDrafts(
      [shift({ id: "a", notes: "<script>x</script>" })],
      [],
    );
    const doc = assembleInvoice({
      drafts,
      client: "Harbour Health",
      includeExpenses: false,
      includeExtras: false,
      profile: emptyInvoiceProfile("Jack <Boss>", "jack@example.com"),
      toEmail: "accounts@harbour.test",
      currency: "GBP",
      issueDate: "2026-12-05",
    });
    const html = renderInvoiceHtml(doc);
    expect(html).toContain("Invoice INV-0001");
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(html).not.toContain("<script>x</script>");
  });

  it("builds a mailto link with the total and recipient", () => {
    const drafts = buildInvoiceDrafts([shift({ id: "a" })], []);
    const doc = assembleInvoice({
      drafts,
      client: "Harbour Health",
      includeExpenses: false,
      includeExtras: false,
      profile: emptyInvoiceProfile("Jack", "jack@example.com"),
      toEmail: "accounts@harbour.test",
      currency: "GBP",
      issueDate: "2026-12-05",
      notes: "Net 14",
    });
    const link = buildMailto(doc);
    expect(link.startsWith("mailto:accounts%40harbour.test?")).toBe(true);
    expect(link).toContain("Invoice%20INV-0001");
    expect(link).toContain("Net%2014");
    expect(link).not.toContain("+");
  });
});
