import { useId } from "react";
import { useJarvis } from "./useJarvis";

/** The orb's wave, drawn as an icon (24-unit box). */
const WAVE =
  "M12 3.2c3.3-.1 6.6 2 7.7 5.2 1 3-.1 6.4-2.6 8.3-2.6 2-6.4 2.2-9.1.6C5.3 15.7 3.6 12.6 4 9.6 4.5 6 7.9 3.3 12 3.2z";

interface IconProps {
  size?: number;
  className?: string;
}

/**
 * Jarvis's mark: the orb's wave in its own colours (violet, cyan, magenta),
 * whatever the surrounding text colour. Still; for the lines Jarvis said.
 */
export function JarvisMark({ size = 18, className = "" }: IconProps) {
  // useId can hold characters a url(#…) reference doesn't take.
  const gradient = `jarvis-icon-${useId().replace(/[^a-zA-Z0-9-]/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="[stop-color:#7c3aed] dark:[stop-color:#a78bfa]" />
          <stop offset="0.5" className="[stop-color:#0891b2] dark:[stop-color:#67e8f9]" />
          <stop offset="1" className="[stop-color:#c026d3] dark:[stop-color:#e879f9]" />
        </linearGradient>
      </defs>
      <path d={WAVE} stroke={`url(#${gradient})`} strokeWidth={2.6} strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Jarvis's section icon: the mark, turning slowly while a voice session is
 * live, so the rail shows Jarvis at work from any section.
 */
export function JarvisIcon({ size = 18, className = "" }: IconProps) {
  const { live } = useJarvis();
  const turning = live !== null ? "jarvis-icon-live" : "";
  return <JarvisMark size={size} className={`${turning} ${className}`.trim()} />;
}
