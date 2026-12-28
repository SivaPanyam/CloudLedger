interface BudgetProgressProps {
  utilizationPct: number;
  thresholds?: number[];
  showLabels?: boolean;
}

export function BudgetProgress({
  utilizationPct,
  thresholds = [80, 90, 100],
  showLabels = true,
}: BudgetProgressProps) {
  const clamped = Math.max(0, Math.min(utilizationPct, 100));

  let barColor = 'bg-emerald-600 dark:bg-emerald-500';
  if (utilizationPct >= 100) {
    barColor = 'bg-rose-600 dark:bg-rose-500';
  } else if (utilizationPct >= 90) {
    barColor = 'bg-orange-500 dark:bg-orange-400';
  } else if (utilizationPct >= 80) {
    barColor = 'bg-amber-500 dark:bg-amber-400';
  }

  return (
    <div className="space-y-1.5">
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
        {thresholds
          .filter((t) => t > 0 && t < 100)
          .map((t) => (
            <div
              key={t}
              title={`${t}% threshold`}
              className="absolute top-0 bottom-0 w-0.5 bg-slate-400/70 dark:bg-slate-500/70"
              style={{ left: `${t}%` }}
            />
          ))}
      </div>
      {showLabels && (
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          <span>{utilizationPct.toFixed(1)}% utilized</span>
          <span>Thresholds: {thresholds.join('%, ')}%</span>
        </div>
      )}
    </div>
  );
}
