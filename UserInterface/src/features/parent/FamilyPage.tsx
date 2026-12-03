import { useState, type FormEvent } from 'react';
import { UserPlus, Trash2 } from 'lucide-react';
import { Card, Button, Input, Select, Modal, ConfirmDialog, StatusChip, DataState, Avatar, useToast } from '@/components/ui';
import { useChildren, useLiveState, useWallet } from '@/hooks/queries';
import { useAddChild, useRemoveChild, useResetChildProfile } from '@/hooks/mutations';
import type { AgeBand, Child, ReadingLevel } from '@/types/db';

const AGE_BANDS = [
  { value: '4-6', label: '4–6' }, { value: '7-9', label: '7–9' },
  { value: '10-12', label: '10–12' }, { value: '13-17', label: '13–17' },
];
const LEVELS = [
  { value: 'Beginner', label: 'Beginner' },
  { value: 'Intermediate', label: 'Intermediate' },
  { value: 'Advanced', label: 'Advanced' },
];

function ChildCard({ child, onRemove }: { child: Child; onRemove: () => void }) {
  const toast = useToast();
  const { data: live } = useLiveState(child.id);
  const { data: wallet } = useWallet(child.id);
  const resetProfile = useResetChildProfile();
  const hasCustomProfile = Boolean(child.avatar_key || child.nickname);
  return (
    <Card className="space-y-4 bg-white p-6 shadow-window">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Avatar name={child.name} avatarKey={child.avatar_key} size={48} className="border-2 border-pink" />
          <div>
            <h2 className="text-lg font-semibold text-navy">
              {child.name}
              {child.nickname ? <span className="ml-1 text-sm font-normal text-navy-soft">· “{child.nickname}”</span> : null}
            </h2>
            <p className="text-xs text-navy-soft">Reading level: {child.reading_level}</p>
          </div>
        </div>
        <StatusChip status={live?.status} />
      </div>

      <div className="space-y-2 rounded-card border border-navy/10 bg-cream/50 p-4 text-sm">
        <div className="flex justify-between">
          <span className="text-navy-soft">Pairing code</span>
          <span className="font-mono text-base font-bold tracking-widest text-navy">{child.family_code}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-navy-soft">Play balance</span>
          <span className="font-semibold text-navy">{wallet?.balance_minutes ?? 0} mins</span>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-navy/10 pt-2">
        {hasCustomProfile ? (
          <Button variant="ghost" className="h-9 text-xs" loading={resetProfile.isPending}
            onClick={() => resetProfile.mutate(child.id, {
              onSuccess: () => toast.success('Avatar & nickname reset.'),
              onError: (e) => toast.error(e.message),
            })}>
            Reset avatar &amp; nickname
          </Button>
        ) : <span />}
        <Button variant="ghost" className="h-9 text-xs text-danger" onClick={onRemove} aria-label={`Remove ${child.name}`}>
          <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remove
        </Button>
      </div>
    </Card>
  );
}

export function FamilyPage() {
  const toast = useToast();
  const { data: children = [], isLoading, isError, error } = useChildren();
  const addChild = useAddChild();
  const removeChild = useRemoveChild();

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [ageBand, setAgeBand] = useState<AgeBand>('7-9');
  const [level, setLevel] = useState<ReadingLevel>('Beginner');
  const [formError, setFormError] = useState('');
  const [removeId, setRemoveId] = useState<string | null>(null);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) { setFormError("Enter the child's name."); return; }
    addChild.mutate(
      { name: name.trim(), age_band: ageBand, reading_level: level },
      {
        onSuccess: () => { toast.success('Child added — a pairing code was generated.'); setName(''); setOpen(false); },
        onError: (err) => setFormError(err.message),
      },
    );
  };

  const confirmRemove = (): void => {
    if (!removeId) return;
    removeChild.mutate(removeId, {
      onSuccess: () => { toast.success('Child removed.'); setRemoveId(null); },
      onError: (err) => { toast.error(err.message); setRemoveId(null); },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-card bg-white p-6 shadow-window sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-navy">My Family</h1>
          <p className="text-sm text-navy-soft">Add child profiles and share their 6-digit pairing code with their device.</p>
        </div>
        <Button variant="primary" className="h-10 text-xs" onClick={() => { setName(''); setFormError(''); setOpen(true); }}>
          <UserPlus className="mr-2 h-4 w-4" /> Add Child
        </Button>
      </div>

      <DataState
        isLoading={isLoading} error={isError ? error : undefined} isEmpty={children.length === 0}
        emptyMessage="No children yet. Add your first child to get a pairing code."
      >
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {children.map((c) => <ChildCard key={c.id} child={c} onRemove={() => setRemoveId(c.id)} />)}
        </div>
      </DataState>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Child Profile" size="md">
        <form onSubmit={submit} className="space-y-4">
          <Input label="Child name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Leo" />
          <Select label="Age band" options={AGE_BANDS} value={ageBand} onChange={(e) => setAgeBand(e.target.value as AgeBand)} />
          <Select label="Reading level" options={LEVELS} value={level} onChange={(e) => setLevel(e.target.value as ReadingLevel)} />
          {formError && <p className="text-sm font-medium text-danger" role="alert">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit" loading={addChild.isPending}>Generate Code</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!removeId} title="Remove child?" message="This deletes the child profile and all of their data."
        confirmLabel="Remove" danger loading={removeChild.isPending}
        onConfirm={confirmRemove} onCancel={() => setRemoveId(null)}
      />
    </div>
  );
}
