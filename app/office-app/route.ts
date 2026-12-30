// A clickable mock-up of the new office dashboard, for the owner to try before anything is built.
// Made-up students and payments, all inside the page: it reads no account and sends nothing.
// Delete this folder and public/office-app/ when the real dashboard is live.
const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<link rel="icon" href="/brand/emblem.png">
<title>Eagles Elite office mock-up</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow">
<style>
@font-face{font-family:Archivo;src:url(/office-app/archivo.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{color-scheme:light;--bg:#fbfaf6;--card:#fff;--inset:#f4f2ec;--line:#e4e2dc;--line2:#cfcbc0;--ink:#101418;--mute:#56606b;--sun:#f4b400;--sunS:#fff6db;--sunI:#7a5600;--good:#15703a;--goodS:#e8f6ec;--blue:#1f6f99;--blueS:#eaf6fd;--bad:#b42318;--badS:#fdecea}
*{box-sizing:border-box;min-width:0}[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 Archivo,system-ui,sans-serif;overflow-x:clip}
h1,h2,h3,p,ul,dl,dd{margin:0;padding:0}ul{list-style:none}
h2{font-size:24px;letter-spacing:-.025em;line-height:1.15}h3{font-size:18px;letter-spacing:-.015em;line-height:1.25}
button,input,select,textarea{font:inherit;color:inherit}button{cursor:pointer}button:disabled{cursor:default;opacity:.45}
:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
time,.num{font-variant-numeric:tabular-nums}.mute,small{color:var(--mute);font-size:15px}
.example{background:var(--ink);color:#fff;font-size:14px;padding:8px 16px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;justify-content:center}
.example select{background:#2a3138;color:#fff;border:1px solid #55606a;border-radius:9px;min-height:36px;padding:4px 8px}
header{background:var(--card);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:3}
header>div,main{max-width:1080px;margin:auto;padding:0 16px}
header>div{display:flex;align-items:center;gap:12px;min-height:64px}
header img{width:42px;height:42px;display:block}header h1{font-size:20px;letter-spacing:-.025em;font-weight:800}
.back{border:0;background:var(--inset);width:44px;height:44px;border-radius:12px;font-size:24px;line-height:1;flex:none}
header nav{display:none;margin-left:auto;gap:2px}header nav button{border:0;background:none;border-radius:11px;min-height:44px;padding:0 13px;font-weight:600;color:var(--mute)}header nav [aria-current]{background:var(--sunS);color:var(--sunI)}
@media(min-width:960px){header nav{display:flex}}
main{padding-block:20px 72px;display:grid;gap:16px}
/* Home */
.big2,.small4{display:grid;gap:14px;grid-template-columns:1fr 1fr}.small4{grid-template-columns:repeat(4,1fr)}
.tile{border:1px solid var(--line);background:var(--card);border-radius:20px;padding:20px;text-align:left;display:grid;gap:14px;align-content:start}
.tile b{font-size:21px;letter-spacing:-.02em}.tile>span{color:var(--mute)}.tile .todo{color:var(--sunI);font-weight:700}
.tile.gold{background:linear-gradient(160deg,#ffd257,#f6b90d 45%,#eda600);border-color:#c99300}.tile.gold b,.tile.sky b{font-size:27px;font-weight:800}.tile.sky{background:#dff1fb;border-color:#b5dbee}
.tile ul{display:grid;gap:0}.tile li{display:grid;grid-template-columns:86px 1fr auto;gap:10px;padding:8px 0;border-top:1px solid rgba(16,20,24,.16);align-items:baseline}.tile li strong{font-size:17px}
.tile .foot{color:var(--ink);font-weight:700}
@media(max-width:820px){.small4{grid-template-columns:1fr 1fr}}@media(max-width:640px){.big2{grid-template-columns:1fr}.tile{padding:16px;border-radius:18px}.small4 .tile{min-height:112px;gap:6px}.small4 b{font-size:18px}}
/* Shared pieces */
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;display:grid;gap:12px;align-content:start}.card.list{padding-block:4px;gap:0}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.seg{display:flex;background:var(--inset);border-radius:14px;padding:4px;width:100%;max-width:560px;overflow-x:auto}
.seg button{border:0;background:none;min-height:46px;border-radius:11px;font-weight:600;flex:1 0 auto;padding:0 12px;white-space:nowrap}.seg [aria-pressed=true]{background:#fff;box-shadow:0 1px 3px rgba(16,20,24,.18)}
.btn{min-height:48px;border-radius:14px;border:1px solid var(--line2);background:#fff;font-weight:700;padding:10px 16px}.btn.gold{background:var(--sun);border-color:#d39c00}.btn.ink{background:var(--ink);border-color:var(--ink);color:#fff}.btn.slim{min-height:44px;padding:6px 14px}
@media(max-width:480px){.seg button{padding:0 7px;font-size:15px}}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pill{border-radius:99px;padding:4px 11px;font-size:14px;font-weight:700;white-space:nowrap;background:var(--inset)}.good{background:var(--goodS);color:var(--good)}.bad{background:var(--badS);color:var(--bad)}.wait{background:var(--blueS);color:var(--blue)}.do{background:var(--sunS);color:var(--sunI)}
.warn{border-radius:14px;padding:12px 14px;font-weight:600}
.row{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:12px 0;min-height:64px}.row:last-child{border:0}.row small{display:block}
.time{grid-template-columns:104px 1fr auto auto;min-height:72px}.time>time{font-size:21px;font-weight:800;letter-spacing:-.03em}.time i{font-style:normal;font-size:24px;color:var(--mute)}
@media(max-width:560px){.time{grid-template-columns:80px 1fr auto;gap:10px}.time>time{font-size:18px}.time .pill{font-size:13px;padding:4px 9px}.time i{display:none}.time .pill{justify-self:end}}
select,input:not([type=checkbox]),textarea{min-height:48px;border:1.5px solid var(--line2);border-radius:12px;background:#fff;padding:8px 12px;width:100%;font-size:16px}
label{display:grid;gap:6px;font-weight:600}
.split{display:grid;gap:16px;grid-template-columns:1.15fr 1fr;align-items:start}@media(max-width:820px){.split{grid-template-columns:1fr}}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));align-items:start}
.group{border-top:1px solid var(--line);padding-top:12px;display:grid;gap:8px}.group:first-of-type{border:0;padding:0}.group .pickvan{border-color:#d39c00;background:var(--sunS)}
.substop{display:grid;grid-template-columns:1fr 150px;gap:10px;align-items:center;border-top:1px solid var(--line);padding:10px 0;margin-top:6px}
details>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--blue);font-weight:600}
.kid{display:grid;grid-template-columns:1fr 150px;gap:10px;align-items:center;padding:6px 0;border-top:1px solid var(--line)}.kid button{border:0;background:none;text-align:left;padding:6px 0;font-weight:600}.kid small{display:block;font-weight:400}.kid select{min-height:44px;padding:4px 8px}
.van{display:grid;gap:8px}.plate{display:inline-block;background:var(--ink);color:#fff;border-radius:8px;padding:2px 10px;font-weight:800;font-size:20px;letter-spacing:.02em}
.bar{height:10px;border-radius:9px;background:var(--inset);overflow:hidden}.bar i{display:block;height:100%;background:#1e9b47}.bar.over i{background:var(--bad)}
.stops{display:grid;gap:4px}.stops li{display:grid;grid-template-columns:86px 1fr auto;gap:8px}
dl>div{display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px solid var(--line)}dl>div:last-child{border:0}dt{color:var(--mute)}dd{font-weight:600;text-align:right}
.sum{font-size:32px;font-weight:800;letter-spacing:-.035em;line-height:1.1}
.photos{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.photos i{aspect-ratio:3/2;background:var(--inset);border-radius:8px;display:grid;place-items:center;font-style:normal;font-size:13px;color:var(--mute);text-align:center;padding:3px;line-height:1.2}
dialog{border:0;border-radius:22px;padding:0;width:min(460px,calc(100vw - 24px));max-height:calc(100dvh - 24px);color:var(--ink)}dialog::backdrop{background:rgba(16,20,24,.5)}
.sheet{padding:20px;display:grid;gap:14px}.pick{display:grid;gap:8px}
.ride{background:linear-gradient(160deg,#ffd257,#f6b90d 45%,#eda600);border-radius:20px;padding:18px;display:grid;gap:6px}
pre{margin:0;background:var(--inset);border-radius:14px;padding:14px;font:15px/1.5 inherit;font-family:inherit;white-space:pre-wrap;max-height:320px;overflow:auto}
.empty{text-align:center;padding:30px 16px;color:var(--mute)}.empty b{display:block;color:var(--ink);font-size:18px}
#said{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:var(--ink);color:#fff;border-radius:14px;padding:12px 18px;font-weight:600;width:max-content;max-width:calc(100vw - 32px);z-index:9}#said:empty{display:none}
</style></head><body>
<div class="example"><span>Mock-up: example names, numbers and payments. Nothing is saved or sent.</span><label style="display:flex;align-items:center;font-weight:400;grid-auto-flow:column;gap:8px;white-space:nowrap">See it as <select id="role"><option>Admin</option><option>Operations</option><option>Finance</option></select></label></div>
<header><div><button class="back" id="back" aria-label="Back">‹</button><img src="/brand/emblem.png" alt=""><h1 id="title"></h1><nav id="nav" aria-label="Pages"></nav></div></header>
<main id="page"></main><dialog id="box"></dialog><div id="said" role="status"></div>
<script src="/office-app/app.js"></script></body></html>
`;

export function GET() {
  return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' } });
}
