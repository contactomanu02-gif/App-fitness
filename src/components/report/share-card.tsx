"use client";
/* eslint-disable @next/next/no-img-element -- la imagen se arma en el navegador */
import { useEffect, useRef, useState } from "react";
import { Download, MessageCircle, Share2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import type { MonthCard } from "@/lib/month-card";
import { useCoachNote } from "./coach-note";
import { markSent } from "./sent";

/** La imagen del mes lista para WhatsApp: se ve, se le cambia el mensaje y se comparte. Al alumno no le llega nada solo. */
export function ShareCard({ card, athleteId, noteKey, coach, chat }: { card: MonthCard; athleteId: string; noteKey: string; coach: string | null; chat: string | null }) {
  const [wins, setWins] = useCoachNote(`${noteKey}:logros`, card.wins.join("\n"));
  const [asks, setAsks] = useCoachNote(`${noteKey}:pedidos`, card.asks.join("\n"));
  const [note, setNote] = useCoachNote(noteKey, card.note);
  const edited = wins !== card.wins.join("\n") || asks !== card.asks.join("\n") || note !== card.note;
  const [url, setUrl] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [failed, setFailed] = useState(false);
  const file = useRef<File | null>(null);
  const fileName = `Tu mes - ${card.label} - ${card.name}.png`;

  // La imagen queda hecha antes de tocar «Compartir»: el iPhone solo deja compartir al instante del toque.
  useEffect(() => {
    let alive = true;
    file.current = null;
    const t = setTimeout(async () => {
      try {
        const { drawMonthCard } = await import("./draw-month-card");
        const canvas = await drawMonthCard(card, { wins, asks, note }, coach);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
        if (!alive) return;
        if (!blob) throw new Error("sin imagen");
        const f = new File([blob], fileName, { type: "image/png" });
        file.current = f;
        setFailed(false);
        setCanShare(Boolean(navigator.canShare?.({ files: [f] })));
        setUrl(URL.createObjectURL(blob));
      } catch {
        if (alive) setFailed(true);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [card, wins, asks, note, coach, fileName]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  async function share() {
    if (!file.current) return;
    try {
      await navigator.share({ files: [file.current] });
      markSent(athleteId, card.month);
    } catch {
      // Cerró la ventana de compartir: no se marca como enviado.
    }
  }

  return (
    <section className="grid gap-5 rounded-lg border border-border bg-card p-4 shadow-card sm:grid-cols-[minmax(0,300px)_1fr]" aria-label="Imagen para WhatsApp">
      <div className="mx-auto w-full max-w-[300px]">
        {url ? (
          <img src={url} alt={`Imagen de ${card.label} para ${card.name}`} className="w-full rounded-md border border-border" data-testid="imagen-mes" />
        ) : (
          <div className="grid aspect-[4/6] w-full place-items-center rounded-md bg-muted text-sm text-muted-fg">{failed ? "No se pudo armar la imagen" : "Armando la imagen…"}</div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <h2 className="font-display text-[26px] leading-none font-extrabold uppercase">Para mandar por WhatsApp</h2>
          <p className="mt-1 text-sm text-muted-fg">
            {card.done ? "Revisá qué le felicitás y qué le pedís, cambiá lo que quieras y mandala." : "Este mes no registró entrenamientos: quizás convenga escribirle antes de mandarle la imagen."}
          </p>
        </div>
        <Block label="Lo que logró" hint="Un renglón por punto" name="Logros en la imagen" value={wins} onChange={setWins} rows={4} />
        <Block label="Lo que le pedís" hint="Un renglón por punto" name="Pedidos en la imagen" value={asks} onChange={setAsks} rows={7} />
        <Block label="Tu mensaje" name="Mensaje en la imagen" value={note} onChange={setNote} rows={3} />
        {edited ? (
          <button
            type="button"
            className="self-start text-sm font-medium text-accent hover:underline"
            onClick={() => {
              setWins(null);
              setAsks(null);
              setNote(null);
            }}
          >
            Volver a los textos sugeridos
          </button>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {canShare ? (
            <Button variant="brand" className="flex-1" onClick={share} disabled={!url}>
              <Share2 size={16} /> Compartir imagen
            </Button>
          ) : null}
          {url ? (
            <a href={url} download={fileName} onClick={() => markSent(athleteId, card.month)} className={buttonVariants({ variant: canShare ? "outline" : "brand", className: "flex-1" })}>
              <Download size={16} /> Descargar imagen
            </a>
          ) : null}
          {chat && !canShare ? (
            <a href={chat} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", className: "flex-1" })}>
              <MessageCircle size={16} /> Abrir su chat
            </a>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function Block({ label, hint, name, value, onChange, rows }: { label: string; hint?: string; name: string; value: string; onChange: (v: string) => void; rows: number }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-fg">
        {label}
        {hint ? <span className="font-normal"> · {hint}</span> : null}
      </span>
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} rows={rows} maxLength={600} aria-label={name} />
    </label>
  );
}
