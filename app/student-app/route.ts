// A test version of the new student app, for the owner to click through before it replaces /dashboard.
// Made-up students, all inside the page: it reads no account and sends nothing. The two files it loads are
// built from the new student screens (public/student-app/). Delete both folders when the real one is live.
const PAGE = `<!DOCTYPE html>
<html lang="en" class="h-full antialiased">
<head>
<meta charset="utf-8">
<title>Eagles Elite student app</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/brand/emblem.png">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@100..900&family=IBM+Plex+Mono:wght@500&display=swap">
<link rel="stylesheet" href="/student-app/app.css">
<style>
:root{color-scheme:light;--font-archivo:Archivo;--font-plex-mono:'IBM Plex Mono'}
.try-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 20px;padding:10px 16px;background:#14110a;color:#fff;font-size:14px;line-height:1.4}
.try-bar p{margin:0}
.try-bar div{display:flex;gap:6px}
.try-bar button{min-height:44px;padding:0 14px;border:1px solid #6b6558;border-radius:999px;background:none;color:#fff;font:inherit;font-weight:600}
.try-bar button[aria-pressed=true]{border-color:#f4b400;background:#f4b400;color:#14110a}
.try-bar button:focus-visible{outline:3px solid #8fd0f2;outline-offset:2px}
</style>
</head>
<body class="min-h-full flex flex-col">
<div id="app"><p style="padding:40px 16px;text-align:center">Opening the student app…</p></div>
<script src="/student-app/app.js"></script>
</body>
</html>
`;

export function GET() {
  return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' } });
}
