# রঙিন মোশন টেস্ট — Android APK (Capacitor) + In-App Auto-Update

> **টেস্ট অ্যাপ — মূল অ্যাপ নয়।** এই wrapper শুধু ক্যাপশন ছন্দ ফিক্স পরীক্ষার জন্য।
> ফোনে আলাদা অ্যাপ হিসেবে ইনস্টল হয় ("রঙিন মোশন টেস্ট", `com.ronginmotion.test`),
> আলাদা OTA চ্যানেলে (`rongin-motion-test`)। টেস্ট পাস করলেই মূল অ্যাপে আপডেট যাবে।
> মূল অ্যাপের রেপো/ফাইল এখানে ছোঁয়া হয়নি।

এক ফাইলের "রঙিন মোশন" HTML টুলের **টেস্ট কপি**-কে Android অ্যাপ বানানোর wrapper।
টেস্ট HTML-এ ক্যাপশন ছন্দ ফিক্স আছে — মূল অ্যাপের HTML এখানে ব্যবহার হয়নি।
GitHub Actions-এ **debug APK** বানায় — কোনো keystore, signing বা secret লাগে না।

**সবচেয়ে জরুরি কথা:** একবার APK ইনস্টল করলেই শেষ — এরপর ওয়েবের
(HTML/JS/CSS) আপডেটের জন্য আর APK ইনস্টল করতে হয় না। অ্যাপ নিজে
চালু হলে নতুন ভার্সন দেখে, ডাউনলোড করে, পরেরবার খুললে নতুন ভার্সন
চলে। এটা **Capgo capacitor-updater** (OTA) দিয়ে করা — নিচে পুরো
ডিজাইন লেখা আছে।

## রেপো আর সাইট

- রেপো: https://github.com/foysalahamad102-devAppQ/rongin-motion-test (public)
- লাইভ সাইট: https://foysalahamad102-devappq.github.io/rongin-motion-test/
- এই wrapper-এর ফাইলগুলো সেই রেপোতেই থাকে — `index.html`-এর পাশে।

## আসল ফাইল কোথায়

**একটাই সত্যের উৎস (single source of truth): রেপো রুটের `index.html`।**
এই wrapper-এ HTML-এর কোনো কপি হাতে এডিট করবেন না।

- `www/index.html` — `node scripts/patch-apk-html.mjs` চালালে তৈরি হয়।
  `.gitignore`-এ আছে, রেপোতে যায় না।
- `android/` — `npx cap add android` CI-তেই বানায়। রেপোতে যায় না।
- `dist/` — OTA bundle zip + version.json, `scripts/build-ota-bundle.mjs`
  চালালে তৈরি হয়। রেপোতে যায় না (শুধু `version.json` রেপো রুটে থাকে)।
- `icons/` — `capacitor-assets generate`-এর PWA আইকন। রেপোতে যায় না।

## APK-র জন্য তিনটে প্যাচ (patch স্ক্রিপ্ট করে)

**১. Claude শিম** — রঙিন মোশনের ফাইলে শিম আগেই আছে, তাই এই ধাপ
এখন শুধু এড়িয়ে যায় (আবার বসায় না):

```js
window.claude = window.claude || { use: async function(){ return null; } };
```

শিম না থাকলে পেজের `claude.use('dictation')` লাইনে পুরো স্ক্রিপ্ট মরে যায়
(ReferenceError) — ট্যাব, অ্যানিমেশন লুপ, JSON বানানোর বোতাম কিছুই চলে না।

**২. Export — Capacitor Filesystem + Share।** মূল লাইন:

```js
const dl = await claude.use('downloads');
```

APK-তে এর বদলে চলে (আশেপাশের কোড অপরিবর্তিত):

```js
const dl = await (async()=>{
  const C = window.Capacitor;
  if (C && C.Plugins && C.Plugins.Filesystem && C.Plugins.Share) {
    return { save: async ({filename, data}) => {
      const b64 = await new Promise((res, rej)=>{
        const r = new FileReader();
        r.onload = ()=>res(String(r.result).split(',')[1]);
        r.onerror = rej; r.readAsDataURL(data);
      });
      const w = await C.Plugins.Filesystem.writeFile({path: filename, data: b64, directory: 'CACHE'});
      await C.Plugins.Share.share({title: filename, url: w.uri, dialogTitle: 'ভিডিও সেভ/শেয়ার করুন'});
    }};
  }
  return window.claude ? await window.claude.use('downloads') : null;
})();
```

