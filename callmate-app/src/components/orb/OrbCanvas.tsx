/**
 * The voice orb, ported from the prototype's canvas `orb()`/`draw()` to Skia.
 * State advances in a Reanimated frame callback (UI thread on native) and every shape is a derived
 * value, so React never re-renders per frame.
 */
import { useEffect } from 'react';
import { Canvas, Circle, Group, Path, RadialGradient, Rect, Skia, TwoPointConicalGradient, vec } from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { orbColor, type OrbMode } from '@callmate/shared';
import type { OrbProps } from './types';

function rgba(hex: string, a: number) {
  'worklet';
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}

export default function OrbCanvas({ size, mode = 'idle', target = 0.12, speaking = false, rings = false, reducedMotion = false }: OrbProps) {
  const t = useSharedValue(Math.random() * 10);
  const level = useSharedValue(0.12);
  const sz = useSharedValue(size);
  const tgt = useSharedValue(target);
  const talking = useSharedValue(speaking);
  const ringsOn = useSharedValue(rings);
  const col = useSharedValue<string>(orbColor[mode as OrbMode] ?? orbColor.ai);

  useEffect(() => { sz.value = size; }, [size, sz]);
  useEffect(() => { tgt.value = target; }, [target, tgt]);
  useEffect(() => { talking.value = speaking; }, [speaking, talking]);
  useEffect(() => { ringsOn.value = rings; }, [rings, ringsOn]);
  useEffect(() => { col.value = orbColor[mode as OrbMode] ?? orbColor.ai; }, [mode, col]);

  useFrameCallback(info => {
    // The prototype steps per animation frame; scale by elapsed time so 90/120 Hz screens match 60 Hz.
    const f = Math.min(4, (info.timeSincePreviousFrame ?? 16.667) / 16.667);
    t.value += (reducedMotion ? 0.004 : 0.016) * f;
    const tt = t.value;
    const talk = talking.value ? 0.25 + 0.35 * Math.abs(Math.sin(tt * 9.3) * Math.sin(tt * 3.7)) : 0;
    level.value += (tgt.value + talk - level.value) * (1 - Math.pow(1 - 0.14, f));
  });

  const c = size / 2, R = size * 0.27;

  const glow = useDerivedValue(() => [rgba(col.value, 0.28 + level.value * 0.35), rgba(col.value, 0)]);

  const blob = (k: number) => () => {
    'worklet';
    const center = sz.value / 2, rad = sz.value * 0.27;
    const amp = (0.035 + level.value * 0.17) * (1 - k * 0.22), rr = rad * (1.08 - k * 0.16), tt = t.value;
    const p = Skia.PathBuilder.Make();
    for (let i = 0; i <= 80; i++) {
      const a = (i / 80) * Math.PI * 2;
      const r = rr * (1 + amp * (Math.sin(a * 3 + tt * (1.4 + k * 0.5) + k * 2) * 0.6 + Math.sin(a * 5 - tt * (1.1 + k * 0.35)) * 0.4));
      const x = center + Math.cos(a) * r, y = center + Math.sin(a) * r;
      if (i) p.lineTo(x, y); else p.moveTo(x, y);
    }
    p.close();
    return p.build();
  };
  const b0 = useDerivedValue(blob(0));
  const b1 = useDerivedValue(blob(1));
  const b2 = useDerivedValue(blob(2));
  const fill0 = useDerivedValue(() => rgba(col.value, 0.22));
  const fill1 = useDerivedValue(() => rgba(col.value, 0.5));
  const hl = useDerivedValue(() => ['rgba(255,255,255,0.95)', rgba(col.value, 1), rgba(col.value, 0.85)]);


  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Rect x={0} y={0} width={size} height={size}>
        <RadialGradient c={vec(c, c)} r={size / 2} colors={glow} positions={[(R * 0.3) / (size / 2), 1]} />
      </Rect>
      {[0, 1, 2].map(j => <Ring key={j} j={j} c={c} R={R} t={t} col={col} on={ringsOn} />)}
      <Path path={b0} color={fill0} />
      <Path path={b1} color={fill1} />
      <Group>
        <Path path={b2}>
          <TwoPointConicalGradient
            start={vec(c - R * 0.3, c - R * 0.35)} startR={R * 0.05}
            end={vec(c, c)} endR={R * (1.08 - 2 * 0.16) * 1.1}
            colors={hl} positions={[0, 0.35, 1]}
          />
        </Path>
      </Group>
    </Canvas>
  );
}

function Ring({ j, c, R, t, col, on }: { j: number; c: number; R: number; t: SharedValue<number>; col: SharedValue<string>; on: SharedValue<boolean> }) {
  const r = useDerivedValue(() => R * (1 + ((t.value * 0.45 + j / 3) % 1) * 0.85));
  const color = useDerivedValue(() => (on.value ? rgba(col.value, (1 - ((t.value * 0.45 + j / 3) % 1)) * 0.45) : 'rgba(0,0,0,0)'));
  return <Circle cx={c} cy={c} r={r} color={color} style="stroke" strokeWidth={1.5} />;
}
