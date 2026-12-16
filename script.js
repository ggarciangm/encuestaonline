const SURVEY_CONFIG = window.SURVEY_CONFIG || {};
const AIRTABLE_CONFIG = SURVEY_CONFIG.airtable || {};
const N8N_WEBHOOK_URL = SURVEY_CONFIG.n8nWebhookUrl || "";

const SCALE_TEXTS = {
  nivel_satisfaccion: {
    1: "Muy insatisfecho",
    2: "Insatisfecho",
    3: "Neutral",
    4: "Satisfecho",
    5: "Muy satisfecho",
  },
  claridad_contenido: {
    1: "Muy poco claro",
    2: "Poco claro",
    3: "Aceptable",
    4: "Claro",
    5: "Muy claro",
  },
  aplicabilidad_practica: {
    1: "Nada aplicable",
    2: "Poco aplicable",
    3: "Moderadamente aplicable",
    4: "Aplicable",
    5: "Muy aplicable",
  },
};

const STORAGE_KEY = "encuestas_antigravity";

const form = document.getElementById("encuesta-form");
const formSection = document.getElementById("form-section");
const confirmationSection = document.getElementById("confirmation-section");
const summaryList = document.getElementById("summary-list");
const newResponseBtn = document.getElementById("new-response-btn");
const submitBtn = document.getElementById("submit-btn");
const resetBtn = document.getElementById("reset-btn");
const submitError = document.getElementById("submit-error");
const webhookWarning = document.getElementById("webhook-warning");

const idInput = document.getElementById("id_estudiante");
const commentsInput = document.getElementById("comentarios_adicionales");
const charCount = document.getElementById("char-count");

// Actualizar etiqueta descriptiva al elegir una opción en las escalas 1-5
document.querySelectorAll(".rating-group").forEach((group) => {
  const fieldName = group.dataset.field;
  const labelEl = document.getElementById(`label-${fieldName}`);
  const errorEl = document.getElementById(`error-${fieldName}`);

  group.querySelectorAll(`input[name="${fieldName}"]`).forEach((radio) => {
    radio.addEventListener("change", () => {
      const value = radio.value;
      labelEl.textContent = `Seleccionado: ${value} — ${SCALE_TEXTS[fieldName][value]}`;
      errorEl.textContent = "";
      ocultarErrorEnvio();
    });
  });
});

// Limpiar error al escribir el ID del estudiante
idInput.addEventListener("input", () => {
  if (idInput.value.trim() !== "") {
    idInput.classList.remove("input-error");
    document.getElementById("error-id_estudiante").textContent = "";
    ocultarErrorEnvio();
  }
});

// Contador de caracteres para comentarios adicionales
commentsInput.addEventListener("input", () => {
  charCount.textContent = commentsInput.value.length;
});

// Limpiar etiquetas y errores al presionar "Limpiar"
form.addEventListener("reset", () => {
  charCount.textContent = "0";
  idInput.classList.remove("input-error");
  ocultarErrorEnvio();
  document.querySelectorAll(".selected-label").forEach((el) => {
    el.textContent = "";
  });
  document.querySelectorAll(".error-message").forEach((el) => {
    el.textContent = "";
  });
});

// Validación y envío del formulario a Airtable
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  ocultarErrorEnvio();

  const idEstudiante = idInput.value.trim();
  const nivelSatisfaccion = getRadioValue("nivel_satisfaccion");
  const claridadContenido = getRadioValue("claridad_contenido");
  const aplicabilidadPractica = getRadioValue("aplicabilidad_practica");
  const comentariosAdicionales = commentsInput.value.trim();

  let isValid = true;

  if (!idEstudiante) {
    showError("id_estudiante", "Por favor, ingresa tu identificador de estudiante.");
    idInput.classList.add("input-error");
    isValid = false;
  } else {
    showError("id_estudiante", "");
    idInput.classList.remove("input-error");
  }

  if (!nivelSatisfaccion) {
    showError("nivel_satisfaccion", "Por favor, selecciona tu nivel de satisfacción.");
    isValid = false;
  }

  if (!claridadContenido) {
    showError("claridad_contenido", "Por favor, califica la claridad del contenido.");
    isValid = false;
  }

  if (!aplicabilidadPractica) {
    showError("aplicabilidad_practica", "Por favor, califica la aplicabilidad práctica.");
    isValid = false;
  }

  if (!isValid) {
    const firstError = form.querySelector(".error-message:not(:empty)");
    if (firstError) {
      firstError.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return;
  }

  const respuesta = {
    id_estudiante: idEstudiante,
    nivel_satisfaccion: Number(nivelSatisfaccion),
    claridad_contenido: Number(claridadContenido),
    aplicabilidad_practica: Number(aplicabilidadPractica),
    comentarios_adicionales: comentariosAdicionales,
    fecha_envio: new Date().toISOString(),
  };

  setLoadingState(true);

  try {
    const airtableResult = await enviarAAirtable(respuesta);
    const airtableRecordId = airtableResult?.records?.[0]?.id || null;
    guardarRespuestaLocal(respuesta);
    console.log("Registro guardado en Airtable:", airtableResult);

    let avisoWebhook = null;
    try {
      const n8nResult = await enviarAWebhookN8n(respuesta, airtableRecordId);
      console.log("Webhook de n8n ejecutado correctamente:", n8nResult);
    } catch (webhookError) {
      console.error("Error al llamar al webhook de n8n:", webhookError);
      avisoWebhook = `La encuesta se guardó en Airtable, pero no se pudo activar el aviso por correo en n8n (${webhookError.message}).`;
    }

    mostrarConfirmacion(respuesta, avisoWebhook);
  } catch (error) {
    console.error("Error al enviar a Airtable:", error);
    mostrarErrorEnvio(
      `No se pudo guardar la encuesta en Airtable: ${error.message}. Verifica tu conexión e inténtalo de nuevo.`
    );
  } finally {
    setLoadingState(false);
  }
});

