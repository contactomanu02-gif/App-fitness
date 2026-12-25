import "server-only";
import { after } from "next/server";

/**
 * Hace algo cuando la persona ya recibió su respuesta (por ejemplo, avisarle al entrenador), para
 * que no tenga que esperarlo. Si falla, queda en el registro del servidor y no afecta lo guardado.
 */
export function afterResponse(task: () => Promise<unknown>) {
  after(async () => {
    try {
      await task();
    } catch (e) {
      console.error("afterResponse", e instanceof Error ? e.message : e);
    }
  });
}
