import { fmtKg } from "@/lib/shared/progress";
import type { MonthCard } from "@/lib/month-card";

/**
 * Dibuja la imagen mensual en el celular o la compu del entrenador (no gasta cálculo del servidor).
 * Ancho fijo de 1080 px; el alto se acomoda al contenido.
 */
const W = 1080;
const M = 64;
const INNER = W - M * 2;
const C = { ink: "#0b0b0b", red: "#d8121b", redHi: "#ff3b3f", paper: "#ffffff", soft: "#f4f3ef", line: "#e3e0d9", muted: "#6b6862", green: "#10b981", greenText: "#047857", amber: "#f59e0b", miss: "#fbd9d7" };

/** Lo que el entrenador puede cambiar antes de mandarla: un renglón por punto. */
export type CardTexts = { wins: string; asks: string; note: string };
const items = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

type Ctx = CanvasRenderingContext2D;

export async function drawMonthCard(card: MonthCard, texts: CardTexts, coach: string | null): Promise<HTMLCanvasElement> {
  const family = getComputedStyle(document.body).fontFamily;
  const display = (px: number) => `italic 900 extra-condensed ${px}px ${family}`;
  const text = (px: number, weight = 500) => `${weight} ${px}px ${family}`;
  const [logo] = await Promise.all([
    loadImage("/brand/logo-256.png"),
    document.fonts.load(display(40), "Aá9").catch(() => null),
    ...[500, 700, 800].map((w) => document.fonts.load(text(30, w), "Aá9").catch(() => null)),
  ]);

  // El mismo dibujo se hace dos veces: la primera mide el alto y la segunda pinta.
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = 10;
  const height = paint(canvas.getContext("2d")!, 10);
  canvas.height = height;
  paint(canvas.getContext("2d")!, height);
  return canvas;

  function paint(g: Ctx, H: number) {
    g.textBaseline = "alphabetic";
    g.fillStyle = C.paper;
    g.fillRect(0, 0, W, H);
    let y = header(g);
    y = numbers(g, y + 44);
    const wins = items(texts.wins);
    const asks = items(texts.asks);
    if (wins.length) y = points(g, y + 60, "Lo que lograste", wins, C.greenText, "check");
    if (asks.length) y = points(g, y + 56, "Lo que te pido", asks, C.red, "arrow");
    y = calendar(g, y + 60);
    if (card.lifts.length) y = lifts(g, y + 62);
    if (card.comps.length) y = comps(g, y + 62);
    if (texts.note.trim()) y = message(g, y + 56);
    return footer(g, y + 56);
  }

  function header(g: Ctx) {
    const h = 330;
    const cut = 60;
    g.save();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W, 0);
    g.lineTo(W, h - cut);
    g.lineTo(W - cut, h);
    g.lineTo(0, h);
    g.clip();
    g.fillStyle = C.ink;
    g.fillRect(0, 0, W, h);
    const glow = g.createRadialGradient(W, 0, 0, W, 0, 560);
    glow.addColorStop(0, "rgba(255,59,63,0.45)");
    glow.addColorStop(1, "rgba(255,59,63,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, h);
    g.restore();
    if (logo) g.drawImage(logo, W - M - 116, 52, 116, 116);
    g.fillStyle = C.redHi;
    g.font = text(28, 800);
    spaced(g, `TU MES · ${card.label.toUpperCase()}`, M, 96, 4);
    g.fillStyle = "#ffffff";
    const name = card.name.toUpperCase();
    fit(g, name, display, 118, INNER - 150);
    g.fillText(name, M, 212);
    g.fillStyle = "rgba(255,255,255,0.72)";
    g.font = text(30, 500);
    g.fillText(card.inProgress ? `Tu mes hasta el ${card.until}` : "Cómo cerraste el mes", M, 270);
    return h;
  }

  function numbers(g: Ctx, y: number) {
    const boxes = [
      { v: String(card.done), u: card.total > card.done ? `de ${card.total}` : "", l: card.done === 1 ? "Entrenamiento" : "Entrenamientos" },
      card.hours ? { v: String(card.hours), u: "h", l: "De trabajo" } : null,
      card.fullWeeks ? { v: String(card.fullWeeks), u: "", l: card.fullWeeks === 1 ? "Semana completa" : "Semanas completas" } : null,
    ].filter((x) => x !== null);
    const gap = 20;
    const w = (INNER - gap * (boxes.length - 1)) / boxes.length;
    boxes.forEach((it, i) => {
      const x = M + i * (w + gap);
      g.fillStyle = C.soft;
      g.fillRect(x, y, w, 188);
      g.fillStyle = i ? C.ink : C.red;
      g.fillRect(x, y, w, 8);
      g.fillStyle = C.ink;
      g.font = display(108);
      g.fillText(it.v, x + 26, y + 112);
      const vw = g.measureText(it.v).width;
      g.fillStyle = C.muted;
      g.font = text(34, 700);
      g.fillText(it.u, x + 26 + vw + 14, y + 112);
      fit(g, it.l, (px) => text(px, 600), 28, w - 44);
      g.fillText(it.l, x + 26, y + 158);
    });
    return y + 188;
  }

  function title(g: Ctx, label: string, y: number) {
    g.fillStyle = C.red;
    g.beginPath();
    g.moveTo(M + 12, y);
    g.lineTo(M + 26, y);
    g.lineTo(M + 14, y + 40);
    g.lineTo(M, y + 40);
    g.fill();
    g.fillStyle = C.ink;
    g.font = display(50);
    g.fillText(label.toUpperCase(), M + 40, y + 38);
    return y + 62;
  }

  function points(g: Ctx, y0: number, label: string, list: string[], color: string, icon: "check" | "arrow") {
    let y = title(g, label, y0) + 8;
    for (const it of list) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(M + 21, y + 21, 21, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#ffffff";
      g.lineWidth = 5;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      if (icon === "check") {
        g.moveTo(M + 12, y + 22);
        g.lineTo(M + 19, y + 29);
        g.lineTo(M + 31, y + 14);
      } else {
        g.moveTo(M + 11, y + 21);
        g.lineTo(M + 31, y + 21);
        g.moveTo(M + 23, y + 13);
        g.lineTo(M + 31, y + 21);
        g.lineTo(M + 23, y + 29);
      }
      g.stroke();
      g.fillStyle = C.ink;
      g.font = text(34, 600);
      const lines = wrap(g, it, INNER - 66);
      lines.forEach((l, i) => g.fillText(l, M + 66, y + 33 + i * 44));
      y += lines.length * 44 + 20;
    }
    return y - 20;
  }

  function calendar(g: Ctx, y0: number) {
    let y = title(g, "Tu constancia", y0);
    const gap = 10;
    const w = (INNER - gap * 6) / 7;
    const h = 62;
    g.textAlign = "center";
    g.fillStyle = C.muted;
    g.font = text(24, 700);
    ["L", "M", "M", "J", "V", "S", "D"].forEach((d, i) => g.fillText(d, M + i * (w + gap) + w / 2, y + 22));
    y += 36;
    for (const d of card.days) {
      const x = M + d.col * (w + gap);
      const cy = y + d.row * (h + gap);
      g.fillStyle = d.state === "done" ? C.green : d.state === "partial" ? C.amber : d.state === "missed" ? C.miss : C.soft;
      round(g, x, cy, w, h, 10);
      g.fill();
      if (d.comp) {
        g.strokeStyle = C.ink;
        g.lineWidth = 5;
        round(g, x + 2.5, cy + 2.5, w - 5, h - 5, 8);
        g.stroke();
      }
      g.fillStyle = d.state === "missed" ? C.red : d.state ? "#ffffff" : d.comp ? C.ink : "#a9a59c";
      g.font = text(26, d.state || d.comp ? 800 : 600);
      g.fillText(String(d.day), x + w / 2, cy + h / 2 + 9);
    }
    g.textAlign = "left";
    y += card.rows * (h + gap) + 28;
    const legend = [
      card.days.some((d) => d.state === "done") ? { c: C.green, l: "Entrenaste" } : null,
      card.days.some((d) => d.state === "partial") ? { c: C.amber, l: "Una parte" } : null,
      card.days.some((d) => d.state === "missed") ? { c: C.miss, l: "Quedó pendiente" } : null,
      card.days.some((d) => d.comp) ? { c: null, l: "Torneo" } : null,
    ].filter((x) => x !== null);
    if (!legend.length) return y - 34;
    let x = M;
    g.font = text(25, 500);
    for (const it of legend) {
      round(g, x, y - 20, 24, 24, 5);
      if (it.c) {
        g.fillStyle = it.c;
        g.fill();
      } else {
        g.strokeStyle = C.ink;
        g.lineWidth = 4;
        g.stroke();
      }
      g.fillStyle = C.muted;
      g.fillText(it.l, x + 36, y + 1);
      x += 36 + g.measureText(it.l).width + 40;
    }
    return y + 6;
  }

  function lifts(g: Ctx, y0: number) {
    let y = title(g, "Tus kilos", y0);
    for (const l of card.lifts) {
      line(g, y);
      const kg = `${fmtKg(l.to)} kg`;
      g.textAlign = "right";
      g.fillStyle = l.from !== null ? C.greenText : C.ink;
      g.font = display(62);
      g.fillText(kg, W - M, y + 70);
      let used = g.measureText(kg).width;
      if (l.from !== null) {
        const fromText = `${fmtKg(l.from)}  →`;
        g.fillStyle = C.muted;
        g.font = text(34, 600);
        g.fillText(fromText, W - M - used - 18, y + 66);
        used += 18 + g.measureText(fromText).width;
      }
      g.textAlign = "left";
      g.fillStyle = C.ink;
      fit(g, l.name, (px) => text(px, 700), 34, INNER - used - 30);
      g.fillText(l.name, M, y + 46);
      g.fillStyle = C.muted;
      g.font = text(25, 500);
      g.fillText(`${l.reps} ${l.reps === 1 ? "repetición" : "repeticiones"}${l.perHand ? " · cada mano" : ""}`, M, y + 80);
      y += 102;
    }
    return y - 10;
  }

  function comps(g: Ctx, y0: number) {
    let y = title(g, card.comps.length === 1 ? "Tu próximo torneo" : "Tus próximos torneos", y0);
    for (const c of card.comps) {
      line(g, y);
      const date = c.dates;
      g.textAlign = "right";
      g.fillStyle = C.red;
      g.font = display(48);
      g.fillText(date, W - M, y + 58);
      const used = g.measureText(date).width;
      g.textAlign = "left";
      g.fillStyle = C.ink;
      g.font = text(34, 700);
      g.fillText(clip(g, c.title, INNER - used - 30), M, y + (c.location ? 44 : 56));
      if (c.location) {
        g.fillStyle = C.muted;
        g.font = text(25, 500);
        g.fillText(clip(g, c.location, INNER - used - 30), M, y + 78);
      }
      y += 98;
    }
    return y - 10;
  }

  function message(g: Ctx, y: number) {
    g.font = text(34, 500);
    const lines = wrap(g, texts.note.trim(), INNER - 72);
    const h = 44 + lines.length * 46 + (coach ? 50 : 0) + 22;
    g.fillStyle = C.soft;
    g.fillRect(M, y, INNER, h);
    g.fillStyle = C.red;
    g.fillRect(M, y, 8, h);
    g.fillStyle = C.ink;
    g.font = text(34, 500);
    lines.forEach((l, i) => g.fillText(l, M + 40, y + 66 + i * 46));
    if (coach) {
      g.font = text(28, 800);
      g.fillText(coach, M + 40, y + 66 + lines.length * 46 + 8);
    }
    return y + h;
  }

  function footer(g: Ctx, y: number) {
    g.fillStyle = C.ink;
    g.fillRect(0, y, W, 96);
    g.fillStyle = "#ffffff";
    g.font = display(40);
    g.fillText("FITNESS APPROACH", M, y + 62);
    g.textAlign = "right";
    g.fillStyle = "rgba(255,255,255,0.65)";
    g.font = text(26, 500);
    g.fillText("Preparación física", W - M, y + 58);
    g.textAlign = "left";
    return y + 96;
  }
}

function line(g: Ctx, y: number) {
  g.fillStyle = C.line;
  g.fillRect(M, y, INNER, 2);
}

function round(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Texto con aire entre letras (letterSpacing del canvas no existe en todos los iPhone). */
function spaced(g: Ctx, s: string, x: number, y: number, gap: number) {
  for (const ch of s) {
    g.fillText(ch, x, y);
    x += g.measureText(ch).width + gap;
  }
}

/** Achica la letra hasta que el texto entra en el ancho. */
function fit(g: Ctx, s: string, font: (px: number) => string, px: number, max: number) {
  g.font = font(px);
  const w = g.measureText(s).width;
  if (w > max) g.font = font(Math.floor((px * max) / w));
}

function clip(g: Ctx, s: string, max: number) {
  if (g.measureText(s).width <= max) return s;
  let t = s;
  while (t && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function wrap(g: Ctx, s: string, max: number) {
  const out: string[] = [];
  for (const para of s.split("\n")) {
    let cur = "";
    for (const word of para.split(/\s+/)) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && g.measureText(next).width > max) {
        out.push(cur);
        cur = word;
      } else cur = next;
    }
    out.push(clip(g, cur, max));
  }
  return out;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
