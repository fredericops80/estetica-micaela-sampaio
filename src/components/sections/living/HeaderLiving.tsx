"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { animate, motion, type MotionValue, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { getLenis } from "@/components/providers/SmoothScroll";
import { skin } from "@/components/skin3d/SkinCanvas";
import { clinic } from "@/data/clinic";
import { localePath, type Dictionary, type Locale } from "@/i18n";
import { cn } from "@/lib/utils";

const COLS = 7;
// each strand of cream runs at its own pace
const LAG = [0.1, 0, 0.2, 0.06, 0.26, 0.03, 0.15];

/** Full-screen menu that pours down like cream and is wiped back up. */
function Pour({ open }: { open: boolean }) {
  const t = useMotionValue(0);
  const still = useReducedMotion();
  useEffect(() => {
    const c = animate(t, open ? 1 : 0, { duration: still ? 0 : open ? 1.15 : 0.75, ease: open ? [0.5, 0, 0.15, 1] : [0.6, 0, 0.3, 1] });
    return () => c.stop();
  }, [open, still, t]);
  const d = useTransform(t, (v) => {
    const ys = LAG.map((l) => {
      const k = Math.min(1, Math.max(0, (v * 1.3 - l) / (1.3 - 0.27)));
      return -6 + k * k * (3 - 2 * k) * 118;
    });
    let s = `M0 -8 L0 ${ys[0]}`;
    const step = 100 / (COLS - 1);
    for (let i = 1; i < COLS; i++) {
      const x = i * step;
      s += ` C ${x - step / 2} ${ys[i - 1]}, ${x - step / 2} ${ys[i]}, ${x} ${ys[i]}`;
    }
    return `${s} L100 -8 Z`;
  });
  return (
    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      <defs>
        <linearGradient id="cream" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fdf3ee" />
          <stop offset="1" stopColor="#f3dcd6" />
        </linearGradient>
      </defs>
      <motion.path d={d} fill="url(#cream)" />
    </svg>
  );
}

const SMALL = 54;
const RATIO = 2482 / 2016;

/**
 * The logo in a deeper cut of its own rose-to-copper gradient, so its hairlines
 * hold on porcelain. Large at the top of the page, back to header size on scroll.
 */
function Signature({ href, scrollY }: { href: string; scrollY: MotionValue<number> }) {
  const near = useTransform(scrollY, [0, 320], [1, 0]);
  // drawn large and scaled down, so it is never upsampled
  const phone = useTransform(near, (n) => (SMALL + (70 - SMALL) * n) / 70);
  const wide = useTransform(near, (n) => (SMALL + (92 - SMALL) * n) / 92);
  const mark = "absolute left-0 top-0 origin-top-left bg-[linear-gradient(105deg,#9c5661,#a8624a)] [mask:url(/assets/brand/logo-mask.webp)_center/100%_100%_no-repeat]";
  return (
    <Link href={href} aria-label="Estética Micaela Sampaio" data-cursor="hover" className="relative block shrink-0" style={{ height: SMALL, width: SMALL * RATIO }}>
      <motion.span aria-hidden className={cn(mark, "md:hidden")} style={{ height: 70, width: 70 * RATIO, scale: phone }} />
      <motion.span aria-hidden className={cn(mark, "hidden md:block")} style={{ height: 92, width: 92 * RATIO, scale: wide }} />
    </Link>
  );
}

