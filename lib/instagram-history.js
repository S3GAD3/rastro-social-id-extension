// RASTRO ID — Candidatos de historial para la consulta inversa de Instagram.
// Se toman solo registros exitosos con ID coincidente; no se presupone que el
// username histórico siga vigente. La verificación se realiza en Instagram.
export function instagramHistoryCandidates(history, id) {
  const target = String(id);
  const found = new Map();
  for (const rec of Array.isArray(history) ? history : []) {
    if (!rec || rec.error || rec.platform !== "instagram" || String(rec.id) !== target) continue;
    const username = String(rec.username || "").trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(username)) continue;
    const date = String(rec.timestamp_utc || "");
    if (!found.has(username) || date > found.get(username)) found.set(username, date);
  }
  return [...found].sort((a, b) => b[1].localeCompare(a[1])).map(([username]) => username).slice(0, 5);
}
