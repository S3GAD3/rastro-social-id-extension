// Facebook: identificación conservadora de IDs visibles en perfiles y páginas.
// No utiliza endpoints privados ni evita controles de acceso de Meta.
const ROOT = 'https://www.facebook.com/';
const HEADERS = { Accept: 'text/html,application/xhtml+xml' };
export async function session() {
  try {
    const c = await chrome.cookies.get({ url: ROOT, name: 'c_user' });
    return { loggedIn: Boolean(c?.value), sessionUserId: c?.value || null };
  } catch { return { loggedIn: false, sessionUserId: null }; }
}

const numeric = (s) => /^\d{5,25}$/.test(String(s || ''));
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\\u0026/g, '&').replace(/\\\//g, '/');

function inputProfile(query) {
  let s = String(query || '').trim();
  if (!s) throw Error('Introduce un nombre de usuario o URL de Facebook.');
  let url;
  if (/^(https?:\/\/)?(?:www\.|m\.|web\.|mbasic\.)?(?:facebook\.com|fb\.com)\//i.test(s)) {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/(^|\.)facebook\.com$|(^|\.)fb\.com$/.test(url.hostname.toLowerCase())) throw Error('Dominio de Facebook no válido.');
  } else {
    s = s.replace(/^@/, '').replace(/\/+$/, '');
    if (!/^[\p{L}\p{N}._-]{2,100}$/u.test(s)) throw Error('Username no válido: utiliza un perfil o URL de Facebook.');
    url = new URL(`https://www.facebook.com/${encodeURIComponent(s)}`);
  }
  const parts = url.pathname.split('/').filter(Boolean);
  const head = (parts[0] || '').toLowerCase();
  if (['groups', 'events', 'watch', 'marketplace', 'reel', 'reels', 'stories', 'photo', 'photos', 'permalink.php', 'posts', 'login', 'share', 'sharer', 'plugins'].includes(head))
    throw Error('Introduce la URL de un perfil o página, no la de una publicación, grupo o contenido.');
  let id = null;
  if (head === 'profile.php') id = url.searchParams.get('id');
  else if (head === 'people' && parts.length >= 3) id = parts[parts.length - 1];
  else if (parts.length === 1 && numeric(parts[0])) id = parts[0];
  if (id && !numeric(id)) id = null;
  const username = head === 'profile.php' || head === 'people' || numeric(parts[0]) ? null : parts[0] || null;
  return { id, username, url: `https://www.facebook.com/${url.pathname.replace(/^\//, '')}${head === 'profile.php' && id ? `?id=${id}` : ''}` };
}

// Captura solo identificadores asociados expresamente al perfil cargado.
export function parseFacebookHtml(html, input) {
  const h = decode(html);
  const candidates = [];
  function add(regex, source) {
    const m = h.match(regex);
    if (m?.[1] && numeric(m[1])) candidates.push({ id: m[1], source });
  }
  add(/<meta[^>]+(?:property|name)=["']al:android:url["'][^>]+content=["'][^"']*?\/(?:profile\.php\?id=|people\/[^/]+\/)(\d{5,25})/i, 'meta al:android:url');
  add(/<meta[^>]+content=["'][^"']*?(?:profile\.php\?id=|people\/[^/]+\/)(\d{5,25})[^"']*["'][^>]+(?:property|name)=["']al:android:url["']/i, 'meta al:android:url');
  add(/"(?:userID|profile_id|profileID|pageID|page_id|profile_owner_id)"\s*:\s*"?(\d{5,25})"?/i, 'ID del perfil en datos de página');
  add(/"(?:userID|profile_id|profileID|pageID|page_id|profile_owner_id)"\s*,\s*"?(\d{5,25})"?/i, 'ID del perfil en datos de página');
  add(/(?:facebook\.com\\?\/profile\.php\?id=)(\d{5,25})/i, 'URL canónica del perfil');
  // Solo confiar en un identificador cuando hay una coincidencia inequívoca.
  const ids = [...new Set(candidates.map(c => c.id))];
  if (ids.length !== 1) return { error: ids.length > 1 ? 'La página contiene identificadores contradictorios. No es posible atribuir un ID con seguridad.' : 'Facebook no ha mostrado el ID del perfil en el HTML accesible. Prueba con su URL profile.php?id=… o con el perfil abierto en una sesión autorizada.' };
  const meta = (key) => {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const a = h.match(new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']*)`, 'i'));
    const b = h.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${escaped}["']`, 'i'));
    return (a || b)?.[1] || null;
  };
  const title = meta('og:title');
  const image = meta('og:image');
  return { id: ids[0], username: input.username, full_name: title, profile_pic_url: image, method: candidates.find(c => c.id === ids[0]).source, extra: {} };
}

export async function lookup(query, mode = 'username') {
  if (mode === 'id') return { error: 'Facebook: ID → username no está disponible. Se admite la URL profile.php?id=… en consulta de perfil.' };
  const input = inputProfile(query);
  if (input.id) return { id: input.id, username: input.username, method: 'ID explícito en URL de perfil', extra: {} };
  let response;
  try {
    response = await fetch(input.url, { credentials: 'include', cache: 'no-store', headers: HEADERS, redirect: 'follow' });
  } catch (e) { return { error: `No se pudo consultar el perfil en Facebook: ${e.message}` }; }
  if (!response.ok) return { error: `Facebook no permite acceder al perfil (HTTP ${response.status}).` };
  const html = await response.text();
  if (/\/login\/|name="login"|checkpoint\/|captcha/i.test(response.url)) return { error: 'Facebook solicita iniciar sesión o completar una comprobación.' };
  const result = parseFacebookHtml(html, input);
  if (result.error) return result;
  return result;
}
