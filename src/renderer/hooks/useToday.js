// 오늘 날짜(로컬). 자정이 지나면 바뀐다.
import { useEffect, useState } from 'react';
import { localDateString } from '../../shared/dates.js';

/**
 * @returns {string} 'YYYY-MM-DD'
 */
export function useToday() {
  const [today, setToday] = useState(() => localDateString());
  useEffect(() => {
    const timer = setInterval(() => {
      const now = localDateString();
      setToday((prev) => (prev === now ? prev : now));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}
