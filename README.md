# Encuesta Online — Curso de Antigravity

Página web sencilla con HTML, CSS y JavaScript para recopilar la opinión de los estudiantes sobre el curso de Antigravity, almacenar las respuestas en Airtable y disparar una notificación mediante webhook de n8n.

## Configuración local

1. Copia `config.example.js` a `config.js`.
2. Completa tus credenciales de Airtable (`baseId`, `tableId`, `token`) y la URL de tu webhook de n8n (`n8nWebhookUrl`) dentro de `config.js`.
3. Abre `index.html` en tu navegador.

> Nota: `config.js` está excluido en `.gitignore` para evitar subir tokens al repositorio.
