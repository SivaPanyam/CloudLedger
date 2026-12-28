export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  projects: {
    all: ['projects'] as const,
    list: (params: Record<string, unknown>) => ['projects', 'list', params] as const,
    detail: (id: string) => ['projects', 'detail', id] as const,
  },
  resources: {
    all: ['resources'] as const,
    list: (params: Record<string, unknown>) => ['resources', 'list', params] as const,
    detail: (id: string) => ['resources', 'detail', id] as const,
  },
  expenses: {
    all: ['expenses'] as const,
    list: (params: Record<string, unknown>) => ['expenses', 'list', params] as const,
    summary: (params: Record<string, unknown>) => ['expenses', 'summary', params] as const,
    detail: (id: string) => ['expenses', 'detail', id] as const,
  },
  budgets: {
    all: ['budgets'] as const,
    list: (params: Record<string, unknown>) => ['budgets', 'list', params] as const,
    detail: (id: string) => ['budgets', 'detail', id] as const,
  },
  alerts: {
    all: ['alerts'] as const,
    list: (params: Record<string, unknown>) => ['alerts', 'list', params] as const,
    unreadCount: ['alerts', 'unread-count'] as const,
  },
  activity: {
    all: ['activity'] as const,
    list: (params: Record<string, unknown>) => ['activity', 'list', params] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    summary: (params: Record<string, unknown>) => ['dashboard', 'summary', params] as const,
    trends: (params: Record<string, unknown>) => ['dashboard', 'trends', params] as const,
    providerBreakdown: (params: Record<string, unknown>) =>
      ['dashboard', 'provider-breakdown', params] as const,
  },
  analytics: {
    all: ['analytics'] as const,
    spending: (params: Record<string, unknown>) => ['analytics', 'spending', params] as const,
    forecast: (params: Record<string, unknown>) => ['analytics', 'forecast', params] as const,
    projects: (params: Record<string, unknown>) => ['analytics', 'projects', params] as const,
  },
  optimization: {
    all: ['optimization'] as const,
    recommendations: (params: Record<string, unknown>) =>
      ['optimization', 'recommendations', params] as const,
  },
};