`dl.save({filename, data})` সিগনেচার আগের মতোই, তাই `rec.onstop`-এর
পুরনো কল একটুও বদলাতে হয়নি। WebM ফাইল Cache-এ লেখা হয়, তারপর শেয়ার
শিট খোলে — সেখান থেকে ফোনে সেভ/শেয়ার করা যায়।

**৩. In-app auto-update চেক (Capgo updater)।** `</body>`-এর ঠিক আগে
আলাদা ছোট `<script>` ব্লক বসে — মূল কোড ছোঁয়া হয় না। কী করে:

1. চালু হতেই `CapacitorUpdater.notifyAppReady()` বলে — না বললে
   প্লাগইন ধরে নেয় bundle নষ্ট, আগের bundle-এ ফিরিয়ে নেয়।
2. ১.৫ সেকেন্ড পর `version.json` ফেচ করে (১০ সেকেন্ড timeout)।
3. নতুন ভার্সন থাকলে bundle zip ডাউনলোড করে (`download`), checksum
   মেলায়, `next()` দিয়ে পরেরবার চালু হলে বসায় — চলমান ভিডিও/
   এক্সপোর্টের মাঝখানে অ্যাপ রিলোড হয় না।
4. ফোনে ছোট toast দেখায়: "নতুন আপডেট ডাউনলোড হয়েছে — পরেরবার
   খুললে নতুন ভার্সন চলবে"।
5. `minNativeVersion`-এর চেয়ে পুরনো APK হলে আপডেট নেয় না, বলে:
   "নতুন অ্যাপ আপডেট লাগবে — APK আবার ইনস্টল করুন"।

সবকিছু try/catch-এর ভেতরে — প্লাগইন না থাকলে (সাধারণ ওয়েবসাইটে),
অফলাইনে, বা সার্ভার না পেলে চুপচাপ কিছুই করে না, পেজ ভাঙে না।
ওয়েবসাইটে চললে আপডেট চেক চলেই না (সাইটে তো সবসময় নতুন ফাইলই থাকে)।

## Auto-update: পুরো ফ্লো

```
ফোনে অ্যাপ খোলে
  -> notifyAppReady() (bundle ঠিক আছে জানানো)
  -> GET https://foysalahamad102-devappq.github.io/rongin-motion-test/version.json
  -> version > বর্তমান web ভার্সন?
       না  -> কিছুই না
       হ্যাঁ -> native APK ভার্সন >= minNativeVersion?
                  না  -> toast: "নতুন অ্যাপ আপডেট লাগবে"
                  হ্যাঁ -> zip ডাউনলোড + checksum মেলানো
                          -> next() — পরেরবার চালু হলে নতুন bundle
                          -> toast: "নতুন আপডেট ডাউনলোড হয়েছে"
```

**ব্যবহারকারী যা দেখে:** প্রথম ইনস্টলের পর কিছুই করতে হয় না।
নতুন আপডেট বের হলে অ্যাপ খুললে একটা ছোট বার্তা আসে, পরেরবার
খুললে নতুন ভার্সন চলে। কোনো নতুন APK ডাউনলোড/ইনস্টল নেই।

**version.json — কোথায় থাকে, কী থাকে:**

- লোকেশন: রেপো রুটে `version.json` — GitHub Pages থেকে সার্ভ হয়:
  https://foysalahamad102-devappq.github.io/rongin-motion-test/version.json
- ফরম্যাট:

```json
{
  "version": "1.0.1",
  "url": "https://github.com/foysalahamad102-devAppQ/rongin-motion-test/releases/download/v1.0.1/rongin-motion-test-web-1.0.1.zip",
  "checksum": "1caeab06...",  // bare hex — `sha256:` prefix দেবেন না, Capgo bare hex মেলায়
  "notes": "নতুন ফিচার...",
  "minNativeVersion": "1.0.0"
}
```

- `version`: নতুন web ভার্সন (semver)। অ্যাপের ভেতরের
  `window.__RM_WEB_VERSION`-এর চেয়ে বড় হলেই আপডেট।
- `url`: bundle zip-এর ডাউনলোড লিংক (GitHub Release asset)।
- `checksum`: zip-এর sha256 **bare hex** — ডাউনলোডের সময় প্লাগইন মেলায়,
  না মিললে bundle বাতিল। **সাবধান: `sha256:` prefix দেবেন না** — prefix থাকলে
  checksum মেলে না, ডাউনলোড চুপচাপ ফেইল করে (মূল অ্যাপের v1.0.2 ও v1.2.0
  OTA এই কারণেই ফোনে আসেনি)।
- `notes`: কী বদলেছে (release-এ লেখা থাকে)।
- `minNativeVersion`: এই bundle-এর জন্য কমপক্ষে কোন native APK
  ভার্সন লাগবে। নতুন native ফিচার (নতুন প্লাগইন) লাগলে এটা বাড়াতে
  হয় — নাহলে পুরনো APK-তে নতুন bundle ভেঙে যেত।

