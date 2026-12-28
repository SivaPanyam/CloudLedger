import { formatCompactInr, formatInr } from '../../lib/money';

interface CurrencyDisplayProps {
  minor: number;
  compact?: boolean;
  className?: string;
}

export function CurrencyDisplay({
  minor,
  compact = false,
  className = '',
}: CurrencyDisplayProps) {
  const full = formatInr(minor);
  const text = compact ? formatCompactInr(minor) : full;
  return (
    <span className={`tabular-nums ${className}`} title={compact ? full : undefined}>
      {text}
    </span>
  );
}
