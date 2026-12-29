/**
 * Idempotent demo seed: wipes every table and recreates the prototype's world (pnpm db:seed).
 *
 * Day anchoring: the prototype's "Today" calls are at 3:05 PM, 1:40 PM, 11:05 AM and 6:52 AM. When seeding
 * after 3:05 PM IST they land on today; earlier than that the whole data set (calls and spam blocks) moves
 * back one day so no call is in the future. Force either with SEED_ANCHOR=today|yesterday.
 */
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { DEFAULT_OPENINGS, LANGUAGES, LANG_IDS, VOICES, formatPhone, maskPhone, renderOpening, type LangId } from '@callmate/shared';
import { hashPassword } from '../src/lib/password';
import { planHash } from '../src/lib/plan-hash';
import { atIst, DAY_MS, istDayStart } from '../src/lib/time';
import {
  DEMO_BUSINESS_PROFILE, DEMO_CALLS, DEMO_CONTACTS, DEMO_FEED_ITEMS, DEMO_MEMORIES, DEMO_PLAYBOOKS,
  DEMO_SETTINGS, DEMO_USER, FILLER, OTHER_USERS, SILENT_BLOCKS, SPAM_REGISTRY, type DemoContactKey,
} from './seed-data';

export const ADMIN_EMAIL = 'admin@callmate.local';
/**
 * Starting password for the seeded admin. Set ADMIN_SEED_PASSWORD in .env to choose your own; the default is a
 * well-known local-dev value. Reseeding resets it; change it afterwards from the admin console (top bar → Change password).
 */
export const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD || 'callmate-admin-dev';
if (process.env.NODE_ENV === 'production' && !process.env.ADMIN_SEED_PASSWORD) {
  throw new Error('Set ADMIN_SEED_PASSWORD before seeding in production; the default is public');
}
if (ADMIN_PASSWORD.length < 12) throw new Error('ADMIN_SEED_PASSWORD must be at least 12 characters');
const OUTBOUND_LANGS: LangId[] = ['en', 'ta', 'hi'];

export interface SeedOptions { now?: Date; anchor?: 'auto' | 'today' | 'yesterday' }

/** The IST day the prototype's "Today" maps to. */
export function seedAnchorDay(now: Date, anchor: SeedOptions['anchor'] = 'auto'): Date {
  const today = istDayStart(now);
  const lastTodayCall = atIst(today, 15, 5);
  const useToday = anchor === 'today' || (anchor === 'auto' && now >= lastTodayCall);
  return useToday ? today : new Date(today.getTime() - DAY_MS);
}

/** Deterministic PRNG so the filler data is the same on every seed. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function wipe(prisma: PrismaClient) {
  await prisma.auditLog.deleteMany();
  await prisma.otpRequest.deleteMany();
  await prisma.optOut.deleteMany();
  await prisma.spamNumber.deleteMany();
  await prisma.template.deleteMany();
  await prisma.voiceConfig.deleteMany();
  await prisma.languageConfig.deleteMany();
  await prisma.playbook.deleteMany();
  await prisma.admin.deleteMany();
  await prisma.user.deleteMany(); // cascades settings, contacts, memories, callbacks, businessProfile, feedItems, calls, tasks, blocks, reports, events
}

/** Templates, voices, languages, playbooks and the spam registry. */
export async function seedConfig(prisma: PrismaClient) {
  await prisma.template.createMany({
    data: LANG_IDS.map(language => ({
      language, region: 'IN', disclosure: DEFAULT_OPENINGS[language].disclosure,
      recordingNotice: DEFAULT_OPENINGS[language].recordingNotice, translation: DEFAULT_OPENINGS[language].translation ?? null, version: 1,
    })),
  });
  await prisma.voiceConfig.createMany({ data: VOICES.map(v => ({ id: v.id, name: v.name, desc: v.desc, enabled: true, languages: [...LANG_IDS] })) });
  await prisma.languageConfig.createMany({ data: LANGUAGES.map(l => ({ id: l.id, native: l.native, name: l.name, enabled: true, outboundEnabled: OUTBOUND_LANGS.includes(l.id) })) });
  await prisma.spamNumber.createMany({ data: SPAM_REGISTRY.map(s => ({ ...s, status: 'ACTIVE' as const })) });
  await prisma.playbook.createMany({
    data: DEMO_PLAYBOOKS.map(p => ({
      slug: p.slug,
      title: p.title,
      category: p.category,
      description: p.description,
      goalTemplate: p.goalTemplate,
      defaultPlan: p.defaultPlan,
      suggestedCategory: p.suggestedCategory,
      defaultLanguage: p.defaultLanguage,
      badge: p.badge,
      active: true,
      sortOrder: p.sortOrder,
      usageCount: p.usageCount,
    })),
  });
}

