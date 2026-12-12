import { daysBetween } from '@tandem/body-composition-engine';
import { Text, semantic, type SemanticColor } from '@tandem/ui';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

import { niceScale, smoothed, type DatedValue } from './body';

const FONT = 'Archivo_500Medium';
const AXIS_W = 34;
const DATE_H = 34;

/** « 08/12 » : jour et mois d'un relevé, sous son point. */
const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Courbe par points (refonte Progression du 12/12/2026) : le trait relie chaque relevé réel,
 * chaque point porte sa date, l'échelle se resserre sur les valeurs. La tendance lissée et la
 * cible sont des lignes de fond, en option.
 */
export function PointsChart({
  points,
  format,
  label,
  tone = 'energy',
  target = null,
  targetLabel,
  showTrend = false,
  height = 200,
}: {
  points: readonly DatedValue[];
  format: (v: number) => string;
  label: string;
  tone?: SemanticColor;
  target?: number | null;
  targetLabel?: string;
  showTrend?: boolean;
  height?: number;
}) {
  const scheme = useThemeScheme();
  const [width, setWidth] = useState(0);
  if (points.length === 0) return null;

  const color = semantic[tone][scheme];
  const muted = semantic['ink-2'][scheme];
  const line = semantic.line[scheme];
  const values = points.map((p) => p.value);
  // La cible n'entre dans l'échelle que si elle reste proche, sinon la courbe serait écrasée.
  const spread = Math.max(...values) - Math.min(...values) || 1;
  const showTarget =
    target != null &&
    target >= Math.min(...values) - spread * 1.5 &&
    target <= Math.max(...values) + spread * 1.5;
  const scale = niceScale(showTarget ? [...values, target] : values);
  const top = 12;
  const bottom = height - DATE_H;
  const plotW = Math.max(1, width - AXIS_W - 10);
  const first = points[0] as DatedValue;
  const last = points[points.length - 1] as DatedValue;
  const span = daysBetween(first.date, last.date);
  const x = (d: string) =>
    AXIS_W + (span === 0 ? plotW / 2 : (daysBetween(first.date, d) / span) * plotW);
  const y = (v: number) => top + ((scale.hi - v) / (scale.hi - scale.lo)) * (bottom - top);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.value)}`).join(' ');
  const area = `${x(first.date)},${bottom} ${points.map((p) => `${x(p.date)},${y(p.value)}`).join(' ')} ${x(last.date)},${bottom}`;
  const trend = showTrend && points.length > 2 ? smoothed(points) : null;
  // Toutes les dates quand la place le permet ; sinon une sur n, la dernière toujours.
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(plotW / 22))));
  const a11y =
    `${label} : ${points.length} relevé${points.length > 1 ? 's' : ''}, ` +
    `de ${format(first.value)} le ${dayMonth(first.date)} à ${format(last.value)} le ${dayMonth(last.date)}` +
    (showTarget ? `, cible ${format(target)}` : '');

  return (
    <View
      accessible
      accessibilityLabel={a11y}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height }}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {scale.ticks.map((t) => (
            <Line key={`l${t}`} x1={AXIS_W} x2={width - 4} y1={y(t)} y2={y(t)} stroke={line} />
          ))}
          {scale.ticks.map((t) => (
            <SvgText
              key={`t${t}`}
              x={AXIS_W - 6}
              y={y(t) + 4}
              fontSize={10.5}
              fontFamily={FONT}
              fill={muted}
              textAnchor="end"
            >
              {format(t).replace(/\s.*$/, '')}
            </SvgText>
          ))}
          {showTarget ? (
            <>
              <Line
                x1={AXIS_W}
                x2={width - 4}
                y1={y(target)}
                y2={y(target)}
                stroke={semantic.nutrition[scheme]}
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
              <SvgText
                x={width - 4}
                y={y(target) - 5}
                fontSize={10.5}
                fontFamily={FONT}
                fill={semantic.nutrition[scheme]}
                textAnchor="end"
              >
                {targetLabel ?? `cible ${format(target)}`}
              </SvgText>
            </>
          ) : null}
          {points.length > 1 ? <Polygon points={area} fill={color} opacity={0.08} /> : null}
          {trend ? (
            <Path
              d={trend.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.value)}`).join(' ')}
              stroke={muted}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              fill="none"
            />
          ) : null}
          <Path
            d={path}
            stroke={color}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="none"
          />
          {points.map((p, i) => {
            const isLast = i === points.length - 1;
            return (
              <Circle
                key={p.date}
                cx={x(p.date)}
                cy={y(p.value)}
                r={isLast ? 5 : 3.5}
                fill={semantic.surface[scheme]}
                stroke={color}
                strokeWidth={2}
              />
            );
          })}
          {points.map((p, i) =>
            i % every === 0 || i === points.length - 1 ? (
              <SvgText
                key={`d${p.date}`}
                x={x(p.date) + 3}
                y={bottom + 12}
                fontSize={9.5}
                fontFamily={FONT}
                fill={muted}
                textAnchor="end"
                transform={`rotate(-45, ${x(p.date) + 3}, ${bottom + 12})`}
              >
                {dayMonth(p.date)}
              </SvgText>
            ) : null,
          )}
          <SvgText
            x={Math.min(x(last.date), width - 4)}
            y={y(last.value) - 10}
            fontSize={11.5}
            fontFamily="Archivo_700Bold"
            fill={color}
            textAnchor="end"
          >
            {format(last.value)}
          </SvgText>
        </Svg>
      ) : null}
    </View>
  );
}

