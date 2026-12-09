#!/usr/bin/env node
// রঙিন মোশন APK patch — original HTML -> www/index.html
// মূল ফাইল কখনো বদলায় না: স্ক্রিপ্ট শুধু পড়ে, প্যাচ করা কপি www/-এ লেখে।
// তিনটে বদলই idempotent — সোর্সে আগেই থাকলে আবার বসায় না, error-ও দেয় না।
//   [1] claude শিম — মূল <script>-এর আগে (না হলে APK-তে স্ক্রিপ্ট মরে যায়)
//       রঙিন মোশনের ফাইলে শিম আগেই আছে, তাই এই ধাপ এখন শুধু এড়িয়ে যায়।
//   [2] Export — Capacitor Filesystem+Share; না থাকলে আগের claude downloads
//   [3] In-app auto-update — Capgo updater: চালু হলে version.json দেখে
//       নতুন web bundle ডাউনলোড করে next() দিয়ে পরেরবার চালু হলে বসায়।
//       প্লাগইন না থাকলে (সাধারণ ওয়েবসাইটে) কিছুই করে না, পেজও ভাঙে না।
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');

// সোর্স খোঁজার ক্রম (টেস্ট অ্যাপ — মূল অ্যাপের বেস ফাইল নয়):
//   1. লোকাল workspace: <project>/../rongin-motion-test.html (ক্যাপশন ফিক্সসহ টেস্ট HTML)
//   2. রেপো (GitHub checkout): <project>/index.html — টেস্ট রেপোর রুটে থাকা টেস্ট HTML
const candidates = [
  resolve(projectRoot, '..', 'rongin-motion-test.html'),
  resolve(projectRoot, 'index.html'),
];
const src = candidates.find((p) => existsSync(p));
if (!src) {
  console.error('ERROR: আসল HTML পাওয়া যায়নি। খুঁজেছি:');
  candidates.forEach((p) => console.error('  - ' + p));
  process.exit(1);
}

let html = readFileSync(src, 'utf8');
const origLen = html.length;

// Web ভার্সন — release-এর সময় RM_WEB_VERSION env দিয়ে বসানো হয়,
// না হলে package.json-এর version। এই ভার্সনটাই OTA তুলনার 기준।
const pkg = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'));
const WEB_VERSION = process.env.RM_WEB_VERSION || pkg.version;
const VERSION_URL = 'https://foysalahamad102-devappq.github.io/rongin-motion-test/version.json';

// ---------- [1] claude শিম ----------
const SHIM =
  '<script>\n' +
  '// [APK] Claude শিম — Claude-এর বাইরে (APK-তে) window.claude নেই; শিম না থাকলে\n' +
  "// পেজের claude.use('dictation') লাইনে পুরো স্ক্রিপ্ট মরে যায়। শিম থাকলে\n" +
  '// dictation বাদ যায়, Claude-ভেতরের JSON ফলব্যাক বাদ যায়, Export ফলব্যাক শাখায় যায়।\n' +
  'window.claude = window.claude || { use: async function(){ return null; } };\n' +
  '</script>\n';

// শিম আগেই থাকলে (রঙিন মোশনের ফাইলে শিম আছে) আবার বসাই না — শুধু এড়িয়ে যাই।
if (html.includes('window.claude = window.claude')) {
  console.log('  [1] claude shim — সোর্সে আগেই আছে, আবার বসানো হলো না');
} else {
  const mainScript = '<script>\nconst BASE=';
  const at = html.indexOf(mainScript);
  if (at < 0) {
    console.error('ERROR: মূল <script> + const BASE= খুঁজে পাইনি — সোর্স বদলে গেছে?');
    process.exit(1);
  }
  html = html.slice(0, at) + SHIM + html.slice(at);
  console.log('  [1] claude shim — মূল <script>-এর আগে বসেছে');
}

