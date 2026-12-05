import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { Sliders, Clock, Shield, Check, Plus, Trash2, Timer, KeyRound, Monitor } from 'lucide-react';
import { Card, Button, Input, Select, useToast } from '@/components/ui';
import { useActiveChild } from '@/hooks/useActiveChild';
import { useRules, useDeviceApps, useSchedule, useRewardSettings, useExitPinSet } from '@/hooks/queries';
import { useAddRule, useRemoveRule, useSaveSchedule, useSaveRewards, useSetExitPin } from '@/hooks/mutations';
import { friendlyAppName } from '@/lib/appNames';
import type { RuleKind, ScheduleKind } from '@/types/db';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 16 }, (_, i) => i + 6); // 06:00–21:00

function AppsTab({ childId }: { childId: string | undefined }) {
  const toast = useToast();
  const { data: rules = [] } = useRules(childId);
  const { data: detected = [] } = useDeviceApps(childId);
  const addRule = useAddRule();
  const removeRule = useRemoveRule();
  const [exe, setExe] = useState('');
  const [kind, setKind] = useState<RuleKind>('block');

  const add = (e: FormEvent): void => {
    e.preventDefault();
    if (!childId || !exe.trim()) return;
    addRule.mutate({ child_id: childId, kind, exe_name: exe.trim() }, {
      onSuccess: () => { toast.success('Rule added.'); setExe(''); },
      onError: (err) => toast.error(err.message),
    });
  };

  const quickAdd = (k: RuleKind, exeName: string): void => {
    if (!childId) return;
    addRule.mutate({ child_id: childId, kind: k, exe_name: exeName }, {
      onSuccess: () => toast.success(`${exeName} ${k === 'allow' ? 'allowed' : 'blocked'}.`),
      onError: (err) => toast.error(err.message),
    });
  };

  const cols = [
    { title: 'Allowed', tone: 'text-success', list: rules.filter((r) => r.kind === 'allow') },
    { title: 'Blocked', tone: 'text-danger', list: rules.filter((r) => r.kind === 'block') },
  ];

  return (
    <div className="space-y-6">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2 rounded-card bg-white p-4 shadow-window">
        <div className="min-w-[180px] flex-1"><Input label="Application (.exe)" value={exe} onChange={(e) => setExe(e.target.value)} placeholder="e.g. Code.exe" hint="Exact process name (Task Manager → Details), or pick one below." /></div>
        <div className="w-40"><Select label="Type" value={kind} onChange={(e) => setKind(e.target.value as RuleKind)} options={[{ value: 'block', label: 'Block' }, { value: 'allow', label: 'Allow' }]} /></div>
        <Button variant="primary" type="submit" className="h-12" loading={addRule.isPending} disabled={!childId}><Plus className="mr-1 h-4 w-4" /> Add</Button>
      </form>

      <Card className="space-y-3 bg-white p-6 shadow-window">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><Monitor className="h-5 w-5 text-accent" /> Detected on this device</h2>
        <p className="text-sm text-navy-soft">Apps the child's device is running right now. Allow or Block uses the exact process name — no typing.</p>
        {detected.length === 0 ? (
          <p className="text-sm text-navy-soft">Nothing reported yet. Open the child app (and a few apps) and check back in a minute.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {detected.map((d) => {
              const existing = rules.find((r) => r.exe_name.toLowerCase() === d.exe_name.toLowerCase());
              return (
                <li key={d.exe_name} className="flex items-center justify-between gap-2 rounded-card border border-navy/10 bg-cream/30 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-navy">{friendlyAppName(d.exe_name)}</p>
                    <p className="truncate font-mono text-xs text-navy-soft">{d.exe_name}</p>
                  </div>
                  {existing ? (
                    <span className={`shrink-0 rounded-pill px-2.5 py-0.5 text-xs font-semibold ${existing.kind === 'allow' ? 'bg-ok/10 text-ok' : 'bg-danger/10 text-danger'}`}>
                      {existing.kind === 'allow' ? 'Allowed' : 'Blocked'}
                    </span>
                  ) : (
                    <div className="flex shrink-0 gap-1">
                      <Button variant="ghost" className="h-8 text-xs text-ok" onClick={() => quickAdd('allow', d.exe_name)}>Allow</Button>
                      <Button variant="ghost" className="h-8 text-xs text-danger" onClick={() => quickAdd('block', d.exe_name)}>Block</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {cols.map((col) => (
          <Card key={col.title} className="space-y-3 bg-white p-6 shadow-window">
            <h2 className={`flex items-center gap-2 text-lg font-semibold ${col.tone}`}><Shield className="h-5 w-5" /> {col.title}</h2>
            {col.list.length === 0 ? <p className="text-sm text-navy-soft">Nothing here yet.</p> : (
              <ul className="space-y-2">
                {col.list.map((r) => (
                  <li key={r.id} className="flex items-center justify-between rounded-pill bg-cream/60 px-3 py-1.5 text-sm">
                    <span className="font-mono text-navy">{r.exe_name}</span>
                    <button type="button" onClick={() => removeRule.mutate(r.id)} aria-label={`Remove ${r.exe_name}`} className="text-danger"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

// Minimum daily reading the child must complete before the client stops its
// countdown. Stored in reward_settings.required_minutes (also the reward
// threshold R), so we preserve the other reward fields when saving.
function MinReadingCard({ childId }: { childId: string | undefined }) {
  const toast = useToast();
  const { data: settings } = useRewardSettings(childId);
  const save = useSaveRewards();
  const [hours, setHours] = useState(0);
  const [mins, setMins] = useState(20);

  useEffect(() => {
    if (settings) { setHours(Math.floor(settings.required_minutes / 60)); setMins(settings.required_minutes % 60); }
  }, [settings]);

  const onSave = (): void => {
    if (!childId || !settings) return;
    const required_minutes = Math.max(0, hours * 60 + mins);
    save.mutate({ ...settings, child_id: childId, required_minutes }, {
      onSuccess: () => toast.success('Minimum reading time saved.'),
      onError: (e) => toast.error(e.message),
    });
  };

  const clamp = (raw: string, max: number): number => Math.min(max, Math.max(0, parseInt(raw) || 0));

  return (
    <Card className="space-y-4 bg-white p-6 shadow-window">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><Timer className="h-5 w-5 text-accent" /> Minimum Daily Reading</h2>
      <p className="text-sm text-navy-soft">Set how long this child must read each day. Their app counts down against this and only closes — or offers bonus time — once they meet it.</p>
      <div className="flex items-end gap-3">
        <div className="w-28">
          <label className="block text-sm font-semibold text-navy">Hours</label>
          <input type="number" min={0} max={12} value={hours} onChange={(e) => setHours(clamp(e.target.value, 12))}
            className="w-full rounded-pill border border-navy/20 bg-cream px-4 py-2.5 text-sm text-navy focus:outline-none focus:ring-2 focus:ring-accent" />
        </div>
        <div className="w-28">
          <label className="block text-sm font-semibold text-navy">Minutes</label>
          <input type="number" min={0} max={59} value={mins} onChange={(e) => setMins(clamp(e.target.value, 59))}
            className="w-full rounded-pill border border-navy/20 bg-cream px-4 py-2.5 text-sm text-navy focus:outline-none focus:ring-2 focus:ring-accent" />
        </div>
        <Button variant="primary" className="h-11" onClick={onSave} loading={save.isPending} disabled={!childId || !settings}><Check className="mr-1 h-4 w-4" /> Save</Button>
      </div>
    </Card>
  );
}

// Emergency-exit PIN for the child client. Write-only: we can set it and see
// whether one exists, but the hash never comes back to the browser.
function ExitPinCard({ childId }: { childId: string | undefined }) {
  const toast = useToast();
  const { data: isSet } = useExitPinSet(childId);
  const setExitPin = useSetExitPin();
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');

  const onSave = (): void => {
    if (!childId) return;
    if (!/^\d{4,8}$/.test(pin)) { toast.error('PIN must be 4–8 digits.'); return; }
    if (pin !== confirm) { toast.error('PINs do not match.'); return; }
    setExitPin.mutate({ childId, pin }, {
      onSuccess: () => { toast.success('Emergency PIN saved.'); setPin(''); setConfirm(''); },
      onError: (e) => toast.error(e.message),
    });
  };

  return (
    <Card className="space-y-4 bg-white p-6 shadow-window">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><KeyRound className="h-5 w-5 text-accent" /> Emergency Exit PIN</h2>
      <p className="text-sm text-navy-soft">
        {isSet ? 'A PIN is set. Enter a new one below to replace it.' : 'No PIN yet — set one so you can close the child app early.'} Type this PIN into the child app to exit before reading time is up. You won’t see it again after you save.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40"><Input label="New PIN" type="password" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value)} placeholder="4–8 digits" /></div>
        <div className="w-40"><Input label="Confirm PIN" type="password" inputMode="numeric" maxLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat" /></div>
        <Button variant="primary" className="h-11" onClick={onSave} loading={setExitPin.isPending} disabled={!childId}><Check className="mr-1 h-4 w-4" /> {isSet ? 'Replace PIN' : 'Set PIN'}</Button>
      </div>
    </Card>
  );
}

function SchedulesTab({ childId }: { childId: string | undefined }) {
  const toast = useToast();
  const { data: blocks = [] } = useSchedule(childId);
  const save = useSaveSchedule();
  const [grid, setGrid] = useState<Record<string, ScheduleKind>>({});

  useEffect(() => {
    const g: Record<string, ScheduleKind> = {};
    for (const b of blocks) g[`${b.day}-${b.hour}`] = b.kind;
    setGrid(g);
  }, [blocks]);

  const cycle = (day: number, hour: number): void => {
    const key = `${day}-${hour}`;
    setGrid((prev) => {
      const next = { ...prev };
      const cur = prev[key];
      if (!cur) next[key] = 'reading';
      else if (cur === 'reading') next[key] = 'lockdown';
      else delete next[key];
      return next;
    });
  };

  const onSave = (): void => {
    if (!childId) return;
    const out = Object.entries(grid).map(([k, kind]) => {
      const [day, hour] = k.split('-').map(Number);
      return { day, hour, kind };
    });
    save.mutate({ childId, blocks: out }, { onSuccess: () => toast.success('Schedule saved.'), onError: (e) => toast.error(e.message) });
  };

  const cellClass = (kind?: ScheduleKind): string =>
    kind === 'reading' ? 'bg-success/70' : kind === 'lockdown' ? 'bg-danger/70' : 'bg-cream hover:bg-blue/20';

  return (
    <div className="space-y-6">
      <MinReadingCard childId={childId} />
      <Card className="space-y-4 bg-white p-6 shadow-window">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><Clock className="h-5 w-5 text-accent" /> Weekly Schedule</h2>
        <Button variant="primary" className="h-9 text-xs" onClick={onSave} loading={save.isPending} disabled={!childId}><Check className="mr-1 h-4 w-4" /> Save</Button>
      </div>
      <p className="text-sm text-navy-soft">Click a cell to cycle it: reading-allowed → lockdown → off.</p>
      <div className="flex gap-4 text-xs text-navy-soft">
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-success/70" /> Reading</span>
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-danger/70" /> Lockdown</span>
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[520px]" style={{ gridTemplateColumns: '52px repeat(7, 1fr)' }}>
          <div />
          {DAYS.map((d) => <div key={d} className="pb-1 text-center text-xs font-semibold text-navy">{d}</div>)}
          {HOURS.map((h) => (
            <Fragment key={h}>
              <div className="pr-2 text-right text-[11px] leading-7 text-navy-soft">{String(h).padStart(2, '0')}:00</div>
              {DAYS.map((_, day) => (
                <button
                  key={day} type="button" onClick={() => cycle(day, h)}
                  className={`m-0.5 h-6 rounded transition-colors ${cellClass(grid[`${day}-${h}`])}`}
                  aria-label={`${DAYS[day]} ${h}:00 ${grid[`${day}-${h}`] ?? 'off'}`}
                />
              ))}
            </Fragment>
          ))}
        </div>
      </div>
      </Card>
      <ExitPinCard childId={childId} />
    </div>
  );
}

function RewardsTab({ childId }: { childId: string | undefined }) {
  const toast = useToast();
  const { data: settings } = useRewardSettings(childId);
  const save = useSaveRewards();
  const [ratio, setRatio] = useState(0.3);
  const [cap, setCap] = useState(120);
  const [base, setBase] = useState(0);
  const [bonusCap, setBonusCap] = useState(30);

  useEffect(() => {
    if (settings) {
      setRatio(settings.ratio);
      setCap(settings.daily_cap_minutes);
      setBase(settings.base_minutes);
      setBonusCap(settings.bonus_cap_minutes);
    }
  }, [settings]);

  const onSave = (): void => {
    if (!childId) return;
    save.mutate({
      child_id: childId, ratio, daily_cap_minutes: cap,
      required_minutes: settings?.required_minutes ?? 20,
      base_minutes: base, bonus_cap_minutes: bonusCap,
    }, {
      onSuccess: () => toast.success('Rewards saved.'),
      onError: (e) => toast.error(e.message),
    });
  };

  const numField = 'w-full rounded-pill border border-navy/20 bg-cream px-4 py-2.5 text-sm text-navy focus:outline-none focus:ring-2 focus:ring-accent';
  const clampInt = (raw: string): number => Math.max(0, parseInt(raw) || 0);

  return (
    <Card className="max-w-xl space-y-6 bg-white p-6 shadow-window">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><Sliders className="h-5 w-5 text-accent" /> Reading-to-Play Reward</h2>
      <p className="text-sm text-navy-soft">Reward once the minimum reading is met: a flat base, plus the ratio applied to every extra minute read, up to a bonus cap. Nothing is earned below the minimum.</p>
      <div className="space-y-2">
        <div className="flex justify-between text-sm font-semibold text-navy"><span>Play minutes per extra reading minute</span><span className="text-accent">{ratio}x</span></div>
        <input type="range" min="0.1" max="2" step="0.1" value={ratio} onChange={(e) => setRatio(parseFloat(e.target.value))} className="w-full cursor-pointer accent-accent" />
      </div>
      <div className="grid grid-cols-1 gap-4 border-t border-navy/10 pt-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-navy">Base reward (minutes)</label>
          <input type="number" min={0} value={base} onChange={(e) => setBase(clampInt(e.target.value))} className={numField} />
        </div>
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-navy">Bonus cap (minutes)</label>
          <input type="number" min={0} value={bonusCap} onChange={(e) => setBonusCap(clampInt(e.target.value))} className={numField} />
        </div>
      </div>
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-navy">Daily play cap (minutes)</label>
        <input type="number" min={0} value={cap} onChange={(e) => setCap(clampInt(e.target.value))} className={numField} />
      </div>
      <div className="flex justify-end"><Button variant="primary" onClick={onSave} loading={save.isPending} disabled={!childId}><Check className="mr-1 h-4 w-4" /> Save</Button></div>
    </Card>
  );
}

export function RulesPage() {
  const { childId, children, setChildId } = useActiveChild();
  const [tab, setTab] = useState<'apps' | 'schedules' | 'rewards'>('apps');

  const tabBtn = (t: 'apps' | 'schedules' | 'rewards', label: string) => (
    <button
      type="button" onClick={() => setTab(t)}
      className={`rounded-pill px-6 py-2 text-sm font-semibold transition-colors ${
        tab === t ? 'bg-navy text-cream shadow' : 'text-navy hover:text-accent'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-card bg-white p-6 shadow-window sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Rules &amp; Controls</h1>
          <p className="text-sm text-navy-soft">Allowed apps, screen schedules, and reward ratios — per child.</p>
        </div>
        {children.length > 0 && (
          <select
            value={childId ?? ''} onChange={(e) => setChildId(e.target.value)}
            className="rounded-pill border border-navy/20 bg-cream px-4 py-2 text-sm font-semibold text-navy focus:outline-none focus:ring-2 focus:ring-accent"
          >
            {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>

      {children.length === 0 ? (
        <Card className="bg-white p-8 text-center text-sm text-navy-soft shadow-window">Add a child in My Family to configure rules.</Card>
      ) : (
        <>
          <div className="flex w-fit rounded-pill bg-blue/20 p-1">
            {tabBtn('apps', 'Apps & Whitelist')}
            {tabBtn('schedules', 'Schedules')}
            {tabBtn('rewards', 'Rewards Ratio')}
          </div>
          {tab === 'apps' && <AppsTab childId={childId} />}
          {tab === 'schedules' && <SchedulesTab childId={childId} />}
          {tab === 'rewards' && <RewardsTab childId={childId} />}
        </>
      )}
    </div>
  );
}
