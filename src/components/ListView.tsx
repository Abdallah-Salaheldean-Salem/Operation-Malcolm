import React, { useState, useRef } from "react";
import { Project, Task } from "../types";
import { mergeImport } from "../lib/importTasks";
import { buildImportGuide } from "../lib/importTemplate";
import { matchesModule, moduleOfTask } from "../lib/modules";
import { variance } from "../lib/baseline";
import { localToday } from "../lib/notifications";
import ModuleChip from "./ModuleChip";
import CommentsView, { commentTime, formatCommentDate } from "./CommentsView";
import { Search, Plus, Trash2, Edit2, ChevronDown, ChevronRight, Calendar, Flag, MessageSquare, LayoutList, MoreHorizontal, Download, Upload, FileText } from "lucide-react";

interface ListViewProps {
  project: Project;
  onUpdateProject: (proj: Project) => void;
  onOpenTaskModal: (task: Task | null, defaultColumnId?: string) => void;
  globalSearch?: string;
  globalPriority?: string;
  globalAssignee?: string;
  globalStatus?: string;
  globalModule?: string;
}

export default function ListView({
  project,
  onUpdateProject,
  onOpenTaskModal,
  globalSearch,
  globalPriority,
  globalAssignee,
  globalStatus,
  globalModule,
}: ListViewProps) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  // Sub-tabs: the task table, or every comment on the tasks in one place.
  const [subTab, setSubTabState] = useState<"tasks" | "comments">(() => {
    try {
      return localStorage.getItem("spreadsheet_subtab") === "comments" ? "comments" : "tasks";
    } catch {
      return "tasks";
    }
  });
  const setSubTab = (tab: "tasks" | "comments") => {
    setSubTabState(tab);
    try {
      localStorage.setItem("spreadsheet_subtab", tab);
    } catch {
      /* ignore */
    }
  };

  const toggleGroup = (statusId: string) => {
    setExpandedGroups(prev => ({
      ...prev,
      [statusId]: prev[statusId] === undefined ? false : !prev[statusId]
    }));
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "urgent": return "text-red-500 bg-red-50 dark:bg-red-500/10";
      case "high": return "text-orange-500 bg-orange-50 dark:bg-orange-500/10";
      case "medium": return "text-blue-500 bg-blue-50 dark:bg-blue-500/10";
      default: return "text-slate-500 bg-slate-50 dark:bg-slate-500/10";
    }
  };

  // "YYYY-MM-DD" → "Oct 12" in local time (new Date("YYYY-MM-DD") would be UTC).
  const shortDate = (iso?: string) =>
    iso ? new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

  const activeSearch = globalSearch || "";
  const activePriority = globalPriority || "all";
  const activeAssignee = globalAssignee || "all";
  const activeStatus = globalStatus || "all";

  const filteredTasks = project.tasks.filter((task) => {
    const matchesSearch = task.title.toLowerCase().includes(activeSearch.toLowerCase());
    const matchesPriority = activePriority === "all" || task.priority === activePriority;
    const matchesAssignee = activeAssignee === "all" || task.assignee === activeAssignee;
    const matchesStatus = activeStatus === "all" || task.status === activeStatus;
    return matchesSearch && matchesPriority && matchesAssignee && matchesStatus && matchesModule(task, project.modules, globalModule);
  });

  // Import tasks from a JSON file (merge; ids already in the space are skipped).
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const { project: merged, summary } = mergeImport(project, data);
      if (summary.added > 0 || summary.modulesAdded > 0 || summary.tagsAdded > 0) onUpdateProject(merged);
      const parts = [`${summary.added} task${summary.added === 1 ? "" : "s"} imported`];
      if (summary.skipped) parts.push(`${summary.skipped} already here (skipped)`);
      if (summary.modulesAdded) parts.push(`${summary.modulesAdded} module${summary.modulesAdded === 1 ? "" : "s"} added`);
      if (summary.invalid) parts.push(`${summary.invalid} invalid (ignored)`);
      setImportMsg({ ok: true, text: parts.join(" · ") });
    } catch (err) {
      setImportMsg({ ok: false, text: err instanceof SyntaxError ? "That file isn't valid JSON." : (err as Error).message });
    }
  };

  // Download a Markdown template + guide for the importer (space-aware, AI-ready).
  const downloadImportTemplate = () => {
    const md = buildImportGuide(project, (typeof document !== "undefined" && document.title) || "Task tracker");
    const safe = ((project.name || "space").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40)) || "space";
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safe}_import-template.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const commentedTasks = filteredTasks.filter((t) => (t.comments || []).length > 0);
  const commentTotal = commentedTasks.reduce((n, t) => n + t.comments.length, 0);

  const [exporting, setExporting] = useState(false);
  // Export the currently filtered tasks (or, on the Comments tab, their comments)
  // to a real .xlsx (SheetJS loaded on demand).
  const exportToExcel = async () => {
    if (exporting || (subTab === "comments" ? commentTotal === 0 : filteredTasks.length === 0)) return;
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const colTitle = (id: string) => project.columns.find((c) => c.id === id)?.title || id;
      const safeName = ((project.name || "tasks").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40)) || "tasks";
      const today = localToday();
      if (subTab === "comments") {
        const rows = commentedTasks.flatMap((t) =>
          [...t.comments]
            .sort((a, b) => commentTime(a) - commentTime(b))
            .map((c) => ({
              Task: t.title,
              Status: colTitle(t.status),
              Assignee: t.assignee || "Unassigned",
              Author: c.author || "",
              Date: formatCommentDate(c),
              Comment: c.text,
            }))
        );
        const ws = XLSX.utils.json_to_sheet(rows);
        ws["!cols"] = [{ wch: 40 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 80 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Comments");
        XLSX.writeFile(wb, `${safeName}_comments_${today}.xlsx`);
        return;
      }
      const done = (arr?: { completed: boolean }[]) => (arr || []).filter((s) => s.completed).length;
      const hasModules = (project.modules || []).length > 0;
      const hasBaseline = project.tasks.some((t) => t.baseline);
      const todayStr = localToday();
      const rows = filteredTasks.map((t) => ({
        Status: colTitle(t.status),
        Name: t.title,
        ...(hasModules ? { Module: moduleOfTask(t, project.modules)?.name || "" } : {}),
        Assignee: t.assignee || "Unassigned",
        Priority: t.priority,
        "Start Date": t.startDate || "",
        "End Date": t.dueDate || "",
        Completed: t.completedAt || "",
        Deadline: t.deadline || "",
        "Logged Hours": t.actualHours || 0,
        "Estimated Hours": t.estimatedHours || 0,
        "Progress %": typeof t.progress === "number" ? t.progress : "",
        Checklist: `${done(t.checklist)}/${(t.checklist || []).length}`,
        Subtasks: `${done(t.subtasks)}/${(t.subtasks || []).length}`,
        Tags: (t.tags || []).join(", "),
        ...(hasBaseline
          ? {
              "Baseline Start": t.baseline?.start || "",
              "Baseline End": t.baseline?.due || "",
              "Finish Slip (days)": t.baseline ? variance(t, project, todayStr)?.finishSlip ?? "" : "",
            }
          : {}),
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [
        { wch: 14 }, { wch: 40 }, ...(hasModules ? [{ wch: 18 }] : []), { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
        { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 24 },
        ...(hasBaseline ? [{ wch: 14 }, { wch: 14 }, { wch: 16 }] : []),
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Tasks");
      // Second sheet: every checklist item / subtask with the date it was done.
      const itemRows = filteredTasks.flatMap((t) =>
        ([["Checklist", t.checklist], ["Subtask", t.subtasks]] as const).flatMap(([kind, items]) =>
          (items || []).map((it) => ({
            Task: t.title,
            Status: colTitle(t.status),
            Assignee: t.assignee || "Unassigned",
            List: kind,
            Item: it.title,
            Done: it.completed ? "Yes" : "No",
            "Done Date": it.completed ? it.completedAt || "" : "",
          }))
        )
      );
      if (itemRows.length > 0) {
        const itemsWs = XLSX.utils.json_to_sheet(itemRows);
        itemsWs["!cols"] = [{ wch: 40 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 50 }, { wch: 6 }, { wch: 12 }];
        XLSX.utils.book_append_sheet(wb, itemsWs, "Checklist");
      }
      XLSX.writeFile(wb, `${safeName}_${today}.xlsx`);
    } catch (err) {
      console.error("Excel export failed", err);
      alert("Sorry — the Excel export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F1115] overflow-y-auto">
      {/* ClickUp Style Spreadsheet / List View */}
      <div className="p-3 sm:p-6 max-w-[1400px] w-full mx-auto">
        {/* Toolbar: task count + Excel export */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#14171C] border border-slate-200 dark:border-[#1E222B]">
            {([
              ["tasks", "Tasks", filteredTasks.length, LayoutList],
              ["comments", "Comments", commentTotal, MessageSquare],
            ] as const).map(([id, label, count, Icon]) => (
              <button
                key={id}
                id={`spreadsheet-tab-${id}`}
                type="button"
                onClick={() => setSubTab(id)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-colors ${
                  subTab === id
                    ? "bg-white dark:bg-[#1E222B] text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
                <span className="text-[10px] font-semibold text-slate-400">{count}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-end gap-1.5 sm:gap-2">
          <input ref={importInputRef} type="file" accept=".json,application/json" onChange={handleImportFile} className="hidden" />
          <button
            id="import-template-btn"
            type="button"
            onClick={downloadImportTemplate}
            title="Download a template + guide you can give to an AI to prepare an import file"
            aria-label="Download import template" className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-500/10 hover:bg-slate-500/20 border border-slate-500/20 rounded-lg px-3 py-1.5 transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Template</span>
          </button>
          <button
            id="import-tasks-btn"
            type="button"
            onClick={() => importInputRef.current?.click()}
            title="Import tasks"
            aria-label="Import tasks"
            className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 rounded-lg px-3 py-1.5 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Import tasks</span>
          </button>
          <button
            id="export-excel-btn"
            type="button"
            onClick={exportToExcel}
            disabled={(subTab === "comments" ? commentTotal === 0 : filteredTasks.length === 0) || exporting}
            className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-50 disabled:cursor-not-allowed border border-emerald-500/20 rounded-lg px-3 py-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{exporting ? "Exporting…" : "Export to Excel"}</span>
            <span className="sm:hidden">{exporting ? "…" : "Excel"}</span>
          </button>
          </div>
        </div>
        {importMsg && (
          <div
            id="import-result"
            className={`mb-4 flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-xs font-semibold ${
              importMsg.ok
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
            }`}
          >
            <span>{importMsg.ok ? "✓ " : "✕ "}{importMsg.text}</span>
            <button type="button" onClick={() => setImportMsg(null)} className="opacity-70 hover:opacity-100">✕</button>
          </div>
        )}
        {subTab === "comments" && (
          <CommentsView project={project} tasks={filteredTasks} onOpenTask={(t) => onOpenTaskModal(t)} />
        )}
        {subTab === "tasks" && project.columns.map((col) => {
          const colTasks = filteredTasks.filter(t => t.status === col.id);
          if (colTasks.length === 0) return null;
          
          const isExpanded = expandedGroups[col.id] !== false;

          return (
            <div key={col.id} className="mb-6">
              {/* Group Header */}
              <div 
                className="flex items-center group cursor-pointer mb-2 space-x-2"
                onClick={() => toggleGroup(col.id)}
              >
                <button className="text-slate-400 hover:text-slate-600 transition-colors p-0.5">
                  {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
                <div 
                  className="flex items-center px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider space-x-2 select-none shadow-sm"
                  style={{ backgroundColor: col.color, color: "#fff" }}
                >
                  <span>{col.title}</span>
                </div>
                <span className="text-xs font-medium text-slate-400 select-none">{colTasks.length} TASKS</span>
                <div className="flex-1 border-t border-slate-200 dark:border-slate-800 ml-4 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenTaskModal(null, col.id);
                  }}
                  className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1 bg-slate-100 dark:bg-slate-800 text-slate-500 rounded hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Group Tasks Table (Spreadsheet style) */}
              {isExpanded && (
                <div className="md:hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#14171C] overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/70">
                  {colTasks.map((task, rowIdx) => {
                    const sub = task.subtasks || [];
                    const subDone = sub.filter((x) => x.completed).length;
                    const comments = (task.comments || []).length;
                    const assigned = task.assignee && task.assignee !== "Unassigned";
                    return (
                      <button
                        key={`${task.id}:${rowIdx}`}
                        type="button"
                        data-testid="task-card"
                        onClick={() => onOpenTaskModal(task)}
                        className="w-full text-left flex gap-3 px-3 py-2.5 active:bg-slate-50 dark:active:bg-[#1C1F26] border-l-4"
                        style={{ borderLeftColor: col.color }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">
                            {task.isMilestone ? "◆ " : ""}{task.title}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <ModuleChip module={moduleOfTask(task, project.modules)} />
                            <span className={`inline-flex items-center gap-1 px-1.5 py-px rounded font-bold uppercase text-[9px] tracking-wider ${getPriorityColor(task.priority)}`}>
                              <Flag className="w-2.5 h-2.5" />
                              {task.priority}
                            </span>
                            {(task.startDate || task.dueDate) && (
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                {task.startDate && task.startDate !== task.dueDate ? `${shortDate(task.startDate)} – ` : ""}
                                {shortDate(task.dueDate)}
                              </span>
                            )}
                            {(task.actualHours || task.estimatedHours) ? (
                              <span className="font-mono">
                                {task.actualHours || 0}h{task.estimatedHours ? `/${task.estimatedHours}h` : ""}
                              </span>
                            ) : null}
                            {sub.length > 0 && <span>☑ {subDone}/{sub.length}</span>}
                            {comments > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <MessageSquare className="w-3 h-3" />
                                {comments}
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          title={assigned ? task.assignee : "Unassigned"}
                          className={`mt-0.5 w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-[10px] font-black ${
                            assigned
                              ? "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300"
                              : "border border-dashed border-slate-300 dark:border-slate-700 text-slate-400"
                          }`}
                        >
                          {assigned ? task.assignee.substring(0, 2).toUpperCase() : "?"}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onOpenTaskModal(null, col.id)}
                    className="w-full flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-400 active:bg-slate-50 dark:active:bg-[#1C1F26]"
                  >
                    <Plus className="w-3.5 h-3.5" /> New task
                  </button>
                </div>
              )}
              {isExpanded && (
                <div className="hidden md:block ml-0 sm:ml-6 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto bg-white dark:bg-[#14171C] shadow-sm">
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <thead className="bg-slate-50 dark:bg-[#1C1F26] border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">
                      <tr>
                        <th className="py-2 px-3 font-bold border-r border-slate-200 dark:border-slate-800 w-[32%]">Name</th>
                        <th className="py-2 px-3 font-bold border-r border-slate-200 dark:border-slate-800 w-[13%]">Assignee</th>
                        <th className="py-2 px-3 font-bold border-r border-slate-200 dark:border-slate-800 w-[12%]">Start Date</th>
                        <th className="py-2 px-3 font-bold border-r border-slate-200 dark:border-slate-800 w-[12%]">End Date</th>
                        <th className="py-2 px-3 font-bold border-r border-slate-200 dark:border-slate-800 w-[11%]">Logged Hrs</th>
                        <th className="py-2 px-3 font-bold w-[15%] border-r border-slate-200 dark:border-slate-800">Priority</th>
                        <th className="py-2 px-3 font-bold w-[5%] text-center"><MoreHorizontal className="w-3 h-3 mx-auto" /></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 text-[13px]">
                      {colTasks.map((task, rowIdx) => (
                        <tr 
                          key={`${task.id}:${rowIdx}`}
                          className="group hover:bg-slate-50 dark:hover:bg-[#1C1F26]/30 transition-colors"
                        >
                          <td className="py-1.5 px-3 border-r border-slate-200 dark:border-slate-800 border-l-4 relative cursor-pointer" style={{ borderLeftColor: col.color }} onClick={() => onOpenTaskModal(task)}>
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-slate-700 dark:text-slate-300 group-hover:text-indigo-500 transition-colors truncate">
                                {task.title}
                              </span>
                              <ModuleChip module={moduleOfTask(task, project.modules)} className="ml-2" />
                            </div>
                          </td>
                          <td className="py-1.5 px-3 border-r border-slate-200 dark:border-slate-800 cursor-pointer" onClick={() => onOpenTaskModal(task)}>
                            {task.assignee && task.assignee !== "Unassigned" ? (
                              <div className="flex items-center space-x-2">
                                <div className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-[9px] font-bold shrink-0">
                                  {task.assignee.substring(0, 2).toUpperCase()}
                                </div>
                                <span className="text-slate-600 dark:text-slate-400 truncate">{task.assignee}</span>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic text-xs">Unassigned</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3 border-r border-slate-200 dark:border-slate-800 cursor-pointer text-xs" onClick={() => onOpenTaskModal(task)}>
                            {task.startDate ? (
                              <div className="flex items-center space-x-1.5 text-slate-600 dark:text-slate-400">
                                <span>{shortDate(task.startDate)}</span>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">-</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3 border-r border-slate-200 dark:border-slate-800 cursor-pointer text-xs" onClick={() => onOpenTaskModal(task)}>
                            {task.dueDate ? (
                              <div className="flex items-center space-x-1.5 text-slate-600 dark:text-slate-400">
                                <span>{shortDate(task.dueDate)}</span>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">-</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3 border-r border-slate-200 dark:border-slate-800 cursor-pointer text-xs" onClick={() => onOpenTaskModal(task)}>
                            <span className="text-slate-600 dark:text-slate-400 font-mono">
                              {(task.actualHours || 0)}h
                              {task.estimatedHours ? <span className="text-slate-400 dark:text-slate-500"> / {task.estimatedHours}h</span> : null}
                            </span>
                          </td>
                          <td className="py-1.5 px-3 border-r border-slate-200 dark:border-slate-800 cursor-pointer" onClick={() => onOpenTaskModal(task)}>
                            <div className={`inline-flex items-center space-x-1.5 px-2 py-0.5 rounded font-bold uppercase text-[9px] tracking-wider ${getPriorityColor(task.priority)}`}>
                              <Flag className="w-3 h-3" />
                              <span>{task.priority}</span>
                            </div>
                          </td>
                          <td className="py-1.5 px-3 text-center text-slate-400 cursor-pointer" onClick={() => onOpenTaskModal(task)}>
                             <div className="opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity flex justify-center">
                                <button className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-500"><Edit2 className="w-3.5 h-3.5" /></button>
                             </div>
                          </td>
                        </tr>
                      ))}
                      <tr className="group">
                        <td colSpan={7} className="py-1 px-3 border-l-4 border-transparent text-xs">
                          <button 
                            onClick={() => onOpenTaskModal(null, col.id)}
                            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 py-1.5 flex items-center space-x-1 transition-colors cursor-pointer w-full text-left"
                          >
                            <Plus className="w-3 h-3" />
                            <span>New Task</span>
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
        {subTab === "tasks" && filteredTasks.length === 0 && (
          <div className="text-center py-20 text-slate-500">
             No tasks match the current filters.
          </div>
        )}
      </div>
    </div>
  );
}
