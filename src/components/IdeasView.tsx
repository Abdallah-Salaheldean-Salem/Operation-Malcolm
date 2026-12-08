import React, { useMemo, useState } from "react";
import { Project, IdeaItem, Task } from "../types";
import { Plus, Trash2, Edit2, Clock, Filter, CheckCircle2, Layers, AlertOctagon, Archive, Pin, Lightbulb } from "lucide-react";
import { localToday } from "../lib/notifications";
import { moduleOfTask } from "../lib/modules";
import ModuleChip from "./ModuleChip";
import {
  DEFAULT_RULES,
  ImportantFrom,
  MatrixRules,
  MatrixZone,
  ZONE_NAME,
  autoZone,
  byDue,
  matrixTasks,
  moveTask,
} from "../lib/eisenhower";

interface IdeasViewProps {
  project: Project;
  onUpdateProject: (proj: Project) => void;
  onOpenTaskModal?: (task: Task) => void;
}

const RULES_KEY = "matrix_rules_v1";
const loadRules = (): MatrixRules => {
  try {
    const v = JSON.parse(localStorage.getItem(RULES_KEY) || "null");
    if (v && [3, 7, 14].includes(v.urgentDays) && (v.importantFrom === "high" || v.importantFrom === "medium")) return v;
  } catch {
    /* use defaults */
  }
  return DEFAULT_RULES;
};
const ZONE_LIMIT = 25; // cards shown per zone before "Show all"

const ZONES = [
  { 
    id: "ready", 
    title: "Zone 1: DO", 
    subtitle: "IMPORTANT & URGENT",
    color: "emerald",
    icon: CheckCircle2,
    borderClass: "border-emerald-200 dark:border-emerald-900/50",
    bgClass: "bg-emerald-50 dark:bg-emerald-900/10",
    textClass: "text-emerald-600 dark:text-emerald-400"
  },
  { 
    id: "building", 
    title: "Zone 2: SCHEDULE", 
    subtitle: "IMPORTANT & NOT URGENT",
    color: "blue",
    icon: Layers,
    borderClass: "border-blue-200 dark:border-blue-900/50",
    bgClass: "bg-blue-50 dark:bg-blue-900/10",
    textClass: "text-blue-600 dark:text-blue-400"
  },
  { 
    id: "planning", 
    title: "Zone 3: DELEGATE", 
    subtitle: "NOT IMPORTANT & URGENT",
    color: "rose",
    icon: AlertOctagon,
    borderClass: "border-rose-200 dark:border-rose-900/50",
    bgClass: "bg-rose-50 dark:bg-rose-900/10",
    textClass: "text-rose-600 dark:text-rose-400"
  },
  { 
    id: "hold", 
    title: "Zone 4: ELIMINATE", 
    subtitle: "NOT IMPORTANT & NOT URGENT",
    color: "slate",
    icon: Archive,
    borderClass: "border-slate-200 dark:border-slate-800",
    bgClass: "bg-slate-50 dark:bg-slate-800/20",
    textClass: "text-slate-600 dark:text-slate-400"
  }
];

