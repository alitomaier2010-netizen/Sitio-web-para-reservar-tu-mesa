const hotspotsEl = document.getElementById("hotspots");
const infoMesaEl = document.getElementById("info-mesa");
const infoMesaContentEl = document.getElementById("infoMesaContent");
const btnEdit = document.getElementById("btnEdit");
const mapaEl = document.getElementById("mapa");
const editBarEl = document.getElementById("editBar");
const editEstadoEl = document.getElementById("editEstado");
const btnDeshacer = document.getElementById("btnDeshacer");
const btnGuardarPos = document.getElementById("btnGuardarPos");
const flotanteEl = document.getElementById("mesaFlotante");
const flotanteBodyEl = document.getElementById("mesaFlotanteBody");

const formatoARS = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

const SECTOR_TAMANO = {
  Escenario: "lg",
  Platea: "lg",
  "VIP Suite": "md-lg",
  Gradas: "md",
  "Balcón Tincho": "md",
  "Balcón Canepa": "md",
  "VIP Burbuja": "sm",
  "Ultra VIP": "sm",
  VIP: "sm",
};

let diaSeleccionado = null;
let mesaActual = null;
let FECHAS = { hoy: null, viernes: null, sabado: null };
let API_OK = false;
let editMode = false;
let USUARIO = null;

// Reglas de reserva (las mismas que controla api/reservar.php).
// Para reservar hace falta una cuenta; sin cuenta solo se mira el mapa.
const LIMITE_CUENTA = 10;
const URL_ENTRAR = "../portada.html?entrar=1";
const AVISO_PUERTA = "Si no estás en puerta antes de las 2:30 AM, se pierde la seña y la mesa.";

// Modo edición: posiciones tal como están guardadas en MySQL y mesas movidas
// que todavía no se guardaron.
const posGuardada = {};
const cambiosPos = new Set();
let arrastre = null;
let flotanteCerrado = false;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function redondear(n) {
  return Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
}

function fechaLinda(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const meses = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
  return `${d} ${meses[m - 1]}`;
}

