import { useEffect, useState } from 'react';
import { remainingSeconds } from '../utils/cinema-time.ts';
export function useHoldCountdown(expiresAt?: string | null, serverTime?: string, serverRemaining?: number, active = true) {
  const [seconds, setSeconds] = useState(0);
  const [synchronized, setSynchronized] = useState(false);
  useEffect(() => {
    if (!expiresAt || !active || (!serverTime && serverRemaining === undefined)) {
      setSeconds(0); setSynchronized(false); return;
    }
    const received = performance.now();
    const anchor = serverTime ? Date.parse(serverTime) : Date.parse(expiresAt) - Math.max(0, serverRemaining ?? 0) * 1000;
    const tick = () => setSeconds(remainingSeconds(expiresAt, anchor, received, performance.now()));
    setSynchronized(true); tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [expiresAt, serverTime, serverRemaining, active]);
  return { seconds, synchronized, expired: synchronized && active && seconds === 0 };
}
