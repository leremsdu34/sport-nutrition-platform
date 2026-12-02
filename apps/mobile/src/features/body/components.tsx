import { daysBetween, type TrendPoint } from '@tandem/body-composition-engine';
import { weightToDisplay, type UnitSystem } from '@tandem/domain';
import { Text, semantic } from '@tandem/ui';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { fr } from '@/features/sport/format';
import { shortDate } from '@/features/sport/labels';

import { weightText, weightUnit } from './labels';

const HEIGHT = 180;
const PAD = { top: 10, bottom: 10 };

/**
 * Courbe du poids : pesées du jour en points, tendance lissée en trait, cible en pointillés.
 * Les axes restent en texte (lisibles par les lecteurs d'écran) ; couleurs des jetons.
 */
export function WeightChart({
  points,
  from,
  to,
  units,
  targetKg,
}: {
  points: readonly TrendPoint[];
  from: string;
  to: string;
  units: UnitSystem;
  targetKg?: number | null;
}) {
  const scheme = useThemeScheme();
  const [width, setWidth] = useState(0);
  const pts = points.filter((p) => p.date >= from && p.date <= to);
  if (pts.length === 0) return null;

  const values = pts.flatMap((p) => [p.weightKg, p.trendKg]);
  // La cible n'élargit l'échelle que si elle reste proche (sinon la courbe serait écrasée).
  const lo0 = Math.min(...values);
  const hi0 = Math.max(...values);
  const showTarget = targetKg != null && targetKg >= lo0 - 3 && targetKg <= hi0 + 3;
  const lo = Math.floor(Math.min(lo0, showTarget ? (targetKg as number) : lo0) - 0.5);
  const hi = Math.ceil(Math.max(hi0, showTarget ? (targetKg as number) : hi0) + 0.5);
  const span = Math.max(1, daysBetween(from, to));
  const x = (d: string) => (daysBetween(from, d) / span) * Math.max(1, width - 8) + 4;
  const y = (kg: number) => PAD.top + ((hi - kg) / (hi - lo)) * (HEIGHT - PAD.top - PAD.bottom);
  const trendPath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.date).toFixed(1)} ${y(p.trendKg).toFixed(1)}`)
    .join(' ');
  const mid = (lo + hi) / 2;
  const last = pts[pts.length - 1] as TrendPoint;
  const first = pts[0] as TrendPoint;
  const label =
    `Poids du ${shortDate(first.date)} au ${shortDate(last.date)} : tendance de ` +
    `${weightText(first.trendKg, units)} à ${weightText(last.trendKg, units)}, ` +
    `${pts.length} pesée${pts.length > 1 ? 's' : ''}` +
    (showTarget ? `, cible ${weightText(targetKg as number, units)}` : '');

  return (
    <View accessible accessibilityLabel={label} className="gap-s4">
      <View className="flex-row gap-s8">
        <View className="justify-between py-[4px]" style={{ height: HEIGHT }}>
          {[hi, mid, lo].map((v) => (
            <Text key={v} variant="label" className="text-ink-2">
              {fr(weightToDisplay(v, units), 1)}
            </Text>
          ))}
        </View>
        <View className="flex-1" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {width > 0 ? (
            <Svg width={width} height={HEIGHT}>
              {[hi, mid, lo].map((v) => (
                <Line
                  key={v}
                  x1={0}
                  x2={width}
                  y1={y(v)}
                  y2={y(v)}
                  stroke={semantic.line[scheme]}
                  strokeWidth={1}
                />
              ))}
              {showTarget ? (
                <Line
                  x1={0}
                  x2={width}
                  y1={y(targetKg as number)}
                  y2={y(targetKg as number)}
                  stroke={semantic.ok[scheme]}
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                />
              ) : null}
              {pts.map((p) => (
                <Circle
                  key={p.date}
                  cx={x(p.date)}
                  cy={y(p.weightKg)}
                  r={2.5}
                  fill={semantic['ink-2'][scheme]}
                  opacity={0.45}
                />
              ))}
              <Path
                d={trendPath}
                stroke={semantic.sport[scheme]}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="none"
              />
              <Circle
                cx={x(last.date)}
                cy={y(last.trendKg)}
                r={4.5}
                fill={semantic.sport[scheme]}
              />
            </Svg>
          ) : null}
        </View>
      </View>
      <View className="flex-row justify-between pl-[36px]">
        <Text variant="label" className="text-ink-2">
          {shortDate(from)}
        </Text>
        <Text variant="label" className="text-ink-2">
          {shortDate(to)}
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-s12" accessibilityElementsHidden>
        <Legend dot="bg-sport" label="Tendance" />
        <Legend dot="bg-ink-2/50" label={`Pesée (${weightUnit(units)})`} />
        {showTarget ? <Legend dot="bg-ok" label="Cible" /> : null}
      </View>
    </View>
  );
}

function Legend({ dot, label }: { dot: string; label: string }) {
  return (
    <View className="flex-row items-center gap-s4">
      <View className={`h-[8px] w-[8px] rounded-pill ${dot}`} />
      <Text variant="caption">{label}</Text>
    </View>
  );
}
