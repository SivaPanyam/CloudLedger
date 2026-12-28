import {
  Cell,
  Legend,
  Pie,
  PieChart,
  Tooltip,
} from 'recharts';
import { formatInr } from '../../lib/money';
import { ChartContainer } from './ChartContainer';

const CATEGORY_COLORS = [
  '#4f46e5',
  '#0d9488',
  '#f59e0b',
  '#0ea5e9',
  '#ec4899',
  '#8b5cf6',
  '#64748b',
];

interface CategoryPoint {
  category: string;
  totalMinor: number;
}

interface CategoryBreakdownChartProps {
  title?: string;
  subtitle?: string;
  data: CategoryPoint[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  height?: number;
}

export function CategoryBreakdownChart({
  title = 'Category Distribution',
  subtitle = 'Actual expenditure grouped by cloud service category',
  data,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  height = 280,
}: CategoryBreakdownChartProps) {
  const nonZero = data.filter((d) => d.totalMinor > 0);

  return (
    <ChartContainer
      title={title}
      subtitle={subtitle}
      isLoading={isLoading}
      isError={isError}
      errorMessage={errorMessage}
      onRetry={onRetry}
      isEmpty={!isLoading && !isError && nonZero.length === 0}
      emptyTitle="No category data"
      emptyDescription="No expenses recorded for this month."
      height={height}
    >
      <PieChart>
        <Pie
          data={nonZero}
          dataKey="totalMinor"
          nameKey="category"
          cx="50%"
          cy="46%"
          innerRadius={56}
          outerRadius={88}
          paddingAngle={2}
        >
          {nonZero.map((entry, idx) => (
            <Cell
              key={entry.category}
              fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
            />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            fontSize: '12px',
          }}
          formatter={(value) => [
            formatInr(typeof value === 'number' ? value : Number(value ?? 0)),
            'Actual Spend',
          ]}
        />
        <Legend
          verticalAlign="bottom"
          height={36}
          formatter={(value: string) => (
            <span className="text-xs capitalize text-slate-600 dark:text-slate-300">
              {value}
            </span>
          )}
        />
      </PieChart>
    </ChartContainer>
  );
}
