import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated from 'react-native-reanimated';
import {
  assistantNameOf, PLANS, PLAN_BY_ID, TOPUP_PACKS,
  type BillingCycle, type PlanDefinition, type PlanId, type TopUpId,
} from '@callmate/shared';
import { Glow } from '@/components/Glow';
import { Icon } from '@/components/Icon';
import { Orb } from '@/components/orb/Orb';
import { Press } from '@/components/Press';
import { Rise } from '@/components/Rise';
import { Txt } from '@/components/Txt';
import { IconBtn, LockLine } from '@/components/ui';
import { Pad, ScreenScroll } from '@/components/layout';
import { useLayer } from '@/layer/LayerContext';
import { useNav } from '@/nav/NavContext';
import type { ScreenParams } from '@/nav/types';
import { gold, hexA, night } from '@/theme';
import { useMotionK } from '@/theme/motion';
import { errorText } from '@/lib/api/client';
import { useMe, usePurchaseTopUp, useUpgradePlan } from '@/lib/api/queries';

const SHIMMER_KEYFRAMES = {
  '0%': { transform: [{ translateX: -320 }, { rotate: '22deg' }] },
  '58%': { transform: [{ translateX: 520 }, { rotate: '22deg' }] },
  '100%': { transform: [{ translateX: 520 }, { rotate: '22deg' }] },
} as const;

const FLOAT_KEYFRAMES = {
  '0%': { transform: [{ translateY: 0 }, { scale: 1 }] },
  '50%': { transform: [{ translateY: -5 }, { scale: 1.04 }] },
  '100%': { transform: [{ translateY: 0 }, { scale: 1 }] },
} as const;

const PULSE_RING = {
  '0%': { opacity: 0.32, transform: [{ scale: 0.94 }] },
  '50%': { opacity: 0.75, transform: [{ scale: 1.06 }] },
  '100%': { opacity: 0.32, transform: [{ scale: 0.94 }] },
} as const;

