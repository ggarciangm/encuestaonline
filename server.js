const http = require("http");
const fs = require("fs");
const path = require("path");

loadLocalEnv();

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const MAX_BODY_BYTES = 64 * 1024;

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

const STATIC_FILES = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/script.js": { file: "script.js", type: "application/javascript; charset=utf-8" },
};

function loadLocalEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks = [];

    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error("El cuerpo de la petición excede el tamaño permitido."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("JSON inválido en la petición."));
      }
    });

    req.on("error", reject);
  });
}

function isValidScale(value) {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}

async function enviarAAirtable(respuesta) {
  const baseId = process.env.AIRTABLE_BASE_ID;
  const tableId = process.env.AIRTABLE_TABLE_ID;
  const token = process.env.AIRTABLE_TOKEN;

  if (!baseId || !tableId || !token) {
    throw new Error(
      "Faltan las variables de entorno de Airtable (AIRTABLE_BASE_ID, AIRTABLE_TABLE_ID, AIRTABLE_TOKEN)."
    );
  }

  const url = `https://api.airtable.com/v0/${baseId}/${tableId}`;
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
      Authorization: `Bearer ${token}`,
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
      // Ignorar error al leer JSON de error
    }
    throw new Error(detalle);
  }

  return response.json();
}

async function enviarAWebhookN8n(respuesta, airtableRecordId = null) {
  const webhookUrl = process.env.N8N_WEBHOOK_URL;
  if (!webhookUrl) {
    throw new Error("Falta la variable de entorno N8N_WEBHOOK_URL.");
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

  const response = await fetch(webhookUrl, {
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

async function handleEncuestaPost(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  const idEstudiante = typeof body.id_estudiante === "string" ? body.id_estudiante.trim() : "";
  const nivelSatisfaccion = Number(body.nivel_satisfaccion);
  const claridadContenido = Number(body.claridad_contenido);
  const aplicabilidadPractica = Number(body.aplicabilidad_practica);
  const comentariosAdicionales =
    typeof body.comentarios_adicionales === "string"
      ? body.comentarios_adicionales.trim().slice(0, 500)
      : "";

  if (!idEstudiante) {
    return sendJson(res, 400, { error: "El campo id_estudiante es obligatorio." });
  }
  if (!isValidScale(nivelSatisfaccion)) {
    return sendJson(res, 400, { error: "nivel_satisfaccion debe ser un entero entre 1 y 5." });
  }
  if (!isValidScale(claridadContenido)) {
    return sendJson(res, 400, { error: "claridad_contenido debe ser un entero entre 1 y 5." });
  }
  if (!isValidScale(aplicabilidadPractica)) {
    return sendJson(res, 400, {
      error: "aplicabilidad_practica debe ser un entero entre 1 y 5.",
    });
  }

  const respuesta = {
    id_estudiante: idEstudiante,
    nivel_satisfaccion: nivelSatisfaccion,
    claridad_contenido: claridadContenido,
    aplicabilidad_practica: aplicabilidadPractica,
    comentarios_adicionales: comentariosAdicionales,
    fecha_envio: new Date().toISOString(),
  };

  let airtableRecordId = null;
  try {
    const airtableResult = await enviarAAirtable(respuesta);
    airtableRecordId = airtableResult?.records?.[0]?.id || null;
  } catch (err) {
    console.error("Error al guardar en Airtable:", err);
    return sendJson(res, 502, {
      error: `Error al guardar en Airtable: ${err.message}`,
    });
  }

  let webhookOk = true;
  let webhookWarning = null;
  try {
    await enviarAWebhookN8n(respuesta, airtableRecordId);
  } catch (err) {
    console.error("Error al llamar al webhook de n8n:", err);
    webhookOk = false;
    webhookWarning = `La encuesta se guardó en Airtable, pero no se pudo activar el aviso por correo en n8n (${err.message}).`;
  }

  return sendJson(res, 200, {
    ok: true,
    airtable_record_id: airtableRecordId,
    webhook_ok: webhookOk,
    webhook_warning: webhookWarning,
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (req.method === "GET" && pathname === "/health") {
    return sendJson(res, 200, { status: "ok" });
  }

  if (req.method === "POST" && pathname === "/api/encuesta") {
    return handleEncuestaPost(req, res);
  }

  if (req.method === "GET" && STATIC_FILES[pathname]) {
    const { file, type } = STATIC_FILES[pathname];
    const filePath = path.join(__dirname, file);
    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Error interno al leer el archivo.");
        return;
      }
      res.writeHead(200, {
        "Content-Type": type,
        "Content-Length": content.length,
      });
      res.end(content);
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Ruta no encontrada.");
});

server.listen(PORT, HOST, () => {
  console.log(`Servidor de encuesta escuchando en http://${HOST}:${PORT}`);
});