**Bundle zip — কোথায় থাকে, কী থাকে:**

- লোকেশন: GitHub Release asset —
  `https://github.com/foysalahamad102-devAppQ/rongin-motion-test/releases/download/v<version>/rongin-motion-test-web-<version>.zip`
- ভেতরে: শুধু `index.html` (zip-এর রুটে) — প্যাচ করা www/ ফোল্ডারের
  পুরো কনটেন্ট। পাসওয়ার্ড ছাড়া zip (Capgo-র শর্ত)।
- বানানো: `node scripts/build-ota-bundle.mjs <version>` — patch
  চালিয়ে www/ বানায়, zip করে, sha256 বের করে, `dist/version.json`
  লেখে।

**নিরাপত্তা / সুরক্ষা:**

- OTA শুধু web asset (HTML/JS/CSS) বদলায় — APK ইনস্টল করে না।
  তাই **`REQUEST_INSTALL_PACKAGES` permission লাগে না**, আর এই
  ডিজাইনে সেটা নেইও।
- খারাপ/অসম্পূর্ণ bundle ডাউনলোড হলে checksum না মিললে বাতিল হয়;
  আর নতুন bundle চালু হয়ে `notifyAppReady()` না বললে প্লাগইন
  নিজে আগের ভালো bundle-এ ফিরিয়ে নেয় (rollback)।
- Bundle শুধু Foysal-এর নিজের GitHub Release থেকে আসে — অন্য
  কোথাও থেকে না।
- Play Store নীতি: web কনটেন্টের live update সাধারণত অনুমোদিত,
  যতক্ষণ অ্যাপের মূল উদ্দেশ্য বদলায় না। এই অ্যাপ এখন debug APK
  হিসেবে সরাসরি বিতরণ হচ্ছে (Play Store নয়), তাই store review-এর
  প্রশ্ন নেই। Play-তে তুললে নীতিটা আবার দেখে নিতে হবে।

## নতুন OTA আপডেট বের করা (release প্রক্রিয়া)

`index.html`-এ কিছু বদলালেই (নতুন ফিচার/ফিক্স) এটা করতে হয়:

1. Actions -> **Release OTA web update** -> Run workflow
2. `version` দিন — যেমন `1.0.1` (v ছাড়া); `notes`-এ কী বদলেছে লিখুন;
   নতুন native ফিচার লাগলে `min_native_version` বাড়ান।
3. Workflow-ই করে: bundle zip বানানো → GitHub Release v1.0.1-এ zip
   আপলোড → `version.json` রেপো রুটে বসানো (Pages-এ যাবে) →
   `package.json`/`package-lock.json`-এর version বাড়িয়ে কমিট
   (`[skip ci]` — তাই APK বিল্ড আবার চলে না)।
4. ফোনে অ্যাপ খুললেই আপডেট ডাউনলোড হবে, পরেরবার খুললে নতুন ভার্সন।

**মনে রাখবেন:** OTA release-এর পর `package.json`-এর version-ও
বেড়ে যায় — এটা ইচ্ছাকৃত। পরের APK বিল্ডে নতুন web ভার্সনটাই
built-in থাকে, নাহলে নতুন APK-তে OTA ভুল করে পুরনো bundle-এ
ফিরিয়ে নিত।

## APK বিল্ড কীভাবে হয়

1. Push to `main` (বা Actions-এ **Run workflow** চাপুন)।
2. `node scripts/patch-apk-html.mjs` → `www/index.html` তৈরি।
3. `npx cap add android` → নেটিভ প্রজেক্ট; `npx cap sync android`
   (৩টা প্লাগইন ধরা পড়ে: Filesystem, Share, CapacitorUpdater)।
4. `npx @capacitor/assets generate` → `assets/icon.png` /
   `assets/splash.png` থেকে সব সাইজের লঞ্চার আইকন আর splash।
5. `RECORD_AUDIO` permission manifest-এ বসানো হয় (প্রত্যেক বিল্ডে,
   কারণ `cap add` নতুন manifest বানায়; থাকলে আর বসায় না)।
6. `./gradlew assembleDebug` → `app-debug.apk` artifact
   **rongin-motion-test-debug-apk** নামে আপলোড হয়।

## ফোনে ইনস্টল

APK ডাউনলোড করে খুলুন → "অজানা অ্যাপ ইনস্টল"-এর অনুমতি দিন → ইনস্টল।
Debug APK — Play Store সাইনিং নেই, এটাই স্বাভাবিক।
প্রথমবার ইনস্টলের পর আর কিছু করতে হয় না — OTA-ই বাকিটা সামলাবে।

