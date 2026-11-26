"use client";

import { AnimatePresence, motion, type Variants } from "motion/react";
import { cn } from "@/lib/utils";

const roll: Variants = {
  enter: (direction: number) => ({ y: direction > 0 ? "100%" : "-100%", opacity: 0 }),
  center: { y: "0%", opacity: 1 },
  exit: (direction: number) => ({ y: direction > 0 ? "-100%" : "100%", opacity: 0 }),
};

/**
 * Text that rolls like a ticker board when it changes: the old value slides
 * out and the new one slides in. `direction` 1 rolls upwards, -1 downwards.
 *
 * Both values share one grid cell while they pass, so nothing around them
 * moves. The clip box reaches a little above and below the line (cancelled out
 * by negative margins) so tall digits and descenders are never cut off.
 * Inside MotionConfig reducedMotion="user", the slide is dropped for visitors
 * who ask for less motion and the values simply cross-fade.
 */
export function TickerValue({
  value,
  direction = 1,
  className,
}: {
  value: string;
  direction?: number;
  className?: string;
}) {
  return (
    <span className={cn("-my-[0.15em] inline-grid overflow-hidden py-[0.15em]", className)}>
      <AnimatePresence initial={false} custom={direction}>
        <motion.span
          key={value}
          custom={direction}
          variants={roll}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.34, ease: [0.2, 0.8, 0.2, 1] }}
          className="col-start-1 row-start-1"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