async function apiGet(url) {
  const r = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function cargarFechas() {
  try {
    const d = await apiGet("api/fechas.php");
    if (d.ok) {
      FECHAS = { hoy: d.hoy, viernes: d.viernes, sabado: d.sabado };
      API_OK = true;
      return true;
    }
  } catch (e) {
    const hoy = new Date();
    const target = (dow) => {
      const diff = (dow - hoy.getDay() + 7) % 7;
      const f = new Date(hoy);
      f.setDate(hoy.getDate() + diff);
      return f.toISOString().slice(0, 10);
    };
    FECHAS = { hoy: hoy.toISOString().slice(0, 10), viernes: target(5), sabado: target(6) };
    API_OK = false;
  }
  return false;
}

// Copia a las mesas locales lo que vino de MySQL. Las posiciones solo se
// pisan si esa mesa no tiene cambios sin guardar en el modo edición.
function aplicarMesasApi(lista, conDia) {
  for (const m of lista) {
    let local = MESAS_BY_ID[m.id];
    if (!local) {
      // Mesa que existe en la base pero no en data.js: la sumamos igual.
      local = { id: String(m.id), estado: "disponible" };
      MESAS.push(local);
      MESAS_BY_ID[local.id] = local;
    }
    local.sector = m.sector;
    local.capacidad = m.capacidad;
    local.categoriaPrecio = m.categoriaPrecio;
    local.vendible = m.vendible;
    if (m.publica) local.publica = m.publica;
    if (m.precios !== undefined) local.precios = m.precios;
    if (!cambiosPos.has(local.id)) {
      local.x = m.x;
      local.y = m.y;
    }
    posGuardada[local.id] = [m.x, m.y];
    local.estado = m.estado;
    if (conDia) {
      local.disponibleFecha = m.disponible;
      local.precioApi = m.precioInfo;
    }
  }
}

async function cargarMesas(dia) {
  if (!dia) {
    try {
      const d = await apiGet("api/mesas.php");
      if (d.ok) {
        API_OK = true;
        FECHAS = d.fechas || FECHAS;
        aplicarMesasApi(d.mesas, false);
      }
    } catch (e) {
      API_OK = false;
    }
    renderHotspots();
    return;
  }
  let fecha = FECHAS[dia];
  // Si las fechas todavía no llegaron (click muy rápido al entrar), las pedimos
  // antes de consultar disponibilidad: nunca mandamos fecha nula.
  if (!fecha) {
    await cargarFechas();
    fecha = FECHAS[dia];
  }
  if (!fecha) {
    renderHotspots();
    return;
  }
  try {
    const d = await apiGet(`api/mesas.php?dia=${dia}&fecha=${fecha}`);
    if (d.ok) {
      API_OK = true;
      FECHAS = d.fechas || FECHAS;
      aplicarMesasApi(d.mesas, true);
    }
  } catch (e) {
    API_OK = false;
  }
  renderHotspots();
}

function precioEfectivo(m, dia) {
  if (m.precioApi && diaSeleccionado && dia === diaSeleccionado) return m.precioApi;
  return precioDelDia(m, dia);
}

// Precio de un día cualquiera: primero lo que vino de MySQL, si no data.js.
function precioDelDia(m, dia) {
  if (!dia || !m.vendible) return null;
  if (m.precios && m.precios[dia] !== undefined) return m.precios[dia];
  if (typeof getPrecio === "function") return getPrecio(m, dia);
  return null;
}

function disponibleEfectivo(m) {
  if (typeof m.disponibleFecha === "boolean" && diaSeleccionado && API_OK) {
    return m.disponibleFecha && m.estado !== "reservada";
  }
  return m.estado !== "reservada";
}

function renderHotspots() {
  hotspotsEl.innerHTML = "";
  MESAS.forEach((m) => {
    const bloqueada = !disponibleEfectivo(m) && m.vendible;
    const btn = document.createElement("button");
    btn.className = `hotspot hotspot--${SECTOR_TAMANO[m.sector] || "md"}`;
    if (m.estado === "reservada" || bloqueada) btn.classList.add("is-reservada");
    if (editMode) btn.classList.add("is-editable");
    if (cambiosPos.has(m.id)) btn.classList.add("is-movida");
    if (mesaActual && mesaActual.id === m.id) btn.classList.add("is-selected");
    btn.style.left = `${m.x}%`;
    btn.style.top = `${m.y}%`;
    btn.textContent = m.id;
    btn.dataset.id = m.id;
    btn.setAttribute("aria-label", `Mesa ${m.id}`);
    btn.title = `Mesa ${m.id} · ${m.sector}`;

    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      // En modo edición la mesa se elige al apretarla (pointerdown).
      if (editMode) return;
      seleccionarMesa(m.id);
    });
    btn.addEventListener("pointerdown", (ev) => empezarArrastre(ev, m, btn));

    hotspotsEl.appendChild(btn);
  });
  actualizarFlotante();
}

function seleccionarMesa(id) {
  mesaActual = MESAS_BY_ID[id];
  flotanteCerrado = false;
  hotspotsEl.querySelectorAll(".hotspot").forEach((el) => {
    el.classList.toggle("is-selected", el.dataset.id === id);
  });
  mostrarInfo(mesaActual);
  actualizarFlotante();
}

async function elegirDia(dia) {
  diaSeleccionado = dia;
  await cargarMesas(dia);
  if (mesaActual) mostrarInfo(mesaActual);
  actualizarFlotante();
}

// ---------------------------------------------------------------------------
// Cuadro flotante (arriba a la derecha) con la info rápida de la mesa elegida
// ---------------------------------------------------------------------------

function textoPrecio(info, campo) {
  if (!info) return "—";
  if (campo === "consumo") {
    if (info.full) return "Incluido";
    return info.consumo == null ? "—" : formatoARS.format(info.consumo);
  }
  return formatoARS.format(info.precio);
}

