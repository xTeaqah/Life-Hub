"use client";

import { useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  ListTodo,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addDays, weekStartOf } from "@/lib/dates";
import { formatShortDate } from "@/lib/format";
import { describeRepeat, normalizeDays, weekDates, weekdayOf } from "@/lib/task-schedule";
import { DAY_SHORT, WEEK_ORDER } from "@/lib/weekly-plan";
import { type HubSnapshot, TODO_AREAS, type Todo, type TodoPriority } from "@/lib/types";

export interface NewTodoPayload {
  title: string;
  dueDate: string | null;
  priority: TodoPriority;
  area: string;
  repeatDays: number[] | null;
}

interface TodosViewProps {
  snapshot: HubSnapshot;
  busy: boolean;
  onAddTodo: (payload: NewTodoPayload) => Promise<void>;
  onToggleTodo: (id: string, completed: boolean) => Promise<void>;
  onDeleteTodo: (id: string) => Promise<void>;
  onClearCompleted: () => Promise<void>;
  onToggleSeries: (id: string, enabled: boolean) => Promise<void>;
  onStopSeries: (id: string) => Promise<void>;
}

const PRIORITY_LABEL: Record<TodoPriority, string> = {
  high: "High priority",
  normal: "Normal",
  low: "Low priority",
};

const PRIORITY_RANK: Record<TodoPriority, number> = { high: 0, normal: 1, low: 2 };

type RepeatMode = "none" | "daily" | "days";

const REPEAT_LABEL: Record<RepeatMode, string> = {
  none: "Does not repeat",
  daily: "Every day",
  days: "Choose days",
};

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export function sortOpenTodos(todos: Todo[]): Todo[] {
  return [...todos].sort((a, b) => {
    const dueA = a.dueDate ?? "9999-99-99";
    const dueB = b.dueDate ?? "9999-99-99";
    if (dueA !== dueB) return dueA < dueB ? -1 : 1;
    return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  });
}

function sortForDay(todos: Todo[]): Todo[] {
  return [...todos].sort((a, b) => {
    const doneA = a.completedAt ? 1 : 0;
    const doneB = b.completedAt ? 1 : 0;
    if (doneA !== doneB) return doneA - doneB;
    return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  });
}

