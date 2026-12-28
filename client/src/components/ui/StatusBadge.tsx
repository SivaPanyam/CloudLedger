import { Badge, type BadgeTone } from './Badge';

const statusMap: Record<string, { label: string; tone: BadgeTone }> = {
  // Resource statuses
  running: { label: 'Running', tone: 'emerald' },
  idle: { label: 'Idle', tone: 'amber' },
  stopped: { label: 'Stopped', tone: 'orange' },
  terminated: { label: 'Terminated', tone: 'neutral' },
  // Project statuses
  active: { label: 'Active', tone: 'emerald' },
  archived: { label: 'Archived', tone: 'neutral' },
  // Alert statuses & severities
  open: { label: 'Open', tone: 'rose' },
  acknowledged: { label: 'Acknowledged', tone: 'amber' },
  resolved: { label: 'Resolved', tone: 'emerald' },
  warning: { label: 'Warning', tone: 'amber' },
  high: { label: 'High', tone: 'orange' },
  critical: { label: 'Critical', tone: 'rose' },
  // Expense sources
  manual: { label: 'Manual', tone: 'neutral' },
  csv: { label: 'CSV', tone: 'indigo' },
  demo: { label: 'Demo', tone: 'sky' },
  // Severity none
  none: { label: 'Healthy', tone: 'emerald' },
  low: { label: 'Low', tone: 'sky' },
  medium: { label: 'Medium', tone: 'amber' },
};

export function StatusBadge({
  status,
  className = '',
}: {
  status: string;
  className?: string;
}) {
  const meta = statusMap[status] ?? {
    label: status.charAt(0).toUpperCase() + status.slice(1),
    tone: 'neutral' as BadgeTone,
  };
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.label}
    </Badge>
  );
}
