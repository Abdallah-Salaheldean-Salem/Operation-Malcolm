import { Project, Task } from "../types";
import { isDoneTask } from "./modules";

// Eisenhower matrix for the Ideas & Priorities tab. Open tasks are placed
// automatically from their priority (importance) and dates (urgency); a task
// dragged to another zone keeps that choice in task.matrixZone until reset.

export type MatrixZone = "ready" | "building" | "planning" | "hold"; // Do, Schedule, Delegate, Eliminate
export const MATRIX_ZONES: MatrixZone[] = ["ready", "building", "planning", "hold"];
export const ZONE_NAME: Record<MatrixZone, string> = { ready: "Do", building: "Schedule", planning: "Delegate", hold: "Eliminate" };

export type ImportantFrom = "high" | "medium"; // which priorities count as important

export interface MatrixRules {
  urgentDays: number; // due within this many days (or overdue) = urgent
  importantFrom: ImportantFrom;
}
export const DEFAULT_RULES: MatrixRules = { urgentDays: 7, importantFrom: "medium" }; // Medium is the everyday priority in these spaces

const isISO = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
};

export function isImportant(task: Task, rules: MatrixRules): boolean {
  const p = task.priority;
  if (p === "urgent" || p === "high" || task.isMilestone) return true;
  return rules.importantFrom === "medium" && p === "medium";
}

export function isUrgent(task: Task, today: string, rules: MatrixRules): boolean {
  if (task.priority === "urgent") return true; // "Critical" means now
  const limit = addDays(today, rules.urgentDays);
  return [task.dueDate, task.deadline].some((d) => isISO(d) && d <= limit);
}

export function autoZone(task: Task, today: string, rules: MatrixRules): MatrixZone {
  const imp = isImportant(task, rules);
  const urg = isUrgent(task, today, rules);
  return imp && urg ? "ready" : imp ? "building" : urg ? "planning" : "hold";
}

export function zoneOf(task: Task, today: string, rules: MatrixRules): { zone: MatrixZone; pinned: boolean } {
  if (task.matrixZone && MATRIX_ZONES.includes(task.matrixZone as MatrixZone)) {
    return { zone: task.matrixZone as MatrixZone, pinned: true };
  }
  return { zone: autoZone(task, today, rules), pinned: false };
}

// Open tasks only; finished work has no place in a priority matrix.
export function matrixTasks(project: Project, today: string, rules: MatrixRules) {
  return project.tasks
    .filter((t) => !isDoneTask(t, project))
    .map((t) => ({ task: t, ...zoneOf(t, today, rules) }));
}

// Moving a task: dropping it where it would go anyway clears the pin.
export function moveTask(task: Task, to: MatrixZone | "auto", today: string, rules: MatrixRules): Task {
  const { matrixZone: _old, ...rest } = task;
  if (to === "auto" || autoZone(task, today, rules) === to) return rest as Task;
  return { ...rest, matrixZone: to } as Task;
}

// Order inside a zone: overdue first, then by due date, undated last.
export function byDue(a: Task, b: Task): number {
  const da = isISO(a.dueDate) ? a.dueDate : "9999-99-99";
  const db = isISO(b.dueDate) ? b.dueDate : "9999-99-99";
  return da < db ? -1 : da > db ? 1 : a.title.localeCompare(b.title);
}