async function seedDemoUser(prisma: PrismaClient, anchor: Date, now: Date) {
  const user = await prisma.user.create({
    data: {
      phone: DEMO_USER.phone, email: DEMO_USER.email, displayName: DEMO_USER.displayName, nativeRefs: DEMO_USER.nativeRefs, region: 'IN',
      onboarded: true, consentAt: new Date(anchor.getTime() - 30 * DAY_MS), contactSalt: randomBytes(16).toString('hex'),
      planId: 'pro', billingCycle: 'annual',
      lastActiveAt: new Date(), createdAt: new Date(anchor.getTime() - 30 * DAY_MS), settings: { create: DEMO_SETTINGS },
    },
  });
  const contactIds = {} as Record<DemoContactKey, string>;
  for (const [key, c] of Object.entries(DEMO_CONTACTS) as [DemoContactKey, (typeof DEMO_CONTACTS)[DemoContactKey]][]) {
    contactIds[key] = (await prisma.savedContact.create({ data: { userId: user.id, ...c } })).id;
  }

  const callIds: Record<string, string> = {};
  for (const c of DEMO_CALLS) {
    const day = new Date(anchor.getTime() - c.daysAgo * DAY_MS);
    const startedAt = atIst(day, c.at[0], c.at[1]);
    const call = await prisma.call.create({
      data: {
        userId: user.id, kind: c.kind, name: c.name, number: c.number, numberDisplay: c.numberDisplay,
        contactId: c.contact ? contactIds[c.contact] : null, hue: c.hue ?? null, initials: c.initials ?? null,
        startedAt, durationSec: c.durationSec, language: c.language, summary: c.summary,
        points: c.points.map(([label, value]) => ({ label, value })),
        hasAudio: c.kind !== 'spam', audioExpiresAt: c.kind !== 'spam' ? new Date(startedAt.getTime() + 7 * DAY_MS) : null,
        transcriptExpiresAt: new Date(startedAt.getTime() + DEMO_SETTINGS.retentionDays * DAY_MS),
        spamCategory: c.spam?.category ?? null, spamReports: c.spam?.reports ?? null, createdAt: startedAt,
        transcript: { create: c.transcript.map((l, idx) => ({ idx, who: l.who, name: l.who === 'cm' ? 'Kavya' : c.name, text: l.text, tr: l.tr ?? null })) },
        followUps: { create: (c.followUps ?? []).map((text, idx) => ({ idx, text })) },
      },
    });
    callIds[c.key] = call.id;
    if (c.kind === 'spam' && c.spam) {
      await prisma.block.create({ data: { userId: user.id, number: c.number, createdAt: startedAt } });
      await prisma.spamBlockEvent.create({ data: { userId: user.id, number: c.number, category: c.spam.category, callId: call.id, createdAt: startedAt } });
    }
    if (c.kind === 'out' && c.contact) {
      await prisma.callTask.create({
        data: {
          userId: user.id, contactId: contactIds[c.contact], status: 'COMPLETED', goal: c.summary, language: c.language,
          plan: c.points.map(([label]) => label), opening: { text: c.transcript[0].text, ...(c.transcript[0].tr ? { tr: c.transcript[0].tr } : {}) },
          planHash: 'seeded', listenLive: true, handover: true, confirmedAt: new Date(startedAt.getTime() - 60_000), holdMs: 1100,
          callId: call.id, createdAt: new Date(startedAt.getTime() - 120_000),
        },
      });
    }
  }
  await prisma.spamBlockEvent.createMany({
    data: SILENT_BLOCKS.map(b => ({
      userId: user.id, number: b.number, category: b.category,
      createdAt: atIst(new Date(anchor.getTime() - b.daysAgo * DAY_MS), b.at[0], b.at[1]),
    })),
  });

  // Seed Contact Memories (saved + AI-suggested)
  await prisma.contactMemory.createMany({
    data: DEMO_MEMORIES.map(m => ({
      userId: user.id,
      contactId: contactIds[m.contact],
      fact: m.fact,
      source: m.source,
      status: m.status,
      sourceCallId: m.sourceCallKey ? callIds[m.sourceCallKey] : null,
    })),
  });

  // Seed Business Profile ("Callmate Brief") & Feed Items
  await prisma.businessProfile.create({
    data: {
      userId: user.id,
      ...DEMO_BUSINESS_PROFILE,
      moderationStatus: 'APPROVED',
      feedItems: {
        create: DEMO_FEED_ITEMS,
      },
    },
  });

  // Seed Smart Callbacks across SUGGESTED, SCHEDULED (REMIND & AUTO_PRECONFIRMED), COMPLETED, MISSED
  const mkCallback = (opts: {
    contact?: DemoContactKey;
    sourceCallKey?: string;
    targetName: string;
    targetPhone: string;
    reason: string;
    scheduledFor: Date;
    mode: 'REMIND' | 'AUTO_PRECONFIRMED';
    status: 'SUGGESTED' | 'SCHEDULED' | 'COMPLETED' | 'MISSED';
    language: LangId;
    plan: string[];
    preconfirm?: boolean;
    attempts?: number;
    resultCallId?: string;
  }) => {
    const opening = renderOpening({
      lang: opts.language,
      assistant: 'Diya',
      displayName: DEMO_USER.displayName,
      nativeRefs: DEMO_USER.nativeRefs,
    });
    const hash = planHash({ number: opts.targetPhone, language: opts.language, plan: opts.plan, openingText: opening.text });
    return {
      userId: user.id,
      contactId: opts.contact ? contactIds[opts.contact] : null,
      sourceCallId: opts.sourceCallKey ? callIds[opts.sourceCallKey] : null,
      targetName: opts.targetName,
      targetPhone: opts.targetPhone,
      reason: opts.reason,
      scheduledFor: opts.scheduledFor,
      mode: opts.mode,
      status: opts.status,
      language: opts.language,
      plan: opts.plan,
      opening: { ...opening },
      planHash: hash,
      holdMs: opts.preconfirm ? 1250 : null,
      confirmedAt: opts.preconfirm ? new Date(now.getTime() - 3_600_000) : null,
      retryPolicy: { maxRetries: 2, intervalMinutes: 15, attempts: opts.attempts ?? 0 },
      resultCallId: opts.resultCallId ?? null,
    };
  };

  await prisma.callback.createMany({
    data: [
      mkCallback({
        contact: 'rohan',
        sourceCallKey: 'c8',
        targetName: DEMO_CONTACTS.rohan.name,
        targetPhone: DEMO_CONTACTS.rohan.phone,
        reason: 'Follow up on Brand Sprint ₹35,000 package and share WhatsApp deck link',
        scheduledFor: new Date(now.getTime() + 90 * 60_000),
        mode: 'REMIND',
        status: 'SUGGESTED',
        language: 'hi',
        plan: ['Confirm deck received on WhatsApp', 'Answer Brand Sprint timeline questions', 'Lock kickoff slot'],
      }),
      mkCallback({
        contact: 'neha',
        sourceCallKey: 'c9',
        targetName: DEMO_CONTACTS.neha.name,
        targetPhone: DEMO_CONTACTS.neha.phone,
        reason: 'Confirm ₹28,000 UPI transfer for invoice #NC-104 after sharing GST PDF',
        scheduledFor: new Date(now.getTime() + 3 * 3_600_000),
        mode: 'REMIND',
        status: 'SCHEDULED',
        language: 'en',
        plan: ['Confirm GST invoice #NC-104 received', 'Confirm Tuesday UPI transfer'],
      }),
      mkCallback({
        contact: 'aarav',
        targetName: DEMO_CONTACTS.aarav.name,
        targetPhone: DEMO_CONTACTS.aarav.phone,
        reason: 'Confirm cotton fabric swatch dispatch tracking and bulk price for 100 units',
        scheduledFor: new Date(now.getTime() + 24 * 3_600_000),
        mode: 'AUTO_PRECONFIRMED',
        status: 'SCHEDULED',
        language: 'ta',
        plan: ['Swatch dispatch tracking number', 'Bulk rate for 100 units', 'Expected Chennai delivery'],
        preconfirm: true,
      }),
      mkCallback({
        contact: 'meena',
        sourceCallKey: 'c6',
        targetName: DEMO_CONTACTS.meena.name,
        targetPhone: DEMO_CONTACTS.meena.phone,
        reason: 'Reschedule checkup to Thursday 11 AM',
        scheduledFor: new Date(anchor.getTime() - DAY_MS + 16 * 3_600_000),
        mode: 'REMIND',
        status: 'COMPLETED',
        language: 'en',
        plan: ['Thursday 11 AM slot', 'Confirm booking under Lenin'],
        preconfirm: true,
        attempts: 1,
        resultCallId: callIds.c6,
      }),
      mkCallback({
        contact: 'ganesh',
        targetName: DEMO_CONTACTS.ganesh.name,
        targetPhone: DEMO_CONTACTS.ganesh.phone,
        reason: 'Check BP monitor cuff availability for evening delivery',
        scheduledFor: new Date(now.getTime() - 4 * 3_600_000),
        mode: 'REMIND',
        status: 'MISSED',
        language: 'ta',
        plan: ['BP cuff in stock?', 'Evening delivery charge'],
        attempts: 1,
      }),
    ],
  });

  return { user, callIds, contactIds };
}

