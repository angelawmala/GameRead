import { useSearchParams } from 'react-router-dom';
import { Clock, ShieldAlert, History, Wallet as WalletIcon, CheckCircle } from 'lucide-react';
import { Card, Button, DataState, useToast } from '@/components/ui';
import { useActiveChild } from '@/hooks/useActiveChild';
import { useWallet, useRewardSettings, useLedger, useAlerts } from '@/hooks/queries';
import { useAcknowledgeAlert } from '@/hooks/mutations';

const fmtWhen = (iso: string): string => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function PlaytimePage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? 'playtime';
  const setTab = (t: string): void => setSearchParams({ tab: t });

  const { childId, children, setChildId } = useActiveChild();
  const { data: wallet } = useWallet(childId);
  const { data: settings } = useRewardSettings(childId);
  const { data: ledger = [], isLoading: ledgerLoading, isError: ledgerError, error: ledgerErr } = useLedger(childId);
  const { data: alerts = [], isLoading: alertsLoading, isError: alertsError, error: alertsErr } = useAlerts(childId);
  const ack = useAcknowledgeAlert();

  const tabBtn = (t: string, label: string): JSX.Element => (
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
          <h1 className="text-2xl font-semibold text-navy">Playtime &amp; History</h1>
          <p className="text-sm text-navy-soft">Wallet balance, activity ledger, and security alerts.</p>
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

      <div className="flex w-fit rounded-pill bg-blue/20 p-1">
        {tabBtn('playtime', 'Playtime Wallet')}
        {tabBtn('history', 'History Ledger')}
        {tabBtn('alerts', 'Security Alerts')}
      </div>

      {tab === 'playtime' && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <Card className="space-y-2 bg-white p-6 shadow-window">
            <p className="text-xs font-semibold uppercase tracking-wider text-navy-soft">Available Balance</p>
            <div className="flex items-center gap-2 text-3xl font-bold text-navy"><WalletIcon className="h-6 w-6 text-accent" /> {wallet?.balance_minutes ?? 0} mins</div>
            <p className="text-xs text-navy-soft">Earned reading minutes available to spend.</p>
          </Card>
          <Card className="space-y-2 bg-white p-6 shadow-window">
            <p className="text-xs font-semibold uppercase tracking-wider text-navy-soft">Daily Cap</p>
            <div className="flex items-center gap-2 text-3xl font-bold text-navy"><Clock className="h-6 w-6 text-success" /> {wallet?.daily_cap_minutes ?? settings?.daily_cap_minutes ?? 0} mins</div>
            <p className="text-xs text-navy-soft">{wallet?.cap_remaining_minutes ?? 0} mins remaining today.</p>
          </Card>
          <Card className="space-y-2 bg-white p-6 shadow-window">
            <p className="text-xs font-semibold uppercase tracking-wider text-navy-soft">Ratio Multiplier</p>
            <div className="text-3xl font-bold text-navy">{settings?.ratio ?? 0}x</div>
            <p className="text-xs text-navy-soft">Play minutes earned per reading minute.</p>
          </Card>
        </div>
      )}

      {tab === 'history' && (
        <Card className="space-y-4 bg-white p-6 shadow-window">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><History className="h-5 w-5 text-accent" /> Activity Ledger</h2>
          <DataState isLoading={ledgerLoading} error={ledgerError ? ledgerErr : undefined} isEmpty={ledger.length === 0}
            emptyMessage="No activity yet.">
            <div className="divide-y divide-navy/10 text-sm">
              {ledger.map((l) => (
                <div key={l.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-medium text-navy">{l.note || (l.kind === 'earned' ? 'Reading reward' : 'Play time')}</p>
                    <p className="text-xs text-navy-soft">{fmtWhen(l.created_at)}</p>
                  </div>
                  <span className={`rounded-pill px-2.5 py-1 text-xs font-semibold ${
                    l.kind === 'earned' ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
                  }`}>
                    {l.kind === 'earned' ? '+' : '−'}{l.minutes} min
                  </span>
                </div>
              ))}
            </div>
          </DataState>
        </Card>
      )}

      {tab === 'alerts' && (
        <Card className="space-y-4 bg-white p-6 shadow-window">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><ShieldAlert className="h-5 w-5 text-danger" /> Tamper &amp; Security Feed</h2>
          <DataState isLoading={alertsLoading} error={alertsError ? alertsErr : undefined} isEmpty={alerts.length === 0}
            emptyMessage="No alerts yet. These appear if the child's device is tampered with.">
            <div className="space-y-3">
              {alerts.map((al) => (
                <div key={al.id} className="flex items-center justify-between gap-4 rounded-card border border-navy/10 bg-cream/30 p-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded-pill bg-danger/10 px-2 py-0.5 text-xs font-medium text-danger">{al.type}</span>
                      <span className="text-xs text-navy-soft">• {fmtWhen(al.created_at)}</span>
                    </div>
                    <p className="text-sm text-navy-soft">{al.message}</p>
                  </div>
                  {al.acknowledged ? (
                    <span className="flex items-center gap-1 text-xs font-medium text-success"><CheckCircle className="h-4 w-4" /> Acknowledged</span>
                  ) : (
                    <Button
                      variant="primary" className="h-8 text-xs"
                      onClick={() => ack.mutate(al.id, { onSuccess: () => toast.success('Alert acknowledged') })}
                    >
                      Acknowledge
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </DataState>
        </Card>
      )}
    </div>
  );
}
