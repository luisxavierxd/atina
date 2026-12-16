// Aviso de privacidad integral (Ley Federal de Protección de Datos Personales en Posesión de los
// Particulares, DOF 20-03-2025). Lo que cambie aquí debe reflejar lo que hace el código de verdad.
import { APP } from '../brand';
import { esc } from '../md';
import { topbar } from '../ui';

export function privacyView(root: HTMLElement) {
  root.innerHTML = `${topbar({ back: '#/ajustes', title: 'Ajustes' })}
  <main id="contenido" class="shell stack privacy">
    <h1 tabindex="-1">Aviso de privacidad</h1>
    <p class="small muted">Última actualización: ${esc(APP.privacyUpdated)}</p>

    <h2>En corto</h2>
    <ul>
      <li>${esc(APP.name)} no tiene cuentas y no te pide nombre, correo, teléfono, escuela ni ningún dato que te identifique.</li>
      <li>Tu progreso se guarda <b>sólo en tu navegador</b>. No lo vemos ni lo recibimos.</li>
      <li>La telemetría está <b>apagada</b> a menos que tú la actives. Si la activas, se envían datos anónimos de tus respuestas para calibrar las preguntas.</li>
      <li>Puedes ver lo que se envió, borrarlo del servidor y apagar la telemetría desde Ajustes, cuando quieras.</li>
      <li>Si reportas una pregunta, sólo se envía cuál pregunta es y el motivo que elegiste.</li>
    </ul>

    <h2>Quién es responsable</h2>
    <p>${esc(APP.owner)}, persona física responsable de ${esc(APP.name)}. Contacto para cualquier tema de privacidad: <a href="mailto:${esc(APP.contact)}">${esc(APP.contact)}</a>.</p>

    <h2>Qué datos se tratan</h2>
    <p><b>En tu dispositivo (nunca salen de él):</b> tus respuestas, tiempos, niveles estimados, fecha de examen y ajustes. Se guardan en el almacenamiento del navegador (IndexedDB y localStorage) y puedes exportarlos o borrarlos en Ajustes.</p>
    <p><b>Sólo si activas la telemetría</b>, al terminar cada sesión se envía un paquete con:</p>
    <ul>
      <li>un identificador aleatorio nuevo para esa sesión (no se repite entre sesiones ni identifica tu dispositivo);</li>
      <li>la fecha (sin hora) y la versión del banco de preguntas;</li>
      <li>por cada pregunta: cuál fue, si acertaste, cuántos segundos tardaste, si viste la solución y tu nivel estimado en esa habilidad.</li>
    </ul>
    <p><b>Si reportas una pregunta</b> (botón “Reportar un problema con esta pregunta”), se envía sólo el identificador de la pregunta, su versión, la versión del banco, el motivo que elegiste de una lista y la fecha (sin hora). No hay texto libre ni identificador tuyo, así que un reporte no puede ligarse a ti ni a tus sesiones; por lo mismo, una vez enviado no es posible localizarlo para borrarlo.</p>
    <p>No se envían nombre, correo, ubicación, dirección IP, datos de tu dispositivo ni nada que escribas. El servidor descarta la dirección IP y los encabezados de la conexión y no guarda registros de acceso. No tratamos datos personales sensibles.</p>

    <h2>Para qué se usan</h2>
    <p>Única finalidad: estimar qué tan difícil es cada pregunta y detectar y corregir preguntas defectuosas, para que la práctica se adapte mejor a todos. No se usan para publicidad, perfiles, evaluaciones individuales ni se venden.</p>

    <h2>Tu consentimiento</h2>
    <p>La telemetría sólo se activa si marcas la casilla correspondiente. Si eres menor de 18 años, actívala sólo con el permiso de tu madre, padre o tutor. Puedes revocar tu consentimiento en cualquier momento apagándola en Ajustes; la práctica funciona igual sin ella.</p>

    <h2>Con quién se comparte</h2>
    <p>No transferimos datos a terceros. Usamos proveedores que actúan como encargados: GitHub Pages aloja la aplicación (como cualquier sitio web, recibe la petición de tu navegador para descargarla) y Cloudflare aloja el servidor y la base de datos de la telemetría. Los resultados agregados de la calibración (la dificultad de cada pregunta) pueden publicarse, porque no contienen información de nadie.</p>

    <h2>Tus derechos ARCO</h2>
    <p>Como no sabemos quién eres, tú ejerces tus derechos desde la propia aplicación, que guarda en tu navegador el identificador de cada sesión enviada:</p>
    <ul>
      <li><b>Acceso:</b> en Ajustes → “Tus datos enviados” puedes ver y descargar exactamente lo que se envió.</li>
      <li><b>Rectificación:</b> los paquetes registran respuestas tal como ocurrieron; si algo te parece incorrecto, puedes borrarlo.</li>
      <li><b>Cancelación:</b> el botón “Borrar del servidor lo que envié” elimina esas sesiones de la base de datos.</li>
      <li><b>Oposición:</b> apaga la telemetría y no se enviará nada más.</li>
    </ul>
    <p>Si borraste los datos de tu navegador, ya no hay forma de saber cuáles sesiones fueron tuyas (tampoco para nosotros). Para dudas, quejas o cualquier solicitud, escribe a <a href="mailto:${esc(APP.contact)}">${esc(APP.contact)}</a>; responderemos en los plazos que marca la ley. Si consideras que tu derecho no fue atendido, puedes acudir a la autoridad de protección de datos personales (Secretaría Anticorrupción y Buen Gobierno).</p>

    <h2>Cookies y rastreo</h2>
    <p>No usamos cookies, analítica de terceros, píxeles ni publicidad.</p>

    <h2>Cambios a este aviso</h2>
    <p>Cualquier cambio se publicará en esta página con su fecha de actualización. Si cambia lo que se envía, la telemetría se desactivará hasta que vuelvas a aceptarla.</p>
  </main>`;
  root.querySelector<HTMLElement>('h1')?.focus();
}
