import { createContext, useContext } from 'react';
import type { Screening } from '@callmate/shared';

/** Shows the heads-up banner for a screening (from `/v1/events`, or straight from a simulate response). */
export const IncomingContext = createContext<(s: Screening) => void>(() => {});
export const useShowIncoming = () => useContext(IncomingContext);
