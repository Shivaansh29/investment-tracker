"use client";

import { useRef, useState } from "react";
import { MotionConfig, motion, useInView } from "motion/react";
import { ASSET_TYPE_COLORS } from "@/components/charts/chart-colors";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { formatDate, formatINRAxisTick, formatINRWhole, formatSignedINR } from "@/lib/format";
import type { AssetType } from "@/lib/types";
import { daysBetween } from "@/lib/returns";
import { cn } from "@/lib/utils";

/**
 * Money put in over time: a step for every purchase, from the first buy to the
 * date of the prices, then a dashed jump to what it is all worth now.
 *
 * Only two things are known for certain, what was paid and when, and today's
 * value. So the line is the money put in, not a guessed price history, and the
 * growth is drawn once, at the end, between the two.
 *
 * Pointing at, focusing or tapping a step shows what was bought. Like the
 * return candles, the read-out replaces hover tooltips so it works the same by
 * touch and keyboard. The line wipes in from left to right the first time the
 * chart is on screen, with each step's dot appearing as the line reaches it.
 */

type Step = {
  date: string;
  /** Money put in on this date. */
  added: number;
  /** All money put in up to and including this date. */
  total: number;
  purchases: Purchase[];
};

const NOW = "now";
const WIPE_SECONDS = 1.4;

/** Money put in (positive) or taken out by a sale (negative) on one date. */
export type Purchase = {
  id: string;
  name: string;
  assetType: AssetType;
  buyDate: string;
  invested: number;
};

function buildSteps(holdings: Purchase[]): Step[] {
  const byDate = new Map<string, Step["purchases"]>();
  for (const h of holdings) {
    byDate.set(h.buyDate, [...(byDate.get(h.buyDate) ?? []), h]);
  }
  let total = 0;
  // ISO dates sort correctly as text
  return [...byDate.keys()].sort().map((date) => {
    const purchases = byDate.get(date)!;
    const added = purchases.reduce((sum, p) => sum + p.invested, 0);
    total += added;
    return { date, added, total, purchases };
  });
}

/** A round axis maximum with 3–5 even steps, leaving headroom above the highest point. */
function niceAxis(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 1, step: 1 };
  const rough = max / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude;
  let top = Math.ceil(max / step) * step;
  if (top - max < step * 0.25) top += step;
  return { top, step };
}

