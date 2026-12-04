import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "./db";
import {
  createRecurringTodo,
  listRecurringTodos,
  materializeRecurringTodos,
  setRecurringTodoEnabled,
  stopRecurringTodo,
} from "./recurring-todos";

const owner = () => `test-${crypto.randomUUID()}`;

async function dueDates(ownerSub: string): Promise<string[]> {
  const rows = await sql<{ due: string }>(
    "select to_char(due_date, 'YYYY-MM-DD') as due from todos where owner_sub = $1 order by due_date",
    [ownerSub],
  );
  return rows.map((row) => row.due);
}

function series(days: number[], startDate: string, title = "Take bins out") {
  return { title, priority: "normal" as const, area: "Life", days, startDate };
}

describe("repeating tasks", () => {
  it("puts a weekly task on every matching day for the next five weeks", async () => {
    const sub = owner();
    await createRecurringTodo(sub, series([0], "2026-12-06"));
    await materializeRecurringTodos(sub, "2026-12-07");
    expect(await dueDates(sub)).toEqual([
      "2026-12-06",
      "2026-12-13",
      "2026-12-20",
      "2026-12-27",
      "2027-01-03",
      "2027-01-10",
    ]);

    const [row] = await sql<{ recurring_id: string; title: string }>(
      "select recurring_id, title from todos where owner_sub = $1 limit 1",
      [sub],
    );
    expect(row.title).toBe("Take bins out");
    expect((await listRecurringTodos(sub))[0].id).toBe(row.recurring_id);
  });

  it("does not duplicate on a second run, and every day means seven a week", async () => {
    const sub = owner();
    await createRecurringTodo(sub, series([0, 1, 2, 3, 4, 5, 6], "2026-12-07"));
    await materializeRecurringTodos(sub, "2026-12-07");
    await materializeRecurringTodos(sub, "2026-12-07");
    const dates = await dueDates(sub);
    expect(dates).toHaveLength(36);
    expect(new Set(dates).size).toBe(36);
  });

  it("never brings back a day that was deleted, and adds only newly reachable days", async () => {
    const sub = owner();
    await createRecurringTodo(sub, series([0], "2026-12-06"));
    await materializeRecurringTodos(sub, "2026-12-07");
    await sql("delete from todos where owner_sub = $1 and due_date = '2026-12-13'", [sub]);

    await materializeRecurringTodos(sub, "2026-12-07");
    expect(await dueDates(sub)).not.toContain("2026-12-13");

    await materializeRecurringTodos(sub, "2026-12-14");
    const dates = await dueDates(sub);
    expect(dates).not.toContain("2026-12-13");
    expect(dates.at(-1)).toBe("2027-01-17");
  });

  it("only fills in the last week after a long break", async () => {
    const sub = owner();
    await createRecurringTodo(sub, series([0, 1, 2, 3, 4, 5, 6], "2026-12-01"));
    await materializeRecurringTodos(sub, "2026-12-20");
    expect((await dueDates(sub))[0]).toBe("2026-12-13");
  });

  it("starts on the chosen date, not before", async () => {
    const sub = owner();
    await createRecurringTodo(sub, series([1], "2026-12-14"));
    await materializeRecurringTodos(sub, "2026-12-07");
    expect((await dueDates(sub))[0]).toBe("2026-12-14");
  });

  it("pausing removes upcoming days but keeps finished ones, and resuming starts from today", async () => {
    const sub = owner();
    const id = await createRecurringTodo(sub, series([0, 1, 2, 3, 4, 5, 6], "2026-12-07"));
    await materializeRecurringTodos(sub, "2026-12-07");
    await sql(
      "update todos set completed_at = now() where owner_sub = $1 and due_date = '2026-12-07'",
      [sub],
    );

    await setRecurringTodoEnabled(sub, id, false, "2026-12-08");
    expect(await dueDates(sub)).toEqual(["2026-12-07"]);
    await materializeRecurringTodos(sub, "2026-12-08");
    expect(await dueDates(sub)).toEqual(["2026-12-07"]);

    await setRecurringTodoEnabled(sub, id, true, "2026-12-10");
    await materializeRecurringTodos(sub, "2026-12-10");
    const dates = await dueDates(sub);
    expect(dates[0]).toBe("2026-12-07");
    expect(dates[1]).toBe("2026-12-10");
  });

  it("stopping keeps history but removes what is still to come", async () => {
    const sub = owner();
    const id = await createRecurringTodo(sub, series([0, 1, 2, 3, 4, 5, 6], "2026-12-07"));
    await materializeRecurringTodos(sub, "2026-12-09");
    await stopRecurringTodo(sub, id, "2026-12-09");
    expect(await dueDates(sub)).toEqual(["2026-12-07", "2026-12-08"]);
    expect(await listRecurringTodos(sub)).toEqual([]);
  });

  it("keeps each person's repeating tasks to themselves", async () => {
    const mine = owner();
    const theirs = owner();
    const id = await createRecurringTodo(mine, series([1], "2026-12-07"));
    await stopRecurringTodo(theirs, id, "2026-12-07");
    expect(await listRecurringTodos(mine)).toHaveLength(1);
  });
});
