import { LegalPage } from "@/components/legal/legal-page";
import { TermsBody } from "@/components/legal/contenido";

export const metadata = { title: "Términos de uso" };

export default function Page() {
  return (
    <LegalPage title="Términos de uso">
      <TermsBody />
    </LegalPage>
  );
}
