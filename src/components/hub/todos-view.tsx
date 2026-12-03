"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Check, CheckCircle2, Flag, ListTodo, Plus, Trash2 } from "lucide-react";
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
import { formatShortDate } from "@/lib/format";
import { type HubSnapshot, TODO_AREAS, type Todo, type TodoPriority } from "@/lib/types";

export interface NewTodoPayload {
  title: string;
  dueDate: string | null;
  priority: TodoPriority;
  area: string;
}

interface TodosViewProps {
  snapshot: HubSnapshot;
  busy: boolean;
  onAddTodo: (payload: NewTodoPayload) => Promise<void>;
  onToggleTodo: (id: string, completed: boolean) => Promise<void>;
  onDeleteTodo: (id: string) => Promise<void>;
  onClearCompleted: () => Promise<void>;
}

const PRIORITY_LABEL: Record<TodoPriority, string> = {
  high: "High priority",
  normal: "Normal",
  low: "Low priority",
};

const PRIORITY_RANK: Record<TodoPriority, number> = { high: 0, normal: 1, low: 2 };

export function sortOpenTodos(todos: Todo[]): Todo[] {
  return [...todos].sort((a, b) => {
    const dueA = a.dueDate ?? "9999-99-99";
    const dueB = b.dueDate ?? "9999-99-99";
    if (dueA !== dueB) return dueA < dueB ? -1 : 1;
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
}: TodosViewProps) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("normal");
  const [area, setArea] = useState<string>("Life");
  const [showCompleted, setShowCompleted] = useState(false);

  const today = snapshot.today;

  const groups = useMemo(() => {
    const open = sortOpenTodos(snapshot.todos.filter((t) => !t.completedAt));
    return {
      overdue: open.filter((t) => t.dueDate && t.dueDate < today),
      today: open.filter((t) => t.dueDate === today),
      upcoming: open.filter((t) => t.dueDate && t.dueDate > today),
      someday: open.filter((t) => !t.dueDate),
      openCount: open.length,
      completed: snapshot.todos
        .filter((t) => t.completedAt)
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    };
  }, [snapshot.todos, today]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    await onAddTodo({ title: trimmed, dueDate: dueDate || null, priority, area });
    setTitle("");
    setDueDate("");
    setPriority("normal");
  }

  const doneToday = groups.completed.filter((t) => t.completedAt?.slice(0, 10) === today).length;

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">To-Do</h2>
          <p className="text-sm text-muted-foreground">
            {groups.openCount === 0
              ? "Nothing open. Add something below."
              : `${groups.openCount} open${doneToday > 0 ? ` • ${doneToday} done today` : ""}`}
          </p>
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
              <Button type="submit" disabled={busy || !title.trim()} className="shrink-0 gap-1.5">
                <Plus className="size-4" />
                Add
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                aria-label="Due date"
                className="col-span-2 sm:col-span-1"
              />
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
          </form>
        </CardContent>
      </Card>

      {snapshot.todos.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <ListTodo className="size-8 text-muted-foreground" />
            <p className="font-medium">No tasks yet</p>
            <p className="max-w-xs text-sm text-muted-foreground">
              Add errands, invoices to send or gym prep. Give a task a due date and it shows up on
              your Overview and in reminders.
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
      <TodoGroup
        title="No date"
        todos={groups.someday}
        today={today}
        busy={busy}
        onToggle={onToggleTodo}
        onDelete={onDeleteTodo}
      />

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
