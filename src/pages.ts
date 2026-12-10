// Server-rendered HTML. Destinations are always escaped; the interstitial shows the host in full.

const STYLE = `
:root{color-scheme:light dark;--ink:#16130f;--paper:#f6f1e7;--accent:#c2410c;--muted:#6b6257}
@media (prefers-color-scheme:dark){:root{--ink:#f3ede2;--paper:#14110d;--muted:#a59a8b}}
*{box-sizing:border-box}body{margin:0;min-height:100dvh;background:var(--paper);color:var(--ink);
font:17px/1.5 ui-sans-serif,system-ui,sans-serif;display:grid;align-content:center;padding:24px}
main{width:min(640px,100%);margin:0 auto}h1{font-size:clamp(2.2rem,7vw,3.6rem);line-height:1;margin:0 0 12px;letter-spacing:-.03em}
p{margin:0 0 20px;color:var(--muted)}form{display:flex;gap:8px;flex-wrap:wrap}
input{flex:1 1 260px;min-height:48px;padding:0 14px;font:inherit;border:2px solid var(--ink);background:transparent;color:inherit}
button,a.button{min-height:48px;padding:0 20px;font:inherit;font-weight:600;border:2px solid var(--ink);background:var(--ink);color:var(--paper);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
output{display:block;margin-top:20px;min-height:1.5em}.short{font-size:1.4rem;font-weight:700;word-break:break-all}
.host{font-size:1.6rem;font-weight:700;word-break:break-all;color:var(--accent)}`;

function layout(title: string, body: string, script = ""): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body><main>${body}</main>${script}</body></html>`;
}

export function homePage(siteName: string): string {
  const body = `<h1>Un enlace corto que se borra solo.</h1>
<p>Pega una dirección y llévate un enlace que deja de funcionar en 24 horas. Sin cuenta.</p>
<form id="create" method="post" action="/api/links">
<label for="url" class="sr">Dirección</label>
<input id="url" name="url" type="url" inputmode="url" autocomplete="off" required placeholder="https://…">
<button type="submit">Acortar</button></form>
<output id="result" aria-live="polite"></output>`;
  const script = `<script type="module">
const form=document.getElementById('create'),out=document.getElementById('result');
form.addEventListener('submit',async e=>{e.preventDefault();out.textContent='';
const res=await fetch('/api/links',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:form.url.value})});
const data=await res.json().catch(()=>({}));
if(!res.ok){out.textContent=data.message||'No se pudo crear el enlace.';return}
const link=document.createElement('a');link.className='short';link.href=data.short_url;link.textContent=data.short_url;
const copy=document.createElement('button');copy.type='button';copy.textContent='Copiar';
copy.onclick=async()=>{await navigator.clipboard.writeText(data.short_url);copy.textContent='Copiado'};
const until=document.createElement('p');until.textContent='Vence: '+new Date(data.expires_at*1000).toLocaleString('es',{dateStyle:'long',timeStyle:'short'});
out.replaceChildren(link,document.createElement('br'),copy,until);copy.focus()});
</script>`;
  return layout(siteName, body.replace('class="sr"', 'style="position:absolute;left:-9999px"'), script);
}

export function interstitialPage(destination: string, host: string): string {
  const body = `<h1>Vas a salir hacia</h1><p class="host">${escapeHtml(host)}</p>
<p>Este enlace lleva a un sitio que conviene revisar antes de abrir. Si no esperabas ir ahí, cierra esta pestaña.</p>
<a class="button" href="${escapeHtml(destination)}" rel="noopener noreferrer">Continuar</a>`;
  return layout("Antes de continuar", body);
}

export function gonePage(): string {
  return layout("Enlace no disponible", `<h1>Este enlace ya no está disponible.</h1>
<p>Venció o fue retirado. Pídele uno nuevo a quien te lo envió.</p><a class="button" href="/">Crear un enlace</a>`);
}

export function notFoundPage(): string {
  return layout("Enlace no encontrado", `<h1>Este enlace no existe.</h1>
<p>Revisa que esté completo.</p><a class="button" href="/">Crear un enlace</a>`);
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
