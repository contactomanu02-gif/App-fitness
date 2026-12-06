import { LegalPage } from "@/components/legal/legal-page";
import { PrivacyBody } from "@/components/legal/contenido";

export const metadata = { title: "Política de privacidad" };

export default function Page() {
  return (
    <LegalPage title="Política de privacidad">
      <PrivacyBody />
    </LegalPage>
  );
}