function actualizarFlotante() {
  if (!flotanteEl) return;
  const m = mesaActual;
  if (!m || flotanteCerrado) {
    flotanteEl.hidden = true;
    return;
  }

  const dias = [
    ["viernes", "Vie"],
    ["sabado", "Sáb"],
  ];
  const reservada = m.vendible && !disponibleEfectivo(m);
  const estado = !m.vendible
    ? '<span class="mf__estado mf__estado--no">No se reserva</span>'
    : reservada
      ? '<span class="mf__estado mf__estado--reservada">Reservada</span>'
      : '<span class="mf__estado mf__estado--disponible">Disponible</span>';

  let precios = "";
  if (m.vendible) {
    const cabecera = dias
      .map(([dia, corto]) => {
        const f = FECHAS[dia] ? ` ${fechaLinda(FECHAS[dia])}` : "";
        const cls = dia === diaSeleccionado ? ' class="is-dia"' : "";
        return `<th scope="col"${cls}>${corto}${f}</th>`;
      })
      .join("");
    const fila = (titulo, campo) =>
      `<tr><th scope="row">${titulo}</th>${dias
        .map(([dia]) => {
          const cls = dia === diaSeleccionado ? ' class="is-dia"' : "";
          return `<td${cls}>${textoPrecio(precioDelDia(m, dia), campo)}</td>`;
        })
        .join("")}</tr>`;
    precios = `
      <table class="mf__precios">
        <thead><tr><td></td>${cabecera}</tr></thead>
        <tbody>${fila("Valor", "precio")}${fila("Consumo", "consumo")}</tbody>
      </table>`;
  } else {
    precios = '<p class="mf__nota">Este sector no se reserva online.</p>';
  }

  const extra = editMode
    ? `<p class="mf__pos">Posición: x ${m.x.toFixed(2)} · y ${m.y.toFixed(2)}${
        cambiosPos.has(m.id) ? ' <span class="mf__sin-guardar">sin guardar</span>' : ""
      }</p>`
    : m.vendible
      ? '<button type="button" class="mf__ir" id="mfIrReserva">Reservar esta mesa ↓</button>'
      : "";

  flotanteBodyEl.innerHTML = `
    <p class="mf__sector">${esc(m.sector)}</p>
    <p class="mf__titulo">Mesa ${esc(m.id)} ${estado}</p>
    <div class="mf__personas">
      <span>Personas</span>
      <strong>${Number(m.capacidad) || "—"}</strong>
    </div>
    ${precios}
    ${extra}
  `;
  flotanteEl.hidden = false;

  document.getElementById("mfIrReserva")?.addEventListener("click", () => {
    infoMesaEl.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

// Cerrar solo esconde el cuadro: la mesa sigue elegida abajo para reservar.
// Vuelve a aparecer al elegir otra mesa.
document.getElementById("mesaFlotanteCerrar")?.addEventListener("click", () => {
  flotanteCerrado = true;
  flotanteEl.hidden = true;
});

function mensajeReservaLocal(m, precioInfo) {
  const diaLabel = diaSeleccionado === "viernes" ? "viernes" : "sábado";
  const fecha = FECHAS[diaSeleccionado] ? ` ${fechaLinda(FECHAS[diaSeleccionado])}` : "";
  const detalle = precioInfo.full
    ? `${formatoARS.format(precioInfo.precio)} full`
    : `${formatoARS.format(precioInfo.precio)} de mesa con ${formatoARS.format(precioInfo.consumo)} de consumo`;
  return `Hola! Quiero reservar la mesa ${m.id} (${m.sector}) para el ${diaLabel}${fecha}. Vi que sale ${detalle}. Entiendo que si no estoy en puerta antes de las 2:30 AM pierdo la seña y la mesa.`;
}

// El panel se vuelve a dibujar después de reservar, así que el aviso hay que
// buscarlo de nuevo: si no, el mensaje de "reserva guardada" desaparece.
function avisoReserva(texto) {
  const aviso = document.getElementById("reservaAviso");
  if (!aviso) return;
  aviso.hidden = false;
  aviso.textContent = texto;
}

async function reservarMesa() {
  if (!mesaActual || !diaSeleccionado) return;
  const nombreEl = document.getElementById("resNombre");
  const contactoEl = document.getElementById("resContacto");
  const aviso = document.getElementById("reservaAviso");
  const nombre = (nombreEl?.value || "").trim();
  const contacto = (contactoEl?.value || "").trim();

  if (nombre.length < 2) {
    if (aviso) { aviso.hidden = false; aviso.textContent = "Escribí tu nombre para reservar."; }
    nombreEl?.focus();
    return;
  }
  if (contacto.length < 3) {
    if (aviso) { aviso.hidden = false; aviso.textContent = "Dejanos un contacto (celu o Instagram)."; }
    contactoEl?.focus();
    return;
  }

  const btn = document.getElementById("btnReservar");
  if (btn) { btn.disabled = true; btn.textContent = "Guardando..."; }

  const fecha_evento = FECHAS[diaSeleccionado];
  const payload = {
    mesa_id: mesaActual.id,
    dia: diaSeleccionado,
    fecha_evento,
    cliente_nombre: nombre,
    cliente_contacto: contacto,
  };

  try {
    const r = await fetch("api/reservar.php", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await r.json();
    if (d && d.login) {
      USUARIO = null;
      mostrarInfo(mesaActual);
      return;
    }
    if (!r.ok || !d.ok) throw new Error(d.error || `HTTP ${r.status}`);

    try {
      await navigator.clipboard.writeText(d.mensaje);
    } catch (e) {}
    mesaActual.estado = "reservada";
    mesaActual.disponibleFecha = false;
    renderHotspots();
    mostrarInfo(mesaActual);
    avisoReserva(`¡Reserva #${d.reserva_id} guardada! Se copió el mensaje, pegalo en Instagram. Recordá: ${d.aviso || AVISO_PUERTA}`);
    window.open(d.instagram_url, "_blank", "noopener");
    return;
  } catch (e) {
    if (!API_OK) {
      const precioInfo = precioEfectivo(mesaActual, diaSeleccionado);
      const mensaje = mensajeReservaLocal(mesaActual, precioInfo);
      try { await navigator.clipboard.writeText(mensaje); } catch (err) {}
      if (aviso) {
        aviso.hidden = false;
        aviso.textContent = "No se pudo guardar la reserva. Te abrimos Instagram para coordinar.";
      }
      window.open(`https://instagram.com/${mesaActual.publica.instagram}`, "_blank", "noopener");
      if (btn) { btn.disabled = false; btn.textContent = "Reservar mesa"; }
      return;
    }
    if (btn) { btn.disabled = false; btn.textContent = "Reservar mesa"; }
    await cargarMesas(diaSeleccionado);
    if (mesaActual) mostrarInfo(mesaActual);
    avisoReserva(`No se pudo reservar: ${e.message}`);
  }
}

function mostrarInfo(m) {
  const reservada = !disponibleEfectivo(m) && m.vendible;
  const estadoLabel = reservada ? "Reservada" : "Disponible";
  const estadoCls = reservada ? "reservada" : "disponible";

  if (!m.vendible) {
    infoMesaContentEl.innerHTML = `
      <p class="mesa-info__sector">${m.sector}</p>
      <h2 class="mesa-info__titulo">Mesa ${m.id}</h2>
      <p class="mesa-info__no-vendible">Este sector no está disponible para reservar. Consultá con nuestro público en el lugar.</p>
      <div class="mesa-info__publica">
        <p class="mesa-info__publica-label">Tu público a cargo</p>
        <p class="mesa-info__publica-nombre">${m.publica.nombre}</p>
        <a class="mesa-info__ig" href="https://instagram.com/${m.publica.instagram}" target="_blank" rel="noopener">
          📷 @${m.publica.instagram}
        </a>
      </div>
    `;
    return;
  }

  const precioInfo = diaSeleccionado ? precioEfectivo(m, diaSeleccionado) : null;
  const puedeReservar = !reservada && !!precioInfo;
  const fechaTxt = diaSeleccionado && FECHAS[diaSeleccionado]
    ? ` · ${diaSeleccionado === "viernes" ? "Viernes" : "Sábado"} ${fechaLinda(FECHAS[diaSeleccionado])}`
    : "";

  const preciosHtml = precioInfo
    ? `
      <div class="mesa-info__dato">
        <span class="mesa-info__dato-label">Capacidad</span>
        <span class="mesa-info__dato-valor">${m.capacidad} personas</span>
      </div>
      ${
        precioInfo.full
          ? `
      <div class="mesa-info__dato">
        <span class="mesa-info__dato-label">Precio (todo incluido)${fechaTxt}</span>
        <span class="mesa-info__dato-valor">${formatoARS.format(precioInfo.precio)}</span>
      </div>`
          : `
      <div class="mesa-info__dato">
        <span class="mesa-info__dato-label">Consumo mínimo${fechaTxt}</span>
        <span class="mesa-info__dato-valor">${formatoARS.format(precioInfo.consumo)}</span>
      </div>
      <div class="mesa-info__dato">
        <span class="mesa-info__dato-label">Precio de la mesa${fechaTxt}</span>
        <span class="mesa-info__dato-valor">${formatoARS.format(precioInfo.precio)}</span>
      </div>`
      }
    `
    : `
      <div class="mesa-info__dato">
        <span class="mesa-info__dato-label">Capacidad</span>
        <span class="mesa-info__dato-valor">${m.capacidad} personas</span>
      </div>
      <div class="mesa-info__dato mesa-info__dato--placeholder">
        <span class="mesa-info__dato-valor">Elegí un día para ver el precio</span>
      </div>
    `;

  infoMesaContentEl.innerHTML = `
    <p class="mesa-info__sector">${m.sector}</p>
    <h2 class="mesa-info__titulo">
      Mesa ${m.id}
      <span class="mesa-info__estado mesa-info__estado--${estadoCls}">${estadoLabel}</span>
    </h2>

    <div class="dia-selector">
      <span class="dia-selector__label">Elegí el día:</span>
      <div class="dia-selector__botones">
        <button type="button" class="dia-btn ${diaSeleccionado === "viernes" ? "is-selected" : ""}" data-dia="viernes">
          Viernes${FECHAS.viernes ? ` ${fechaLinda(FECHAS.viernes)}` : ""}
        </button>
        <button type="button" class="dia-btn ${diaSeleccionado === "sabado" ? "is-selected" : ""}" data-dia="sabado">
          Sábado${FECHAS.sabado ? ` ${fechaLinda(FECHAS.sabado)}` : ""}
        </button>
      </div>
    </div>

    <div class="mesa-info__grid">
      ${preciosHtml}
    </div>

    <div class="mesa-info__publica">
      <p class="mesa-info__publica-label">Tu público a cargo</p>
      <p class="mesa-info__publica-nombre">${m.publica.nombre}</p>
      <a class="mesa-info__ig" href="https://instagram.com/${m.publica.instagram}" target="_blank" rel="noopener">
        📷 @${m.publica.instagram}
      </a>
    </div>

    ${USUARIO ? `
    <div class="res-form">
      <label class="res-form__label" for="resNombre">Tu nombre</label>
      <input class="res-form__input" id="resNombre" type="text" maxlength="100" placeholder="Ej: Alexis" autocomplete="name" />
      <label class="res-form__label" for="resContacto">Tu contacto (celu o Instagram)</label>
      <input class="res-form__input" id="resContacto" type="text" maxlength="100" placeholder="Ej: 11 1234 5678 / @usuario" autocomplete="tel" />
    </div>

    <div class="aviso-puerta" role="note">
      <span class="aviso-puerta__icono" aria-hidden="true">⏰</span>
      <p class="aviso-puerta__texto">${esc(AVISO_PUERTA)}</p>
    </div>

    <button type="button" id="btnReservar" class="btn-reservar" ${puedeReservar ? "" : "disabled"}>
      ${reservada ? "Mesa ya reservada para esa fecha" : "Reservar mesa"}
    </button>
    <p class="reserva-limite">Con tu cuenta podés tener hasta ${LIMITE_CUENTA} reservas activas.</p>
    <p id="reservaAviso" class="reserva-aviso" hidden></p>
    ` : `
    <p class="pedir-cuenta" role="note">Debés <a href="${URL_ENTRAR}">loguearte</a> para poder reservar una mesa.</p>
    `}
  `;

  infoMesaContentEl.querySelectorAll(".dia-btn").forEach((b) => {
    b.addEventListener("click", () => elegirDia(b.dataset.dia));
  });

  // Si hay sesión, precargamos el nombre de la cuenta (el contacto lo completa
  // la persona, porque puede ser celu o Instagram).
  if (USUARIO) {
    const nombreInput = document.getElementById("resNombre");
    if (nombreInput) nombreInput.value = USUARIO.nombre_completo;
  }

  const btnReservar = document.getElementById("btnReservar");
  if (USUARIO && btnReservar && puedeReservar) {
    btnReservar.addEventListener("click", reservarMesa);
  }
}

// ---------------------------------------------------------------------------
// Modo edición (solo cuentas admin): arrastrar mesas y guardarlas en MySQL
// ---------------------------------------------------------------------------

function setEditMode(on) {
  editMode = on;
  document.body.classList.toggle("edit-mode", on);
  if (btnEdit) btnEdit.textContent = on ? "✔ Terminar edición" : "⚙ Editar mapa";
  if (editBarEl) editBarEl.hidden = !on;
  renderHotspots();
  actualizarEditBar();
}

function marcarMovida(m) {
  const g = posGuardada[m.id];
  if (g && g[0] === m.x && g[1] === m.y) cambiosPos.delete(m.id);
  else cambiosPos.add(m.id);
  const btn = hotspotsEl.querySelector(`[data-id="${CSS.escape(m.id)}"]`);
  if (btn) btn.classList.toggle("is-movida", cambiosPos.has(m.id));
  actualizarEditBar();
}

function moverMesa(m, x, y) {
  m.x = redondear(x);
  m.y = redondear(y);
  const btn = hotspotsEl.querySelector(`[data-id="${CSS.escape(m.id)}"]`);
  if (btn) {
    btn.style.left = `${m.x}%`;
    btn.style.top = `${m.y}%`;
  }
  marcarMovida(m);
  actualizarFlotante();
}

function posicionEnMapa(ev) {
  const rect = mapaEl.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / rect.width) * 100,
    y: ((ev.clientY - rect.top) / rect.height) * 100,
  };
}

function empezarArrastre(ev, m, btn) {
  if (!editMode || ev.button > 0) return;
  ev.preventDefault();
  seleccionarMesa(m.id);
  arrastre = {
    mesa: m,
    btn,
    pointerId: ev.pointerId,
    inicioX: ev.clientX,
    inicioY: ev.clientY,
    movio: false,
  };
  btn.setPointerCapture(ev.pointerId);
  btn.addEventListener("pointermove", moverArrastre);
  btn.addEventListener("pointerup", terminarArrastre);
  btn.addEventListener("pointercancel", terminarArrastre);
}

function moverArrastre(ev) {
  if (!arrastre || ev.pointerId !== arrastre.pointerId) return;
  // Unos píxeles de tolerancia para que un toque no mueva la mesa sin querer.
  if (!arrastre.movio) {
    const dist = Math.hypot(ev.clientX - arrastre.inicioX, ev.clientY - arrastre.inicioY);
    if (dist < 4) return;
    arrastre.movio = true;
    arrastre.btn.classList.add("is-dragging");
  }
  const p = posicionEnMapa(ev);
  moverMesa(arrastre.mesa, p.x, p.y);
}

function terminarArrastre(ev) {
  if (!arrastre || ev.pointerId !== arrastre.pointerId) return;
  const { btn } = arrastre;
  btn.classList.remove("is-dragging");
  btn.removeEventListener("pointermove", moverArrastre);
  btn.removeEventListener("pointerup", terminarArrastre);
  btn.removeEventListener("pointercancel", terminarArrastre);
  if (btn.hasPointerCapture(ev.pointerId)) btn.releasePointerCapture(ev.pointerId);
  arrastre = null;
}

function actualizarEditBar() {
  if (!editEstadoEl) return;
  const n = cambiosPos.size;
  editEstadoEl.textContent =
    n === 0 ? "Sin cambios" : n === 1 ? "1 mesa movida sin guardar" : `${n} mesas movidas sin guardar`;
  editEstadoEl.classList.toggle("is-pendiente", n > 0);
  if (btnDeshacer) btnDeshacer.disabled = n === 0;
  if (btnGuardarPos) btnGuardarPos.disabled = n === 0;
}

function deshacerCambios() {
  for (const id of cambiosPos) {
    const m = MESAS_BY_ID[id];
    const g = posGuardada[id];
    if (m && g) {
      m.x = g[0];
      m.y = g[1];
    }
  }
  cambiosPos.clear();
  renderHotspots();
  actualizarEditBar();
}

async function guardarPosiciones() {
  if (cambiosPos.size === 0) return;
  const posiciones = {};
  for (const id of cambiosPos) {
    const m = MESAS_BY_ID[id];
    if (m) posiciones[id] = [m.x, m.y];
  }

  btnGuardarPos.disabled = true;
  btnGuardarPos.textContent = "Guardando...";
  try {
    const r = await fetch("api/admin.php", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ action: "posiciones", posiciones }),
    });
    let d = {};
    try { d = await r.json(); } catch (e) {}
    if (r.status === 403) {
      throw new Error("tu sesión de admin se cerró. Volvé a entrar desde la portada.");
    }
    if (!r.ok || !d.ok) throw new Error(d.error || `HTTP ${r.status}`);

    for (const [id, xy] of Object.entries(posiciones)) posGuardada[id] = xy;
    cambiosPos.clear();
    renderHotspots();
    actualizarEditBar();
    editEstadoEl.textContent = "¡Posiciones guardadas!";
  } catch (e) {
    actualizarEditBar();
    editEstadoEl.textContent = `No se pudo guardar: ${e.message}`;
    editEstadoEl.classList.add("is-pendiente");
  } finally {
    btnGuardarPos.textContent = "Guardar posiciones";
  }
}

