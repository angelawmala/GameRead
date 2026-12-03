import { useNavigate } from 'react-router-dom';
import { Plus, Clock, BookOpen, AlertTriangle } from 'lucide-react';
import { Card, Button, StatusChip, Duration, Avatar } from '@/components/ui';
import { useActiveChild } from '@/hooks/useActiveChild';
import { useCurrentUser, useStats, useLiveState, useAlerts, useAssignments, useBooks } from '@/hooks/queries';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';

const fmtDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function DashboardPage() {
  const navigate = useNavigate();
  const { data: user } = useCurrentUser();
  const { childId, child, children, setChildId } = useActiveChild();
  const { data: stats } = useStats(childId);
  const { data: live } = useLiveState(childId);
  const { data: alerts = [] } = useAlerts(childId);
  const { data: assignments = [] } = useAssignments(childId);
  const { data: books = [] } = useBooks();

  const bookById = new Map(books.map((b) => [b.id, b]));
  const unread = alerts.filter((a) => !a.acknowledged).length;
  const chartData = stats?.monthly_pages ?? [];

  return (
    <div className="space-y-6">
      {/* Top bar / child switcher */}
      <div className="flex flex-col gap-4 rounded-card bg-white p-6 shadow-window sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {child
            ? <Avatar name={child.name} avatarKey={child.avatar_key} size={48} className="border-2 border-pink" />
            : <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue/20 text-lg font-bold text-navy">CH</div>}
          <div>
            <h1 className="text-2xl font-semibold text-navy">Welcome back, {user?.username ?? 'Parent'}</h1>
            <p className="text-sm text-navy-soft">
              {child ? (
                <>Monitoring {child.name}{child.nickname ? <span className="text-navy"> · “{child.nickname}”</span> : null} • Level: {child.reading_level}</>
              ) : 'Add a child in My Family to get started.'}
            </p>
          </div>
        </div>
        {children.length > 0 && (
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-navy">Active child:</span>
            <select
              value={childId ?? ''} onChange={(e) => setChildId(e.target.value)}
              className="rounded-pill border border-navy/20 bg-cream px-4 py-2 text-sm font-semibold text-navy focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <Card className="flex items-center justify-between bg-white p-6 shadow-window">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-navy-soft">Weekly Reading Time</p>
            <div className="mt-1 text-3xl font-bold text-navy"><Duration minutes={stats?.weekly_minutes ?? 0} /></div>
            <p className="mt-1 text-xs text-navy-soft">Last 7 days</p>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue/20 text-accent"><Clock className="h-6 w-6" /></div>
        </Card>

        <Card className="flex items-center justify-between bg-white p-6 shadow-window">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-navy-soft">Device Status</p>
            <div className="mt-2"><StatusChip status={live?.status} /></div>
            <p className="mt-1 text-xs text-navy-soft">{live ? 'Live from the device' : 'No device paired yet'}</p>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cream text-navy"><BookOpen className="h-6 w-6" /></div>
        </Card>

        <Card
          className="flex cursor-pointer items-center justify-between bg-white p-6 shadow-window transition-colors hover:border-accent"
          onClick={() => navigate('/parent/playtime?tab=alerts')}
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-navy-soft">Security Alerts</p>
            <div className="mt-1 text-3xl font-bold text-danger">{unread}</div>
            <p className="mt-1 text-xs text-navy-soft">Tap to review tamper logs</p>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger"><AlertTriangle className="h-6 w-6" /></div>
        </Card>
      </div>

      {/* Chart */}
      <Card className="bg-white p-6 shadow-window">
        <h2 className="mb-4 text-lg font-semibold text-navy">Monthly Pages Read</h2>
        <div className="h-64 w-full">
          {chartData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-navy-soft">No reading recorded yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="month" stroke="#1E293B" fontSize={12} />
                <YAxis stroke="#1E293B" fontSize={12} />
                <Tooltip />
                <Bar dataKey="pages" fill="#4F46E5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      {/* Assigned readings shelf */}
      <Card className="bg-white p-6 shadow-window">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-navy">Assigned Readings</h2>
          <Button variant="primary" className="h-9 text-xs" onClick={() => navigate('/parent/tasks')}>
            <Plus className="mr-1 h-4 w-4" /> Assign
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {assignments.length === 0 ? (
            <p className="col-span-full py-8 text-center text-sm text-navy-soft">No books assigned yet.</p>
          ) : (
            assignments.map((a) => (
              <div key={a.id} className="space-y-2 rounded-card border border-navy/10 bg-cream/30 p-4">
                <h3 className="font-semibold text-navy">{bookById.get(a.book_id)?.title ?? 'Unknown book'}</h3>
                <p className="text-xs text-navy-soft">Due: {fmtDate(a.due_date)}</p>
                <div className="h-2 w-full overflow-hidden rounded-full bg-navy/10">
                  <div className="h-full rounded-full bg-navy" style={{ width: `${a.progress_pct}%` }} />
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
