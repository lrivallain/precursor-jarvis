import { Mic } from "lucide-react";
import { JarvisMark } from "./JarvisIcon";

interface IconProps {
  size?: number;
  className?: string;
}

/** The colour of Jarvis's bubbles' edge (the orb's violet). */
export const JARVIS_TONE = "#7c3aed";

/** Jarvis as a bubble's author: the orb's mark on a round tinted ground. */
export function JarvisAvatar({ size = 20, className = "" }: IconProps) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full bg-violet-500/15 ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <JarvisMark size={Math.round(size * 0.8)} />
    </span>
  );
}

/** Said out loud: a microphone on the orb's violet. */
export function MicBadge({ size = 11, className = "" }: IconProps) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full bg-violet-600 text-white ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Mic size={Math.round(size * 0.7)} strokeWidth={2.6} />
    </span>
  );
}

/** Handed to Precursor: its logo, as the app shows it. */
export function PrecursorBadge({ size = 11, className = "" }: IconProps) {
  return <img src="/logo.svg" alt="" width={size} height={size} className={`rounded-full bg-surface ${className}`} />;
}
