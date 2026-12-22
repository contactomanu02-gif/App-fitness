/**
 * Pantalla de entrada: el logo de Fitness Approach entra girando como una pelota,
 * cruzan las dos rayas rojas de la marca y la pantalla se va en diagonal (~3 s).
 *
 * Es solo CSS (no espera a que cargue JavaScript) y sale una vez por sesión:
 * el script de abajo agrega un <style> que lo oculta si ya se vio en esta pestaña
 * o si es un navegador automatizado (pruebas). Con "menos movimiento" lo oculta el CSS.
 * (No se toca el atributo del div ni de <html>: React los pisa al hidratar.)
 * En el panel del entrenador es roja y dice «Profesor», para distinguirla de la del alumno:
 * el mismo script cambia las variables --splash-* (ver globals.css).
 * Nunca bloquea: no recibe toques y al terminar queda oculta.
 */
export function Splash() {
  return (
    <>
      <div id="fa-splash" className="splash" aria-hidden>
        <div className="splash-glow" />
        <span className="splash-slash splash-slash-1" />
        <span className="splash-slash splash-slash-2" />
        <div className="splash-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-256.png" alt="" width={132} height={132} className="splash-logo" />
          <p className="splash-name">
            Fitness <span>Approach</span>
          </p>
          <p className="splash-role">Profesor</p>
          <span className="splash-bar" />
        </div>
      </div>
      <script
        // Corre apenas se lee el HTML, antes de pintar: oculta el splash si no corresponde
        dangerouslySetInnerHTML={{
          __html: `try{var c="";if(sessionStorage.getItem("fa-splash")||navigator.webdriver){c="#fa-splash{display:none}"}else{sessionStorage.setItem("fa-splash","1");if(/^\\/panel(\\/|$)/.test(location.pathname))c=":root{--splash-bg:#d8121b;--splash-line:#0b0b0b;--splash-role:block}"}if(c){var t=document.createElement("style");t.textContent=c;document.head.appendChild(t)}}catch(x){}`,
        }}
      />
    </>
  );
}