export function TodosView({
  snapshot,
  busy,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onClearCompleted,
  onToggleSeries,
  onStopSeries,
}: TodosViewProps) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("normal");
  const [area, setArea] = useState<string>("Life");
  const [repeat, setRepeat] = useState<RepeatMode>("none");
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [showCompleted, setShowCompleted] = useState(false);
  const [mode, setMode] = useState<"week" | "list">("week");

  const today = snapshot.today;
  const [weekStart, setWeekStart] = useState(() => weekStartOf(today));
  const days = useMemo(() => weekDates(weekStart), [weekStart]);

  const groups = useMemo(() => {
    const open = sortOpenTodos(snapshot.todos.filter((t) => !t.completedAt));
    return {
      overdue: open.filter((t) => t.dueDate && t.dueDate < today),
      today: open.filter((t) => t.dueDate === today),
      upcoming: open.filter((t) => t.dueDate && t.dueDate > today),
      someday: open.filter((t) => !t.dueDate),
      completed: snapshot.todos
        .filter((t) => t.completedAt)
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    };
  }, [snapshot.todos, today]);

  const byDay = useMemo(() => {
    const map = new Map<string, Todo[]>();
    for (const todo of snapshot.todos) {
      if (!todo.dueDate) continue;
      map.set(todo.dueDate, [...(map.get(todo.dueDate) ?? []), todo]);
    }
    return map;
  }, [snapshot.todos]);

  const effectiveDays =
    repeat === "daily" ? EVERY_DAY : repeat === "days" ? normalizeDays(repeatDays) : null;
  const canAdd = title.trim().length > 0 && !(repeat === "days" && repeatDays.length === 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || !canAdd) return;
    await onAddTodo({
      title: trimmed,
      dueDate: dueDate || null,
      priority,
      area,
      repeatDays: effectiveDays,
    });
    setTitle("");
    setDueDate("");
    setPriority("normal");
    setRepeat("none");
    setRepeatDays([]);
  }

  function toggleRepeatDay(day: number) {
    setRepeatDays((current) =>
      current.includes(day) ? current.filter((d) => d !== day) : [...current, day],
    );
  }

  function addForDate(date: string) {
    setDueDate(date);
    const input = document.getElementById("todo-title");
    input?.scrollIntoView({ block: "center", behavior: "smooth" });
    input?.focus({ preventScroll: true });
  }

  const doneToday = groups.completed.filter((t) => t.completedAt?.slice(0, 10) === today).length;
  const dueNow = groups.overdue.length + groups.today.length;
  const weekEnd = days[6];
  const showingThisWeek = weekStart === weekStartOf(today);

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">To-Do</h2>
          <p className="text-sm text-muted-foreground">
            {dueNow === 0 && doneToday === 0
              ? "Nothing due today. Plan your week below."
              : [
                  `${dueNow} due today or overdue`,
                  doneToday > 0 ? `${doneToday} done today` : null,
                ]
                  .filter(Boolean)
                  .join(" • ")}
          </p>
        </div>
        <div className="flex rounded-lg border p-0.5" role="tablist" aria-label="Task view">
          {(["week", "list"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                mode === value
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {value === "week" ? "Week" : "List"}
            </button>
          ))}
        </div>
      </div>

      <Card>
        <CardContent className="pt-4">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <div className="flex gap-2">
              <Input
                id="todo-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What needs doing?"
                maxLength={200}
                aria-label="New task"
                autoComplete="off"
              />
              <Button type="submit" disabled={busy || !canAdd} className="shrink-0 gap-1.5">
                <Plus className="size-4" />
                Add
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                aria-label={repeat === "none" ? "Due date" : "Starts on"}
                className="col-span-2 sm:col-span-1"
              />
              <Select
                value={repeat}
                onValueChange={(v) => {
                  if (v) setRepeat(v as RepeatMode);
                }}
              >
                <SelectTrigger className="w-full" aria-label="Repeat">
                  <SelectValue>{REPEAT_LABEL[repeat]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(REPEAT_LABEL) as RepeatMode[]).map((value) => (
                    <SelectItem key={value} value={value}>
                      {REPEAT_LABEL[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={area}
                onValueChange={(v) => {
                  if (v) setArea(v);
                }}
              >
                <SelectTrigger className="w-full" aria-label="Area">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TODO_AREAS.map((a) => (
                    <SelectItem key={a} value={a}>
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={priority}
                onValueChange={(v) => {
                  if (v) setPriority(v as TodoPriority);
                }}
              >
                <SelectTrigger className="w-full" aria-label="Priority">
                  <SelectValue>{PRIORITY_LABEL[priority]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PRIORITY_LABEL) as TodoPriority[]).map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRIORITY_LABEL[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {repeat === "days" && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days to repeat on">
                {WEEK_ORDER.map((day) => {
                  const on = repeatDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleRepeatDay(day)}
                      className={`h-8 min-w-11 rounded-lg border px-2 text-xs font-medium transition-colors ${
                        on
                          ? "border-foreground bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {DAY_SHORT[day]}
                    </button>
                  );
                })}
              </div>
            )}
            {effectiveDays && effectiveDays.length > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Repeat className="size-3" />
                {describeRepeat(effectiveDays)}, starting{" "}
                {dueDate ? (dueDate === today ? "today" : formatShortDate(dueDate)) : "today"}.
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      {snapshot.todos.length === 0 && snapshot.recurringTodos.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <ListTodo className="size-8 text-muted-foreground" />
            <p className="font-medium">No tasks yet</p>
            <p className="max-w-xs text-sm text-muted-foreground">
              Add errands, invoices to send or gym prep. Give a task a date, or make it repeat, and
              it shows up in your week, on your Overview and in reminders.
            </p>
          </CardContent>
        </Card>
      )}

      <TodoGroup
        title="Overdue"
        tone="danger"
        todos={groups.overdue}
        today={today}
        busy={busy}
        onToggle={onToggleTodo}
        onDelete={onDeleteTodo}
      />

      {mode === "week" ? (
        <section className="space-y-3" aria-label="Week planner">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {formatShortDate(weekStart)} – {formatShortDate(weekEnd)}
            </h3>
            <div className="flex items-center gap-1">
              {!showingThisWeek && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setWeekStart(weekStartOf(today))}
                >
                  This week
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="Previous week"
                onClick={() => setWeekStart(addDays(weekStart, -7))}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="Next week"
                onClick={() => setWeekStart(addDays(weekStart, 7))}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
            {days.map((date) => (
              <DayColumn
                key={date}
                date={date}
                today={today}
                todos={sortForDay(byDay.get(date) ?? [])}
                busy={busy}
                onToggle={onToggleTodo}
                onDelete={onDeleteTodo}
                onAdd={addForDate}
              />
            ))}
          </div>
        </section>
      ) : (
        <>
          <TodoGroup
            title="Today"
            todos={groups.today}
            today={today}
            busy={busy}
            onToggle={onToggleTodo}
            onDelete={onDeleteTodo}
          />
          <TodoGroup
            title="Upcoming"
            todos={groups.upcoming}
            today={today}
            busy={busy}
            onToggle={onToggleTodo}
            onDelete={onDeleteTodo}
          />
        </>
      )}

      <TodoGroup
        title="No date"
        todos={groups.someday}
        today={today}
        busy={busy}
        onToggle={onToggleTodo}
        onDelete={onDeleteTodo}
      />

      {snapshot.recurringTodos.length > 0 && (
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Repeat className="size-4" />
              Repeating tasks
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {snapshot.recurringTodos.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {snapshot.recurringTodos.map((series) => (
              <div key={series.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p
                    className={`truncate text-sm font-medium ${series.enabled ? "" : "text-muted-foreground"}`}
                  >
                    {series.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {describeRepeat(series.days)}
                    {series.enabled ? "" : " • Paused"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="h-8 gap-1 text-xs"
                  onClick={() => void onToggleSeries(series.id, !series.enabled)}
                >
                  {series.enabled ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                  {series.enabled ? "Pause" : "Resume"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="h-8 text-xs text-red-600 dark:text-red-400"
                  aria-label={`Stop repeating "${series.title}"`}
                  onClick={() => void onStopSeries(series.id)}
                >
                  Stop
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {groups.completed.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowCompleted((v) => !v)}
              className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              aria-expanded={showCompleted}
            >
              <CheckCircle2 className="size-4" />
              Completed ({groups.completed.length})
            </button>
            {showCompleted && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void onClearCompleted()}
                className="h-7 text-xs text-muted-foreground"
              >
                Clear completed
              </Button>
            )}
          </div>
          {showCompleted && (
            <Card>
              <CardContent className="divide-y p-0">
                {groups.completed.map((todo) => (
                  <TodoRow
                    key={todo.id}
                    todo={todo}
                    today={today}
                    busy={busy}
                    onToggle={onToggleTodo}
                    onDelete={onDeleteTodo}
                  />
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function DayColumn({
  date,
  today,
  todos,
  busy,
  onToggle,
  onDelete,
  onAdd,
}: {
  date: string;
  today: string;
  todos: Todo[];
  busy: boolean;
  onToggle: (id: string, completed: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAdd: (date: string) => void;
}) {
  const isToday = date === today;
  const done = todos.filter((t) => t.completedAt).length;
  const label = DAY_SHORT[weekdayOf(date)];

  return (
    <div
      data-testid={`day-${date}`}
      className={`flex min-w-0 flex-col rounded-xl border bg-card ${
        isToday ? "border-foreground/60 ring-1 ring-foreground/20" : ""
      } ${date < today ? "opacity-90" : ""}`}
    >
      <div className="flex items-center justify-between gap-1 border-b px-3 py-2">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span
            className={`text-xs font-semibold uppercase tracking-wide ${
              isToday ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            {label}
          </span>
          <span className={`text-sm font-semibold tabular-nums ${isToday ? "" : "text-muted-foreground"}`}>
            {Number(date.slice(8))}
          </span>
          {todos.length > 0 && (
            <span className="text-[10px] tabular-nums text-muted-foreground">
              {done}/{todos.length}
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 text-muted-foreground"
          aria-label={`Add a task on ${label} ${Number(date.slice(8))}`}
          onClick={() => onAdd(date)}
        >
          <Plus className="size-4" />
        </Button>
      </div>
      <div className="flex-1 divide-y xl:min-h-24">
        {todos.length === 0 ? (
          <p className="px-3 py-2.5 text-xs text-muted-foreground">Nothing planned</p>
        ) : (
          todos.map((todo) => (
            <DayTask key={todo.id} todo={todo} busy={busy} onToggle={onToggle} onDelete={onDelete} />
          ))
        )}
      </div>
    </div>
  );
}

function DayTask({
  todo,
  busy,
  onToggle,
  onDelete,
}: {
  todo: Todo;
  busy: boolean;
  onToggle: (id: string, completed: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const done = Boolean(todo.completedAt);
  return (
    <div className="group relative flex items-start gap-2 px-3 py-2 xl:gap-1.5 xl:px-2">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mark "${todo.title}" as not done` : `Complete "${todo.title}"`}
        disabled={busy}
        onClick={() => void onToggle(todo.id, !done)}
        className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors xl:size-4 ${
          done
            ? "border-emerald-500 bg-emerald-500 text-white"
            : "border-muted-foreground/40 hover:border-emerald-500"
        }`}
      >
        {done && <Check className="size-3 xl:size-2.5" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <p
          className={`break-words text-sm leading-snug xl:text-[13px] ${done ? "text-muted-foreground line-through" : "font-medium"}`}
        >
          {todo.title}
        </p>
        {(todo.recurringId || (todo.priority === "high" && !done)) && (
          <div className="mt-0.5 flex items-center gap-1.5 text-muted-foreground">
            {todo.recurringId && <Repeat className="size-3" aria-label="Repeats" />}
            {todo.priority === "high" && !done && (
              <Flag className="size-3 text-amber-600 dark:text-amber-400" aria-label="High priority" />
            )}
          </div>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="-mr-1 size-6 shrink-0 text-muted-foreground xl:absolute xl:top-1 xl:right-1 xl:bg-card xl:opacity-0 xl:group-focus-within:opacity-100 xl:group-hover:opacity-100"
        disabled={busy}
        aria-label={`Delete "${todo.title}"`}
        onClick={() => void onDelete(todo.id)}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}

function TodoGroup({
  title,
  todos,
  today,
  busy,
  tone,
  onToggle,
  onDelete,
}: {
  title: string;
  todos: Todo[];
  today: string;
  busy: boolean;
  tone?: "danger";
  onToggle: (id: string, completed: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  if (todos.length === 0) return null;
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle
          className={`flex items-center gap-2 text-sm ${tone === "danger" ? "text-red-600 dark:text-red-400" : ""}`}
        >
          {title}
          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
            {todos.length}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y p-0">
        {todos.map((todo) => (
          <TodoRow
            key={todo.id}
            todo={todo}
            today={today}
            busy={busy}
            onToggle={onToggle}
            onDelete={onDelete}
          />
        ))}
      </CardContent>
    </Card>
  );
}

function TodoRow({
  todo,
  today,
  busy,
  onToggle,
  onDelete,
}: {
  todo: Todo;
  today: string;
  busy: boolean;
  onToggle: (id: string, completed: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const done = Boolean(todo.completedAt);
  const overdue = !done && todo.dueDate !== null && todo.dueDate < today;

  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mark "${todo.title}" as not done` : `Complete "${todo.title}"`}
        disabled={busy}
        onClick={() => void onToggle(todo.id, !done)}
        className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
          done
            ? "border-emerald-500 bg-emerald-500 text-white"
            : "border-muted-foreground/40 hover:border-emerald-500"
        }`}
      >
        {done && <Check className="size-3.5" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm ${done ? "text-muted-foreground line-through" : "font-medium"}`}>
          {todo.title}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span>{todo.area}</span>
          {todo.recurringId && (
            <span className="flex items-center gap-1">
              <Repeat className="size-3" />
              Repeats
            </span>
          )}
          {todo.dueDate && (
            <span
              className={`flex items-center gap-1 ${overdue ? "font-medium text-red-600 dark:text-red-400" : ""}`}
            >
              <CalendarDays className="size-3" />
              {todo.dueDate === today ? "Today" : formatShortDate(todo.dueDate)}
            </span>
          )}
          {todo.priority === "high" && !done && (
            <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
              <Flag className="size-3" /> High
            </span>
          )}
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 shrink-0 text-muted-foreground"
        disabled={busy}
        aria-label={`Delete "${todo.title}"`}
        onClick={() => void onDelete(todo.id)}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}
