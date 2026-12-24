import Link from "@/components/link";
import { LEGAL_CONTACT, LegalSection } from "@/components/legal/legal-page";

// Textos legales. Se usan en /terminos y /privacidad (secciones plegables) y, en letra chica
// y sin plegar (compact), dentro de «Leer términos y condiciones» del registro.

export function TermsBody({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <p>
        Estos términos explican las reglas para usar la app de Fitness Approach. Al crear tu cuenta o usar la app los aceptás.
      </p>

      <LegalSection compact={compact} title="Qué es la app">
        <p>
          Una herramienta para que tu entrenador te arme, asigne y siga tu plan de entrenamiento, y para que vos veas tus sesiones,
          registres lo que hiciste y sigas tu progreso. El acceso es personal y lo da tu entrenador.
        </p>
      </LegalSection>

      <LegalSection compact={compact} title="Tu cuenta">
        <ul>
          <li>Es personal: no la compartas. Cuidá tu contraseña y avisale a tu entrenador si creés que alguien más entró.</li>
          <li>Cargá datos reales y mantenelos al día, en especial lesiones y molestias.</li>
          <li>No intentes acceder a datos de otras personas ni usar la app para algo distinto de tu entrenamiento.</li>
        </ul>
      </LegalSection>

      <LegalSection compact={compact} title="Salud y seguridad">
        <ul>
          <li>
            Antes de empezar un plan de entrenamiento es recomendable contar con un apto médico. Si tenés una condición de salud,
            consultá a tu médico.
          </li>
          <li>
            Entrená dentro de tus posibilidades, con buena técnica y con los descansos indicados. Si sentís dolor, mareo o
            cualquier síntoma fuera de lo normal, pará y avisale a tu entrenador.
          </li>
          <li>Los kilos sugeridos y los videos son una guía: ajustalos a cómo te sentís ese día.</li>
          <li>La app no reemplaza la consulta médica ni la atención de un profesional de la salud.</li>
        </ul>
      </LegalSection>

      <LegalSection compact={compact} title="Pagos">
        <p>
          El servicio de entrenamiento se acuerda y se paga directamente con tu entrenador, fuera de la app. Si dejás de ser
          alumno, tu entrenador puede archivar o cerrar tu acceso.
        </p>
      </LegalSection>

      <LegalSection compact={compact} title="Contenido">
        <p>
          Los planes, rutinas y textos de la app son de Fitness Approach y son para tu uso personal: no los copies ni los
          distribuyas. Los videos de ejercicios son de YouTube y pertenecen a sus autores.
        </p>
      </LegalSection>

      <LegalSection compact={compact} title="Disponibilidad">
        <p>
          Hacemos lo posible para que la app funcione siempre y tus datos estén seguros, con copias de seguridad diarias. Igual
          puede haber cortes por mantenimiento o fallas de los proveedores. Si la app no anda, tu entrenador te pasa la sesión
          por otro medio.
        </p>
      </LegalSection>

      <LegalSection compact={compact} title="Privacidad">
        <p>
          Cómo cuidamos tus datos está en la <Link href="/privacidad" className="underline">política de privacidad</Link>.
        </p>
      </LegalSection>

      <LegalSection compact={compact} title="Cambios y contacto">
        <p>
          Si cambiamos estos términos te avisamos en la app. Consultas: {LEGAL_CONTACT}. Se aplican las leyes de la República
          Argentina.
        </p>
      </LegalSection>
    </>
  );
}

export function PrivacyBody({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <p>
        En Fitness Approach cuidamos tus datos. Esta política explica qué datos guarda la app, para qué, con quién se comparten y
        cómo podés pedir verlos, corregirlos o borrarlos. Se rige por la Ley 25.326 de Protección de los Datos Personales de la
        República Argentina.
      </p>

      <LegalSection compact={compact} title="Quién es responsable">
        <p>
          El responsable de tus datos es tu entrenador de Fitness Approach, que es quien te invitó a la app. Para cualquier consulta
          sobre tus datos escribile a {LEGAL_CONTACT}.
        </p>
      </LegalSection>

      <LegalSection compact={compact} title="Qué datos guardamos">
        <ul>
          <li>Datos de tu cuenta: nombre, email, teléfono y contraseña (guardada cifrada: nadie la puede leer).</li>
          <li>Tu ficha: fecha de nacimiento, sexo, altura, peso, deporte, nivel, objetivos, días disponibles, equipamiento y datos de tu deporte (por ejemplo, handicap).</li>
          <li>
            Datos de salud: lesiones, molestias y dolor que reportás o que carga tu entrenador. La ley los considera datos sensibles:
            solo se usan para cuidar tu entrenamiento y solo los ve tu entrenador.
          </li>
          <li>Tu entrenamiento: sesiones, kilos, esfuerzo, comentarios, tests, evaluaciones físicas, competencias, desafíos y Rutinas Express que hiciste.</li>
          <li>Fotos: tu foto de perfil y los informes que suba tu entrenador.</li>
          <li>Si activás los avisos en el celular, un identificador técnico de tu navegador para poder mandártelos.</li>
        </ul>
        <p>No usamos publicidad ni herramientas de seguimiento o analítica de terceros.</p>
      </LegalSection>

      <LegalSection compact={compact} title="Para qué los usamos">
        <ul>
          <li>Armar, ajustar y seguir tu plan de entrenamiento según tu calendario de competencias.</li>
          <li>Mostrarte tu progreso y avisarte de tus entrenamientos.</li>
          <li>Que tu entrenador vea tu cumplimiento, cargas y molestias para cuidarte.</li>
        </ul>
        <p>Nunca vendemos ni alquilamos tus datos.</p>
      </LegalSection>

      <LegalSection compact={compact} title="Quién puede verlos">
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

      <LegalSection compact={compact} title="Cómo los protegemos">
        <ul>
          <li>Conexión cifrada (HTTPS) y contraseñas cifradas.</li>
          <li>Reglas de acceso en la base de datos que impiden que un usuario vea datos de otro, revisadas automáticamente cada semana.</li>
          <li>Copias de seguridad diarias cifradas.</li>
        </ul>
      </LegalSection>

      <LegalSection compact={compact} title="Cuánto tiempo los guardamos">
        <p>
          Mientras seas alumno. Si dejás de entrenar, tu entrenador puede archivar tu ficha (para retomarla si volvés) o borrarla.
          Al borrarla se eliminan tus datos de la app; las copias de seguridad cifradas se borran solas en un máximo de 90 días.
        </p>
      </LegalSection>

      <LegalSection compact={compact} title="Tus derechos">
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

      <LegalSection compact={compact} title="Cambios">
        <p>
          Si cambiamos esta política te lo avisamos en la app. Ver también los <Link href="/terminos" className="underline">términos de uso</Link>.
        </p>
      </LegalSection>
    </>
  );
}
