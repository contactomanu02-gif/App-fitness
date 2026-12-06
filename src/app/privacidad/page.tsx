import Link from "next/link";
import { LEGAL_CONTACT, LegalPage, LegalSection } from "@/components/legal/legal-page";

export const metadata = { title: "Política de privacidad" };

export default function Page() {
  return (
    <LegalPage title="Política de privacidad">
      <p>
        En Fitness Approach cuidamos tus datos. Esta política explica qué datos guarda la app, para qué, con quién se comparten y
        cómo podés pedir verlos, corregirlos o borrarlos. Se rige por la Ley 25.326 de Protección de los Datos Personales de la
        República Argentina.
      </p>

      <LegalSection title="Quién es responsable">
        <p>
          El responsable de tus datos es tu entrenador de Fitness Approach, que es quien te invitó a la app. Para cualquier consulta
          sobre tus datos escribile a {LEGAL_CONTACT}.
        </p>
      </LegalSection>

      <LegalSection title="Qué datos guardamos">
        <ul>
          <li>Datos de tu cuenta: nombre, email, teléfono y contraseña (guardada cifrada: nadie la puede leer).</li>
          <li>Tu ficha: fecha de nacimiento, sexo, altura, peso, deporte, nivel, objetivos, días disponibles, equipamiento y datos de tu deporte (por ejemplo, handicap).</li>
          <li>
            Datos de salud: lesiones, molestias y dolor que reportás o que carga tu entrenador. La ley los considera datos sensibles:
            solo se usan para cuidar tu entrenamiento y solo los ve tu entrenador.
          </li>
          <li>Tu entrenamiento: sesiones, kilos, esfuerzo, comentarios, tests, evaluaciones físicas, competencias y desafíos.</li>
          <li>Fotos: tu foto de perfil y los informes que suba tu entrenador.</li>
          <li>Si activás los avisos en el celular, un identificador técnico de tu navegador para poder mandártelos.</li>
        </ul>
        <p>No usamos publicidad ni herramientas de seguimiento o analítica de terceros.</p>
      </LegalSection>

      <LegalSection title="Para qué los usamos">
        <ul>
          <li>Armar, ajustar y seguir tu plan de entrenamiento según tu calendario de competencias.</li>
          <li>Mostrarte tu progreso y avisarte de tus entrenamientos.</li>
          <li>Que tu entrenador vea tu cumplimiento, cargas y molestias para cuidarte.</li>
        </ul>
        <p>Nunca vendemos ni alquilamos tus datos.</p>
      </LegalSection>

      <LegalSection title="Quién puede verlos">
        <ul>
          <li>Vos ves tus datos. Tu entrenador ve los datos de sus alumnos. Ningún otro alumno ni otro entrenador puede verlos.</li>
          <li>
            Para funcionar, la app usa proveedores que guardan o procesan datos por cuenta nuestra: Supabase (base de datos y
            archivos, en servidores de San Pablo, Brasil), Cloudflare (servidor de la app), y los servicios de avisos de Apple,
            Google o Mozilla si activás las notificaciones. Los videos de los ejercicios se reproducen desde YouTube.
          </li>
          <li>
            Tu entrenador puede usar herramientas de software de terceros para planificar tu entrenamiento, compartiendo solo los
            datos de entrenamiento necesarios. Cada plan lo revisa y aprueba tu entrenador.
          </li>
        </ul>
        <p>Al aceptar esta política autorizás estos usos y la transferencia de tus datos a esos proveedores fuera de Argentina.</p>
      </LegalSection>

      <LegalSection title="Cómo los protegemos">
        <ul>
          <li>Conexión cifrada (HTTPS) y contraseñas cifradas.</li>
          <li>Reglas de acceso en la base de datos que impiden que un usuario vea datos de otro, revisadas automáticamente cada semana.</li>
          <li>Copias de seguridad diarias cifradas.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Cuánto tiempo los guardamos">
        <p>
          Mientras seas alumno. Si dejás de entrenar, tu entrenador puede archivar tu ficha (para retomarla si volvés) o borrarla.
          Al borrarla se eliminan tus datos de la app; las copias de seguridad cifradas se borran solas en un máximo de 90 días.
        </p>
      </LegalSection>

      <LegalSection title="Tus derechos">
        <p>
          Podés pedir en cualquier momento ver tus datos, corregirlos, actualizarlos o borrarlos, y retirar tu consentimiento,
          escribiéndole a {LEGAL_CONTACT}. El acceso es gratuito (Ley 25.326, art. 14). Respondemos los pedidos de acceso dentro
          de los 10 días corridos y los de corrección o borrado dentro de los 5 días hábiles.
        </p>
        <p>
          La Agencia de Acceso a la Información Pública, órgano de control de la Ley 25.326, atiende las denuncias y reclamos de
          quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos
          personales.
        </p>
      </LegalSection>

      <LegalSection title="Cambios">
        <p>
          Si cambiamos esta política te lo avisamos en la app. Ver también los <Link href="/terminos" className="underline">términos de uso</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