export default function IdeasView({ project, onUpdateProject, onOpenTaskModal }: IdeasViewProps) {
  const ideas: IdeaItem[] = project.ideas || [];
  const today = localToday();
  const [rules, setRulesState] = useState<MatrixRules>(loadRules);
  const setRules = (next: MatrixRules) => {
    setRulesState(next);
    try {
      localStorage.setItem(RULES_KEY, JSON.stringify(next));
    } catch {
      /* storage blocked: lasts for this visit */
    }
  };
  const [personFilter, setPersonFilter] = useState("All");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);

  // Open tasks placed by priority (importance) and dates (urgency).
  const placed = useMemo(() => matrixTasks(project, today, rules), [project, today, rules]);
  const people = useMemo(
    () => Array.from(new Set(placed.map((p) => p.task.assignee || "Unassigned"))).sort((a, b) => Number(a === "Unassigned") - Number(b === "Unassigned") || a.localeCompare(b)),
    [placed]
  );

  const moveTaskTo = (taskId: string, to: MatrixZone | "auto") => {
    onUpdateProject({
      ...project,
      tasks: project.tasks.map((t) => (t.id === taskId ? moveTask(t, to, today, rules) : t)),
    });
  };
  const resetPins = () => {
    if (!window.confirm(`Put all ${pinnedCount} moved task${pinnedCount === 1 ? "" : "s"} back in their automatic zone?`)) return;
    onUpdateProject({ ...project, tasks: project.tasks.map((t) => (t.matrixZone ? moveTask(t, "auto", today, rules) : t)) });
  };
  const dueChip = (t: Task): { text: string; cls: string } | null => {
    if (!t.dueDate) return null;
    const [y, m, d] = t.dueDate.split("-").map(Number);
    const [ty, tm, td] = today.split("-").map(Number);
    const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 864e5);
    if (diff < 0) return { text: `${-diff}d late`, cls: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25" };
    if (diff === 0) return { text: "Due today", cls: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25" };
    if (diff === 1) return { text: "Tomorrow", cls: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25" };
    return {
      text: `Due ${new Date(`${t.dueDate}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`,
      cls: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700",
    };
  };

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState("All");

  // Modal State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [timeHorizon, setTimeHorizon] = useState("NEXT MONTH");
  const [status, setStatus] = useState("ready");
  const [priority, setPriority] = useState("HIGH");

  // Drag state
  const [draggedIdeaId, setDraggedIdeaId] = useState<string | null>(null);
  const [dragOverZone, setDragOverZone] = useState<string | null>(null);

  const filteredIdeas = ideas.filter(idea => {
    if (priorityFilter !== "All" && idea.priority.toUpperCase() !== priorityFilter.toUpperCase()) return false;
    return true;
  });

  const priorityMatches = (p: string) => {
    if (priorityFilter === "All") return true;
    const up = p.toUpperCase();
    return priorityFilter === "HIGH" ? up === "HIGH" || up === "URGENT" : up === priorityFilter;
  };
  const shownTasks = placed.filter(
    (p) => priorityMatches(p.task.priority) && (personFilter === "All" || (p.task.assignee || "Unassigned") === personFilter)
  );
  const pinnedCount = placed.filter((p) => p.pinned).length;

  const getPriorityBadge = (p: string) => {
    const up = p.toUpperCase();
    if (up === "CRITICAL" || up === "URGENT") return "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400";
    if (up === "HIGH") return "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400";
    if (up === "MEDIUM") return "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400";
    return "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400";
  };

  const getLeftBorderColor = (status: string) => {
    if (status === "ready") return "border-l-emerald-500";
    if (status === "building") return "border-l-blue-500";
    if (status === "planning") return "border-l-rose-500";
    return "border-l-slate-400";
  };

  const handleTaskDragStart = (e: React.DragEvent, id: string) => {
    setDraggedTaskId(id);
    setDraggedIdeaId(null);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
  };

  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedTaskId(null);
    setDraggedIdeaId(id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
  };

  const handleDragOver = (e: React.DragEvent, zoneId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverZone !== zoneId) {
      setDragOverZone(zoneId);
    }
  };

  const handleDragLeave = () => {
    setDragOverZone(null);
  };

  const handleDrop = (e: React.DragEvent, zoneId: string) => {
    e.preventDefault();
    setDragOverZone(null);
    if (draggedTaskId) {
      moveTaskTo(draggedTaskId, zoneId as MatrixZone);
      setDraggedTaskId(null);
      return;
    }
    if (!draggedIdeaId) return;

    const newIdeas = ideas.map(idea => 
      idea.id === draggedIdeaId ? { ...idea, status: zoneId } : idea
    );
    onUpdateProject({ ...project, ideas: newIdeas });
    setDraggedIdeaId(null);
  };

  const openModal = (idea?: IdeaItem) => {
    if (idea) {
      setEditingId(idea.id);
      setTitle(idea.title);
      setDescription(idea.description || "");
      setTimeHorizon(idea.timeHorizon.toUpperCase());
      setStatus(idea.status);
      setPriority(idea.priority.toUpperCase());
    } else {
      setEditingId(null);
      setTitle("");
      setDescription("");
      setTimeHorizon("NEXT MONTH");
      setStatus("ready");
      setPriority("MEDIUM");
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const newIdea: IdeaItem = {
      id: editingId || `idea-${Date.now()}`,
      title,
      description,
      timeHorizon,
      targetDate: "",
      status,
      priority,
      zone: ""
    };

    let newIdeas;
    if (editingId) {
      newIdeas = ideas.map(i => (i.id === editingId ? newIdea : i));
    } else {
      newIdeas = [...ideas, newIdea];
    }

    onUpdateProject({ ...project, ideas: newIdeas });
    closeModal();
  };

  const handleDelete = (id: string) => {
    const newIdeas = ideas.filter(i => i.id !== id);
    onUpdateProject({ ...project, ideas: newIdeas });
  };

  return (
    <div id="ideas-matrix-root" className="flex flex-col h-full bg-white dark:bg-[#0F1115] flex-1 overflow-hidden font-sans">
      {/* Header */}
      <div className="p-4 md:p-6 bg-white dark:bg-[#14171C] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Ideas and Priorities</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
            Eisenhower matrix of your {placed.length} open task{placed.length === 1 ? "" : "s"}. <b className="font-semibold text-slate-700 dark:text-slate-300">Important</b> ={" "}
            {rules.importantFrom === "medium" ? "Medium, High or Critical" : "High or Critical"} priority (or a milestone);{" "}
            <b className="font-semibold text-slate-700 dark:text-slate-300">urgent</b> = due within {rules.urgentDays} days, overdue, or Critical. Drag a card (or use its zone menu) to move it yourself.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            id="matrix-urgent-days"
            aria-label="What counts as urgent"
            value={rules.urgentDays}
            onChange={(e) => setRules({ ...rules, urgentDays: Number(e.target.value) })}
            className="bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-semibold focus:outline-none cursor-pointer"
          >
            <option value={3}>Urgent: due in 3 days</option>
            <option value={7}>Urgent: due in 7 days</option>
            <option value={14}>Urgent: due in 14 days</option>
          </select>
          <select
            id="matrix-important"
            aria-label="What counts as important"
            value={rules.importantFrom}
            onChange={(e) => setRules({ ...rules, importantFrom: e.target.value as ImportantFrom })}
            className="bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-semibold focus:outline-none cursor-pointer"
          >
            <option value="high">Important: High & Critical</option>
            <option value="medium">Important: Medium and up</option>
          </select>
          <select
            id="matrix-person"
            aria-label="Person"
            value={personFilter}
            onChange={(e) => setPersonFilter(e.target.value)}
            className="bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-semibold focus:outline-none cursor-pointer max-w-[10rem]"
          >
            <option value="All">Everyone</option>
            {people.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          {pinnedCount > 0 && (
            <button
              type="button"
              id="matrix-reset-pins"
              onClick={resetPins}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C1F26] flex items-center gap-1"
              title="Put every moved task back in its automatic zone"
            >
              <Pin className="w-3.5 h-3.5" /> {pinnedCount} moved · reset
            </button>
          )}
          <div className="flex items-center space-x-2 bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="bg-transparent text-xs text-slate-700 dark:text-slate-300 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="All">All Priorities</option>
              <option value="URGENT">Critical</option>
              <option value="HIGH">High & Critical</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>
          <button
            onClick={() => openModal()}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Idea</span>
          </button>
        </div>
      </div>

      {/* 2x2 Matrix */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-slate-50/50 dark:bg-[#0F1115]">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 xl:h-full xl:min-h-[600px]">
          {ZONES.map(zone => {
            const zoneIdeas = filteredIdeas.filter(i => i.status === zone.id);
            const zoneTasks = shownTasks.filter((p) => p.zone === zone.id).sort((a, b) => byDue(a.task, b.task));
            const visibleTasks = expanded[zone.id] ? zoneTasks : zoneTasks.slice(0, ZONE_LIMIT);
            const isDragOver = dragOverZone === zone.id;
            const Icon = zone.icon;

            return (
              <div
                key={zone.id}
                onDragOver={(e) => handleDragOver(e, zone.id)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, zone.id)}
                className={`flex flex-col bg-white dark:bg-[#14171C] rounded-xl border ${isDragOver ? 'ring-2 ring-indigo-500 border-transparent' : zone.borderClass} transition-all overflow-hidden max-h-[60vh] xl:max-h-none xl:h-full`}
              >
                {/* Zone Header */}
                <div className={`p-4 border-b ${zone.borderClass} ${zone.bgClass} flex items-center justify-between`}>
                  <div className="flex items-center space-x-3">
                    <div className={`${zone.textClass}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-bold text-slate-900 dark:text-white text-sm">{zone.title}</h2>
                      <p className={`text-[10px] font-bold uppercase tracking-wider ${zone.textClass}`}>{zone.subtitle}</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {zoneTasks.length} task{zoneTasks.length === 1 ? "" : "s"}{zoneIdeas.length ? ` · ${zoneIdeas.length} idea${zoneIdeas.length === 1 ? "" : "s"}` : ""}
                  </span>
                </div>

                {/* Zone Content (Scrollable List) */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3" data-zone={zone.id}>
                  {visibleTasks.map(({ task, pinned }, idx) => {
                    const due = dueChip(task);
                    const mod = moduleOfTask(task, project.modules);
                    return (
                      <div
                        key={`${task.id}:${idx}`} // ids aren't guaranteed unique; a duplicate key leaves stale cards
                        data-testid="matrix-task"
                        draggable
                        onDragStart={(e) => handleTaskDragStart(e, task.id)}
                        className={`bg-white dark:bg-[#1C1F26] border border-slate-100 dark:border-slate-800 rounded-xl p-3 shadow-sm hover:shadow-md transition-all cursor-grab active:cursor-grabbing border-l-4 ${getLeftBorderColor(zone.id)}`}
                      >
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenTaskModal?.(task)}
                            className="min-w-0 flex-1 text-left font-semibold text-slate-900 dark:text-white text-sm leading-snug hover:text-indigo-600 dark:hover:text-indigo-400"
                            title="Open task"
                          >
                            {task.isMilestone ? "◆ " : ""}{task.title}
                          </button>
                          <span className={`shrink-0 text-[9px] font-black uppercase px-2 py-1 rounded ${getPriorityBadge(task.priority === "urgent" ? "CRITICAL" : task.priority)}`}>
                            {task.priority === "urgent" ? "Critical" : task.priority}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="text-slate-500 dark:text-slate-400 font-semibold">{task.assignee || "Unassigned"}</span>
                          {due && <span className={`px-1.5 py-px rounded border font-bold ${due.cls}`}>{due.text}</span>}
                          <ModuleChip module={mod} />
                          <label className="ml-auto flex items-center gap-1 text-slate-500 dark:text-slate-400" title={pinned ? "You moved this task here" : "Placed automatically"}>
                            {pinned && <Pin className="w-3 h-3 text-indigo-500" aria-label="Moved by hand" />}
                            <select
                              aria-label={`Zone for ${task.title}`}
                              value={pinned ? zone.id : "auto"}
                              onChange={(e) => moveTaskTo(task.id, e.target.value as MatrixZone | "auto")}
                              className="bg-transparent text-[10px] font-semibold focus:outline-none cursor-pointer"
                            >
                              <option value="auto">Auto ({ZONE_NAME[autoZone(task, today, rules)]})</option>
                              {ZONES.map((z) => (
                                <option key={z.id} value={z.id}>{ZONE_NAME[z.id as MatrixZone]}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                  {zoneTasks.length > ZONE_LIMIT && (
                    <button
                      type="button"
                      onClick={() => setExpanded((x) => ({ ...x, [zone.id]: !x[zone.id] }))}
                      className="w-full text-center text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline py-1"
                    >
                      {expanded[zone.id] ? "Show fewer" : `Show all ${zoneTasks.length}`}
                    </button>
                  )}
                  {zoneIdeas.map(idea => (
                    <div
                      key={idea.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, idea.id)}
                      className={`bg-white dark:bg-[#1C1F26] border border-slate-100 dark:border-slate-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-all cursor-grab active:cursor-grabbing group relative border-l-4 ${getLeftBorderColor(idea.status)}`}
                    >
                      {/* Floating Actions */}
                      <div className="opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 transition-opacity flex items-center space-x-1 absolute right-3 top-3">
                        <button onClick={() => openModal(idea)} className="p-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 rounded-md cursor-pointer transition-colors">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleDelete(idea.id)} className="p-1.5 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-500 rounded-md cursor-pointer transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <h4 className="font-bold text-slate-900 dark:text-white text-sm pr-16 mb-1 flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-label="Idea" />
                        {idea.title}
                      </h4>
                      {idea.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 line-clamp-2">{idea.description}</p>
                      )}

                      <div className="flex items-center justify-between mt-auto">
                        <div className="flex items-center space-x-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#14171C] px-2 py-1 rounded">
                          <Clock className="w-3 h-3" />
                          <span className="uppercase">{idea.timeHorizon}</span>
                        </div>
                        <span className={`text-[9px] font-black uppercase px-2 py-1 rounded ${getPriorityBadge(idea.priority)}`}>
                          {idea.priority}
                        </span>
                      </div>
                    </div>
                  ))}
                  {zoneIdeas.length === 0 && zoneTasks.length === 0 && (
                    <div className="h-full min-h-[64px] md:min-h-[100px] flex items-center justify-center text-center px-3 text-xs font-semibold text-slate-400 dark:text-slate-500 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-xl">
                      Nothing here — drag a card in to move it
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-[#14171C] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#1C1F26]">
              <h3 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-sm flex items-center space-x-2">
                <Edit2 className="w-4 h-4 text-indigo-500" />
                <span>{editingId ? "Edit Idea" : "New Idea"}</span>
              </h3>
              <button
                onClick={closeModal}
                className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors text-xl leading-none cursor-pointer font-bold"
              >
                &times;
              </button>
            </div>
            
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Idea *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full bg-white dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 transition-colors"
                  placeholder="e.g. Build fixed-asset report"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Description</label>
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full bg-white dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 transition-colors resize-none"
                  placeholder="Optional details"
                  rows={2}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Zone (Matrix)</label>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value)}
                    className="w-full bg-white dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                  >
                    {ZONES.map(z => (
                      <option key={z.id} value={z.id}>{z.title}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={e => setPriority(e.target.value)}
                    className="w-full bg-white dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                  >
                    <option value="HIGH">High</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Time Horizon</label>
                <select
                  value={timeHorizon}
                  onChange={e => setTimeHorizon(e.target.value)}
                  className="w-full bg-white dark:bg-[#0F1115] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                >
                  <option value="NEXT MONTH">Next Month</option>
                  <option value="SOMEDAY">Someday</option>
                </select>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  {editingId ? "Save Idea" : "Add Idea"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
