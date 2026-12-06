import Link from "next/link";
import { LEGAL_CONTACT, LegalPage, LegalSection } from "@/components/legal/legal-page";

export const metadata = { title: "Términos de uso" };

export default function Page() {
  return (
    <LegalPage title="Términos de uso">
      <p>
        Estos términos explican las reglas para usar la app de Fitness Approach. Al crear tu cuenta o usar la app los aceptás.
      </p>

      <LegalSection title="Qué es la app">
        <p>
          Una herramienta para que tu entrenador te arme, asigne y siga tu plan de entrenamiento, y para que vos veas tus sesiones,
          registres lo que hiciste y sigas tu progreso. El acceso es personal y lo da tu entrenador.
        </p>
      </LegalSection>

      <LegalSection title="Tu cuenta">
        <ul>
          <li>Es personal: no la compartas. Cuidá tu contraseña y avisale a tu entrenador si creés que alguien más entró.</li>
          <li>Cargá datos reales y mantenelos al día, en especial lesiones y molestias.</li>
          <li>No intentes acceder a datos de otras personas ni usar la app para algo distinto de tu entrenamiento.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Salud y seguridad">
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

      <LegalSection title="Pagos">
        <p>
          El servicio de entrenamiento se acuerda y se paga directamente con tu entrenador, fuera de la app. Si dejás de ser
          alumno, tu entrenador puede archivar o cerrar tu acceso.
        </p>
      </LegalSection>

      <LegalSection title="Contenido">
        <p>
          Los planes, rutinas y textos de la app son de Fitness Approach y son para tu uso personal: no los copies ni los
          distribuyas. Los videos de ejercicios son de YouTube y pertenecen a sus autores.
        </p>
      </LegalSection>

      <LegalSection title="Disponibilidad">
        <p>
          Hacemos lo posible para que la app funcione siempre y tus datos estén seguros, con copias de seguridad diarias. Igual
          puede haber cortes por mantenimiento o fallas de los proveedores. Si la app no anda, tu entrenador te pasa la sesión
          por otro medio.
        </p>
      </LegalSection>

      <LegalSection title="Privacidad">
        <p>
          Cómo cuidamos tus datos está en la <Link href="/privacidad" className="underline">política de privacidad</Link>.
        </p>
      </LegalSection>

      <LegalSection title="Cambios y contacto">
        <p>
          Si cambiamos estos términos te avisamos en la app. Consultas: {LEGAL_CONTACT}. Se aplican las leyes de la República
          Argentina.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