async function seedOtherUsers(prisma: PrismaClient, now: Date) {
  const rand = rng(421);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
  const today = istDayStart(now);
  const users = [];
  for (const [i, u] of OTHER_USERS.entries()) {
    const createdAt = new Date(today.getTime() - (20 - i * 2) * DAY_MS);
    const user = await prisma.user.create({
      data: {
        phone: u.phone, displayName: u.name, region: 'IN', onboarded: u.onboarded, consentAt: u.onboarded ? createdAt : null,
        contactSalt: randomBytes(16).toString('hex'), createdAt,
        lastActiveAt: u.activeDaysAgo === null ? null : new Date(Math.min(now.getTime(), today.getTime() + (10 - u.activeDaysAgo * 24) * 3_600_000)),
        settings: {
          create: {
            languages: u.languages,
            defaultLanguage: u.languages[0],
            voice: pick(['diya', 'arjun', 'rhea', 'kabir']),
            assistantName: i === 2 ? 'Jessi' : null,
            availabilityMode: u.availabilityMode,
            availabilityNote: u.availabilityNote ?? null,
            availabilityUntil: u.availabilityMode !== 'AVAILABLE' ? new Date(now.getTime() + 90 * 60_000) : null,
          },
        },
      },
    });
    users.push(user);

    if (u.business) {
      await prisma.businessProfile.create({
        data: {
          userId: user.id,
          businessName: u.business.businessName,
          category: u.business.category,
          city: u.business.city,
          workingHours: u.business.workingHours,
          vibe: 'Warm & helpful',
          targetCustomers: 'Local residents & professionals',
          enabled: true,
          moderationStatus: u.business.moderationStatus,
          moderationNote: u.business.moderationNote ?? null,
          moderatedAt: u.business.moderationStatus !== 'APPROVED' ? new Date(now.getTime() - 2 * 3_600_000) : null,
          feedItems: {
            create: [
              { type: 'SERVICE', title: `${u.business.category} Consultation`, content: `Standard appointment at ${u.business.businessName}, ${u.business.city}.`, priceHint: '₹750', active: true, sortOrder: 1 },
              { type: 'HOURS', title: 'Opening Hours', content: u.business.workingHours, priceHint: null, active: true, sortOrder: 2 },
            ],
          },
        },
      });
    }

    if (!u.onboarded) continue;

    // Seed sample contact + memory + callback for admin solopreneur analytics
    const sampleContact = await prisma.savedContact.create({
      data: {
        userId: user.id,
        name: `${u.name.split(' ')[0]}'s Client`,
        phone: `+9197${String(10000000 + i * 13579).slice(0, 8)}`,
        tag: 'Client',
        language: u.languages[0],
        hue: (i * 47) % 360,
        initials: 'CL',
        category: i % 2 === 0 ? 'CLIENT' : 'VENDOR',
        tone: 'PROFESSIONAL',
        vipBypass: i === 0,
      },
    });
    await prisma.contactMemory.create({
      data: {
        userId: user.id,
        contactId: sampleContact.id,
        fact: 'Prefers afternoon confirmation calls via WhatsApp/AI',
        source: i % 2 === 0 ? 'USER' : 'AI_SUGGESTED',
        status: i % 2 === 0 ? 'SAVED' : 'SUGGESTED',
      },
    });
    if (i < 3) {
      const opening = renderOpening({ lang: 'en', assistant: i === 2 ? 'Jessi' : 'Diya', displayName: u.name.split(' ')[0] });
      const plan = ['Confirm availability', 'Share final quote'];
      await prisma.callback.create({
        data: {
          userId: user.id,
          contactId: sampleContact.id,
          targetName: sampleContact.name,
          targetPhone: sampleContact.phone,
          reason: 'Follow up on project proposal',
          scheduledFor: new Date(now.getTime() + (i + 1) * 3_600_000),
          mode: i === 1 ? 'AUTO_PRECONFIRMED' : 'REMIND',
          status: i === 0 ? 'SUGGESTED' : 'SCHEDULED',
          language: 'en',
          plan,
          opening: { ...opening },
          planHash: planHash({ number: sampleContact.phone, language: 'en', plan, openingText: opening.text }),
          confirmedAt: i === 1 ? new Date() : null,
          holdMs: i === 1 ? 1150 : null,
          retryPolicy: { maxRetries: 2, intervalMinutes: 15, attempts: 0 },
        },
      });
    }

    for (let d = 13; d >= 0; d--) {
      const n = Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) {
        const kind = pick(['out', 'out', 'in', 'in', 'spam'] as const);
        const f = pick<(typeof FILLER)[typeof kind][number]>(FILLER[kind]);
        const startedAt = atIst(new Date(today.getTime() - d * DAY_MS), 8 + Math.floor(rand() * 12), Math.floor(rand() * 60));
        if (startedAt > now) continue;
        const number = `+9198${String(Math.floor(rand() * 1e8)).padStart(8, '0')}`;
        const category = 'category' in f ? f.category : null;
        const call = await prisma.call.create({
          data: {
            userId: user.id, kind, name: f.name, number, numberDisplay: formatPhone(number), startedAt,
            durationSec: 15 + Math.floor(rand() * 120), language: pick(u.languages), summary: f.summary,
            points: f.points.map(([label, value]) => ({ label, value })), hasAudio: kind !== 'spam',
            audioExpiresAt: kind !== 'spam' ? new Date(startedAt.getTime() + 7 * DAY_MS) : null,
            transcriptExpiresAt: new Date(startedAt.getTime() + 30 * DAY_MS), feedback: rand() < 0.3 ? pick(['up', 'up', 'up', 'down']) : null,
            spamCategory: category, spamReports: kind === 'spam' ? 100 + Math.floor(rand() * 900) : null, createdAt: startedAt,
            transcript: {
              create: [
                { idx: 0, who: 'cm', name: 'Kavya', text: `Hi, I'm Kavya, ${u.name.split(' ')[0]}'s AI assistant from Callmate. This call may be recorded.` },
                { idx: 1, who: 'them', name: f.name, text: 'Okay, go ahead.' },
              ],
            },
          },
        });
        if (kind === 'spam') await prisma.spamBlockEvent.create({ data: { userId: user.id, number, category: category ?? 'other', callId: call.id, createdAt: startedAt } });
      }
    }
  }
  return users;
}

