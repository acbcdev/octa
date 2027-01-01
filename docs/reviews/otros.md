# Otros

- [ ] **Dirección del servidor MCP fija en el código** — `src/settings/mcp-connections.tsx:L33`
  **Por qué:** `SERVER_URL` apunta siempre a producción; en local o en un preview los snippets copian la dirección equivocada.
  **Para qué:** poder probar el MCP fuera de producción. Propuesta: leerla de una variable `VITE_` con este valor por defecto.
