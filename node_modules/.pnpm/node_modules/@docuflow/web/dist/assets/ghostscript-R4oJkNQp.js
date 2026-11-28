(()=>{const e=String.raw`
    "use strict";
    let fatalPosted = false;
    const postFatal = (error, fallback = "Ghostscript worker failed.", files = []) => {
      if (fatalPosted) return;
      fatalPosted = true;
      const transfer = files.map((file) => file.data);
      self.postMessage({ type: "error", name: error?.name || "Error", message: error?.message || String(error || fallback), stack: error?.stack || "", files }, transfer);
    };
    self.addEventListener("error", (event) => {
      postFatal(event.error, event.message || "Ghostscript worker failed to initialize.");
      event.preventDefault();
    });
    self.addEventListener("unhandledrejection", (event) => {
      postFatal(event.reason, "Ghostscript worker promise rejected unexpectedly.");
      event.preventDefault();
    });
    const ensureParent = (FS, path) => {
      const index = path.lastIndexOf("/");
      if (index <= 0) return;
      try { FS.mkdirTree(path.slice(0, index)); } catch (_) {}
    };
    const walkFiles = (FS, root) => {
      const out = [];
      const walk = (dir) => {
        let names;
        try { names = FS.readdir(dir); } catch (_) { return; }
        for (const name of names) {
          if (name === "." || name === "..") continue;
          const full = dir === "/" ? "/" + name : dir.replace(/\/$/, "") + "/" + name;
          let stat;
          try { stat = FS.stat(full); } catch (_) { continue; }
          if (FS.isDir(stat.mode)) walk(full);
          else if (FS.isFile(stat.mode)) out.push(full);
        }
      };
      walk(root);
      return out;
    };
    self.onmessage = async (event) => {
      const { coreJsUrl, wasmBytes, args, files, outputs, collectDirs, dirs } = event.data;
      const recentLogs = [];
      const sendLog = (stream, message) => {
        const text = String(message);
        recentLogs.push(stream + ": " + text);
        if (recentLogs.length > 80) recentLogs.shift();
        self.postMessage({ type: "log", stream, message: text });
      };
      let core = null;
      const collectRequestedFiles = () => {
        if (!core) return [];
        const names = new Set(outputs);
        for (const dir of collectDirs) for (const name of walkFiles(core.FS, dir)) names.add(name);
        const resultFiles = [];
        for (const name of names) {
          try {
            const bytes = core.FS.readFile(name);
            const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
            resultFiles.push({ name, data: copy });
          } catch (_) {}
        }
        return resultFiles;
      };
      try {
        importScripts(coreJsUrl);
        if (typeof createGhostscriptCore !== "function") throw new Error("createGhostscriptCore factory was not found.");
        core = await createGhostscriptCore({
          wasmBinary: new Uint8Array(wasmBytes),
          print: (message) => sendLog("stdout", message),
          printErr: (message) => sendLog("stderr", message)
        });
        for (const dir of dirs) { try { core.FS.mkdirTree(dir); } catch (_) {} }
        for (const file of files) {
          ensureParent(core.FS, file.name);
          core.FS.writeFile(file.name, new Uint8Array(file.data));
        }
        let exitCode = 0;
        try {
          const value = core.callMain(args);
          if (typeof value === "number") exitCode = value;
        } catch (error) {
          if (typeof error?.status === "number") exitCode = error.status;
          else throw error;
        }
        if (exitCode !== 0) {
          const detail = recentLogs.length ? "\nRecent CLI output:\n" + recentLogs.slice(-40).join("\n") : "";
          throw new Error("Ghostscript CLI exited with code " + exitCode + detail);
        }
        const resultFiles = collectRequestedFiles();
        const transfer = resultFiles.map((file) => file.data);
        self.postMessage({ type: "done", exitCode, files: resultFiles }, transfer);
      } catch (error) {
        const resultFiles = collectRequestedFiles();
        postFatal(error, "Ghostscript worker failed.", resultFiles);
      }
    };
  `,i=async r=>{if(r instanceof ArrayBuffer)return r.slice(0);if(ArrayBuffer.isView(r))return r.buffer.slice(r.byteOffset,r.byteOffset+r.byteLength);if(r instanceof Blob)return r.arrayBuffer();throw new TypeError("Input data must be Blob, File, ArrayBuffer, or TypedArray.")},c=()=>{if(typeof Worker>"u"||typeof WebAssembly>"u")throw new Error("WASM Zoo Ghostscript browser-full requires Web Workers and WebAssembly support.")},l=()=>{const r=URL.createObjectURL(new Blob([e],{type:"text/javascript"})),n=new Worker(r);return setTimeout(()=>URL.revokeObjectURL(r),0),n};class f{constructor({baseUrl:n,coreJsUrl:o,wasmUrl:u}){this.baseUrl=new URL(n,document.baseURI),this.coreJsUrl=new URL(o||"gs-core.js",this.baseUrl).href,this.wasmUrl=new URL(u||"gs-core.wasm",this.baseUrl).href,this.wasm=null,this.disposed=!1}async load(){if(c(),this.wasm)return;const n=await fetch(this.wasmUrl);if(!n.ok)throw new Error(`Failed to load Ghostscript WASM: ${n.status} ${n.statusText}`);this.wasm=await n.arrayBuffer()}async exec(n=[],o={}){if(this.disposed)throw new Error("Ghostscript runner has been disposed.");if(c(),!Array.isArray(n))throw new TypeError("args must be an array of CLI arguments.");await this.load();const u=[],p=[];for(const d of Array.isArray(o.files)?o.files:[]){if(!(d!=null&&d.name))throw new Error("Every input file needs a virtual filesystem path.");const L=await i(d.data);u.push({name:d.name,data:L}),p.push(L)}const w=this.wasm.slice(0);p.push(w);const S=typeof o.onLog=="function"?o.onLog:()=>{};return new Promise((d,L)=>{const k=l();let y=!1;const t=Number(o.timeoutMs||0);let h=null;const g=()=>{h&&clearTimeout(h),k.terminate()},b=a=>{y||(y=!0,g(),d(a))},E=a=>{y||(y=!0,g(),L(a))};Number.isFinite(t)&&t>0&&(h=setTimeout(()=>{const a=new Error(`Ghostscript CLI timed out after ${t} ms`);a.name="TimeoutError",E(a)},t)),k.onmessage=a=>{const s=a.data;if((s==null?void 0:s.type)==="log"){S({stream:s.stream,message:s.message});return}if((s==null?void 0:s.type)==="done"){b({exitCode:s.exitCode,files:s.files.map(m=>({name:m.name,data:new Uint8Array(m.data)}))});return}if((s==null?void 0:s.type)==="error"){const m=new Error(s.message||"Ghostscript worker failed.");m.name=s.name||"Error",m.stack=s.stack||m.stack,m.files=Array.isArray(s.files)?s.files.map(R=>({name:R.name,data:new Uint8Array(R.data)})):[],E(m)}},k.onerror=a=>{const s=[a.message,a.filename&&`${a.filename}:${a.lineno||0}:${a.colno||0}`].filter(Boolean).join(" @ ");E(a.error instanceof Error?a.error:new Error(s||"Ghostscript worker failed."))},k.postMessage({coreJsUrl:this.coreJsUrl,wasmBytes:w,args:[...n],files:u,outputs:Array.isArray(o.outputs)?[...o.outputs]:[],collectDirs:Array.isArray(o.collectDirs)?[...o.collectDirs]:[],dirs:Array.isArray(o.dirs)?[...o.dirs]:[]},p)})}dispose(){this.disposed=!0,this.wasm=null}}window.WasmZooGhostscript=Object.freeze({loadHosted:({baseUrl:r,coreJsUrl:n,wasmUrl:o})=>new f({baseUrl:r,coreJsUrl:n,wasmUrl:o}),isSupported:()=>typeof Worker<"u"&&typeof WebAssembly<"u"})})();const W=1,U=Object.freeze({apiVersion:W,package:"ghostscript",name:"Ghostscript",kind:"cli",tool:"gs",defaultProfile:"browser-full",classicScript:"browser-ghostscript.js",requires:Object.freeze(["WebAssembly","Web Worker"])});let A=null;function j(e){const i=new URL(e||"./",import.meta.url);return i.pathname.endsWith("/")||(i.pathname+="/"),i}function F(){return globalThis.WasmZooGhostscript}async function O(e){if(F())return F();if(typeof document>"u")throw new Error("Ghostscript Consumer API requires a browser document to load browser-ghostscript.js.");if(!A){const i=new URL(U.classicScript,e).href;A=new Promise((c,l)=>{const f=document.createElement("script");f.src=i,f.async=!0,f.onload=()=>F()?c(F()):l(new Error("browser-ghostscript.js loaded without exposing WasmZooGhostscript.")),f.onerror=()=>l(new Error(`Failed to load Ghostscript legacy runtime: ${i}`)),document.head.append(f)}).catch(c=>{throw A=null,c})}return A}function B(){return typeof Worker<"u"&&typeof WebAssembly<"u"}function C(e){return e.length?e.join(`
`)+`
`:""}function P(e,i){let c=!1;return Object.freeze({apiVersion:W,package:U.package,kind:U.kind,tool:U.tool,profile:i,async exec(l=[],f={}){if(c)throw new Error("Ghostscript Consumer API runtime has been disposed.");if(!Array.isArray(l))throw new TypeError("args must be an array of CLI arguments.");const r=f||{},n=[],o=[],u=typeof r.onLog=="function"?r.onLog:null,p=typeof r.onStdout=="function"?r.onStdout:null,w=typeof r.onStderr=="function"?r.onStderr:null,S=(h={})=>{const g=h.stream==="stdout"?"stdout":"stderr",b=String(h.message??"");(g==="stdout"?n:o).push(b),u==null||u({stream:g,message:b}),g==="stdout"?p==null||p(b):w==null||w(b)},{onLog:d,onStdout:L,onStderr:k,...y}=r,t=await e.exec([...l],{...y,onLog:S});return{exitCode:Number((t==null?void 0:t.exitCode)??0),stdout:typeof(t==null?void 0:t.stdout)=="string"?t.stdout:C(n),stderr:typeof(t==null?void 0:t.stderr)=="string"?t.stderr:C(o),files:Array.isArray(t==null?void 0:t.files)?t.files:[]}},dispose(){c||(c=!0,typeof e.dispose=="function"&&e.dispose())}})}async function I(e={}){if(!B())throw new Error("Ghostscript Consumer API is not supported in this browser context. Required: "+U.requires.join(", ")+".");const i=j(e.baseUrl),l=(await O(i)).loadHosted({baseUrl:i.href,coreJsUrl:e.coreJsUrl?new URL(e.coreJsUrl,i).href:void 0,wasmUrl:e.wasmUrl?new URL(e.wasmUrl,i).href:void 0});return typeof l.load=="function"&&await l.load(),P(l,e.profile||U.defaultProfile)}const x="browser-full",G=Object.freeze({coreJsUrl:new URL("/assets/gs-core-DuYbmmam.js",import.meta.url).href,wasmUrl:new URL("/assets/gs-core-CfF09MT_.wasm",import.meta.url).href});async function T(e={}){if(e.profile&&e.profile!==x)throw new RangeError("@wasm-zoo/ghostscript bundles only "+x+"; requested "+e.profile);return I({...e,profile:x,coreJsUrl:e.coreJsUrl||G.coreJsUrl,wasmUrl:e.wasmUrl||G.wasmUrl})}export{W as API_VERSION,G as assets,x as distributionProfile,B as isSupported,T as load,U as packageInfo};
