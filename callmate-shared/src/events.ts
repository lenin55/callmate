/**
 * Live event protocol, sent server -> client as JSON over WebSocket.
 *   Outbound call:  GET /v1/tasks/:id/live?token=JWT       (after confirm)
 *   Screening:      GET /v1/screenings/:id/live?token=JWT
 *   User channel:   GET /v1/events?token=JWT               (incoming-call heads-up, data changes)
 * On connect the server first sends a `snapshot` so a client that (re)connects late can rebuild the screen,
 * then streams events as they happen. Transcript lines stream word by word (`line.start`, `line.delta`*, `line.end`),
 * which is how real streaming STT/TTS will arrive too.
 */
import type { LangId } from './constants';
import type { TranscriptLine, TaskStatus, Screening } from './schemas';

export type Who = 'cm' | 'them' | 'you';

export type LiveEvent =
  | { type: 'snapshot'; status: TaskStatus | Screening['status']; lines: TranscriptLine[]; goals: GoalState[]; elapsedSec: number; listening: boolean; tookOver: boolean; language?: LangId;
      /** A real phone line carries the call. The app has no sound from it, so it shows text and plays nothing. */
      realCall?: boolean }
  | { type: 'status'; status: 'RINGING' | 'CONNECTED' | 'ENDED'; label: string }
  | { type: 'tick'; elapsedSec: number }
  | { type: 'speaker'; who: Who | null; label: string }
  | { type: 'language'; language: LangId }
  | { type: 'line.start'; lineId: string; who: Who; name: string; tr?: string }
  | { type: 'line.delta'; lineId: string; text: string } // one word (or the whitespace-joined next word)
  | { type: 'line.end'; lineId: string; text: string; tr?: string }
  | { type: 'sys'; text: string; tone?: 'you' | 'neutral'; icon?: string }
  | { type: 'goal'; index: number; state: 'asking' | 'done'; result?: string }
  | { type: 'intent'; screening: Screening } // screening: why they called + reply options are ready
  | { type: 'tags'; tags: Screening['tags'] }
  | { type: 'wrapup'; label: string } // "Writing your summary"
  | { type: 'ended'; reason: 'done' | 'user' | 'takeover' | 'declined' | 'blocked' | 'replied' | 'picked_up' | 'spam_blocked' | 'cancelled'; callId: string | null; next: 'home' | 'detail'; toast?: string }
  | { type: 'error'; code: string; message: string };

export interface GoalState { index: number; label: string; state: 'pending' | 'asking' | 'done'; result?: string }

export type UserEvent =
  | { type: 'hello' }
  | { type: 'incoming'; screening: Screening } // show the heads-up banner
  | { type: 'calls.changed' }
  | { type: 'callbacks.changed' }
  | { type: 'contacts.changed' }
  | { type: 'settings.changed' };
