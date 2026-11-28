// npm/bundler entry for @wasm-zoo/ghostscript.
// Static URL expressions intentionally let modern bundlers emit the core assets.
import "./browser-ghostscript.js";
import { API_VERSION, packageInfo, isSupported, load as loadSelfHosted } from "./wasm-zoo.mjs";

export { API_VERSION, packageInfo, isSupported };
export const distributionProfile = "browser-full";
export const assets = Object.freeze({
  coreJsUrl: new URL("./gs-core.js", import.meta.url).href,
  wasmUrl: new URL("./gs-core.wasm", import.meta.url).href
});

export async function load(options = {}) {
  if (options.profile && options.profile !== distributionProfile) {
    throw new RangeError("@wasm-zoo/ghostscript" + " bundles only " + distributionProfile + "; requested " + options.profile);
  }
  return loadSelfHosted({
    ...options,
    profile: distributionProfile,
    coreJsUrl: options.coreJsUrl || assets.coreJsUrl,
    wasmUrl: options.wasmUrl || assets.wasmUrl
  });
}

export default Object.freeze({ API_VERSION, packageInfo, isSupported, distributionProfile, assets, load });