export function HeaderLiving({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [solid, setSolid] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (v) => {
    const prev = scrollY.getPrevious() ?? 0;
    setHidden(v > 600 && v > prev);
    // over the hero the header floats on the skin; later it needs a ground
    setSolid(v > window.innerHeight * 4.3);
  });

  useEffect(() => {
    if (!open) return;
    const lenis = getLenis();
    lenis?.stop();
    document.documentElement.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    window.addEventListener("keydown", key);
    return () => {
      lenis?.start();
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  const links = [
    { label: dict.nav.treatments, href: "#tratamentos" },
    { label: dict.nav.about, href: "#micaela" },
    { label: dict.nav.results, href: "#resultados" },
    { label: dict.nav.club, href: localePath(locale, "/club") },
    { label: dict.nav.contact, href: "#visite" },
  ];
  const other: Locale = locale === "pt" ? "en" : "pt";
  const bare = pathname.replace(/^\/(pt|en)(?=\/|$)/, "") || "/";

  const follow = (e: React.MouseEvent, href: string) => {
    setOpen(false);
    if (!href.startsWith("#")) return;
    e.preventDefault();
    e.stopPropagation();
    const lenis = getLenis();
    lenis?.start();
    const el = document.querySelector<HTMLElement>(href);
    if (!el) return;
    if (lenis) lenis.scrollTo(el, { offset: -60, duration: 1.8, force: true });
    else el.scrollIntoView();
  };

  return (
    <>
      <motion.header className="fixed inset-x-0 top-0 z-[60]" animate={{ y: hidden && !open ? -120 : 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
        <div aria-hidden className={cn("absolute inset-0 border-b border-ink/5 bg-porcelain/95 backdrop-blur-xl transition-opacity duration-500", solid && !open ? "opacity-100" : "opacity-0")} />
        <div className="relative mx-auto flex h-[var(--header-h)] max-w-[1600px] items-center justify-between px-5 md:px-10">
          <Signature href={localePath(locale, "/")} scrollY={scrollY} />
          <div className="flex items-center gap-3 md:gap-5">
            {/* where the clinic is; leads to the map. Below lg it sits above the headline instead */}
            <Link href="#visite" onClick={(e) => follow(e, "#visite")} data-cursor="hover" className="hidden items-center gap-2 py-3 text-sm text-ink/70 transition-colors hover:text-ink lg:flex">
              <MapPin aria-hidden className="h-4 w-4 shrink-0 text-rose-deep" strokeWidth={1.5} />
              {dict.hero.eyebrow}
            </Link>
            <span aria-hidden className="hidden h-4 w-px bg-ink/15 lg:block" />
            <Link href={localePath(other, bare)} hrefLang={other} aria-label={dict.nav.langLabel} data-cursor="hover" className="px-2 py-3 text-sm font-medium uppercase text-ink/60 transition-colors hover:text-ink">
              {other}
            </Link>
            <div className="hidden md:block">
              <Button href={localePath(locale, "/agendar")} size="sm">{dict.nav.bookLong}</Button>
            </div>
            <button
              ref={toggle}
              type="button"
              onClick={() => { setOpen((v) => !v); skin.nudge(); }}
              aria-expanded={open}
              aria-controls="living-menu"
              data-cursor="hover"
              className="flex h-11 items-center gap-3 rounded-full bg-blush/80 pl-5 pr-4 text-sm font-medium text-ink transition-colors hover:bg-blush"
            >
              {open ? dict.nav.close : dict.nav.menu}
              {/* a drop that becomes a cross */}
              <span aria-hidden className={cn("relative block h-3.5 w-3.5 transition-transform duration-700 ease-[var(--ease-out-expo)]", open ? "rotate-[135deg]" : "rotate-45")}>
                <span className={cn("absolute inset-0 rounded-[0_50%_50%_50%] bg-rose-deep transition-transform duration-500", open && "scale-0")} />
                <span className={cn("absolute left-0 top-1/2 h-px w-full bg-ink transition-transform duration-500", !open && "scale-x-0")} />
                <span className={cn("absolute left-1/2 top-0 h-full w-px bg-ink transition-transform duration-500", !open && "scale-y-0")} />
              </span>
            </button>
          </div>
        </div>
      </motion.header>

      <div id="living-menu" inert={!open} className={cn("fixed inset-0 z-50", !open && "pointer-events-none")}>
        <Pour open={open} />
        <div className="relative mx-auto flex h-full max-w-[1600px] flex-col justify-end overflow-y-auto px-5 pb-10 pt-28 md:px-10 md:pb-14">
          <nav aria-label="Menu" className="flex flex-col">
            {links.map((l, i) => (
              <motion.div
                key={l.href}
                initial={false}
                animate={open ? { y: 0, opacity: 1 } : { y: -30, opacity: 0 }}
                transition={{ delay: open ? 0.42 + i * 0.06 : 0, duration: open ? 0.9 : 0.25, ease: [0.16, 1, 0.3, 1] }}
              >
                <Link
                  href={l.href}
                  onClick={(e) => follow(e, l.href)}
                  data-cursor="hover"
                  className="font-display group block w-fit text-[clamp(2.6rem,min(8vw,12.5svh),7.5rem)] leading-[1.04] text-ink transition-[font-style,color,translate] duration-500 hover:translate-x-4 hover:text-rose-deep"
                >
                  {l.label}
                </Link>
              </motion.div>
            ))}
          </nav>
          <motion.div
            initial={false}
            animate={{ opacity: open ? 1 : 0 }}
            transition={{ delay: open ? 0.8 : 0, duration: 0.5 }}
            className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-ink/10 pt-6 text-sm text-ink-soft"
          >
            <Button href={localePath(locale, "/agendar")} size="md" magnetic={false}>{dict.nav.bookLong}</Button>
            <a href={clinic.whatsappUrl(dict.whatsappMessages.general)} target="_blank" rel="noreferrer" data-cursor="hover" className="hover:text-ink">
              {dict.nav.whatsapp} {clinic.phone}
            </a>
            <a href={clinic.instagramUrl} target="_blank" rel="noreferrer" data-cursor="hover" className="hover:text-ink">@{clinic.instagram}</a>
          </motion.div>
        </div>
      </div>
    </>
  );
}
