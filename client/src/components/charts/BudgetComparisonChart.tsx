import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMonthLabel } from '../../lib/dates';
import { formatCompactInr, formatInr } from '../../lib/money';
import { ChartContainer } from './ChartContainer';

interface BudgetComparisonPoint {
  month: string;
  actualSpendMinor: number;
  budgetLimitMinor: number | null;
}

interface BudgetComparisonChartProps {
  title?: string;
  subtitle?: string;
  data: BudgetComparisonPoint[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  height?: number;
}

export function BudgetComparisonChart({
  title = 'Actual Spend vs Budget',
  subtitle = 'Monthly recorded expenses compared against active monthly limits',
  data,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  height = 280,
}: BudgetComparisonChartProps) {
  const hasData = data.some(
    (d) => d.actualSpendMinor > 0 || (d.budgetLimitMinor ?? 0) > 0,
  );

  const formatted = data.map((d) => ({
    label: formatMonthLabel(d.month),
    actualSpendMinor: d.actualSpendMinor,
    budgetLimitMinor: d.budgetLimitMinor ?? 0,
  }));

  return (
    <ChartContainer
      title={title}
      subtitle={subtitle}
      isLoading={isLoading}
      isError={isError}
      errorMessage={errorMessage}
      onRetry={onRetry}
      isEmpty={!isLoading && !isError && !hasData}
      emptyTitle="No budget comparison available"
      emptyDescription="Create a monthly budget or record expenses to track variance."
      height={height}
    >
      <BarChart data={formatted} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: '#64748b' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tickFormatter={(val: number) => formatCompactInr(val)}
          tick={{ fontSize: 11, fill: '#64748b' }}
          axisLine={false}
          tickLine={false}
          width={64}
        />
        <Tooltip
          contentStyle={{
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            fontSize: '12px',
          }}
          formatter={(value, name) => [
            formatInr(typeof value === 'number' ? value : Number(value ?? 0)),
            name === 'actualSpendMinor' ? 'Actual Spend' : 'Budget Limit',
          ]}
        />
        <Legend
          formatter={(value: string) =>
            value === 'actualSpendMinor' ? 'Actual Spend' : 'Budget Limit'
          }
        />
        <Bar
          dataKey="actualSpendMinor"
          fill="#4f46e5"
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
        />
        <Bar
          dataKey="budgetLimitMinor"
          fill="#94a3b8"
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
        />
      </BarChart>
    </ChartContainer>
  );
}
