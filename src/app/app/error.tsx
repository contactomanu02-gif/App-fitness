"use client";

import { ErrorScreen } from "@/components/error-screen";

// Mantiene el menú del alumno a la vista si falla una sección.
export default function ErrorPage(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} home="/app" />;
}