export function InvestedOverTime({
  holdings,
  asOf,
  currentValue,
}: {
  holdings: Purchase[];
  /** The date the prices belong to: the right-hand end of the chart. */
  asOf: string;
  /** What everything is worth on `asOf`. */
  currentValue: number;
}) {
  const steps = buildSteps(holdings);
  const [selected, setSelected] = useState<string>(NOW);
  const plotRef = useRef<HTMLDivElement>(null);
  const inView = useInView(plotRef, { once: true, amount: 0.4 });
  const reduceMotion = usePrefersReducedMotion();
  const shown = inView || reduceMotion;

  const first = steps[0];
  const last = steps.at(-1);
  if (!first || !last) return null;

  const invested = last.total;
  const growth = currentValue - invested;
  const span = Math.max(1, daysBetween(first.date, asOf));
  const { top, step } = niceAxis(Math.max(invested, currentValue));

  // Positions as percentages of the plot. The left inset leaves room for the axis
  // amounts (₹0 would otherwise sit under the first dot); the right one keeps the end dot in.
  const x = (date: string) => 8 + (89 * daysBetween(first.date, date)) / span;
  const y = (value: number) => 100 - (value / top) * 100;

  // The step line, drawn in a 100 x 100 box that stretches to the plot's size
  const line =
    `M ${x(first.date)} 100 ` +
    steps
      .map((s, i) => `V ${y(s.total)} H ${i < steps.length - 1 ? x(steps[i + 1].date) : x(asOf)}`)
      .join(" ");
  const area = `${line} V 100 H ${x(first.date)} Z`;

  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  // A label at each 1 January inside the range
  const firstYear = Number(first.date.slice(0, 4)) + 1;
  const lastYear = Number(asOf.slice(0, 4));
  const years = Array.from(
    { length: Math.max(0, lastYear - firstYear + 1) },
    (_, i) => firstYear + i,
  );

  const pick = steps.find((s) => s.date === selected);
  const isGain = growth >= 0;
  // How far along the wipe each point is reached, so its dot appears with the line
  const delayAt = (date: string) => (reduceMotion ? 0 : (WIPE_SECONDS * x(date)) / 100);

  const summary = `Money put in rose from ${formatINRWhole(first.added)} on ${formatDate(first.date)} to ${formatINRWhole(invested)} by ${formatDate(last.date)}, over ${steps.length} ${steps.length === 1 ? "date" : "dates"}. On ${formatDate(asOf)} it was worth ${formatINRWhole(currentValue)}.`;

  return (
    // reducedMotion="user": the dots appear without popping in for visitors who ask for less motion
    <MotionConfig reducedMotion="user">
      <figure className="space-y-4">
        {/* Read-out: the selected purchase, or what it is all worth now */}
        <dl className="border-line grid grid-cols-[1fr_auto] items-end gap-x-6 gap-y-1 border-b pb-3">
          {pick ? (
            <>
              <div className="min-w-0">
                <dt className="sr-only">Purchase</dt>
                <dd className="truncate text-lg font-medium">
                  {pick.purchases.map((p) => p.name).join(", ")}
                </dd>
                <dd className="text-muted-foreground text-sm tabular-nums">
                  {formatDate(pick.date)}, {formatINRWhole(Math.abs(pick.added))}{" "}
                  {pick.added < 0 ? "taken out" : "put in"}
                </dd>
              </div>
              <div className="text-right">
                <dt className="sr-only">Total put in by then</dt>
                <dd className="type-condensed text-4xl leading-none font-bold tabular-nums">
                  {formatINRWhole(pick.total)}
                </dd>
                <dd className="text-muted-foreground text-sm">put in by then</dd>
              </div>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <dt className="sr-only">Now</dt>
                <dd className="truncate text-lg font-medium">Worth now</dd>
                <dd className="text-muted-foreground text-sm tabular-nums">
                  {formatDate(asOf)}, from {formatINRWhole(invested)} put in
                </dd>
              </div>
              <div className="text-right">
                <dt className="sr-only">Current value</dt>
                <dd className="type-condensed text-bullion text-4xl leading-none font-bold tabular-nums">
                  {formatINRWhole(currentValue)}
                </dd>
                <dd className={cn("text-sm tabular-nums", isGain ? "text-gain" : "text-loss")}>
                  {formatSignedINR(growth)} {isGain ? "growth" : "lost"}
                </dd>
              </div>
            </>
          )}
        </dl>

        <p className="sr-only">{summary}</p>

        {/* The plot. Room on top keeps the highest gridline label clear of the read-out. */}
        <div ref={plotRef} className="relative mt-8 h-60 sm:h-72">
          {/* Gridlines with their amounts */}
          <div aria-hidden>
            {ticks.map((t) => (
              <div
                key={t}
                className={cn(
                  "absolute inset-x-0 border-t",
                  t === 0 ? "border-line" : "border-line/60",
                )}
                style={{ top: `${y(t)}%` }}
              >
                <span className="text-muted-foreground absolute left-0 -translate-y-full pb-0.5 text-xs tabular-nums">
                  {formatINRAxisTick(t, top)}
                </span>
              </div>
            ))}
          </div>

          {/* Line and area, revealed by a left-to-right wipe */}
          <motion.div
            aria-hidden
            className="absolute inset-0"
            initial={{ clipPath: "inset(0 100% 0 0)" }}
            animate={{ clipPath: shown ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)" }}
            transition={{ duration: reduceMotion ? 0 : WIPE_SECONDS, ease: "linear" }}
          >
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="size-full overflow-visible"
            >
              <path d={area} className="fill-link/10" />
              <path
                d={line}
                fill="none"
                className="stroke-link"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </motion.div>

          {/* The growth: a dashed jump at the end, from money put in to today's value */}
          {growth !== 0 && (
            <motion.div
              aria-hidden
              className={cn(
                "absolute w-0 -translate-x-1/2 border-l-2 border-dashed",
                isGain ? "border-gain" : "border-loss",
              )}
              style={{
                left: `${x(asOf)}%`,
                top: `${y(Math.max(invested, currentValue))}%`,
                height: `${(Math.abs(growth) / top) * 100}%`,
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: shown ? 1 : 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.4, delay: delayAt(asOf) }}
            />
          )}

          {/* One button per purchase date, at the top of its step */}
          {steps.map((s) => {
            const isSelected = selected === s.date;
            const names = s.purchases.map((p) => p.name).join(", ");
            return (
              <PointButton
                key={s.date}
                left={x(s.date)}
                top={y(s.total)}
                color={ASSET_TYPE_COLORS[s.purchases[0].assetType]}
                selected={isSelected}
                shown={shown}
                delay={delayAt(s.date)}
                label={`${formatDate(s.date)}: ${names}, ${formatINRWhole(Math.abs(s.added))} ${s.added < 0 ? "taken out" : "put in"}, ${formatINRWhole(s.total)} in total`}
                onSelect={() => setSelected(s.date)}
              />
            );
          })}

          {/* Today's value, in gold: gold marks where you are */}
          <PointButton
            left={x(asOf)}
            top={y(currentValue)}
            color="var(--bullion)"
            selected={selected === NOW}
            shown={shown}
            delay={delayAt(asOf)}
            large
            label={`Worth now, ${formatDate(asOf)}: ${formatINRWhole(currentValue)} from ${formatINRWhole(invested)} put in`}
            onSelect={() => setSelected(NOW)}
          />
        </div>

        {/* Years along the bottom */}
        <div aria-hidden className="text-muted-foreground relative h-4 text-xs tabular-nums">
          {years.map((year) => {
            const left = x(`${year}-01-01`);
            return (
              <span key={year} className="absolute -translate-x-1/2" style={{ left: `${left}%` }}>
                {year}
              </span>
            );
          })}
        </div>

        <figcaption className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
          Dots are coloured by asset type. Only what was paid and today&apos;s value are known, not
          the value in between, so the line shows money put in. The dashed line at the end is the{" "}
          {isGain ? "growth" : "loss"} on top of it.
        </figcaption>
      </figure>
    </MotionConfig>
  );
}

/** A 40px tap target centred on a dot of the chart. Selection follows focus, like the candles. */
function PointButton({
  left,
  top,
  color,
  selected,
  shown,
  delay,
  large = false,
  label,
  onSelect,
}: {
  left: number;
  top: number;
  color: string;
  selected: boolean;
  shown: boolean;
  delay: number;
  large?: boolean;
  label: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={selected ? "true" : undefined}
      onPointerEnter={onSelect}
      onFocus={onSelect}
      onClick={onSelect}
      className={cn(
        "absolute flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full",
        // Later dots sit on top, so the selected one is never buried
        selected && "z-10",
      )}
      style={{ left: `${left}%`, top: `${top}%` }}
    >
      <motion.span
        className={cn(
          "block rounded-full",
          large ? "size-4" : "size-3",
          selected ? "outline-foreground outline-2 outline-offset-2" : "ring-background ring-2",
        )}
        style={{ backgroundColor: color }}
        initial={{ scale: 0 }}
        animate={{ scale: shown ? 1 : 0 }}
        transition={{ duration: 0.3, delay, ease: [0.2, 0.8, 0.2, 1] }}
      />
    </button>
  );
}
