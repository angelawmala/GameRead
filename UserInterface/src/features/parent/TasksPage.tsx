import { useMemo, useState, type FormEvent } from 'react';
import { Plus, BookOpen, Calendar, Trash2 } from 'lucide-react';
import { Card, Button, Input, Select, Modal, ConfirmDialog, DataState, useToast } from '@/components/ui';
import { useChildren, useBooks, useAssignments } from '@/hooks/queries';
import { useCreateAssignment, useRemoveAssignment } from '@/hooks/mutations';
import type { AssignmentStatus } from '@/types/db';

const STATUS_LABEL: Record<AssignmentStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  done: 'Done',
};

const fmtDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function TasksPage() {
  const toast = useToast();
  const { data: children = [] } = useChildren();
  const { data: books = [] } = useBooks();
  const { data: assignments = [], isLoading, isError, error } = useAssignments();
  const createAssignment = useCreateAssignment();
  const removeAssignment = useRemoveAssignment();

  const [filterChild, setFilterChild] = useState('all');
  const [open, setOpen] = useState(false);
  const [bookId, setBookId] = useState('');
  const [childId, setChildId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [targetMinutes, setTargetMinutes] = useState('60');
  const [formError, setFormError] = useState('');
  const [removeId, setRemoveId] = useState<string | null>(null);

  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const childById = useMemo(() => new Map(children.map((c) => [c.id, c])), [children]);

  const filtered = filterChild === 'all' ? assignments : assignments.filter((a) => a.child_id === filterChild);

  const openModal = (): void => {
    setBookId(books[0]?.id ?? '');
    setChildId(children[0]?.id ?? '');
    setDueDate('');
    setTargetMinutes('60');
    setFormError('');
    setOpen(true);
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    setFormError('');
    if (!bookId) { setFormError('Add a book in your Library first, then pick one here.'); return; }
    if (!childId) { setFormError('Add a child first, then assign.'); return; }
    if (!dueDate) { setFormError('Choose a due date.'); return; }
    const minutes = Number(targetMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0) { setFormError('Enter a target in minutes.'); return; }

    createAssignment.mutate(
      { child_id: childId, book_id: bookId, due_date: new Date(dueDate).toISOString(), target_minutes: minutes },
      {
        onSuccess: () => { toast.success('Book assigned.'); setOpen(false); },
        onError: (err) => setFormError(err.message),
      },
    );
  };

  const confirmRemove = (): void => {
    if (!removeId) return;
    removeAssignment.mutate(removeId, {
      onSuccess: () => { toast.success('Assignment removed.'); setRemoveId(null); },
      onError: (err) => { toast.error(err.message); setRemoveId(null); },
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-card bg-white p-6 shadow-window sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Assigned Tasks</h1>
          <p className="text-sm text-navy-soft">Assign books from your library and track reading progress.</p>
        </div>
        <Button variant="primary" className="h-10 text-xs" onClick={openModal}>
          <Plus className="mr-2 h-4 w-4" /> Assign a Book
        </Button>
      </div>

      {/* Filter */}
      <div className="flex items-center gap-3 rounded-card bg-white p-4 shadow-window">
        <span className="text-sm font-medium text-navy">Filter by child:</span>
        <select
          value={filterChild} onChange={(e) => setFilterChild(e.target.value)}
          className="rounded-pill border border-navy/20 bg-cream px-4 py-2 text-sm font-semibold text-navy focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="all">All children</option>
          {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {/* Table */}
      <Card className="overflow-x-auto bg-white p-6 shadow-window">
        <DataState
          isLoading={isLoading} error={isError ? error : undefined} isEmpty={filtered.length === 0}
          emptyMessage="No assignments yet. Assign a book to get started."
        >
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-navy/10 text-xs uppercase tracking-wider text-navy-soft">
                <th className="pb-3 font-semibold">Book</th>
                <th className="pb-3 font-semibold">Child</th>
                <th className="pb-3 font-semibold">Due</th>
                <th className="pb-3 font-semibold">Progress</th>
                <th className="pb-3 font-semibold">Status</th>
                <th className="pb-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10 text-sm">
              {filtered.map((a) => (
                <tr key={a.id} className="transition-colors hover:bg-cream/20">
                  <td className="flex items-center gap-2 py-4 font-medium text-navy">
                    <BookOpen className="h-4 w-4 text-accent" /> {bookById.get(a.book_id)?.title ?? 'Unknown book'}
                  </td>
                  <td className="py-4 text-navy-soft">{childById.get(a.child_id)?.name ?? '—'}</td>
                  <td className="py-4 text-navy-soft">
                    <span className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" /> {fmtDate(a.due_date)}</span>
                  </td>
                  <td className="w-48 py-4">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-navy/10">
                        <div className="h-full rounded-full bg-navy" style={{ width: `${a.progress_pct}%` }} />
                      </div>
                      <span className="text-xs font-semibold text-navy">{a.progress_pct}%</span>
                    </div>
                  </td>
                  <td className="py-4">
                    <span className={`inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-semibold ${
                      a.status === 'done' ? 'bg-success/10 text-success' : 'bg-blue/10 text-accent'
                    }`}>
                      {STATUS_LABEL[a.status]}
                    </span>
                  </td>
                  <td className="py-4 text-right">
                    <Button
                      variant="ghost" className="h-8 text-xs text-danger"
                      onClick={() => setRemoveId(a.id)} aria-label="Remove assignment"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataState>
      </Card>

      {/* Assign modal */}
      <Modal open={open} onClose={() => setOpen(false)} title="Assign a Book" size="md">
        <form onSubmit={submit} className="space-y-4">
          <Select
            label="Book" value={bookId} onChange={(e) => setBookId(e.target.value)}
            options={books.length
              ? books.map((b) => ({ value: b.id, label: `${b.title} — ${b.author}` }))
              : [{ value: '', label: 'No books yet — add one in Library' }]}
          />
          <Select
            label="Child" value={childId} onChange={(e) => setChildId(e.target.value)}
            options={children.length
              ? children.map((c) => ({ value: c.id, label: c.name }))
              : [{ value: '', label: 'No children yet' }]}
          />
          <Input label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          <Input label="Target minutes" type="number" min={1} value={targetMinutes} onChange={(e) => setTargetMinutes(e.target.value)} />
          {formError && <p className="text-sm font-medium text-danger" role="alert">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit" loading={createAssignment.isPending}>Assign</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!removeId} title="Remove assignment?" message="This removes the assignment for this child."
        confirmLabel="Remove" danger loading={removeAssignment.isPending}
        onConfirm={confirmRemove} onCancel={() => setRemoveId(null)}
      />
    </div>
  );
}