/**
 * Calories par jour : une barre par jour (au-dessus de l'objectif de plus de 5 % : couleur
 * « attention »), la courbe qui relie les jours notés, l'objectif en pointillés.
 */
export function DailyBarsChart({
  days,
  target,
  height = 180,
}: {
  days: readonly { date: string; label: string; value: number | null; target: number | null }[];
  target: number | null;
  height?: number;
}) {
  const scheme = useThemeScheme();
  const [width, setWidth] = useState(0);
  const filled = days.filter((d) => d.value != null) as { date: string; value: number }[];
  const max = Math.max(1, ...filled.map((d) => d.value), target ?? 0);
  const step = max > 3000 ? 1000 : 500;
  const hi = Math.ceil((max * 1.08) / step) * step;
  const ticks = Array.from({ length: hi / step + 1 }, (_, i) => i * step);
  const top = 10;
  const bottom = height - 22;
  const plotW = Math.max(1, width - AXIS_W - 4);
  const bw = plotW / Math.max(1, days.length);
  const cx = (i: number) => AXIS_W + i * bw + bw / 2;
  const y = (v: number) => top + ((hi - v) / hi) * (bottom - top);
  const muted = semantic['ink-2'][scheme];
  const linePts = days
    .map((d, i) => (d.value != null ? `${cx(i)},${y(d.value)}` : null))
    .filter(Boolean)
    .join(' ');
  const labelEvery = Math.max(1, Math.ceil(days.length / Math.max(1, Math.floor(plotW / 26))));
  const a11y = `Calories par jour : ${filled.map((d) => `${dayMonth(d.date)} ${Math.round(d.value)} kcal`).join(', ') || 'aucun jour noté'}`;

  return (
    <View
      accessible
      accessibilityLabel={a11y}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height }}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {ticks.map((t) => (
            <Line
              key={`l${t}`}
              x1={AXIS_W}
              x2={width - 4}
              y1={y(t)}
              y2={y(t)}
              stroke={semantic.line[scheme]}
            />
          ))}
          {ticks.map((t) => (
            <SvgText
              key={`t${t}`}
              x={AXIS_W - 6}
              y={y(t) + 4}
              fontSize={10}
              fontFamily={FONT}
              fill={muted}
              textAnchor="end"
            >
              {t.toLocaleString('fr-FR')}
            </SvgText>
          ))}
          {days.map((d, i) =>
            d.value != null && d.value > 0 ? (
              <Rect
                key={d.date}
                x={cx(i) - bw * 0.3}
                y={y(d.value)}
                width={bw * 0.6}
                height={bottom - y(d.value)}
                rx={Math.min(6, bw * 0.2)}
                fill={
                  d.target != null && d.value > d.target * 1.05
                    ? semantic.warn[scheme]
                    : semantic.nutrition[scheme]
                }
                opacity={0.55}
              />
            ) : null,
          )}
          {filled.length > 1 ? (
            <Path
              d={`M${linePts.split(' ').join(' L')}`}
              stroke={semantic.nutrition[scheme]}
              strokeWidth={2}
              fill="none"
            />
          ) : null}
          {days.map((d, i) =>
            d.value != null ? (
              <Circle
                key={`c${d.date}`}
                cx={cx(i)}
                cy={y(d.value)}
                r={3}
                fill={semantic.nutrition[scheme]}
              />
            ) : null,
          )}
          {target != null ? (
            <Line
              x1={AXIS_W}
              x2={width - 4}
              y1={y(target)}
              y2={y(target)}
              stroke={semantic.ink[scheme]}
              strokeOpacity={0.5}
              strokeDasharray="5 4"
            />
          ) : null}
          {days.map((d, i) =>
            i % labelEvery === 0 ? (
              <SvgText
                key={`x${d.date}`}
                x={cx(i)}
                y={height - 6}
                fontSize={10.5}
                fontFamily={FONT}
                fill={muted}
                textAnchor="middle"
              >
                {d.label}
              </SvgText>
            ) : null,
          )}
        </Svg>
      ) : null}
    </View>
  );
}

/** Petite légende sous un graphique. */
export function ChartLegend({ items }: { items: { dot: string; label: string }[] }) {
  return (
    <View className="flex-row flex-wrap gap-s12" accessibilityElementsHidden>
      {items.map((i) => (
        <View key={i.label} className="flex-row items-center gap-s4">
          <View className={`h-[8px] w-[8px] rounded-pill ${i.dot}`} />
          <Text variant="caption">{i.label}</Text>
        </View>
      ))}
    </View>
  );
}
