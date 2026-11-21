"use client";

import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { useId, useRef } from "react";
import { useFluidHover, useRegisterFluidHoverItem } from "@/hooks/use-fluid-hover";
import { spring } from "@/lib/springs";
import { FluidHoverHighlight } from "./fluid-hover-highlight";

export const organizerSections = ["Offerings", "Rooms", "Presenters", "Imports & history"] as const;
export type OrganizerSection = (typeof organizerSections)[number];

function SectionButton({ label, index, active, choose, registerItem }: {
  label: OrganizerSection;
  index: number;
  active: boolean;
  choose: (label: OrganizerSection) => void;
  registerItem: ReturnType<typeof useFluidHover>["registerItem"];
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useRegisterFluidHoverItem(registerItem, index, ref);
  return (
    <button type="button" ref={ref} aria-pressed={active} onClick={() => choose(label)}>
      {active && <motion.span aria-hidden className="absolute inset-0 rounded-ia-control border border-ia-accent-line bg-ia-tint" layoutId="selection"
        initial={false} transition={spring.moderate} />}
      <span className="relative">{label}</span>
    </button>
  );
}

export function OrganizerSections({ active, choose }: {
  active: OrganizerSection;
  choose: (label: OrganizerSection) => void;
}) {
  const layoutId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const hover = useFluidHover(ref, { axis: "xy", gapClick: false });

  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id={layoutId}>
        <nav aria-label="Organizer sections">
          <div className="admin-tabs" ref={ref} {...hover.handlers}>
            <FluidHoverHighlight hover={hover} className="section-hover" />
            {organizerSections.map((label, index) => (
              <SectionButton key={label} label={label} index={index} active={active === label}
                choose={choose} registerItem={hover.registerItem} />
            ))}
          </div>
        </nav>
      </LayoutGroup>
    </MotionConfig>
  );
}
