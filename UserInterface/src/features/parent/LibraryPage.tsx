import { useState, type FormEvent } from 'react';
import { Plus, Trash2, BookOpen, Upload } from 'lucide-react';
import { Card, Button, Input, Select, Modal, ConfirmDialog, BookCover, DataState, useToast } from '@/components/ui';
import { useBooks, useBookContent } from '@/hooks/queries';
import { useAddBook, useRemoveBook } from '@/hooks/mutations';
import { extractMeta } from '@/lib/ingest';
import type { ReadingLevel } from '@/types/db';

const ALLOWED = ['pdf', 'docx', 'epub', 'txt', 'md', 'markdown', 'html', 'htm'];
const MAX_MB = 25;
const LEVELS = [
  { value: 'Beginner', label: 'Beginner' },
  { value: 'Intermediate', label: 'Intermediate' },
  { value: 'Advanced', label: 'Advanced' },
];

export function LibraryPage() {
  const toast = useToast();
  const { data: books = [], isLoading, isError, error } = useBooks();
  const addBook = useAddBook();
  const removeBook = useRemoveBook();

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [level, setLevel] = useState<ReadingLevel>('Beginner');
  const [file, setFile] = useState<File | null>(null);
  const [metaNote, setMetaNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [formError, setFormError] = useState('');
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);

  const { data: content, isLoading: contentLoading } = useBookContent(viewId ?? undefined);
  const viewBook = books.find((b) => b.id === viewId);

  const reset = (): void => {
    setTitle(''); setAuthor(''); setLevel('Beginner'); setFile(null); setConsent(false); setFormError(''); setMetaNote('');
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    setFormError('');
    if (!title.trim() || !author.trim()) { setFormError('Enter a title and author.'); return; }
    if (!file) { setFormError('Choose a file to upload.'); return; }
    const ext = (file.name.split('.').pop() ?? '').toLowerCase();
    if (!ALLOWED.includes(ext)) { setFormError(`Unsupported type. Use: ${ALLOWED.join(', ')}.`); return; }
    if (file.size > MAX_MB * 1024 * 1024) { setFormError(`File is too large (max ${MAX_MB} MB).`); return; }
    if (!consent) { setFormError('Please confirm you have the right to upload this file.'); return; }

    addBook.mutate(
      { input: { title: title.trim(), author: author.trim(), level }, file },
      {
        onSuccess: () => { toast.success('Book added to your library.'); setOpen(false); reset(); },
        onError: (err) => setFormError(err.message),
      },
    );
  };

  const confirmRemove = (): void => {
    if (!removeId) return;
    removeBook.mutate(removeId, {
      onSuccess: () => { toast.success('Book removed.'); setRemoveId(null); },
      onError: (err) => { toast.error(err.message); setRemoveId(null); },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-card bg-white p-6 shadow-window sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Library</h1>
          <p className="text-sm text-navy-soft">Upload books (PDF, Word, EPUB, TXT, Markdown) for your children to read.</p>
        </div>
        <Button variant="primary" className="h-10 text-xs" onClick={() => { reset(); setOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> Add a Book
        </Button>
      </div>

      <DataState
        isLoading={isLoading}
        error={isError ? error : undefined}
        isEmpty={books.length === 0}
        emptyMessage="No books yet. Add your first book to build your library."
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {books.map((b) => (
            <Card key={b.id} className="flex flex-col items-center gap-3 bg-white p-4 shadow-window">
              <BookCover book={b} size="md" />
              <div className="text-center">
                <p className="line-clamp-2 text-sm font-semibold text-navy">{b.title}</p>
                <p className="text-xs text-navy-soft">{b.author}</p>
                <p className="mt-1 text-[11px] uppercase text-navy-soft">
                  {(b.source_format ?? '').toUpperCase()} · {b.total_pages} pages
                </p>
              </div>
              <div className="mt-auto flex w-full gap-2">
                <Button variant="solid" className="h-8 flex-1 text-xs" onClick={() => setViewId(b.id)}>
                  <BookOpen className="mr-1 h-3.5 w-3.5" /> Preview
                </Button>
                <Button
                  variant="ghost" className="h-8 text-xs text-danger"
                  onClick={() => setRemoveId(b.id)} aria-label={`Remove ${b.title}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </DataState>

      {/* Upload */}
      <Modal open={open} onClose={() => setOpen(false)} title="Add a Book" size="md">
        <form onSubmit={submit} className="space-y-4">
          <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Charlotte's Web" />
          <Input label="Author" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="e.g. E. B. White" />
          <Select
            label="Reading level" options={LEVELS} value={level}
            onChange={(e) => setLevel(e.target.value as ReadingLevel)}
          />
          <div className="flex flex-col gap-1.5">
            <span className="font-serif text-sm font-semibold">File</span>
            <label className="flex h-12 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-navy/40 bg-cream px-4 text-sm text-navy-soft hover:border-accent">
              <Upload className="h-4 w-4" />
              <span className="truncate">{file ? file.name : `Choose a file (max ${MAX_MB} MB)`}</span>
              <input
                type="file" className="hidden"
                accept=".pdf,.docx,.epub,.txt,.md,.markdown,.html,.htm"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setMetaNote('');
                  if (!f) return;
                  void extractMeta(f).then((meta) => {
                    const notes: string[] = [];
                    if (meta.title && !title.trim()) { setTitle(meta.title); notes.push('title'); }
                    if (meta.author && !author.trim()) { setAuthor(meta.author); notes.push('author'); }
                    if (notes.length) setMetaNote(`Filled ${notes.join(' and ')} from the file — edit if needed.`);
                  });
                }}
              />
            </label>
            {metaNote && <p className="text-xs text-ok">{metaNote}</p>}
          </div>
          <label className="flex items-start gap-2 text-sm text-navy">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I have the right to upload this file and share it with my children.</span>
          </label>
          {formError && <p className="text-sm font-medium text-danger" role="alert">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit" loading={addBook.isPending}>
              {addBook.isPending ? 'Processing…' : 'Add Book'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Remove */}
      <ConfirmDialog
        open={!!removeId} title="Remove book?"
        message="This deletes the book and its uploaded file. Assignments using it may be affected."
        confirmLabel="Remove" danger loading={removeBook.isPending}
        onConfirm={confirmRemove} onCancel={() => setRemoveId(null)}
      />

      {/* Viewer */}
      <Modal open={!!viewId} onClose={() => setViewId(null)} title={viewBook?.title ?? 'Book'} size="lg">
        {contentLoading ? (
          <DataState isLoading><div /></DataState>
        ) : (
          <div className="max-h-[70vh] space-y-3 overflow-y-auto font-serif text-base leading-relaxed text-navy">
            {(content ?? '').split(/\n\s*\n/).filter(Boolean).map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
