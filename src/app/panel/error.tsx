"use client";

import { ErrorScreen } from "@/components/error-screen";

// Mantiene el menú del panel a la vista si falla una sección.
export default function ErrorPage(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} home="/panel" />;
}
