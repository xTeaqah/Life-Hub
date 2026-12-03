"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Dumbbell,
  Flame,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { HubAnalytics } from "@/lib/analytics";
import { formatShortDate } from "@/lib/format";
import type { HubSnapshot, RoutineExercise, WorkoutRoutine } from "@/lib/types";

interface GymViewProps {
  snapshot: HubSnapshot;
  analytics: HubAnalytics;
  busy: boolean;
  initialRoutineToStart: WorkoutRoutine | null;
  onClearInitialRoutine: () => void;
  onSaveRoutine: (payload: {
    id?: string;
    name: string;
    focus: string;
    exercises: RoutineExercise[];
  }) => Promise<void>;
  onDeleteRoutine: (id: string) => Promise<void>;
  onLogWorkout: (payload: {
    routineId: string | null;
    routineName: string;
    workoutDate: string;
    durationMinutes: number;
    notes: string;
    sets: { exerciseName: string; weight: number; reps: number; rpe?: number | null }[];
  }) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
}

interface ActiveSetRow {
  weight: string;
  reps: string;
  completed: boolean;
}

interface ActiveExerciseBlock {
  name: string;
  muscleGroup: string;
  restSeconds: number;
  previousLabel: string;
  sets: ActiveSetRow[];
}

export function GymView({
  snapshot,
  analytics,
  busy,
  initialRoutineToStart,
  onClearInitialRoutine,
  onSaveRoutine,
  onDeleteRoutine,
  onLogWorkout,
  onDeleteWorkout,
}: GymViewProps) {
  const { settings, today } = snapshot;
  const unit = settings.weightUnit;

  // Progression chart selected exercise
  const [selectedExercise, setSelectedExercise] = useState<string>(
    analytics.gym.exerciseNames[0] ?? "",
  );
  const activeExerciseName =
    selectedExercise && analytics.gym.exerciseSeriesMap[selectedExercise]
      ? selectedExercise
      : analytics.gym.exerciseNames[0] ?? "";

  // Live Workout Session State
  const [activeWorkout, setActiveWorkout] = useState<{
    routineId: string | null;
    routineName: string;
    startedAt: number;
    notes: string;
    exercises: ActiveExerciseBlock[];
  } | null>(null);
  const [newExerciseInput, setNewExerciseInput] = useState("");
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  const [restDuration, setRestDuration] = useState(120);

  // Routine Builder Modal
  const [routineOpen, setRoutineOpen] = useState(false);
  const [routineForm, setRoutineForm] = useState<{
    id?: string;
    name: string;
    focus: string;
    exercises: RoutineExercise[];
  }>({
    name: "",
    focus: "",
    exercises: [
      {
        name: "",
        muscleGroup: "Chest",
        targetSets: 3,
        targetReps: "8-10",
        targetWeight: 60,
        restSeconds: 120,
      },
    ],
  });

  // Start routine triggered from Overview
  useEffect(() => {
    if (initialRoutineToStart) {
      startSessionFromRoutine(initialRoutineToStart);
      onClearInitialRoutine();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoutineToStart]);

  // Countdown rest timer
  useEffect(() => {
    if (restSecondsLeft <= 0) return;
    const id = setInterval(() => {
      setRestSecondsLeft((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [restSecondsLeft]);

  function startRestTimer(seconds: number) {
    setRestDuration(seconds);
    setRestSecondsLeft(seconds);
  }

  function startSessionFromRoutine(routine: WorkoutRoutine | null) {
    if (!routine) {
      setActiveWorkout({
        routineId: null,
        routineName: "Freestyle Session",
        startedAt: Date.now(),
        notes: "",
        exercises: [
          {
            name: "Barbell Bench Press",
            muscleGroup: "Chest",
            restSeconds: 120,
            previousLabel: formatPrev(
              analytics.gym.lastSessionByExercise["Barbell Bench Press"],
              unit,
            ),
            sets: [
              { weight: "60", reps: "8", completed: false },
              { weight: "60", reps: "8", completed: false },
              { weight: "60", reps: "8", completed: false },
            ],
          },
        ],
      });
      return;
    }

    const blocks: ActiveExerciseBlock[] = routine.exercises.map((ex) => {
      const prev = analytics.gym.lastSessionByExercise[ex.name];
      const defaultWeight = prev ? prev.weight : ex.targetWeight;
      const defaultReps = prev
        ? String(prev.reps)
        : ex.targetReps.split("-")[0] || "8";
      return {
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        restSeconds: ex.restSeconds || 120,
        previousLabel: formatPrev(prev, unit),
        sets: Array.from({ length: Math.max(1, ex.targetSets) }, () => ({
          weight: String(defaultWeight),
          reps: defaultReps,
          completed: false,
        })),
      };
    });

    setActiveWorkout({
      routineId: routine.id,
      routineName: routine.name,
      startedAt: Date.now(),
      notes: "",
      exercises: blocks,
    });
  }

  function updateSet(
    exIdx: number,
    setIdx: number,
    patch: Partial<ActiveSetRow>,
  ) {
    setActiveWorkout((prev) => {
      if (!prev) return null;
      const nextEx = prev.exercises.map((ex, i) => {
        if (i !== exIdx) return ex;
        const nextSets = ex.sets.map((s, j) =>
          j === setIdx ? { ...s, ...patch } : s,
        );
        return { ...ex, sets: nextSets };
      });
      return { ...prev, exercises: nextEx };
    });
    if (patch.completed === true && activeWorkout) {
      const rest = activeWorkout.exercises[exIdx]?.restSeconds || 120;
      startRestTimer(rest);
    }
  }

  function addSetToExercise(exIdx: number) {
    setActiveWorkout((prev) => {
      if (!prev) return null;
      const nextEx = prev.exercises.map((ex, i) => {
        if (i !== exIdx) return ex;
        const last = ex.sets[ex.sets.length - 1] ?? {
          weight: "20",
          reps: "10",
          completed: false,
        };
        return {
          ...ex,
          sets: [...ex.sets, { weight: last.weight, reps: last.reps, completed: false }],
        };
      });
      return { ...prev, exercises: nextEx };
    });
  }

  function removeSetFromExercise(exIdx: number, setIdx: number) {
    setActiveWorkout((prev) => {
      if (!prev) return null;
      const nextEx = prev.exercises.map((ex, i) => {
        if (i !== exIdx || ex.sets.length <= 1) return ex;
        return { ...ex, sets: ex.sets.filter((_, j) => j !== setIdx) };
      });
      return { ...prev, exercises: nextEx };
    });
  }

  function addExerciseToActiveWorkout() {
    const name = newExerciseInput.trim();
    if (!name || !activeWorkout) return;
    const prev = analytics.gym.lastSessionByExercise[name];
    setActiveWorkout({
      ...activeWorkout,
      exercises: [
        ...activeWorkout.exercises,
        {
          name,
          muscleGroup: "Custom",
          restSeconds: 120,
          previousLabel: formatPrev(prev, unit),
          sets: [
            {
              weight: prev ? String(prev.weight) : "40",
              reps: prev ? String(prev.reps) : "10",
              completed: false,
            },
          ],
        },
      ],
    });
    setNewExerciseInput("");
  }

  async function finishActiveWorkout() {
    if (!activeWorkout) return;
    const completedSets = activeWorkout.exercises.flatMap((ex) =>
      ex.sets
        .filter((s) => s.completed && Number(s.reps) > 0)
        .map((s) => ({
          exerciseName: ex.name,
          weight: Math.max(0, Number(s.weight) || 0),
          reps: Math.max(1, Math.round(Number(s.reps) || 1)),
        })),
    );

    const setsToSave =
      completedSets.length > 0
        ? completedSets
        : activeWorkout.exercises.flatMap((ex) =>
            ex.sets
              .filter((s) => Number(s.reps) > 0)
              .map((s) => ({
                exerciseName: ex.name,
                weight: Math.max(0, Number(s.weight) || 0),
                reps: Math.max(1, Math.round(Number(s.reps) || 1)),
              })),
          );

    if (setsToSave.length === 0) return;

    const elapsedMin = Math.max(
      10,
      Math.round((Date.now() - activeWorkout.startedAt) / 60_000),
    );

    await onLogWorkout({
      routineId: activeWorkout.routineId,
      routineName: activeWorkout.routineName,
      workoutDate: today,
      durationMinutes: elapsedMin,
      notes: activeWorkout.notes.trim(),
      sets: setsToSave,
    });
    setActiveWorkout(null);
    setRestSecondsLeft(0);
  }

  async function handleSaveRoutineSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = routineForm.exercises
      .filter((ex) => ex.name.trim().length > 0)
      .map((ex) => ({
        ...ex,
        name: ex.name.trim(),
        muscleGroup: ex.muscleGroup.trim() || "General",
        targetSets: Math.max(1, Number(ex.targetSets) || 3),
        targetReps: ex.targetReps.trim() || "8-10",
        targetWeight: Math.max(0, Number(ex.targetWeight) || 0),
        restSeconds: Math.max(30, Number(ex.restSeconds) || 120),
      }));
    if (!routineForm.name.trim() || cleaned.length === 0) return;

    await onSaveRoutine({
      id: routineForm.id,
      name: routineForm.name.trim(),
      focus: routineForm.focus.trim(),
      exercises: cleaned,
    });
    setRoutineOpen(false);
  }

  const activeTotalVolume = activeWorkout
    ? activeWorkout.exercises.reduce(
        (sum, ex) =>
          sum +
          ex.sets.reduce(
            (sSum, s) =>
              sSum + (s.completed ? (Number(s.weight) || 0) * (Number(s.reps) || 0) : 0),
            0,
          ),
        0,
      )
    : 0;

  const activeCompletedSets = activeWorkout
    ? activeWorkout.exercises.reduce(
        (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
        0,
      )
    : 0;

  const progressionData = activeExerciseName
    ? analytics.gym.exerciseSeriesMap[activeExerciseName] ?? []
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Gym Progress</h1>
          <p className="text-sm text-muted-foreground">
            Build routines, log progressive overload on your phone, and track strength PRs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!activeWorkout && (
            <Button
              size="sm"
              onClick={() => startSessionFromRoutine(analytics.gym.nextRoutine)}
              className="gap-1.5 bg-amber-600 text-white hover:bg-amber-700"
            >
              <Play className="size-4 fill-current" />
              Start {analytics.gym.nextRoutine ? "Next Routine" : "Workout"}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setRoutineForm({
                name: "",
                focus: "",
                exercises: [
                  {
                    name: "",
                    muscleGroup: "Chest",
                    targetSets: 3,
                    targetReps: "8-10",
                    targetWeight: 60,
                    restSeconds: 120,
                  },
                ],
              });
              setRoutineOpen(true);
            }}
            className="gap-1.5"
          >
            <Plus className="size-4" />
            New Routine
          </Button>
        </div>
      </div>

      {/* LIVE WORKOUT SESSION LOGGER (Thumb-friendly for iPhone on gym floor!) */}
      {activeWorkout && (
        <Card className="border-amber-500/50 bg-amber-500/[0.03] shadow-sm">
          <CardHeader className="space-y-3 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Badge className="mb-1 bg-amber-600 text-white">Live Workout</Badge>
                <CardTitle className="text-lg">{activeWorkout.routineName}</CardTitle>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setActiveWorkout(null);
                    setRestSecondsLeft(0);
                  }}
                >
                  Discard
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={finishActiveWorkout}
                  className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Check className="size-4" />
                  Finish Workout
                </Button>
              </div>
            </div>

            {/* Live Stats + Rest Timer Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
              <div className="flex items-center gap-4 text-sm">
                <div>
                  <p className="text-[11px] text-muted-foreground">Done Sets</p>
                  <p className="font-semibold tabular-nums">{activeCompletedSets}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Live Volume</p>
                  <p className="font-semibold tabular-nums">
                    {Math.round(activeTotalVolume).toLocaleString()} {unit}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-sm font-mono font-semibold tabular-nums">
                  <Timer className="size-4 text-amber-600 dark:text-amber-400" />
                  {Math.floor(restSecondsLeft / 60)}:
                  {String(restSecondsLeft % 60).padStart(2, "0")}
                </div>
                {[60, 90, 120, 180].map((sec) => (
                  <Button
                    key={sec}
                    type="button"
                    size="sm"
                    variant={restDuration === sec && restSecondsLeft > 0 ? "default" : "outline"}
                    className="h-7 px-2 text-xs tabular-nums"
                    onClick={() => startRestTimer(sec)}
                  >
                    {sec}s
                  </Button>
                ))}
                {restSecondsLeft > 0 && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    onClick={() => setRestSecondsLeft(0)}
                    aria-label="Reset rest timer"
                  >
                    <RotateCcw className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {activeWorkout.exercises.map((ex, exIdx) => (
              <div key={`${ex.name}-${exIdx}`} className="rounded-xl border bg-card p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">{ex.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {ex.muscleGroup} • Prev: {ex.previousLabel}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => addSetToExercise(exIdx)}
                  >
                    + Set
                  </Button>
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-medium uppercase text-muted-foreground">
                    <span className="col-span-2">Set</span>
                    <span className="col-span-4">{unit}</span>
                    <span className="col-span-3">Reps</span>
                    <span className="col-span-3 text-right">Done</span>
                  </div>
                  {ex.sets.map((s, setIdx) => (
                    <div
                      key={setIdx}
                      className={`grid grid-cols-12 items-center gap-2 rounded-lg p-1.5 transition-colors ${
                        s.completed ? "bg-emerald-500/10" : "bg-muted/40"
                      }`}
                    >
                      <span className="col-span-2 pl-1 text-xs font-semibold tabular-nums text-muted-foreground">
                        #{setIdx + 1}
                      </span>
                      <div className="col-span-4">
                        <Input
                          type="number"
                          step="0.5"
                          inputMode="decimal"
                          value={s.weight}
                          onChange={(e) =>
                            updateSet(exIdx, setIdx, { weight: e.target.value })
                          }
                          className="h-9 bg-background text-base tabular-nums sm:text-sm"
                          aria-label={`Set ${setIdx + 1} weight`}
                        />
                      </div>
                      <div className="col-span-3">
                        <Input
                          type="number"
                          inputMode="numeric"
                          value={s.reps}
                          onChange={(e) =>
                            updateSet(exIdx, setIdx, { reps: e.target.value })
                          }
                          className="h-9 bg-background text-base tabular-nums sm:text-sm"
                          aria-label={`Set ${setIdx + 1} reps`}
                        />
                      </div>
                      <div className="col-span-3 flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant={s.completed ? "default" : "outline"}
                          className={`size-9 ${
                            s.completed
                              ? "bg-emerald-600 text-white hover:bg-emerald-700"
                              : ""
                          }`}
                          onClick={() =>
                            updateSet(exIdx, setIdx, { completed: !s.completed })
                          }
                          aria-label={`Mark set ${setIdx + 1} done`}
                        >
                          <Check className="size-4" />
                        </Button>
                        {ex.sets.length > 1 && (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-8 text-muted-foreground"
                            onClick={() => removeSetFromExercise(exIdx, setIdx)}
                            aria-label="Remove set"
                          >
                            <X className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={newExerciseInput}
                onChange={(e) => setNewExerciseInput(e.target.value)}
                placeholder="Add exercise mid-workout (e.g. Cable Flyes)"
                className="text-base sm:text-sm"
              />
              <Button
                type="button"
                variant="outline"
                onClick={addExerciseToActiveWorkout}
                disabled={!newExerciseInput.trim()}
              >
                + Add Exercise
              </Button>
            </div>

            <Textarea
              rows={2}
              value={activeWorkout.notes}
              onChange={(e) =>
                setActiveWorkout({ ...activeWorkout, notes: e.target.value })
              }
              placeholder="Session notes (energy, form cues, pump...)"
              className="text-base sm:text-sm"
            />
          </CardContent>
        </Card>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Weekly Consistency
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-2xl font-bold tabular-nums">
              {analytics.gym.workoutsThisWeek} / {settings.weeklyGymGoal} sessions
            </p>
            <Progress
              value={Math.min(
                100,
                Math.round(
                  (analytics.gym.workoutsThisWeek / Math.max(1, settings.weeklyGymGoal)) *
                    100,
                ),
              )}
              className="h-1.5"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              This Week Volume
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold tabular-nums">
              {Math.round(analytics.gym.weekVolume).toLocaleString()} {unit}
            </p>
            <p className="text-xs text-muted-foreground">
              Total weight × reps lifted this week
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total Workouts &amp; PRs
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-bold tabular-nums">
              {analytics.gym.totalWorkouts} logged
            </p>
            <p className="text-xs text-muted-foreground">
              {analytics.gym.personalRecords.length} lifts tracked for 1RM progression
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Routines Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Workout Routines</h2>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => startSessionFromRoutine(null)}
            className="text-xs"
          >
            + Start Blank Workout
          </Button>
        </div>
        {snapshot.routines.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              No workout routines yet. Create Push, Pull, Legs, or Upper/Lower templates.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {snapshot.routines.map((r) => {
              const isNext = analytics.gym.nextRoutine?.id === r.id;
              return (
                <Card
                  key={r.id}
                  className={isNext ? "border-amber-500/40 shadow-xs" : ""}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-base">{r.name}</CardTitle>
                          {isNext && (
                            <Badge variant="secondary" className="text-[10px]">
                              Next Up
                            </Badge>
                          )}
                        </div>
                        {r.focus && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{r.focus}</p>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-destructive"
                        onClick={() => onDeleteRoutine(r.id)}
                        aria-label={`Delete ${r.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <ul className="space-y-1 text-xs text-muted-foreground">
                      {r.exercises.slice(0, 5).map((ex, i) => (
                        <li key={i} className="flex items-center justify-between gap-2">
                          <span className="truncate text-foreground">{ex.name}</span>
                          <span className="shrink-0 tabular-nums">
                            {ex.targetSets}×{ex.targetReps}
                          </span>
                        </li>
                      ))}
                      {r.exercises.length > 5 && (
                        <li className="text-[11px]">
                          +{r.exercises.length - 5} more exercises
                        </li>
                      )}
                    </ul>
                    <Button
                      size="sm"
                      className="w-full gap-1.5"
                      onClick={() => startSessionFromRoutine(r)}
                    >
                      <Play className="size-3.5 fill-current" />
                      Start Routine
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Strength Progression Chart + PR Wall */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-col gap-2 pb-2 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">Lift Progression (Est. 1RM &amp; Top Weight)</CardTitle>
            {analytics.gym.exerciseNames.length > 0 && (
              <Select
                value={activeExerciseName}
                onValueChange={(v) => {
                  if (v) setSelectedExercise(v);
                }}
              >
                <SelectTrigger className="h-8 w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {analytics.gym.exerciseNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </CardHeader>
          <CardContent className="h-64">
            {progressionData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Log workouts to chart your strength gains over time.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={progressionData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    domain={["dataMin - 5", "dataMax + 5"]}
                    width={44}
                  />
                  <Tooltip
                    formatter={(val, key) => [
                      `${val} ${unit}`,
                      key === "estimated1rm" ? "Est. 1RM" : "Top Set",
                    ]}
                    contentStyle={{
                      borderRadius: "0.75rem",
                      border: "1px solid var(--border)",
                      backgroundColor: "var(--card)",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="estimated1rm"
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="maxWeight"
                    stroke="#6366f1"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Trophy className="size-4 text-amber-500" />
              Personal Records (PR Wall)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {analytics.gym.personalRecords.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Your all-time best lifts will appear here automatically.
              </p>
            ) : (
              analytics.gym.personalRecords.slice(0, 8).map((pr) => (
                <div
                  key={pr.exerciseName}
                  className="flex items-center justify-between rounded-lg border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{pr.exerciseName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Best set: {pr.bestWeight} {unit} × {pr.bestReps} •{" "}
                      {formatShortDate(pr.date)}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0 tabular-nums font-semibold">
                    {pr.estimated1rm} {unit} 1RM
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Weekly Volume + Workout History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Weekly Training Volume</CardTitle>
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.gym.weeklyVolumeSeries}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={48} />
                <Tooltip
                  formatter={(v) => [`${Number(v).toLocaleString()} ${unit}`, "Volume"]}
                  contentStyle={{
                    borderRadius: "0.75rem",
                    border: "1px solid var(--border)",
                    backgroundColor: "var(--card)",
                  }}
                />
                <Bar dataKey="volume" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Dumbbell className="size-4 text-amber-600 dark:text-amber-400" />
              Recent Workouts
            </CardTitle>
          </CardHeader>
          <CardContent>
            {snapshot.workouts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No workouts logged yet.</p>
            ) : (
              <div className="divide-y">
                {snapshot.workouts.slice(0, 8).map((w) => {
                  const prCount = w.sets.filter((s) => s.isPr).length;
                  return (
                    <div key={w.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">{w.routineName}</span>
                          {prCount > 0 && (
                            <Badge className="gap-1 bg-amber-500/15 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300">
                              <Flame className="size-3" />
                              {prCount} PR{prCount > 1 ? "s" : ""}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                          {formatShortDate(w.workoutDate)} • {w.durationMinutes}m •{" "}
                          {w.sets.length} sets • {Math.round(w.totalVolume).toLocaleString()} {unit}
                        </p>
                        {w.notes && (
                          <p className="mt-1 text-xs text-muted-foreground">{w.notes}</p>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-destructive"
                        onClick={() => onDeleteWorkout(w.id)}
                        aria-label="Delete workout"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Routine Builder Dialog */}
      <Dialog open={routineOpen} onOpenChange={setRoutineOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Workout Routine</DialogTitle>
            <DialogDescription>
              Define your exercises, target sets, rep ranges, and starting weights.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveRoutineSubmit} className="space-y-4 pt-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Routine Name</Label>
                <Input
                  value={routineForm.name}
                  onChange={(e) => setRoutineForm({ ...routineForm, name: e.target.value })}
                  placeholder="e.g. Upper Body Power"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Focus / Split</Label>
                <Input
                  value={routineForm.focus}
                  onChange={(e) => setRoutineForm({ ...routineForm, focus: e.target.value })}
                  placeholder="e.g. Chest, Back & Shoulders"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Exercises</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() =>
                    setRoutineForm({
                      ...routineForm,
                      exercises: [
                        ...routineForm.exercises,
                        {
                          name: "",
                          muscleGroup: "General",
                          targetSets: 3,
                          targetReps: "8-10",
                          targetWeight: 40,
                          restSeconds: 120,
                        },
                      ],
                    })
                  }
                >
                  + Add Exercise
                </Button>
              </div>
              {routineForm.exercises.map((ex, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 items-center gap-2 rounded-lg border p-2"
                >
                  <Input
                    className="col-span-5"
                    placeholder="Exercise name"
                    value={ex.name}
                    onChange={(e) => {
                      const next = [...routineForm.exercises];
                      next[idx] = { ...ex, name: e.target.value };
                      setRoutineForm({ ...routineForm, exercises: next });
                    }}
                    required
                  />
                  <Input
                    className="col-span-2 tabular-nums"
                    type="number"
                    min={1}
                    placeholder="Sets"
                    value={ex.targetSets}
                    onChange={(e) => {
                      const next = [...routineForm.exercises];
                      next[idx] = { ...ex, targetSets: Number(e.target.value) || 1 };
                      setRoutineForm({ ...routineForm, exercises: next });
                    }}
                  />
                  <Input
                    className="col-span-2"
                    placeholder="Reps"
                    value={ex.targetReps}
                    onChange={(e) => {
                      const next = [...routineForm.exercises];
                      next[idx] = { ...ex, targetReps: e.target.value };
                      setRoutineForm({ ...routineForm, exercises: next });
                    }}
                  />
                  <Input
                    className="col-span-2 tabular-nums"
                    type="number"
                    step="0.5"
                    placeholder={unit}
                    value={ex.targetWeight}
                    onChange={(e) => {
                      const next = [...routineForm.exercises];
                      next[idx] = { ...ex, targetWeight: Number(e.target.value) || 0 };
                      setRoutineForm({ ...routineForm, exercises: next });
                    }}
                  />
                  <div className="col-span-1 flex justify-end">
                    {routineForm.exercises.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground"
                        onClick={() =>
                          setRoutineForm({
                            ...routineForm,
                            exercises: routineForm.exercises.filter((_, i) => i !== idx),
                          })
                        }
                      >
                        <X className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRoutineOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save Routine
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function formatPrev(
  prev: { weight: number; reps: number; date: string } | undefined,
  unit: string,
): string {
  if (!prev) return "First time";
  return `${prev.weight} ${unit} × ${prev.reps}`;
}
