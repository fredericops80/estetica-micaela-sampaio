"use client";

import { useEffect, useRef, useState } from "react";
import type { Focus, SkinEngine } from "./engine";
import { cn } from "@/lib/utils";

let engine: SkinEngine | null = null;
let pointed: [Focus, string?] | null = null;
/** Safe to call before the engine exists, or when WebGL is not available. */
export const skin = {
  focus: (f: Focus, id?: string) => {
    pointed = [f, id];
    engine?.setFocus(f, id);
  },
  split: (v: number) => engine?.setSplit(v),
  nudge: () => engine?.nudge(),
};

/** Page-wide canvas behind the content, with a still image as fallback. */
export function SkinCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [life, setLife] = useState(0);

  useEffect(() => {
    let dead = false;
    const canvas = ref.current;
    // iOS reclaims the GPU from background tabs, and the baked textures go with
    // it: start again on a fresh canvas once the page is back in view
    const revive = () => {
      if (document.hidden) document.addEventListener("visibilitychange", revive, { once: true });
      else if (!dead) {
        setState("loading");
        setLife((n) => n + 1);
      }
    };
    canvas?.addEventListener("webglcontextlost", revive, { once: true });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("./engine")
      .then(({ SkinEngine }) => {
        if (dead || !ref.current) return;
        engine = new SkinEngine(ref.current, still, () => !dead && setState("ready"));
        if (pointed) engine.setFocus(...pointed);
      })
      .catch(() => !dead && setState("failed"));
    return () => {
      dead = true;
      canvas?.removeEventListener("webglcontextlost", revive);
      document.removeEventListener("visibilitychange", revive);
      engine?.dispose();
      engine = null;
    };
  }, [life]);

  return (
    <>
      <canvas
        key={life}
        ref={ref}
        aria-hidden
        className={cn("pointer-events-none fixed inset-x-0 top-0 -z-10 h-lvh w-full transition-opacity duration-1000", state === "ready" ? "opacity-100" : "opacity-0")}
      />
      {state === "failed" && (
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-screen bg-[url(/assets/skin/079.webp)] bg-contain bg-right bg-no-repeat [mask-image:radial-gradient(60%_60%_at_65%_50%,#000_40%,transparent)]" />
      )}
    </>
  );
}