export function UpgradeScreen({ params }: { params: ScreenParams }) {
  const nav = useNav();
  const layer = useLayer();
  const me = useMe();
  const upgrade = useUpgradePlan();
  const topup = usePurchaseTopUp();
  const K = useMotionK();

  const currentPlanId: PlanId = me.data?.plan?.planId ?? 'starter';
  const currentCycle: BillingCycle = me.data?.plan?.billingCycle ?? 'monthly';
  const asst = assistantNameOf(me.data?.settings);

  const [cycle, setCycle] = useState<BillingCycle>(currentCycle);
  const [selectedPlan, setSelectedPlan] = useState<PlanId>(
    params.focusPlan ?? (currentPlanId === 'starter' ? 'pro' : currentPlanId),
  );
  const [orbSpeaking, setOrbSpeaking] = useState(false);

  useEffect(() => {
    let off: ReturnType<typeof setTimeout>;
    const id = setInterval(() => {
      setOrbSpeaking(true);
      off = setTimeout(() => setOrbSpeaking(false), 1100);
    }, 3400);
    return () => {
      clearInterval(id);
      clearTimeout(off);
    };
  }, []);

  const planUsage = me.data?.plan ?? {
    planId: 'starter' as PlanId,
    billingCycle: 'monthly' as BillingCycle,
    totalMinutes: 15,
    baseMinutes: 15,
    topUpMinutes: 0,
    usedMinutes: 3.1,
    remainingMinutes: 11.9,
    screenedThisMonth: 2,
    outboundThisMonth: 2,
    spamBlockedThisMonth: 14,
    renewsAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
  };

  const currentDef = PLAN_BY_ID[currentPlanId];
  const usageRatio = planUsage.totalMinutes > 0
    ? Math.min(1, planUsage.usedMinutes / planUsage.totalMinutes)
    : 0;

  const handleActivatePlan = (plan: PlanDefinition) => {
    if (plan.id === currentPlanId && cycle === currentCycle) {
      layer.toast(`You’re already on ${plan.name}`, 'crown');
      return;
    }
    upgrade.mutate(
      { planId: plan.id, billingCycle: cycle },
      {
        onSuccess: () => {
          layer.toast(
            plan.id === 'starter'
              ? 'Switched to Starter (Free)'
              : `Welcome to Callmate ${plan.name}! ${plan.aiMinutesPerMonth} AI mins unlocked`,
            'sparkle',
          );
        },
        onError: e => layer.toast(errorText(e), 'alert'),
      },
    );
  };

  const handleBuyTopUp = (topUpId: TopUpId, minutes: number) => {
    topup.mutate(
      { topUpId },
      {
        onSuccess: () => {
          layer.toast(`Added +${minutes} AI booster minutes to your account`, 'bolt');
        },
        onError: e => layer.toast(errorText(e), 'alert'),
      },
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: gold.obsidian }}>
      {/* Ambient Royal Gold + Obsidian Emerald background aura */}
      <LinearGradient
        pointerEvents="none"
        colors={[...gold.heroGradient]}
        locations={[0, 0.22, 0.48, 0.76, 1]}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      />
      <View pointerEvents="none" style={{ position: 'absolute', top: -40, left: '-20%', right: '-20%', height: 340 }}>
        <Glow color={gold.glow} alpha={0.28} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', top: 240, right: '-35%', width: 320, height: 320 }}>
        <Glow color={gold.primary} alpha={0.16} />
      </View>

      <ScreenScroll
        darkHeader
        header={
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, paddingHorizontal: 14 }}>
            <IconBtn icon="x" label="Close upgrade" dark onPress={nav.back} testID="upgrade-close" />
            <View style={{
              flexDirection: 'row', alignItems: 'center', gap: 6,
              paddingVertical: 5, paddingHorizontal: 12, borderRadius: 999,
              backgroundColor: gold.softDark, borderWidth: 1, borderColor: gold.border,
            }}>
              <Icon name="crown" size={14} color={gold.light} />
              <Txt f="display" w={600} s={12} ls={0.06} upper color={gold.light}>Callmate Gold</Txt>
            </View>
            <View style={{ width: 42 }} />
          </View>
        }
      >
        <Pad>
          {/* Animated Hero with Golden Orb & Floating Sparkle Halo */}
          <Rise i={0}>
            <View style={{ alignItems: 'center', marginTop: 4, marginBottom: 18 }}>
              <View style={{ width: 108, height: 108, alignItems: 'center', justifyContent: 'center' }}>
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: 'absolute', width: 104, height: 104, borderRadius: 52,
                    borderWidth: 1.5, borderColor: gold.border,
                    backgroundColor: hexA(gold.primary, 0.08),
                    animationName: PULSE_RING,
                    animationDuration: '3200ms',
                    animationIterationCount: K < 1 ? 1 : 'infinite',
                    animationTimingFunction: 'ease-in-out',
                  }}
                />
                <Orb size={86} mode="ai" target={0.22} speaking={orbSpeaking} />
              </View>

              <Animated.View style={{
                marginTop: 10,
                animationName: FLOAT_KEYFRAMES,
                animationDuration: '4000ms',
                animationIterationCount: K < 1 ? 1 : 'infinite',
                animationTimingFunction: 'ease-in-out',
              }}>
                <Txt f="display" w={700} s={28} lh={1.15} ls={-0.02} align="center" color={gold.champagne}>
                  {`Give ${asst} superpowers`}
                </Txt>
              </Animated.View>
              <Txt s={14} lh={1.45} align="center" color={night.nightMuted} style={{ marginTop: 6, maxWidth: 320 }}>
                Billed per second of real AI talk time. Silent spam blocking is 100% free and unlimited on every plan.
              </Txt>
            </View>
          </Rise>

          {/* Current Plan & Live Per-Second Usage Meter */}
          <Rise i={1}>
            <View
              testID="plan-usage-card"
              style={{
                borderRadius: 24,
                padding: 16,
                backgroundColor: hexA(gold.obsidian2, 0.92),
                borderWidth: 1,
                borderColor: gold.borderSubtle,
                overflow: 'hidden',
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{
                    height: 26, paddingHorizontal: 10, borderRadius: 999,
                    backgroundColor: gold.softDark, borderWidth: 1, borderColor: gold.border,
                    flexDirection: 'row', alignItems: 'center', gap: 5,
                  }}>
                    <Icon name="sparkle" size={12} color={gold.bright} />
                    <Txt s={12} w={700} color={gold.light}>{`${currentDef.name} Plan`}</Txt>
                  </View>
                  {planUsage.topUpMinutes > 0 ? (
                    <Txt s={12} w={600} color={gold.bright}>{`+${planUsage.topUpMinutes}m booster`}</Txt>
                  ) : null}
                </View>
                <Txt f="mono" s={13} w={600} tabular color={gold.champagne}>
                  {`${planUsage.remainingMinutes} of ${planUsage.totalMinutes} mins left`}
                </Txt>
              </View>

              {/* Golden liquid progress bar */}
              <View style={{
                height: 8, borderRadius: 4, backgroundColor: night.night3,
                marginTop: 12, overflow: 'hidden',
              }}>
                <LinearGradient
                  colors={[...gold.buttonGradient]}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={{
                    height: '100%',
                    borderRadius: 4,
                    width: `${Math.max(6, Math.round((1 - usageRatio) * 100))}%`,
                  }}
                />
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: night.nightLine }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt f="mono" s={14} w={600} color={night.nightInk}>{String(planUsage.screenedThisMonth)}</Txt>
                  <Txt s={11} lh={1.3} color={night.nightMuted}>Screened</Txt>
                  <Txt s={10} color={night.nightMuted} style={{ opacity: 0.75 }}>~25s avg</Txt>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt f="mono" s={14} w={600} color={night.nightInk}>{String(planUsage.outboundThisMonth)}</Txt>
                  <Txt s={11} lh={1.3} color={night.nightMuted}>Calls made</Txt>
                  <Txt s={10} color={night.nightMuted} style={{ opacity: 0.75 }}>~45s avg</Txt>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt f="mono" s={14} w={600} color={night.orbThem}>{`${planUsage.spamBlockedThisMonth} · Free`}</Txt>
                  <Txt s={11} lh={1.3} color={night.nightMuted}>Spam blocked</Txt>
                  <Txt s={10} color={night.orbThem} style={{ opacity: 0.85 }}>0m used</Txt>
                </View>
              </View>
            </View>
          </Rise>

          {/* Monthly / Annual Billing Toggle with Save 16% Golden Pill */}
          <Rise i={2}>
            <View style={{
              flexDirection: 'row',
              backgroundColor: gold.obsidian2,
              borderRadius: 999,
              padding: 4,
              marginTop: 18,
              borderWidth: 1,
              borderColor: gold.borderSubtle,
            }}>
              {(['monthly', 'annual'] as const).map(mode => {
                const active = cycle === mode;
                return (
                  <Press
                    key={mode}
                    testID={`cycle-${mode}`}
                    onPress={() => setCycle(mode)}
                    style={{
                      flex: 1,
                      height: 40,
                      borderRadius: 999,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      backgroundColor: active ? gold.velvet2 : 'transparent',
                      borderWidth: active ? 1 : 0,
                      borderColor: gold.border,
                    }}
                  >
                    <Txt s={13} w={600} color={active ? gold.champagne : night.nightMuted}>
                      {mode === 'monthly' ? 'Monthly' : 'Annual'}
                    </Txt>
                    {mode === 'annual' ? (
                      <LinearGradient
                        colors={[...gold.badgeGradient]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 }}
                      >
                        <Txt s={10} w={700} color={gold.inkOnGold}>SAVE 16%</Txt>
                      </LinearGradient>
                    ) : null}
                  </Press>
                );
              })}
            </View>
          </Rise>

          {/* Plan Cards */}
          <View style={{ gap: 14, marginTop: 16 }}>
            {PLANS.map((plan, idx) => (
              <Rise key={plan.id} i={idx + 3}>
                <GoldenPlanCard
                  plan={plan}
                  cycle={cycle}
                  isCurrent={currentPlanId === plan.id && (plan.id === 'starter' || currentCycle === cycle)}
                  isSelected={selectedPlan === plan.id}
                  busy={upgrade.isPending}
                  onSelect={() => setSelectedPlan(plan.id)}
                  onActivate={() => handleActivatePlan(plan)}
                />
              </Rise>
            ))}
          </View>

          {/* Instant Booster Top-Up Packs */}
          <Rise i={7}>
            <View style={{ marginTop: 26 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                <Icon name="bolt" size={16} color={gold.bright} />
                <Txt s={12} w={700} ls={0.08} upper color={gold.light}>Need extra minutes any month?</Txt>
              </View>
              <View style={{ gap: 10 }}>
                {TOPUP_PACKS.map(pack => (
                  <View
                    key={pack.id}
                    testID={`topup-${pack.id}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: 14,
                      borderRadius: 20,
                      backgroundColor: gold.obsidian2,
                      borderWidth: 1,
                      borderColor: gold.borderSubtle,
                      gap: 12,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <Txt f="display" w={600} s={15} color={gold.champagne}>{pack.name}</Txt>
                        {pack.badge ? (
                          <View style={{
                            paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999,
                            backgroundColor: gold.softDark, borderWidth: 1, borderColor: gold.borderSubtle,
                          }}>
                            <Txt s={10} w={600} color={gold.light}>{pack.badge}</Txt>
                          </View>
                        ) : null}
                      </View>
                      <Txt s={12} color={night.nightMuted} style={{ marginTop: 3 }}>
                        {`${pack.callsEstimate} · Billed per second · Rolls over forever`}
                      </Txt>
                    </View>
                    <Press
                      testID={`buy-${pack.id}`}
                      scaleTo={0.95}
                      disabled={topup.isPending}
                      onPress={() => handleBuyTopUp(pack.id, pack.minutes)}
                      style={{
                        height: 38,
                        paddingHorizontal: 14,
                        borderRadius: 12,
                        backgroundColor: gold.velvet2,
                        borderWidth: 1,
                        borderColor: gold.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Txt f="display" w={700} s={13} color={gold.light}>{`+ ₹${pack.priceInr}`}</Txt>
                    </Press>
                  </View>
                ))}
              </View>
            </View>
          </Rise>

          {/* How per-second call math works */}
          <Rise i={8}>
            <View style={{
              marginTop: 24,
              padding: 16,
              borderRadius: 22,
              backgroundColor: hexA(gold.obsidian2, 0.8),
              borderWidth: 1,
              borderColor: night.nightLine,
              gap: 8,
            }}>
              <Txt f="display" w={600} s={14} color={gold.champagne}>Why your minutes go 3× further</Txt>
              <Txt s={12} lh={1.45} color={night.nightMuted}>
                • <Txt s={12} w={600} color={night.nightInk}>Silent Spam Shield (0 sec):</Txt> Known spam numbers are blocked before any AI talk time is used.
              </Txt>
              <Txt s={12} lh={1.45} color={night.nightMuted}>
                • <Txt s={12} w={600} color={night.nightInk}>Incoming Screening (~20–25 sec):</Txt> {`${asst} finds out who is calling and why in under half a minute — so 100 mins covers ~150+ screened calls.`}
              </Txt>
              <Txt s={12} lh={1.45} color={night.nightMuted}>
                • <Txt s={12} w={600} color={night.nightInk}>Outbound Errands (~45–60 sec):</Txt> Checking medicine stock, booking a table, or reminding family takes under 1 minute.
              </Txt>
              <LockLine
                label="AI disclosure first, hold-to-confirm, and recording consent are always enforced on every plan."
                style={{ marginTop: 6, marginBottom: 0 }}
              />
            </View>
          </Rise>
        </Pad>
      </ScreenScroll>
    </View>
  );
}

function GoldenPlanCard({
  plan, cycle, isCurrent, isSelected, busy, onSelect, onActivate,
}: {
  plan: PlanDefinition;
  cycle: BillingCycle;
  isCurrent: boolean;
  isSelected: boolean;
  busy: boolean;
  onSelect: () => void;
  onActivate: () => void;
}) {
  const K = useMotionK();
  const isGold = !!plan.golden;
  const price = cycle === 'annual' ? plan.annualMonthlyEqInr : plan.monthlyInr;
  const billedLabel = plan.monthlyInr === 0
    ? 'Free forever'
    : cycle === 'annual'
      ? `Billed ₹${plan.annualInr.toLocaleString('en-IN')}/yr · save ₹${(plan.monthlyInr * 12 - plan.annualInr).toLocaleString('en-IN')}`
      : 'Billed monthly · cancel anytime';

  return (
    <Press
      testID={`plan-card-${plan.id}`}
      scaleTo={0.985}
      onPress={onSelect}
      style={{
        borderRadius: 26,
        overflow: 'hidden',
        borderWidth: plan.recommended || isSelected ? 1.8 : 1,
        borderColor: plan.recommended
          ? gold.bright
          : isSelected
            ? gold.primary
            : isGold
              ? gold.border
              : night.nightLine,
        boxShadow: plan.recommended
          ? '0 14px 40px rgba(232,157,40,0.22), 0 2px 10px rgba(0,0,0,0.5)'
          : '0 8px 24px rgba(0,0,0,0.35)',
      }}
    >
      <LinearGradient
        colors={
          plan.recommended
            ? ['#2A1D07', '#191306', '#0F1B18']
            : isGold
              ? ['#1F1708', '#13120B', '#0E1916']
              : [gold.obsidian2, gold.obsidian2, '#0B1513']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: 18 }}
      >
        {/* Soft, faded diagonal golden sheen gliding across the recommended Pro Gold card */}
        {plan.recommended ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: -90,
              bottom: -90,
              width: 240,
              animationName: SHIMMER_KEYFRAMES,
              animationDuration: '5200ms',
              animationIterationCount: K < 1 ? 1 : 'infinite',
              animationTimingFunction: 'ease-in-out',
            }}
          >
            <LinearGradient
              colors={[...gold.shimmerGradient]}
              locations={[...gold.shimmerLocations]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ flex: 1 }}
            />
          </Animated.View>
        ) : null}

        {/* Card header: Name + Badge + Price */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Txt f="display" w={700} s={20} color={isGold ? gold.champagne : night.nightInk}>
                {plan.name}
              </Txt>
              <LinearGradient
                colors={plan.recommended ? [...gold.badgeGradient] : isGold ? ['#3A2A0E', '#291D08'] : [night.night3, night.night3]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 999,
                  borderWidth: plan.recommended ? 0 : 1,
                  borderColor: isGold ? gold.border : night.nightLine,
                }}
              >
                <Txt s={11} w={700} color={plan.recommended ? gold.inkOnGold : isGold ? gold.light : night.nightMuted}>
                  {isCurrent ? 'CURRENT PLAN' : plan.badge.toUpperCase()}
                </Txt>
              </LinearGradient>
            </View>
            <Txt s={13} lh={1.35} color={night.nightMuted} style={{ marginTop: 4 }}>
              {plan.tagline}
            </Txt>
          </View>

          <View style={{ alignItems: 'flex-end' }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <Txt f="display" w={700} s={24} tabular color={isGold ? gold.light : night.nightInk}>
                {price === 0 ? '₹0' : `₹${price.toLocaleString('en-IN')}`}
              </Txt>
              {price > 0 ? <Txt s={12} color={night.nightMuted}>/mo</Txt> : null}
            </View>
            <Txt s={11} color={isGold ? gold.bright : night.nightMuted} style={{ marginTop: 2 }}>
              {plan.totalCallsEstimate}
            </Txt>
          </View>
        </View>

        <Txt s={11} color={night.nightMuted} style={{ marginTop: 4 }}>{billedLabel}</Txt>

        {/* Call quota summary pills */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          <View style={{
            paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12,
            backgroundColor: isGold ? hexA(gold.primary, 0.14) : night.night3,
            borderWidth: 1, borderColor: isGold ? gold.borderSubtle : night.nightLine,
          }}>
            <Txt s={11} w={700} color={isGold ? gold.light : night.nightInk}>
              {`${plan.aiMinutesPerMonth} AI mins / mo`}
            </Txt>
          </View>
          <View style={{
            paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12,
            backgroundColor: night.night3, borderWidth: 1, borderColor: night.nightLine,
          }}>
            <Txt s={11} w={600} color={night.nightInk}>{plan.screenedCallsLabel}</Txt>
          </View>
          <View style={{
            paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12,
            backgroundColor: night.night3, borderWidth: 1, borderColor: night.nightLine,
          }}>
            <Txt s={11} w={600} color={night.nightInk}>{plan.outboundCallsLabel}</Txt>
          </View>
        </View>

        {/* Feature checklist */}
        <View style={{ gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: isGold ? gold.borderSubtle : night.nightLine }}>
          {plan.highlights.map((feat, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9 }}>
              <View style={{
                width: 18, height: 18, borderRadius: 9, marginTop: 1,
                backgroundColor: isGold ? hexA(gold.primary, 0.2) : night.night3,
                alignItems: 'center', justifyContent: 'center',
              }}>
                <Icon name="check" size={12} color={isGold ? gold.bright : night.orbThem} />
              </View>
              <Txt s={13} lh={1.4} color={night.nightInk} style={{ flex: 1 }}>{feat}</Txt>
            </View>
          ))}
        </View>

        {/* Action CTA button */}
        <Press
          testID={`activate-${plan.id}`}
          scaleTo={0.97}
          disabled={busy || isCurrent}
          onPress={onActivate}
          style={{
            marginTop: 16,
            height: 48,
            borderRadius: 16,
            overflow: 'hidden',
            opacity: busy ? 0.6 : 1,
          }}
        >
          {isGold && !isCurrent ? (
            <LinearGradient
              colors={[...gold.buttonGradient]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              <Icon name="crown" size={16} color={gold.inkOnGold} />
              <Txt f="display" w={700} s={15} color={gold.inkOnGold}>
                {`Upgrade to ${plan.name}`}
              </Txt>
            </LinearGradient>
          ) : (
            <View style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              backgroundColor: isCurrent ? night.night3 : hexA(gold.primary, 0.18),
              borderWidth: 1,
              borderColor: isCurrent ? night.nightLine : gold.border,
              borderRadius: 16,
            }}>
              <Icon name={isCurrent ? 'check' : 'sparkle'} size={15} color={isCurrent ? night.nightMuted : gold.light} />
              <Txt f="display" w={600} s={14} color={isCurrent ? night.nightMuted : gold.champagne}>
                {isCurrent
                  ? 'Active plan'
                  : plan.monthlyInr === 0
                    ? 'Switch to Starter'
                    : `Choose ${plan.name} · ₹${price}/mo`}
              </Txt>
            </View>
          )}
        </Press>
      </LinearGradient>
    </Press>
  );
}
