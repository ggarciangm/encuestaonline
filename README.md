# Encuesta Online — Curso de Antigravity

Página web con HTML, CSS, JavaScript y un servidor ligero en Node.js (`server.js`) para recopilar la opinión de los estudiantes sobre el curso de Antigravity, almacenar las respuestas en Airtable y disparar una notificación mediante webhook de n8n sin exponer credenciales en el navegador.

## Ejecución en local

1. Copia `.env.example` a `.env` y completa tus credenciales.
2. Inicia el servidor con Node.js (>= 18):
   ```bash
   npm start
   ```
3. Abre `http://localhost:3000` en tu navegador.

## Despliegue en Render (Web Service)

- **Language / Runtime:** `Node`
- **Branch:** `main`
- **Build Command:** *(vacío)*
- **Start Command:** `node server.js`
- **Environment Variables:**
  - `AIRTABLE_BASE_ID`
  - `AIRTABLE_TABLE_ID`
  - `AIRTABLE_TOKEN`
  - `N8N_WEBHOOK_URL`
