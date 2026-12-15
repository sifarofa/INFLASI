import { useCallback, useState } from 'react';

export type TableSortDirection = 'asc' | 'desc';

export interface UseTableSortOptions<K extends string> {
  initialKey: K;
  initialDir?: TableSortDirection;
  ascByDefaultKeys?: K[];
}

export function useTableSort<K extends string>({
  initialKey,
  initialDir = 'desc',
  ascByDefaultKeys = [],
}: UseTableSortOptions<K>) {
  const [sortKey, setSortKey] = useState<K>(initialKey);
  const [sortDir, setSortDir] = useState<TableSortDirection>(initialDir);

  const toggleSort = useCallback(
    (key: K) => {
      if (sortKey === key) {
        setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
      } else {
        setSortKey(key);
        setSortDir(ascByDefaultKeys.includes(key) ? 'asc' : 'desc');
      }
    },
    [sortKey, ascByDefaultKeys]
  );

  const resetSort = useCallback(() => {
    setSortKey(initialKey);
    setSortDir(initialDir);
  }, [initialKey, initialDir]);

  const setSort = useCallback((key: K, dir: TableSortDirection) => {
    setSortKey(key);
    setSortDir(dir);
  }, []);

  return {
    sortKey,
    sortDir,
    toggleSort,
    resetSort,
    setSort,
    isSorted: (key: K) => sortKey === key,
  };
}