btnGuardarPos?.addEventListener("click", guardarPosiciones);
btnDeshacer?.addEventListener("click", deshacerCambios);

if (btnEdit) {
  btnEdit.addEventListener("click", () => {
    if (!editMode) {
      setEditMode(true);
      return;
    }
    if (cambiosPos.size > 0) {
      const salir = confirm(
        `Tenés ${cambiosPos.size} mesa(s) movida(s) sin guardar. ¿Salir y descartar los cambios?`
      );
      if (!salir) return;
      deshacerCambios();
    }
    setEditMode(false);
    cargarMesas(diaSeleccionado);
  });
}

// Con una mesa elegida, clickear un lugar vacío del mapa la lleva ahí.
if (mapaEl) {
  mapaEl.addEventListener("click", (ev) => {
    if (!editMode || !mesaActual) return;
    if (ev.target.closest(".hotspot")) return;
    const p = posicionEnMapa(ev);
    moverMesa(mesaActual, p.x, p.y);
  });
}

// Flechas del teclado: ajuste fino de la mesa elegida.
document.addEventListener("keydown", (ev) => {
  if (!editMode || !mesaActual) return;
  if (ev.target.closest("input, textarea, select")) return;
  const paso = ev.shiftKey ? 1 : 0.2;
  const delta = {
    ArrowLeft: [-paso, 0],
    ArrowRight: [paso, 0],
    ArrowUp: [0, -paso],
    ArrowDown: [0, paso],
  }[ev.key];
  if (!delta) return;
  ev.preventDefault();
  moverMesa(mesaActual, mesaActual.x + delta[0], mesaActual.y + delta[1]);
});

