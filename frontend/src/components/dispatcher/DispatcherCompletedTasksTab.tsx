'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Star,
  CheckCircle2,
  MapPin,
  User,
  Sparkles,
  MessageSquare,
  Eye,
  Table as TableIcon,
  LayoutGrid,
  X,
  Award,
  FileText,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import type { WorkItem, DispatcherDepartment } from '@/types/demo';

interface DispatcherCompletedTasksTabProps {
  tasks: WorkItem[];
  activeDept?: DispatcherDepartment;
  onOpenDetails?: (task: WorkItem) => void;
}

export function DispatcherCompletedTasksTab({
  tasks,
  activeDept,
  onOpenDetails,
}: DispatcherCompletedTasksTabProps) {
  const openTaskDetails = (task: WorkItem) => {
    if (onOpenDetails) {
      onOpenDetails(task);
      return;
    }
    setSelectedTaskForDialog(task);
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'review_and_rating'>('all');
  const [ratingSubFilter, setRatingSubFilter] = useState<'all' | '5' | '4' | '3'>('all');
  const [selectedFloor, setSelectedFloor] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [selectedTaskForDialog, setSelectedTaskForDialog] = useState<WorkItem | null>(null);

  // Close dialog on Escape key and handle body scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedTaskForDialog(null);
      }
    };
    if (selectedTaskForDialog) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [selectedTaskForDialog]);

  // Completed tasks strictly
  const completedTasks = useMemo(() => {
    return tasks.filter((t) => {
      const status = (t.status || '').toLowerCase();
      return status === 'completed' || status === 'delivered' || status === 'resolved';
    });
  }, [tasks]);

  // Review statistics
  const stats = useMemo(() => {
    const total = completedTasks.length;
    const reviewed = completedTasks.filter((t) => Boolean(t.feedback?.rating));
    const ratings = reviewed.map((t) => t.feedback!.rating);
    const avgRating = ratings.length > 0 ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : '5.0';
    const fiveStars = completedTasks.filter((t) => t.feedback?.rating === 5).length;
    const fourStars = completedTasks.filter((t) => t.feedback?.rating === 4).length;
    const reviewRate = total > 0 ? Math.round((reviewed.length / total) * 100) : 0;

    return {
      total,
      reviewedCount: reviewed.length,
      avgRating,
      fiveStars,
      fourStars,
      reviewRate,
    };
  }, [completedTasks]);

  // Filtered completed tasks
  const filteredCompletedTasks = useMemo(() => {
    return completedTasks.filter((t) => {
      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = t.title.toLowerCase().includes(q);
        const matchRef = (t.ref || '').toLowerCase().includes(q);
        const matchRoom = (t.room || '').toLowerCase().includes(q);
        const matchAssignee = (t.assignee || '').toLowerCase().includes(q);
        const matchDesc = (t.description || '').toLowerCase().includes(q);
        const matchReview = (t.feedback?.comment || '').toLowerCase().includes(q);
        const matchGuest = (t.feedback?.guestName || '').toLowerCase().includes(q);

        if (!matchTitle && !matchRef && !matchRoom && !matchAssignee && !matchDesc && !matchReview && !matchGuest) {
          return false;
        }
      }

      // Review and Rating filter
      if (filterMode === 'review_and_rating') {
        const hasFeedback = Boolean(t.feedback?.rating) || Boolean(t.feedback?.comment);
        if (!hasFeedback) return false;

        if (ratingSubFilter !== 'all' && t.feedback?.rating !== Number(ratingSubFilter)) {
          return false;
        }
      }

      // Floor filter
      if (selectedFloor !== 'all') {
        const tFloor = t.floor ? String(t.floor) : t.room ? t.room[0] : '';
        if (tFloor !== selectedFloor) return false;
      }

      return true;
    });
  }, [completedTasks, searchQuery, filterMode, ratingSubFilter, selectedFloor]);

  const resetFilters = () => {
    setSearchQuery('');
    setFilterMode('all');
    setRatingSubFilter('all');
    setSelectedFloor('all');
  };

  const hasActiveFilters = searchQuery !== '' || filterMode !== 'all' || ratingSubFilter !== 'all' || selectedFloor !== 'all';

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
      {/* Sticky Minimal Front-Desk Style Toolbar: All Floors (left) | Small Search, All Completed, Reviews (right) */}
      <div className="shrink-0 rounded-2xl border border-white/10 bg-ink-900/90 p-2 backdrop-blur-md shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
          {/* Mobile row 1 / Desktop left+search: All Floors (+ Search side-by-side on mobile) */}
          <div className="flex items-center gap-1.5 min-w-0 lg:flex-1 lg:justify-between">
            <div className="flex items-center gap-1.5 shrink-0">
              <select
                value={selectedFloor}
                onChange={(e) => setSelectedFloor(e.target.value)}
                aria-label="All Floors"
                className="h-8 rounded-xl border border-white/10 bg-ink-950/80 px-2.5 text-xs text-mist-200 focus:border-amber-400 focus:outline-none cursor-pointer shrink-0"
              >
                <option value="all">All Floors</option>
                {[1, 2, 3, 4, 5].map((fl) => (
                  <option key={fl} value={String(fl)}>
                    Floor {fl}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="hidden lg:inline-flex h-8 items-center justify-center gap-1 px-2.5 rounded-xl border border-white/10 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                >
                  <X className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="relative flex-1 min-w-0 lg:flex-none lg:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-mist-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search room, task, staff..."
                className="h-8 w-full rounded-xl border border-white/10 bg-ink-950/60 pl-8 pr-7 text-xs text-white placeholder-mist-500 focus:border-amber-400 focus:outline-none transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-mist-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Mobile row 2 / Desktop right: All Completed + Reviews (+ Rating, Reset on mobile & Desktop View Toggle) */}
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap sm:flex-nowrap">
            <div className="flex flex-1 sm:flex-none items-center gap-1 p-0.5 rounded-xl bg-ink-950/60 border border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setFilterMode('all');
                  setRatingSubFilter('all');
                }}
                className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  filterMode === 'all' && ratingSubFilter === 'all'
                    ? 'bg-amber-400 text-[#0f172a] shadow-sm'
                    : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                All Completed ({completedTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('review_and_rating')}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  filterMode === 'review_and_rating'
                    ? 'bg-amber-400 text-[#0f172a] shadow-sm'
                    : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                <Star className="h-3 w-3 shrink-0" />
                <span>Reviews ({stats.reviewedCount})</span>
              </button>
            </div>

            {filterMode === 'review_and_rating' && (
              <select
                value={ratingSubFilter}
                onChange={(e) => setRatingSubFilter(e.target.value as 'all' | '5' | '4' | '3')}
                aria-label="Filter by rating"
                className="h-8 rounded-xl border border-white/10 bg-ink-950/80 px-2 text-xs text-mist-200 focus:border-amber-400 focus:outline-none cursor-pointer shrink-0"
              >
                <option value="all">All Stars</option>
                <option value="5">5 Stars</option>
                <option value="4">4 Stars</option>
              </select>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="lg:hidden h-8 inline-flex items-center justify-center gap-1 px-2 rounded-xl border border-white/10 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
              >
                <X className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}

            {/* Desktop-only View Toggle */}
            <div className="hidden lg:flex items-center h-8 rounded-xl border border-white/10 bg-ink-950/60 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`h-7 w-7 inline-flex items-center justify-center rounded-lg transition cursor-pointer ${
                  viewMode === 'cards' ? 'bg-amber-400 text-[#0f172a]' : 'text-mist-400 hover:text-white'
                }`}
                title="Cards View"
                aria-label="Cards View"
                aria-pressed={viewMode === 'cards'}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`h-7 w-7 inline-flex items-center justify-center rounded-lg transition cursor-pointer ${
                  viewMode === 'table' ? 'bg-amber-400 text-[#0f172a]' : 'text-mist-400 hover:text-white'
                }`}
                title="Table View"
                aria-label="Table View"
                aria-pressed={viewMode === 'table'}
              >
                <TableIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Cards View (always on mobile < lg, or when Cards selected on desktop) */}
      <div className={viewMode === 'table' ? 'lg:hidden flex-1 min-h-0 overflow-y-auto pr-0.5' : 'flex-1 min-h-0 overflow-y-auto pr-0.5'}>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pb-2">
          {filteredCompletedTasks.map((task) => {
            return (
              <div
                key={task.id}
                onClick={() => openTaskDetails(task)}
                className="group rounded-2xl border border-white/10 bg-ink-900/90 p-4 backdrop-blur-xl shadow-sm flex flex-col justify-between gap-3 transition hover:border-white/25 cursor-pointer min-w-0"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                      <span className="text-xs font-bold text-white truncate">
                        {task.room ? `Room ${task.room}` : 'Property'}
                      </span>
                      {task.priority && (
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0 ${
                            task.priority === 'urgent' || task.priority === 'critical'
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                              : task.priority === 'vip'
                              ? 'bg-purple-500/15 text-purple-400 border border-purple-500/25'
                              : 'bg-white/[0.06] text-mist-300 border border-white/10'
                          }`}
                        >
                          {task.priority}
                        </span>
                      )}
                    </div>

                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      <span>Completed</span>
                    </span>
                  </div>

                  <h3
                    className="text-sm font-semibold text-white line-clamp-2 leading-snug group-hover:text-amber-300 transition-colors"
                    title={task.title}
                  >
                    {task.title}
                  </h3>
                </div>

                {/* Minimal Footer: Attendant (+ Rating if present) | View Details */}
                <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-2 mt-auto">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-6 w-6 rounded-md bg-amber-400/20 text-amber-300 border border-amber-400/30 font-bold text-[10px] flex items-center justify-center shrink-0">
                      {(task.assignee || 'S')[0]}
                    </div>
                    <span className="text-xs font-medium text-mist-200 truncate">
                      {task.assignee || 'Staff'}
                    </span>
                    {task.feedback?.rating && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-bold text-amber-400 shrink-0">
                        <Star className="h-3 w-3 fill-amber-400" />
                        {task.feedback.rating}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openTaskDetails(task);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-white/10 bg-white/[0.04] text-mist-200 hover:text-ink-950 hover:bg-amber-400 transition shrink-0 cursor-pointer"
                  >
                    <Eye className="h-3 w-3" />
                    <span>Details</span>
                  </button>
                </div>
              </div>
            );
          })}

          {filteredCompletedTasks.length === 0 && (
            <div className="col-span-full py-12 px-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.01] text-center space-y-2">
              <CheckCircle2 className="h-7 w-7 text-emerald-400 mx-auto" />
              <h3 className="text-sm font-bold text-white">No completed tasks found</h3>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-400 text-ink-950 font-bold text-xs hover:bg-amber-300 transition cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Desktop Table View (lg+) */}
      {viewMode === 'table' && (
        <div className="hidden lg:flex flex-1 min-h-0 flex-col rounded-2xl border border-white/10 bg-ink-900/90 backdrop-blur-md overflow-hidden shadow-sm">
          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-left text-xs text-mist-300">
              <thead className="sticky top-0 z-10 border-b border-white/[0.08] bg-ink-900/95 backdrop-blur-md text-[10px] font-bold uppercase tracking-wider text-mist-400">
                <tr>
                  <th className="py-3 pl-5 pr-3">Room</th>
                  <th className="py-3 px-3">Task</th>
                  <th className="py-3 px-3">Priority</th>
                  <th className="py-3 px-3">Attendant</th>
                  <th className="py-3 px-3">Rating</th>
                  <th className="py-3 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredCompletedTasks.map((task) => (
                  <tr
                    key={task.id}
                    onClick={() => openTaskDetails(task)}
                    className="hover:bg-white/[0.04] transition cursor-pointer"
                  >
                    <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 font-semibold text-white">
                        <MapPin className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                        {task.room ? `Room ${task.room}` : 'Property'}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 max-w-xs">
                      <span className="font-semibold text-white truncate block" title={task.title}>
                        {task.title}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {task.priority ? (
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                            task.priority === 'urgent' || task.priority === 'critical'
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                              : task.priority === 'vip'
                              ? 'bg-purple-500/15 text-purple-400 border border-purple-500/25'
                              : 'bg-white/[0.06] text-mist-300 border border-white/10'
                          }`}
                        >
                          {task.priority}
                        </span>
                      ) : (
                        <span className="text-mist-500">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap font-medium text-white">
                      {task.assignee || 'Staff'}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {task.feedback?.rating ? (
                        <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-amber-400" />
                          {task.feedback.rating}.0
                        </span>
                      ) : (
                        <span className="text-mist-500">—</span>
                      )}
                    </td>

                    <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openTaskDetails(task);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.04] text-[11px] font-semibold text-mist-200 hover:bg-amber-400 hover:text-ink-950 transition cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredCompletedTasks.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-mist-400">
                      No completed tasks found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Completed Task Details Dialog Modal */}
      {selectedTaskForDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-ink-950/80 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => setSelectedTaskForDialog(null)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl border border-white/15 bg-ink-900 shadow-2xl backdrop-blur-2xl overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Dialog Header */}
            <div className="flex items-start justify-between gap-4 p-5 sm:p-6 border-b border-white/10 bg-ink-950/60">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-amber-300 px-2.5 py-0.5 rounded-lg bg-amber-400/10 border border-amber-400/25">
                    {selectedTaskForDialog.ref || selectedTaskForDialog.id}
                  </span>
                  {selectedTaskForDialog.room && (
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-white/[0.06] text-mist-200 border border-white/10 flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-amber-300" />
                      Room {selectedTaskForDialog.room}
                    </span>
                  )}
                  {selectedTaskForDialog.floor && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-white/[0.04] text-mist-400">
                      Floor {selectedTaskForDialog.floor}
                    </span>
                  )}
                  {selectedTaskForDialog.priority && (
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                        selectedTaskForDialog.priority === 'urgent' || selectedTaskForDialog.priority === 'critical'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : selectedTaskForDialog.priority === 'vip'
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                          : 'bg-white/[0.06] text-mist-300 border border-white/10'
                      }`}
                    >
                      {selectedTaskForDialog.priority}
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    <span>Completed</span>
                  </span>
                </div>

                <h3 className="text-lg font-bold text-white leading-snug">
                  {selectedTaskForDialog.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTaskForDialog(null)}
                className="h-8 w-8 rounded-xl border border-white/10 bg-white/[0.04] text-mist-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition shrink-0 cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Dialog Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {/* 1. Review and Ratings Section */}
              {selectedTaskForDialog.feedback?.rating ? (
                <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-b from-amber-500/[0.12] to-amber-950/20 p-4 sm:p-5 space-y-3 shadow-md">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`h-4.5 w-4.5 ${
                            star <= (selectedTaskForDialog.feedback?.rating || 0)
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-mist-600 fill-transparent'
                          }`}
                        />
                      ))}
                      <span className="text-sm font-bold font-mono text-amber-300 ml-1.5">
                        {selectedTaskForDialog.feedback.rating}.0 / 5.0
                      </span>
                    </div>

                    <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 flex items-center gap-1.5 shrink-0">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Guest Review & Rating</span>
                    </span>
                  </div>

                  {selectedTaskForDialog.feedback.comment && (
                    <p className="text-xs sm:text-sm text-mist-100 italic leading-relaxed bg-ink-950/70 p-3.5 rounded-xl border border-white/[0.06]">
                      &ldquo;{selectedTaskForDialog.feedback.comment}&rdquo;
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 text-xs text-mist-400 pt-1">
                    <span className="font-semibold text-white flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-amber-300" />
                      {selectedTaskForDialog.feedback.guestName || (selectedTaskForDialog.guest ? 'Verified In-House Guest' : 'In-House Guest')}
                    </span>
                    {selectedTaskForDialog.feedback.reviewedAt && (
                      <span className="text-[11px] font-mono text-mist-400">
                        Submitted at {selectedTaskForDialog.feedback.reviewedAt}
                      </span>
                    )}
                  </div>

                  {selectedTaskForDialog.feedback.tags && selectedTaskForDialog.feedback.tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-amber-400/15">
                      {selectedTaskForDialog.feedback.tags.map((tag, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] font-medium px-2.5 py-0.5 rounded-md bg-amber-400/20 text-amber-200 border border-amber-400/30"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-center space-y-1.5">
                  <p className="text-xs text-mist-300 flex items-center justify-center gap-2 font-medium">
                    <MessageSquare className="h-4 w-4 text-mist-500" />
                    <span>No guest review submitted yet</span>
                  </p>
                  <p className="text-[11px] text-mist-500 max-w-sm mx-auto">
                    Work order completed on schedule and verified internally by the assigned department fulfiller.
                  </p>
                </div>
              )}

              {/* 2. Operational Details & Work Order Scope */}
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5 space-y-4">
                <span className="text-[11px] uppercase font-bold text-mist-400 tracking-wider flex items-center gap-2">
                  <FileText className="h-4 w-4 text-amber-300" />
                  <span>Work Order Scope & Operational Details</span>
                </span>

                {(selectedTaskForDialog.description || selectedTaskForDialog.meta) && (
                  <p className="text-xs text-mist-200 leading-relaxed bg-ink-950/50 p-3 rounded-xl border border-white/[0.04]">
                    {selectedTaskForDialog.description || selectedTaskForDialog.meta}
                  </p>
                )}

                {/* Attendant & Assignment Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-ink-950/40 border border-white/[0.04] space-y-1.5">
                    <span className="text-[10px] uppercase font-bold text-mist-500 block">Fulfilled By</span>
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-lg bg-amber-400 text-ink-950 font-bold text-xs flex items-center justify-center shrink-0">
                        {(selectedTaskForDialog.assignee || 'Attendant')[0]}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {selectedTaskForDialog.assignee || 'Field Team'}
                        </p>
                        <p className="text-[10px] text-mist-400 truncate">
                          {selectedTaskForDialog.assigneeId || 'Verified Staff'} · Resolved
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-ink-950/40 border border-white/[0.04] space-y-1.5">
                    <span className="text-[10px] uppercase font-bold text-mist-500 block">Department & SLA</span>
                    <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-mist-400" />
                      <span>{selectedTaskForDialog.department || activeDept || 'Department'}</span>
                    </p>
                    <p className="text-[10px] text-emerald-400 font-mono">
                      Target SLA: {selectedTaskForDialog.slaDue || 'Resolved On-Time'}
                    </p>
                  </div>
                </div>

                {/* Timing Metrics */}
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="bg-white/[0.02] p-2.5 rounded-xl border border-white/[0.04]">
                    <span className="text-mist-500 block text-[9px] uppercase font-bold">Created At</span>
                    <span className="font-mono text-white text-xs">{selectedTaskForDialog.createdAt || '08:00'}</span>
                  </div>
                  <div className="bg-white/[0.02] p-2.5 rounded-xl border border-white/[0.04]">
                    <span className="text-mist-500 block text-[9px] uppercase font-bold">Assigned At</span>
                    <span className="font-mono text-white text-xs">{selectedTaskForDialog.assignedAt || 'Today'}</span>
                  </div>
                  <div className="bg-white/[0.02] p-2.5 rounded-xl border border-white/[0.04]">
                    <span className="text-mist-500 block text-[9px] uppercase font-bold">Duration / Time</span>
                    <span className="font-mono text-emerald-400 text-xs">{selectedTaskForDialog.chip || 'Fulfilled'}</span>
                  </div>
                </div>

                {/* Execution History */}
                {selectedTaskForDialog.history && selectedTaskForDialog.history.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <span className="text-[10px] uppercase font-bold text-mist-400 block tracking-wider">
                      Execution Audit Trail
                    </span>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {selectedTaskForDialog.history.map((h, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-xs p-2 rounded-lg bg-ink-950/40 border border-white/[0.04]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                            <span className="font-semibold text-white capitalize">{h.status}</span>
                            {h.note && (
                              <span className="text-mist-400 truncate text-[11px]">- {h.note}</span>
                            )}
                          </div>
                          <span className="font-mono text-mist-400 text-[10px] shrink-0 ml-2">{h.at}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
