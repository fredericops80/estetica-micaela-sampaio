"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { getLenis } from "@/components/providers/SmoothScroll";
import { localePath, type Dictionary, type Locale } from "@/i18n";
import { cn } from "@/lib/utils";
import { livingCopy } from "./copy";

const EASE = [0.16, 1, 0.3, 1] as const;
/** Scroll position (0–1) where each layer is best seen. Matches HERO in engine.ts. */
const LAYER_AT = [0.285, 0.55, 0.745];
const chapterAt = (p: number) => (p < 0.14 ? 0 : p < 0.4 ? 1 : p < 0.64 ? 2 : p < 0.83 ? 3 : 4);

export function HeroLiving({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const ref = useRef<HTMLElement>(null);
  const [chapter, setChapter] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => setChapter(chapterAt(v)));
  const copy = livingCopy[locale];

  const goTo = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const y = el.offsetTop + (el.offsetHeight - window.innerHeight) * LAYER_AT[i];
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(y, { duration: 1.8 });
    else window.scrollTo({ top: y });
  };

  return (
    <section ref={ref} data-skin-track className="relative h-[520vh]" aria-label={dict.hero.eyebrow}>
      <div data-skin-touch className="sticky top-0 h-svh overflow-hidden">
        <div aria-hidden data-skin-stage="hero" className={cn("pointer-events-none absolute inset-x-0 top-[9%] transition-[height] duration-1000 ease-[var(--ease-in-out-quart)] lg:inset-y-0 lg:left-[35%] lg:right-[7%] lg:h-full", chapter === 0 ? "h-[33%] max-lg:[@media(max-height:840px)]:h-[30%]" : "h-[54%]")} />

        {/* Layers, pinned to the block itself: they are the menu of the hero */}
        <nav aria-label={dict.hero.layers.join(", ")} className="hidden lg:block">
          {dict.hero.layers.map((l, i) => {
            const on = chapter === i + 1;
            return (
              <div key={l} data-skin-label={i} className="absolute left-0 top-0 z-20 will-change-transform">
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  data-cursor="hover"
                  aria-current={on ? "step" : undefined}
                  className={cn("group flex -translate-y-1/2 items-center gap-2.5 rounded-full py-2 pl-3 pr-4 transition-colors duration-700 hover:bg-porcelain/90", on ? "bg-porcelain/90" : "bg-porcelain/45")}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full transition-colors duration-500", on ? "bg-rose-deep" : "bg-ink/40")} />
                  <span className={cn("h-px bg-ink/50 transition-all duration-700 ease-[var(--ease-out-expo)] group-hover:w-10", on ? "w-10" : "w-4")} />
                  <span className="font-display text-lg text-ink">{l}</span>
                </button>
              </div>
            );
          })}
        </nav>

        <div className="pointer-events-none relative z-10 mx-auto flex h-full max-w-[1600px] flex-col justify-end px-5 pb-24 max-lg:[@media(max-height:840px)]:pb-7 md:px-10 lg:justify-center lg:pb-16 lg:pt-28">
          <AnimatePresence mode="wait" initial={false}>
            {chapter === 0 ? (
              <motion.div key="open" exit={{ opacity: 0, y: -40, transition: { duration: 0.35 } }}>
                <motion.p className="eyebrow mb-4 flex items-center gap-2 lg:hidden" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.8 }}>
                  <MapPin aria-hidden className="h-3.5 w-3.5 shrink-0 text-rose-deep" strokeWidth={1.5} />
                  {dict.hero.eyebrow}
                </motion.p>
                <h1 className="font-display text-[clamp(3rem,9vw,9rem)] lg:text-[clamp(3rem,min(9vw,calc((100svh-400px)*0.36)),9rem)] leading-[0.92] text-ink">
                  {[dict.hero.line1, dict.hero.line2, dict.hero.line3].map((line, i) => (
                    <span key={line} className="line-mask">
                      <motion.span
                        className={cn("block", i === 1 && "display-italic brand-gradient-text pr-2")}
                        initial={{ y: "105%", rotate: 1.5 }}
                        animate={{ y: 0, rotate: 0 }}
                        transition={{ delay: 0.15 + i * 0.1, duration: 1.1, ease: EASE }}
                      >
                        {line}
                      </motion.span>
                    </span>
                  ))}
                </h1>
                <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.9, ease: EASE }}>
                  <p className="mt-5 max-w-md text-pretty lg:max-xl:max-w-[21rem] text-[0.95rem] leading-relaxed text-ink-soft max-lg:[@media(max-height:840px)]:mt-3 max-lg:[@media(max-height:840px)]:leading-normal md:text-lg lg:mt-8">{dict.hero.sub}</p>
                  <div className="pointer-events-auto mt-6 flex w-fit flex-wrap items-center gap-4 lg:mt-10">
                    <Button href={localePath(locale, "/agendar")} size="lg" icon>
                      {dict.hero.ctaPrimary}
                    </Button>
                    {/* short phones (Safari with its bars open): room for the skin comes first */}
                    <Button href="#tratamentos" variant="ghost" size="lg" magnetic={false} className="max-lg:[@media(max-height:840px)]:hidden">
                      {dict.hero.ctaSecondary}
                    </Button>
                  </div>
                </motion.div>
              </motion.div>
            ) : (
              <motion.div
                key={chapter}
                className="max-w-xl"
                initial={{ opacity: 0, y: 46 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -40, transition: { duration: 0.3 } }}
                transition={{ duration: 0.9, ease: EASE }}
              >
                {chapter < 4 ? (
                  <>
                    <h2 className="font-display text-[clamp(2.8rem,6.4vw,6.4rem)] leading-[0.95] text-ink">{dict.hero.layers[chapter - 1]}</h2>
                    <p className="mt-5 max-w-[19rem] text-pretty text-lg leading-relaxed text-ink-soft md:text-xl">{dict.hero.captions[chapter - 1]}</p>
                  </>
                ) : (
                  <>
                    <h2 className="font-display display-italic max-w-[7.6em] text-[clamp(2.4rem,4.4vw,4.6rem)] leading-[1] text-ink">{dict.hero.captions[3]}</h2>
                    <div className="pointer-events-auto mt-8 w-fit">
                      <Button href={localePath(locale, "/agendar")} size="lg" icon>
                        {dict.hero.ctaPrimary}
                      </Button>
                    </div>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <p className={cn("pointer-events-none absolute bottom-8 left-5 right-24 z-10 text-sm text-mute transition-opacity duration-500 max-lg:[@media(max-height:840px)]:hidden md:left-10", chapter > 0 && "opacity-0")}>
          <span className="hidden [@media(pointer:fine)]:inline">{copy.hint}</span>
          <span className="[@media(pointer:fine)]:hidden">{copy.hintTouch}</span>
        </p>
      </div>
    </section>
  );
}
