import { Flag, PersonStanding, RefreshCw, Target, Volleyball, Zap } from "lucide-react";
import type { ExpressType } from "@/lib/shared/express";

const ICONS = {
  activacion_sin: Zap,
  activacion_con: Volleyball,
  movilidad: RefreshCw,
  stretching: PersonStanding,
  previa: Flag,
  zona_media: Target,
} satisfies Record<ExpressType, typeof Zap>;

export function ExpressIcon({ type, size = 20, className }: { type: string; size?: number; className?: string }) {
  const Icon = ICONS[type as ExpressType] ?? Zap;
  return <Icon size={size} className={className} aria-hidden />;
}
