"use client";

import React, { useEffect, useRef } from "react";

interface SpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  href?: string;
  target?: string;
  rel?: string;
  lift?: boolean;
  style?: React.CSSProperties;
  ariaLabel?: string;
}

export default function SpotlightCard({
  children,
  className = "",
  href,
  target,
  rel,
  lift = true,
  style,
  ariaLabel,
}: SpotlightCardProps) {
  const canHoverRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const fineHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    canHoverRef.current = fineHover && !reducedMotion;
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!canHoverRef.current || e.pointerType !== "mouse") return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
  };

  const baseClasses = `spotlight-card ${className}`.trim();

  if (href) {
    return (
      <a
        href={href}
        target={target}
        rel={rel}
        aria-label={ariaLabel}
        data-lift={lift ? "true" : "false"}
        onPointerMove={handlePointerMove}
        style={style}
        className={`${baseClasses} focus-ring`}
      >
        <span className="spotlight-hairline" aria-hidden="true" />
        <span className="spotlight-glow" aria-hidden="true" />
        {children}
      </a>
    );
  }

  return (
    <div
      aria-label={ariaLabel}
      data-lift={lift ? "true" : "false"}
      onPointerMove={handlePointerMove}
      style={style}
      className={baseClasses}
    >
      <span className="spotlight-hairline" aria-hidden="true" />
      <span className="spotlight-glow" aria-hidden="true" />
      {children}
    </div>
  );
}
