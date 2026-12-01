"use client";

import dynamic from "next/dynamic";
import { useWebGL } from "@/lib/local";
import { useReducedMotion } from "motion/react";

const Orb3D = dynamic(() => import("./Orb3D"), { ssr: false, loading: () => <OrbStill /> });

/** Still orb: used before WebGL loads, without WebGL, or with reduced motion. */
export function OrbStill({ color = "#ff6b1a" }) {
  return (
    <div className="grid h-full w-full place-items-center">
      <div
        className="aspect-square w-[62%] rounded-full"
        style={{
          background: `radial-gradient(circle at 32% 26%, #fff3e6 0%, ${color} 34%, color-mix(in srgb, ${color} 55%, #3a0d00) 78%, #2a0800 100%)`,
          boxShadow: `inset -18px -24px 50px rgba(60,10,0,.45), inset 12px 14px 30px rgba(255,255,255,.35), 0 40px 80px -30px ${color}`,
        }}
      />
    </div>
  );
}

export default function Orb({ state, color, level, className = "" }) {
  const reduce = useReducedMotion();
  const gl = useWebGL();
  return (
    <div className={`${className.includes("absolute") ? "" : "relative "}${className}`} aria-hidden>
      {/* soft floor shadow */}
      <div
        className="absolute bottom-[4%] left-1/2 h-[9%] w-[46%] -translate-x-1/2 rounded-[50%] blur-xl transition-colors duration-700"
        style={{ background: `color-mix(in srgb, ${color} 55%, transparent)` }}
      />
      {gl && !reduce ? <Orb3D state={state} color={color} level={level} /> : <OrbStill color={color} />}
    </div>
  );
}
