import { describe, it, expect, beforeAll } from "vitest";
import { anon, newCoach } from "./helpers";

// Revisión general 30/11: sin iniciar sesión no se puede llamar a las funciones internas,
// pero las pantallas públicas (unirse con código, invitación) siguen funcionando,
// y con sesión todo sigue igual (las reglas de acceso usan esas funciones).
describe("permisos de funciones", () => {
  let coach: Awaited<ReturnType<typeof newCoach>>;
  let athleteId: string;

  beforeAll(async () => {
    coach = await newCoach("permisos");
    const { data, error } = await coach.client.from("athletes").insert({ org_id: coach.orgId, first_name: "Ana" }).select("id").single();
    expect(error).toBeNull();
    athleteId = data!.id;
  });

  it("sin sesión no se pueden usar las funciones internas", async () => {
    const a = anon();
    for (const [fn, args] of [
      ["athlete_org", { p_athlete: athleteId }],
      ["is_org_staff", { p_org: coach.orgId }],
      ["regenerate_join_code", { p_org: coach.orgId }],
    ] as const) {
      const { error } = await a.rpc(fn, args as never);
      expect(error, fn).not.toBeNull();
    }
  });

  it("sin sesión siguen abiertas las de las pantallas públicas", async () => {
    const a = anon();
    const { error: e1 } = await a.rpc("get_join_info", { p_code: "no-existe" });
    expect(e1).toBeNull();
    const { error: e2 } = await a.rpc("get_invitation", { p_token: "no-existe" });
    expect(e2).toBeNull();
  });

  it("con sesión las funciones y las reglas de acceso siguen funcionando", async () => {
    const { data, error } = await coach.client.rpc("is_org_staff", { p_org: coach.orgId });
    expect(error).toBeNull();
    expect(data).toBe(true);
    const { data: rows } = await coach.client.from("athletes").select("id").eq("id", athleteId);
    expect(rows).toHaveLength(1);
  });
});