## APK-তে কী চলবে, কী চলবে না

- চলবে: JSON paste, নমুনা ভিডিও, প্রিভিউ/Play, Edit, Look, Stock,
  প্রজেক্ট সেভ, অডিও ফাইলের থামা দেখে scene মেলানো, মাইক রেকর্ডিং,
  provider-এর key দিয়ে JSON বানানো, Export (শেয়ার শিট দিয়ে সেভ),
  in-app auto-update।
- চলবে না: গলা রেকর্ড করলে লেখা নিজে টাইপ হওয়া (dictation),
  Claude-ভেতরের JSON ফলব্যাক — দুটোই Claude-এর ভেতরের সিস্টেম।

## মানুষের যা এখনো করতে হবে (এই wrapper-এর বাইরে)

- **Release signing / keystore — এই কাজের বাইরে, বানানো হয়নি।**
  Play Store-এ দিতে হলে keystore বানিয়ে সাইন করতে হবে — চাবি
  হারালে আর কখনো অ্যাপ আপডেট করা যাবে না, খুব সাবধানে রাখতে হবে।
  Debug APK-এর জন্য এটা লাগে না।
- **Play Store listing** (যদি Play-তে তুলতে হয়): Play Console
  অ্যাকাউন্ট ($25 একবার), অ্যাপের বর্ণনা, স্ক্রিনশট, privacy policy
  (অ্যাপ ইন্টারনেট ব্যবহার করে, API key রাখে — policy লাগবেই),
  content rating, data safety ফর্ম।
- **ফোনে প্রথম OTA টেস্ট:** APK ইনস্টল করে একটা OTA release দিয়ে
  দেখা — আপডেট ডাউনলোড হয়, পরেরবার খুললে নতুন ভার্সন চলে কি না।
  (এখনো ফোনে টেস্ট হয়নি — লোকাল যাচাই নিচে।)

## লোকাল যাচাই (টেস্ট অ্যাপে প্রথম বিল্ডের আগে করতে হবে)

নিচের চেকগুলো মূল wrapper-এ করা হয়েছিল; টেস্ট wrapper-এ প্রথম বিল্ড/
রিলিজের আগে আবার করে নিতে হবে। ফোনে ইনস্টল + OTA + ক্যাপশন টেস্টই
এই টেস্ট অ্যাপের আসল উদ্দেশ্য।

- `npm install` ✓ — Capacitor 9.1.1, Filesystem 9.0.0, Share 9.0.2,
  @capgo/capacitor-updater 9.0.6, @capacitor/assets 4.0.0, archiver 8.0.0।
  (এই sandbox-এ npm-এর chown ব্লক হয় বলে
  `npm install --no-bin-links --no-audit --unsafe-perm` দিয়ে ইনস্টল
  করা হয়েছে; CI-তে সাধারণ `npm ci` চলে।)
- `node scripts/patch-apk-html.mjs` ✓ — শিম skip (আগেই আছে),
  Export শাখা বসেছে, update-check বসেছে (web v1.0.0); তিনটে
  `<script>` ব্লকই syntax-OK; idempotency টেস্ট: প্যাচ করা ফাইলে
  আবার চালালে তিনটেই skip, আউটপুট বাইট-একই।
- `node scripts/build-ota-bundle.mjs 1.0.1` ✓ — zip-এ শুধু
  `index.html` (রুটে), sha256 মিলেছে, version.json ঠিক।
- `npx cap add android` + `npx cap sync android` ✓ — Android SDK
  ছাড়াই চলে; ৩টা প্লাগইন ধরা পড়ে; synced `index.html`-এ প্যাচ
  করা কোড আছে; appId `com.ronginmotion.test`, নাম "রঙিন মোশন টেস্ট"।
- `capacitor-assets generate` ✓ — ৮৭টা Android asset + ৭টা PWA
  আইকন; `assets/icon.png` 1024×1024 আর `assets/splash.png`
  2732×2732 — দুটোই অ্যাপের ভেতরের আসল RM logo থেকে বানানো।
- Workflow YAML দুটোই parse হয় ✓ (build-apk: Node 24, Java 21,
  `npm ci` → `npx cap` ক্রম ঠিক)।
- Gradle বিল্ড লোকালে করা হয়নি (SDK নেই) — সেটা Actions-এর কাজ।
- ফোনে ইনস্টল + OTA আপডেট এখনো টেস্ট হয়নি — প্রথম রিলিজের পর
  ফোনে দেখে নিতে হবে।