// ---------- [2] Export: Capacitor Filesystem + Share ----------
// dl.save({filename, data}) সিগনেচার একই থাকে, তাই rec.onstop-এর পুরনো কল অপরিবর্তিত চলে।
const NEW_DL =
  'const dl=await (async()=>{' +
  'const C=window.Capacitor;' +
  'if(C&&C.Plugins&&C.Plugins.Filesystem&&C.Plugins.Share){' +
  'return{save:async({filename,data})=>' +
  '{const b64=await new Promise((res,rej)=>{' +
  'const r=new FileReader();' +
  "r.onload=()=>res(String(r.result).split(',')[1]);" +
  'r.onerror=rej;r.readAsDataURL(data)});' +
  "const w=await C.Plugins.Filesystem.writeFile({path:filename,data:b64,directory:'CACHE'});" +
  "await C.Plugins.Share.share({title:filename,url:w.uri,dialogTitle:'ভিডিও সেভ/শেয়ার করুন'})}};" +
  '}' +
  "return window.claude?await window.claude.use('downloads'):null" +
  '})();';
const OLD_DL = "const dl=await claude.use('downloads');";
const count = html.split(OLD_DL).length - 1;
if (count === 1) {
  html = html.replace(OLD_DL, NEW_DL);
  console.log('  [2] export — Capacitor Filesystem+Share শাখা বসেছে (ফলব্যাক: claude downloads)');
} else if (html.includes('C.Plugins.Filesystem')) {
  // Capacitor শাখা আগেই বসানো আছে — আবার বসাই না।
  console.log('  [2] export — Capacitor শাখা সোর্সে আগেই আছে, আবার বসানো হলো না');
} else {
  console.error(`ERROR: downloads লাইন ${count} বার পেলাম, ১ বার থাকার কথা — সোর্স বদলে গেছে?`);
  process.exit(1);
}

