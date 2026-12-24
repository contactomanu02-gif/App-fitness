import Link from "@/components/link";
import { requireAthlete } from "@/lib/session";
import { BottomNav, SideNav, type NavItem } from "@/components/shell/nav";
import { ScrollArea } from "@/components/shell/scroll-area";
import { ThemeToggle } from "@/components/theme";
import { BRAND_NAME, BrandMark, Logo } from "@/components/brand/logo";
import { TimezoneSync } from "@/components/shell/timezone-sync";

const items: NavItem[] = [
  { href: "/app", label: "Hoy", icon: "home", exact: true, also: ["/app/express"] },
  { href: "/app/calendario", label: "Calendario", icon: "calendar" },
  { href: "/app/progreso", label: "Progreso", icon: "chart" },
  { href: "/app/perfil", label: "Perfil", icon: "user" },
];

export default async function AthleteLayout({ children }: { children: React.ReactNode }) {
  const { staffOrg, athlete } = await requireAthlete();
  return (
    <div className="shell md:grid md:min-h-dvh md:grid-cols-[220px_1fr]">
      <aside className="sticky top-0 hidden h-dvh self-start flex-col border-r border-white/10 bg-[#0b0b0b] px-3 py-5 text-white md:flex">
        <BrandMark className="mb-6 px-2 py-1" />
        <SideNav items={items} />
        <div className="mt-auto space-y-1">
          {staffOrg ? (
            <Link href="/panel" className="block rounded-xl px-3 py-2 text-sm text-white/70 hover:bg-white/10 hover:text-white">Ir al panel de entrenador</Link>
          ) : null}
          <Link href="/cuenta" className="block rounded-xl px-3 py-2 text-sm text-white/70 hover:bg-white/10 hover:text-white">Mi cuenta</Link>
          <ThemeToggle className="text-white/70 hover:bg-white/10 hover:text-white" />
        </div>
      </aside>
      <div className="shell-main">
        <header className="relative z-20 shrink-0 flex items-center justify-between border-b-2 border-accent bg-[#0b0b0b] px-4 text-white pt-[calc(env(safe-area-inset-top)+min(env(safe-area-inset-top),14px))] md:hidden">
          <div className="flex min-w-0 items-center gap-2 py-2">
            <Logo size={32} />
            <span className="truncate font-display text-base font-bold tracking-wide uppercase">{BRAND_NAME}</span>
          </div>
          <ThemeToggle className="text-white/70 hover:bg-white/10 hover:text-white" />
        </header>
        <ScrollArea>
          <main className="rise mx-auto max-w-xl px-4 pt-3 pb-6 md:pt-8 md:pb-28">{children}</main>
        </ScrollArea>
      </div>
      <BottomNav items={items} />
      <TimezoneSync saved={athlete.timezone} />
    </div>
  );
}