// Volver al formulario para registrar otra respuesta
newResponseBtn.addEventListener("click", () => {
  form.reset();
  confirmationSection.classList.add("hidden");
  formSection.classList.remove("hidden");
  idInput.focus();
});

async function enviarAAirtable(respuesta) {
  if (!AIRTABLE_CONFIG.baseId || !AIRTABLE_CONFIG.tableId || !AIRTABLE_CONFIG.token) {
    throw new Error(
      "Falta configurar config.js (copia config.example.js como config.js y añade tus credenciales de Airtable)."
    );
  }

  const url = `https://api.airtable.com/v0/${AIRTABLE_CONFIG.baseId}/${AIRTABLE_CONFIG.tableId}`;

  const payload = {
    records: [
      {
        fields: {
          IDEstudiante: respuesta.id_estudiante,
          NivelSatisfaccion: respuesta.nivel_satisfaccion,
          ClaridadContenido: respuesta.claridad_contenido,
          AplicabilidadPractica: respuesta.aplicabilidad_practica,
          ComentariosAdicionales: respuesta.comentarios_adicionales,
        },
      },
    ],
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${AIRTABLE_CONFIG.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detalle = `HTTP ${response.status}`;
    try {
      const errorData = await response.json();
      if (errorData?.error?.message) {
        detalle = errorData.error.message;
      }
    } catch {
      // Ignorar error al leer JSON de respuesta
    }
    throw new Error(detalle);
  }

  return response.json();
}

async function enviarAWebhookN8n(respuesta, airtableRecordId = null) {
  if (!N8N_WEBHOOK_URL) {
    throw new Error("Falta configurar n8nWebhookUrl en config.js.");
  }

  const payload = {
    id_estudiante: respuesta.id_estudiante,
    nivel_satisfaccion: respuesta.nivel_satisfaccion,
    nivel_satisfaccion_texto: SCALE_TEXTS.nivel_satisfaccion[respuesta.nivel_satisfaccion],
    claridad_contenido: respuesta.claridad_contenido,
    claridad_contenido_texto: SCALE_TEXTS.claridad_contenido[respuesta.claridad_contenido],
    aplicabilidad_practica: respuesta.aplicabilidad_practica,
    aplicabilidad_practica_texto:
      SCALE_TEXTS.aplicabilidad_practica[respuesta.aplicabilidad_practica],
    comentarios_adicionales: respuesta.comentarios_adicionales,
    fecha_envio: respuesta.fecha_envio,
    airtable_record_id: airtableRecordId,
  };

  const response = await fetch(N8N_WEBHOOK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  return response.text();
}

function setLoadingState(isLoading) {
  submitBtn.disabled = isLoading;
  resetBtn.disabled = isLoading;
  submitBtn.textContent = isLoading ? "Enviando..." : "Enviar encuesta";
}

function mostrarErrorEnvio(mensaje) {
  submitError.textContent = mensaje;
  submitError.classList.remove("hidden");
  submitError.scrollIntoView({ behavior: "smooth", block: "center" });
}

function ocultarErrorEnvio() {
  submitError.textContent = "";
  submitError.classList.add("hidden");
}

function getRadioValue(name) {
  const checked = form.querySelector(`input[name="${name}"]:checked`);
  return checked ? checked.value : null;
}

function showError(fieldName, message) {
  const errorEl = document.getElementById(`error-${fieldName}`);
  if (errorEl) {
    errorEl.textContent = message;
  }
}

function guardarRespuestaLocal(respuesta) {
  try {
    const previas = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    previas.push(respuesta);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(previas));
  } catch (err) {
    console.warn("No se pudo guardar en localStorage:", err);
  }
}

function mostrarConfirmacion(respuesta, avisoWebhook = null) {
  summaryList.innerHTML = "";

  if (avisoWebhook) {
    webhookWarning.textContent = avisoWebhook;
    webhookWarning.classList.remove("hidden");
  } else {
    webhookWarning.textContent = "";
    webhookWarning.classList.add("hidden");
  }

  const filas = [
    { label: "ID del estudiante", value: respuesta.id_estudiante },
    {
      label: "Nivel de satisfacción",
      value: `${respuesta.nivel_satisfaccion} / 5 (${SCALE_TEXTS.nivel_satisfaccion[respuesta.nivel_satisfaccion]})`,
    },
    {
      label: "Claridad del contenido",
      value: `${respuesta.claridad_contenido} / 5 (${SCALE_TEXTS.claridad_contenido[respuesta.claridad_contenido]})`,
    },
    {
      label: "Aplicabilidad práctica",
      value: `${respuesta.aplicabilidad_practica} / 5 (${SCALE_TEXTS.aplicabilidad_practica[respuesta.aplicabilidad_practica]})`,
    },
    {
      label: "Comentarios adicionales",
      value: respuesta.comentarios_adicionales || "Sin comentarios",
      isComment: true,
    },
  ];

  filas.forEach(({ label, value, isComment }) => {
    const item = document.createElement("div");
    item.className = isComment ? "summary-item summary-comments" : "summary-item";

    const dt = document.createElement("dt");
    dt.textContent = label;

    const dd = document.createElement("dd");
    dd.textContent = value;

    item.append(dt, dd);
    summaryList.appendChild(item);
  });

  formSection.classList.add("hidden");
  confirmationSection.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}
