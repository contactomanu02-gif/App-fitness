import { cn } from "@/lib/utils";

/** Anillo de avance 0-100 con contenido en el medio (número, ícono). Corte recto, estilo de la marca. */
export function Ring({
  value,
  size = 72,
  stroke = 7,
  tone = "stroke-accent",
  track = "stroke-muted",
  className,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: string;
  track?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(100, Math.max(0, value));
  return (
    <span className={cn("relative inline-grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={track} />
        {v > 0 ? <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeDasharray={`${(c * v) / 100} ${c}`} className={cn(tone, "transition-[stroke-dasharray] duration-700")} /> : null}
      </svg>
      <span className="relative text-center leading-none">{children}</span>
    </span>
  );
}