export async function seed(prisma: PrismaClient, opts: SeedOptions = {}) {
  const now = opts.now ?? new Date();
  const anchor = seedAnchorDay(now, opts.anchor);
  await wipe(prisma);
  await seedConfig(prisma);
  const admin = await prisma.admin.create({ data: { email: ADMIN_EMAIL, name: 'Callmate Admin', passwordHash: await hashPassword(ADMIN_PASSWORD), role: 'ADMIN' } });
  const { user, callIds } = await seedDemoUser(prisma, anchor, now);
  const others = await seedOtherUsers(prisma, now);

  await prisma.spamReport.createMany({
    data: [
      { userId: others[0].id, number: '+919112233445', category: 'loans', note: 'Keeps calling about a loan I never asked for', createdAt: new Date(now.getTime() - 3 * 3_600_000) },
      { userId: others[1].id, number: '+918045566778', category: 'fraud', note: 'Asked for my card OTP', createdAt: new Date(now.getTime() - 26 * 3_600_000) },
      { userId: others[4].id, number: '+911141234567', category: 'real_estate', note: null, createdAt: new Date(now.getTime() - 50 * 3_600_000), status: 'APPROVED', moderatedAt: new Date(now.getTime() - 40 * 3_600_000), moderatedBy: ADMIN_EMAIL },
    ],
  });

  const userLabel = `User ${maskPhone(user.phone ?? DEMO_USER.phone)}`;
  await prisma.auditLog.createMany({
    data: [
      { actorType: 'system', actorLabel: 'System', action: 'seed.completed', createdAt: new Date(now.getTime() - 60_000) },
      { actorType: 'user', actorId: user.id, actorLabel: userLabel, action: 'task.confirmed', targetType: 'call', targetId: callIds.c3, meta: { language: 'ta', holdMs: 1100 }, createdAt: new Date(anchor.getTime() + 11 * 3_600_000) },
      { actorType: 'user', actorId: user.id, actorLabel: userLabel, action: 'task.confirmed', targetType: 'call', targetId: callIds.c6, meta: { language: 'en', holdMs: 1100 }, createdAt: new Date(anchor.getTime() - DAY_MS + 16.4 * 3_600_000) },
      { actorType: 'admin', actorId: admin.id, actorLabel: ADMIN_EMAIL, action: 'config.language.updated', targetType: 'language', targetId: 'hi', meta: { outboundEnabled: true }, createdAt: new Date(now.getTime() - 5 * DAY_MS) },
      { actorType: 'admin', actorId: admin.id, actorLabel: ADMIN_EMAIL, action: 'spam.report.moderated', targetType: 'spamReport', reason: null, meta: { status: 'APPROVED', number: maskPhone('+911141234567') }, createdAt: new Date(now.getTime() - 40 * 3_600_000) },
    ],
  });
  return { anchor, demoUserId: user.id, adminId: admin.id };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prisma = new PrismaClient();
  const anchor = (process.env.SEED_ANCHOR ?? 'auto') as SeedOptions['anchor'];
  seed(prisma, { anchor })
    .then(r => {
      const day = new Date(r.anchor.getTime() + 330 * 60_000).toISOString().slice(0, 10);
      console.log(`Seeded. Prototype "Today" = ${day} (IST). Demo user ${DEMO_USER.phone} (OTP 123456), admin ${ADMIN_EMAIL} / ${process.env.ADMIN_SEED_PASSWORD ? '(password from ADMIN_SEED_PASSWORD)' : ADMIN_PASSWORD}`);
    })
    .catch(err => { console.error(err); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
