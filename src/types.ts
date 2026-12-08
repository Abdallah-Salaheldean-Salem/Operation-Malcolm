export type TaskPriority = "low" | "medium" | "high" | "urgent";

// MS Project-style scheduling constraint (advisory — it flags violations but
// does not auto-reschedule). "none" == As Soon As Possible (the default).
export type ConstraintType =
  | "none"
  | "start-no-earlier-than"
  | "start-no-later-than"
  | "must-start-on"
  | "finish-no-later-than"
  | "must-finish-on";

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
  completedAt?: string; // YYYY-MM-DD the item was ticked done (editable)
}

export type RecurrenceFrequency = "daily" | "weekly" | "monthly";

// When a recurring task is completed, the app spawns the next occurrence with
// its dates advanced by `interval` periods of `frequency`.
export interface Recurrence {
  frequency: RecurrenceFrequency;
  interval: number; // every N days / weeks / months (>= 1)
}

export interface TaskComment {
  id: string;
  author: string;
  text: string;
  date: string;
}

// A reusable checklist that can be applied to any task's subtasks.
export interface ChecklistTemplate {
  id: string;
  name: string;
  items: string[];
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: string; // Column ID
  priority: TaskPriority;
  dueDate: string; // YYYY-MM-DD
  startDate: string; // YYYY-MM-DD
  assignee: string;
  tags: string[];
  estimatedHours: number;
  actualHours: number;
  subtasks: SubTask[];
  checklist?: SubTask[]; // Definition-of-Done checklist (templates + gate operate here)
  comments: TaskComment[];
  createdAt: string;
  location?: string;
  notes?: string;
  dependencies?: string[]; // IDs of tasks that must be finished first
  isMilestone?: boolean;   // Diamond milestone flag
  progress?: number;       // Progress percentage (0 - 100)
  moduleId?: string;       // Explicit module/subsystem assignment
  deadline?: string;       // YYYY-MM-DD — hard target finish, distinct from dueDate; flagged if missed
  constraintType?: ConstraintType; // scheduling constraint kind
  constraintDate?: string; // YYYY-MM-DD paired with constraintType
  recurrence?: Recurrence; // if set, completing the task spawns the next occurrence
  watchers?: string[];     // member names who ticked "Notify me" on this task
  muted?: string[];        // assignees who unticked the automatic "Notify me"
  timers?: Record<string, string>; // running timers: member name key → ISO start time
  completedAt?: string;    // YYYY-MM-DD the task was finished (set when it enters a done column)
  baseline?: TaskBaseline; // frozen planned dates for baseline-vs-actual on the Gantt
  matrixZone?: string;     // Ideas & Priorities: zone the task was moved to by hand (unset = automatic)
}

export interface TaskBaseline {
  start: string; // YYYY-MM-DD planned start when the baseline was saved
  due: string;   // YYYY-MM-DD planned finish when the baseline was saved
  setAt: string; // YYYY-MM-DD the baseline was saved
}

// Hardware/engineering readiness lifecycle for a module (subsystem)
export type ModuleReadiness =
  | "design"
  | "prototype"
  | "bench-test"
  | "integrated"
  | "done";

export interface ProjectModule {
  id: string;
  name: string;
  color?: string;
  icon?: string;
  owner?: string;
  readiness?: ModuleReadiness;
  dependsOn?: string[]; // ids of modules this one depends on
  description?: string;
  tags?: string[];
}

// SMART goal-setting framework (Specific, Measurable, Achievable, Relevant, Time-bound)
export interface SmartGoal {
  id: string;
  title: string;       // the goal statement
  specific: string;    // S — precisely what will be accomplished
  measurable: string;  // M — the metric / definition of done
  achievable: string;  // A — resources and why it's realistic
  relevant: string;    // R — why it matters
  timeBound: string;   // T — target date (YYYY-MM-DD)
  progress?: number;   // completion toward the goal (0 - 100)
  moduleIds?: string[];  // optional links to modules
  tags?: string[];
}

export interface IdeaItem {
  id: string;
  timeHorizon: "Next Month" | "Someday" | string;
  title: string;
  description: string;
  targetDate: string;
  status: string;
  priority: string;
  zone: string; // e.g. "Zone 1", "Zone 4"
}

export interface BoardColumn {
  id: string;
  title: string;
  color: string; // CSS color string (e.g., "#ef4444" or Tailwind-compatible color)
  requireChecklist?: boolean; // Definition-of-Done gate: a task may only enter this
                              // column when it has subtasks and all of them are complete.
}

export interface Team {
  id: string;
  name: string;
  description: string;
  color?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  email: string;
  teamId?: string; // links to a Team
  avatar?: string;
  bg?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  columns: BoardColumn[];
  tasks: Task[];
  tags: string[]; // Set of available tags in the project
  ideas?: IdeaItem[];
  teams?: Team[];
  members?: TeamMember[];
  color?: string;    // Space accent color (hex)
  icon?: string;     // Space icon (emoji)
  archived?: boolean; // Hidden from active lists but retained
  favorite?: boolean; // Pinned to the top of the Spaces list
  parentId?: string;  // Parent Space id (this Space is a sub-space)
  modules?: ProjectModule[]; // Subsystem breakdown
  goals?: SmartGoal[];       // SMART goals
}

export interface SuggestedAction {
  title: string;
  priority: TaskPriority;
  assignee: string;
  reason: string;
  imported?: boolean;
}

export interface GeneratedReport {
  id: string;
  projectId: string;
  title: string;
  summary: string;
  content: string; // Markdown content
  reportType: "summary" | "bottlenecks" | "resources" | "custom";
  suggestedActions: SuggestedAction[];
  createdAt: string;
}

export type AppView = "dashboard" | "list" | "board" | "team" | "gantt" | "ideas" | "activity" | "settings" | "calendar" | "modules";
