"use client";

// Último recurso: si falla hasta el diseño general de la app. HTML simple, sin depender de nada.
export default function GlobalError() {
  return (
    <html lang="es-AR">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, textAlign: "center", padding: 24 }}>
        <div>
          <h1 style={{ fontSize: 20 }}>No se pudo cargar</h1>
          <p style={{ opacity: 0.7 }}>Puede ser la conexión o un problema momentáneo. Tus datos están guardados.</p>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: 12, padding: "10px 18px", borderRadius: 12, border: 0, background: "#111", color: "#fff", fontSize: 15 }}
          >
            Reintentar
          </button>
        </div>
      </body>
    </html>
  );
}
