"use client";

import { useRef, type ReactNode } from "react";
import { motion, useMotionTemplate, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { TextReveal } from "@/components/motion/TextReveal";
import { FadeIn } from "@/components/motion/FadeIn";
import { Counter } from "@/components/motion/Counter";
import { Treatments } from "@/components/sections/home/Treatments";
import { Results } from "@/components/sections/home/Results";
import { skin } from "@/components/skin3d/SkinCanvas";
import { localePath, type Dictionary, type Locale } from "@/i18n";
import { livingCopy } from "./copy";

type P = { dict: Dictionary; locale: Locale };

export function ManifestoLiving({ dict }: { dict: Dictionary }) {
  return (
    <section className="relative py-24 md:py-40">
      <div className="mx-auto grid max-w-[1600px] gap-10 px-5 md:grid-cols-12 md:px-10">
        <div className="md:col-span-4">
          <FadeIn y={12}>
            <p className="eyebrow">{dict.manifesto.eyebrow}</p>
          </FadeIn>
          <div aria-hidden data-skin-stage="manifesto" data-skin-touch className="mx-auto mt-6 aspect-square w-[78%] md:-ml-6 md:mt-10 md:w-full" />
        </div>
        <div className="md:col-span-8 md:pl-6">
          <TextReveal
            as="p"
            text={dict.manifesto.text}
            italic={["paciência", "patience", "sua", "seu", "yours", "todas"]}
            stagger={0.018}
            className="font-display text-balance text-[clamp(1.8rem,3.4vw,3.2rem)] leading-[1.15] text-ink"
          />
          <div className="mt-16 grid grid-cols-3 gap-6 border-t border-ink/10 pt-8">
            {dict.manifesto.stats.map((s, i) => (
              <FadeIn key={s.label} delay={0.1 * i} className="flex flex-col gap-2">
                <Counter value={s.value} className="font-display text-[clamp(2rem,4vw,3.6rem)] leading-none text-ink" />
                <span className="text-sm text-mute">{s.label}</span>
              </FadeIn>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Pointing at a treatment changes what the skin is doing in the panel. */
export function TreatmentsLiving({ dict, locale }: P) {
  return <Treatments dict={dict} locale={locale} live onActive={skin.focus} />;
}

/** The 3D skin mirrors the slider: untreated on the left, cared for on the right. */
export function ResultsLiving({ dict }: { dict: Dictionary }) {
  return <Results dict={dict} live onPosition={skin.split} />;
}

/**
 * Section borders that behave like cream: the edge sags or bulges with the
 * speed of the scroll and settles when it stops.
 */
export function Poured({ color, children }: { color: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const { scrollY } = useScroll();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start start"] });
  const speed = useSpring(useVelocity(scrollY), { stiffness: 70, damping: 11, mass: 0.7 });
  const push = useTransform(speed, [-2600, 0, 2600], still ? [0, 0, 0] : [-52, 0, 52]);
  const rest = useTransform(scrollYProgress, [0, 0.75, 1], [44, 20, 0]);
  const a = useTransform(() => Math.min(59, 60 - rest.get() - push.get() * 0.9));
  const b = useTransform(() => Math.min(59, 56 - rest.get() * 0.15 - push.get() * 0.5));
  const d = useMotionTemplate`M0 121 L0 60 C 22 ${a}, 34 ${a}, 52 ${b} S 84 ${b}, 100 60 L100 121 Z`;
  return (
    <div ref={ref} className="relative">
      {/* painted under the 3D canvas, so the skin can cross from one section to the next */}
      <div aria-hidden className="absolute inset-0 -z-20" style={{ background: color }} />
      <svg aria-hidden viewBox="0 0 100 120" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 top-[-59px] -z-20 h-[120px] w-full overflow-visible">
        <motion.path d={d} fill={color} />
      </svg>
      {children}
    </div>
  );
}

/** The last word: the same skin, healed, filling the screen. */
export function ClosingLiving({ locale, dict }: P) {
  const copy = livingCopy[locale];
  return (
    <section data-skin-touch className="relative h-[130svh] md:h-[150svh]">
      <div className="sticky top-0 flex h-svh flex-col items-center overflow-hidden px-5 pt-[14svh] text-center">
        <div aria-hidden data-skin-stage="closing" className="pointer-events-none absolute inset-x-0 bottom-[-6%] top-[46%]" />
        <h2 className="font-display relative text-[clamp(2.8rem,8vw,7.5rem)] leading-[0.95] text-ink">
          <TextReveal as="span" text={copy.closing[0]} className="block" />
          <TextReveal as="span" text={copy.closing[1]} className="display-italic block text-rose-deep" />
        </h2>
        <FadeIn delay={0.2} className="relative mt-6 flex flex-col items-center gap-8">
          <p className="max-w-md text-pretty text-base leading-relaxed text-ink-soft md:text-lg">{copy.closingText}</p>
          <Button href={localePath(locale, "/agendar")} size="lg" icon>
            {dict.hero.ctaPrimary}
          </Button>
        </FadeIn>
      </div>
    </section>
  );
}
