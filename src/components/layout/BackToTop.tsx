"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { ArrowUp } from "lucide-react";
import { useDictionary } from "@/components/providers/DictionaryProvider";
import { getLenis } from "@/components/providers/SmoothScroll";

/** Sits above the WhatsApp button; the ring shows how far down the page you are. */
export function BackToTop() {
  const { dict } = useDictionary();
  const pathname = usePathname();
  const { scrollY, scrollYProgress } = useScroll();
  const [shown, setShown] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setShown(v > window.innerHeight * 1.5));

  // short flows and the archived home stay as they are
  if (/\/(agendar|home-classica)$/.test(pathname)) return null;

  const up = () => {
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(0, { duration: 2, force: true });
    else window.scrollTo(0, 0);
  };

  return (
    <AnimatePresence>
      {shown && (
        <motion.button
          type="button"
          onClick={up}
          aria-label={dict.nav.top}
          title={dict.nav.top}
          data-cursor="hover"
          className="group fixed bottom-[5.5rem] right-[1.625rem] z-40 flex h-11 w-11 items-center justify-center rounded-full bg-porcelain/90 text-ink shadow-[0_10px_30px_-12px_rgba(43,36,32,0.45)] backdrop-blur-md md:bottom-[6.25rem] md:right-[2.375rem]"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 14 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        >
          <svg aria-hidden viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
            <circle cx="22" cy="22" r="20.5" fill="none" stroke="currentColor" strokeOpacity="0.1" />
            <motion.circle cx="22" cy="22" r="20.5" fill="none" stroke="var(--color-rose-deep)" strokeWidth="1.5" strokeLinecap="round" style={{ pathLength: scrollYProgress }} />
          </svg>
          <ArrowUp aria-hidden className="h-4 w-4 transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:-translate-y-0.5" strokeWidth={1.5} />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