window.addEventListener("beforeunload", (ev) => {
  if (cambiosPos.size === 0) return;
  ev.preventDefault();
  ev.returnValue = "";
});

async function cargarSesion() {
  try {
    const r = await fetch("api/auth/sesion.php", {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!r.ok) return;
    const d = await r.json();
    if (d.ok && d.autenticado && d.usuario) USUARIO = d.usuario;
  } catch (e) {
    // Sin sesión (o sin base): se sigue como invitado.
  }
  // Las herramientas de administración (editar mapa / panel admin) solo se
  // muestran para cuentas con rol admin. Sin cuenta o cuenta cliente: solo "Volver".
  const adminTools = document.getElementById("adminTools");
  if (adminTools && USUARIO && USUARIO.rol === "admin") {
    adminTools.hidden = false;
  }
  // Si alguien eligió una mesa antes de que llegara la sesión, redibujamos el
  // panel para mostrar el formulario (con cuenta) o el aviso (sin cuenta).
  if (mesaActual) mostrarInfo(mesaActual);
}

// Las mesas se dibujan recién cuando responde MySQL, así nunca se ven las
// posiciones viejas de data.js (las que mueve el admin viven en la base).
// Si la API no responde, cargarMesas dibuja igual con data.js de respaldo.
(async function init() {
  await Promise.all([cargarSesion(), cargarMesas(null)]);
  if (!FECHAS.viernes) await cargarFechas();
})();