// ---------- [3] In-app auto-update (Capgo capacitor-updater) ----------
// আলাদা <script> ব্লক হিসেবে </body>-এর ঠিক আগে বসে — মূল কোড ছোঁয়া হয় না।
// নিচের কোডে কোনো backtick বা ${} নেই, তাই বাইরের template literal নিরাপদ।
const UPDATER =
  '<script>\n' +
  '// [APK-UPDATE] __RM_UPDATER__ — In-app auto-update (Capgo capacitor-updater)।\n' +
  '// APK-তে চললে version.json দেখে নতুন web bundle ডাউনলোড করে, পরেরবার চালু হলে বসায়।\n' +
  '// প্লাগইন না থাকলে (সাধারণ ওয়েবসাইট) কিছুই করে না। কোনো error পেজ ভাঙে না।\n' +
  '(function(){\n' +
  "  var WEB_VERSION='" + WEB_VERSION + "';\n" +
  "  window.__RM_WEB_VERSION=WEB_VERSION;\n" +
  "  var VERSION_URL='" + VERSION_URL + "';\n" +
  '  function cmp(a,b){\n' +
  "    function parts(v){ return String(v||'0').replace(/^v/i,'').split('.').map(function(x){ var n=parseInt(x,10); return isNaN(n)?0:n; }); }\n" +
  '    var A=parts(a),B=parts(b);\n' +
  '    for(var i=0;i<Math.max(A.length,B.length);i++){ var d=(A[i]||0)-(B[i]||0); if(d!==0) return d; }\n' +
  '    return 0;\n' +
  '  }\n' +
  '  function toast(msg){\n' +
  '    try{\n' +
  "      var el=document.getElementById('rm-upd');\n" +
  '      if(!el){\n' +
  "        el=document.createElement('div');\n" +
  "        el.id='rm-upd';\n" +
  "        el.style.cssText='position:fixed;left:50%;bottom:70px;transform:translateX(-50%);z-index:9999;background:#0b3d2e;color:#ffd75e;padding:9px 16px;border-radius:999px;font:13px system-ui,sans-serif;box-shadow:0 2px 12px rgba(0,0,0,.45);max-width:92vw;text-align:center';\n" +
  '        document.body.appendChild(el);\n' +
  '      }\n' +
  '      el.textContent=msg;\n' +
  "      el.style.display='block';\n" +
  "      setTimeout(function(){ try{ el.style.display='none'; }catch(e){} },8000);\n" +
  '    }catch(e){}\n' +
  '  }\n' +
  '  function plugin(){\n' +
  '    try{ return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorUpdater; }catch(e){ return null; }\n' +
  '  }\n' +
  '  var U=plugin();\n' +
  '  if(!U) return; // ওয়েবসাইটে চলছে — APK না, আপডেটের দরকার নেই\n' +
  '  // ১) bundle ঠিকঠাক লোড হয়েছে জানানো — না বললে প্লাগইন আগের bundle-এ ফিরিয়ে নেয়\n' +
  '  try{ if(U.notifyAppReady) U.notifyAppReady().catch(function(){}); }catch(e){}\n' +
  '  function check(){\n' +
  "    if(typeof fetch!=='function') return;\n" +
  '    var ctl=null;\n' +
  "    try{ ctl=new AbortController(); setTimeout(function(){ try{ ctl.abort(); }catch(e){} },10000); }catch(e){}\n" +
  "    fetch(VERSION_URL,{cache:'no-store',signal:ctl?ctl.signal:undefined}).then(function(r){\n" +
  '      if(!r.ok) return null;\n' +
  '      return r.json();\n' +
  '    }).then(function(v){\n' +
  '      if(!v||!v.version||!v.url) return; // কোনো আপডেট নেই\n' +
  '      if(cmp(v.version,WEB_VERSION)<=0) return; // এই ভার্সন বা পুরনো\n' +
  '      // নতুন native APK লাগবে কি না (minNativeVersion) — জানা না গেলে গেট ছাড়াই এগোয়\n' +
  '      var gate=Promise.resolve(null);\n' +
  '      try{\n' +
  "        if(U.current) gate=U.current().then(function(c){ return (c&&c.native)||null; }).catch(function(){ return null; });\n" +
  '      }catch(e){}\n' +
  '      return gate.then(function(nativeVer){\n' +
  '        if(v.minNativeVersion&&nativeVer&&cmp(nativeVer,v.minNativeVersion)<0){\n' +
  "          toast('নতুন অ্যাপ আপডেট লাগবে — APK আবার ইনস্টল করুন');\n" +
  '          return;\n' +
  '        }\n' +
  '        var opts={url:v.url,version:String(v.version)};\n' +
  '        if(v.checksum) opts.checksum=v.checksum;\n' +
  '        return U.download(opts).then(function(b){\n' +
  '          return U.next({id:b.id});\n' +
  '        }).then(function(){\n' +
  "          toast('নতুন আপডেট ডাউনলোড হয়েছে — পরেরবার খুললে নতুন ভার্সন চলবে');\n" +
  '        });\n' +
  '      });\n' +
  '    }).catch(function(){ /* অফলাইন/সার্ভার সমস্যা — চুপচাপ এড়িয়ে যাওয়া */ });\n' +
  '  }\n' +
  "  if(document.readyState==='complete') setTimeout(check,1500);\n" +
  "  else window.addEventListener('load',function(){ setTimeout(check,1500); });\n" +
  '})();\n' +
  '</script>\n';

if (html.includes('__RM_UPDATER__')) {
  console.log('  [3] auto-update — সোর্সে আগেই আছে, আবার বসানো হলো না');
} else {
  const bodyClose = '</body>';
  const bcCount = html.split(bodyClose).length - 1;
  if (bcCount !== 1) {
    console.error(`ERROR: </body> ${bcCount} বার পেলাম, ১ বার থাকার কথা — সোর্স বদলে গেছে?`);
    process.exit(1);
  }
  html = html.replace(bodyClose, UPDATER + bodyClose);
  console.log(`  [3] auto-update — Capgo update-check বসেছে (web v${WEB_VERSION})`);
}

// ---------- লেখা ----------
const outDir = resolve(projectRoot, 'www');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, 'index.html');
writeFileSync(out, html, 'utf8');
console.log(`patched: ${src}`);
console.log(`     -> ${out} (${origLen} -> ${html.length} bytes)`);
