import type { PrismaClient, SavedContact, Settings } from '@prisma/client';
import {
  hueOf, initialsOf, type AvailabilityMode, type ContactCategory, type ContactTone,
  type FeedItemType, type LangId,
} from '@callmate/shared';
import type { AvailabilityContext, BusinessBriefContext, PartyRef } from '../providers/types';

/** Compute whether quiet hours are currently active in Asia/Kolkata. */
export function isQuietHoursActive(settings: Settings, now = new Date()): boolean {
  if (!settings.quietEnabled) return false;
  const hhmm = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
  const start = settings.quietStart;
  const end = settings.quietEnd;
  if (start <= end) return hhmm >= start && hhmm < end;
  return hhmm >= start || hhmm < end;
}

/** Load the user's Business Brief only when enabled and not disabled by moderation. */
export async function loadActiveBusinessBrief(prisma: PrismaClient, userId: string): Promise<BusinessBriefContext | null> {
  const bp = await prisma.businessProfile.findUnique({
    where: { userId },
    include: { feedItems: { where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } },
  });
  if (!bp || !bp.enabled || bp.moderationStatus === 'DISABLED') return null;
  return {
    businessName: bp.businessName,
    category: bp.category,
    city: bp.city,
    locationNote: bp.locationNote,
    workingHours: bp.workingHours,
    vibe: bp.vibe,
    greetingContext: bp.greetingContext,
    moderationStatus: bp.moderationStatus,
    items: bp.feedItems.map(item => ({
      type: item.type as FeedItemType,
      title: item.title,
      content: item.content,
      priceHint: item.priceHint,
    })),
  };
}

/** Build effective availability context (respecting expiration and VIP bypass). */
export function buildAvailabilityContext(
  settings: Settings,
  contact?: SavedContact | null,
  now = new Date(),
): AvailabilityContext {
  const expired = settings.availabilityUntil ? settings.availabilityUntil <= now : false;
  const mode = (expired ? 'AVAILABLE' : settings.availabilityMode) as AvailabilityMode;
  return {
    mode,
    until: !expired && settings.availabilityUntil ? settings.availabilityUntil.toISOString() : null,
    note: !expired ? settings.availabilityNote ?? null : null,
    isVipBypass: Boolean(contact?.vipBypass || contact?.category === 'VIP'),
    quietActive: isQuietHoursActive(settings, now),
  };
}

/** Load saved memory facts for a contact. */
export async function loadContactMemories(prisma: PrismaClient, userId: string, contactId: string): Promise<string[]> {
  const rows = await prisma.contactMemory.findMany({
    where: { userId, contactId, status: 'SAVED' },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });
  return rows.map(r => r.fact);
}

/** Enrich a SavedContact into a PartyRef for CallAgentProvider. */
export async function partyWithMemories(prisma: PrismaClient, contact: SavedContact): Promise<PartyRef> {
  const memories = await loadContactMemories(prisma, contact.userId, contact.id);
  return {
    name: contact.name,
    phone: contact.phone,
    language: contact.language as LangId,
    tag: contact.tag,
    category: contact.category as ContactCategory,
    tone: contact.tone as ContactTone,
    vipBypass: contact.vipBypass,
    memories,
  };
}

/** Find an existing SavedContact by id or phone, or create one when triggering a callback for an unsaved caller. */
export async function resolveOrCreateContact(
  prisma: PrismaClient,
  opts: { userId: string; contactId?: string | null; name: string; phone: string; language: LangId },
): Promise<SavedContact> {
  if (opts.contactId) {
    const byId = await prisma.savedContact.findFirst({ where: { id: opts.contactId, userId: opts.userId } });
    if (byId) return byId;
  }
  const byPhone = await prisma.savedContact.findFirst({ where: { userId: opts.userId, phone: opts.phone } });
  if (byPhone) return byPhone;
  return prisma.savedContact.create({
    data: {
      userId: opts.userId,
      name: opts.name,
      phone: opts.phone,
      tag: 'Callback contact',
      language: opts.language,
      hue: hueOf(opts.name),
      initials: initialsOf(opts.name),
      category: 'LEAD',
      tone: 'WARM',
      vipBypass: false,
    },
  });
}
