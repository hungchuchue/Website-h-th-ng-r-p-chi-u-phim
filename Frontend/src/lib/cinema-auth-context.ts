import { createContext } from 'react';
import type { Account } from './cinema-schemas.ts';
export interface AuthContextValue {
  account: Account | null; token: string; loading: boolean; error: Error | null;
  login: (email: string, password: string, accountType: 'CUSTOMER' | 'ADMIN') => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => void; retry: () => void;
}
// Independent from API/provider modules so development refresh retains one context identity.
export const CinemaAuthContext = createContext<AuthContextValue | null>(null);
