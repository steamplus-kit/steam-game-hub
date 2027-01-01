import { useState, useMemo } from 'react';
import type { CareerEvent, CareerEventType } from '@/db/types';

export function useCareerFilters(events: CareerEvent[]) {
  const [filterType, setFilterType] = useState<CareerEventType | 'all'>('all');
  const [search, setSearch] = useState<string>('');

  const filtered = useMemo(() => {
    return events.filter(e => {
      const matchType = filterType === 'all' || e.eventType === filterType;
      const matchSearch = !search || 
        (e.gameName?.toLowerCase().includes(search.toLowerCase()) ?? false) ||
        e.payload.toLowerCase().includes(search.toLowerCase());
      return matchType && matchSearch;
    });
  }, [events, filterType, search]);

  const grouped = useMemo(() => {
    const groups: { ym: string; events: CareerEvent[] }[] = [];
    let currentGroup: { ym: string; events: CareerEvent[] } | null = null;

    for (const event of filtered) {
      if (!currentGroup || currentGroup.ym !== event.yearMonth) {
        currentGroup = { ym: event.yearMonth, events: [] };
        groups.push(currentGroup);
      }
      currentGroup.events.push(event);
    }

    return groups;
  }, [filtered]);

  return {
    filterType,
    setFilterType,
    search,
    setSearch,
    filtered,
    grouped
  };
}
