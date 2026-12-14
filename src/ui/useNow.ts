// 남은 시간 표시용 시계(주기마다 다시 그림)
import { useEffect, useState } from 'react';

export function useNow(ms = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
