/**
 * The page the middleware answers with when a sign-in could not be checked: the whole-app failure from
 * system-states.html, as src/app/global-error.tsx draws it, with other words. The middleware answers before any
 * page or stylesheet is reached, so it is one plain document with the same literal colours. If they change there,
 * change them here. It holds nothing about the person, the address or the reason, and no script, so it cannot loop.
 */
const CSS = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:#f4f7fa;color:#12222a;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display',system-ui,'Helvetica Neue',Arial,sans-serif}
header{display:flex;align-items:center;gap:12px;height:56px;padding:0 16px;border-bottom:1px solid #e2e8f0;background:#fff;font-size:16px}
main{flex:1;display:grid;place-items:center;padding:32px 16px}
.card{width:100%;max-width:420px;display:grid;justify-items:center;gap:12px;padding:32px 16px;text-align:center;background:#fff;border:1px solid #e2e8f0;border-radius:14px}
.tile{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:#e3ecff;color:#1d4ed8}
h1{margin:0;font-size:16px;font-weight:600}
a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;font-size:16px;font-weight:600;color:#07090c;text-decoration:none;background:linear-gradient(90deg,#5b7cf0 0%,#43d18b 50%,#f3a33a 100%);border-radius:10px}
a:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
@media (prefers-color-scheme:dark){
body{background:#07090c;color:#eef3f8}
header,.card{background:#0d141c;border-color:#1b2530}
.tile{background:#0e1e3a;color:#7fb0ff}
a:focus-visible{outline-color:#7fb0ff}
}`;

/** An empty address is this same page, with whatever was after the question mark. */
export const SIGN_IN_UNCHECKED_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Lyra</title>
<style>${CSS}</style>
</head>
<body>
<header>
<svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true"><defs><linearGradient id="mark" x1="0" y1="32" x2="32" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#3b5bdb"/><stop offset="0.55" stop-color="#43d18b"/><stop offset="1" stop-color="#f3a33a"/></linearGradient></defs><rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="url(#mark)"/><path d="M12 20 L20 12 M20 12 H13.5 M20 12 V18.5" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
<b>Lyra</b>
</header>
<main>
<div class="card">
<span class="tile" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></span>
<h1>Lyra could not check your sign-in.</h1>
<a href="">Try again</a>
</div>
</main>
</body>
</html>`;
