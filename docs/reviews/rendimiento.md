# Rendimiento

- [ ] **Estadísticas de lectura calculadas dos veces por render** — `src/review/review.tsx:L60`, `src/review/review-session.ts:L67`
  **Por qué:** `Review` y `useReviewSession` piden cada uno `useSnapshot((s) => readStats(s))` con un selector inline, así que `readStats` recorre `read_log` dos veces en cada render.
  **Para qué:** un solo cálculo. Propuesta: que `useReviewSession` devuelva `stats` y `Review` lo use.
