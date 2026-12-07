// Wrapper de secours du moteur, utilisé si le chargement direct de
// `stockfish.js` échoue.
//
// Problèmes visés :
//  - le PWA / un CDN / un proxy « économiseur de données » peut servir le
//    `.wasm` avec un Content-Type faux (ou absent) : `instantiateStreaming`
//    rejette alors avec une TypeError, et le chemin worker de Stockfish n'a
//    aucun repli vers une instanciation ArrayBuffer ;
//  - une réponse `.wasm` peut arriver avec des en-têtes de longueur/encodage
//    obsolètes.
//
// On normalise donc la réponse wasm côté `fetch`, puis on force une
// instanciation bufferisée (ArrayBuffer) qui ignore complètement le MIME.
{
  const _fetch = self.fetch.bind(self);
  self.fetch = (url, opts) =>
    _fetch(url, opts).then((r) => {
      const u = String(url instanceof Request ? url.url : url);
      if (!u.includes(".wasm")) return r;
      const h = new Headers(r.headers);
      h.set("content-type", "application/wasm");
      h.delete("content-length");
      h.delete("content-encoding");
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
    });

  if (typeof WebAssembly !== "undefined" && typeof WebAssembly.instantiateStreaming === "function") {
    WebAssembly.instantiateStreaming = async function (source, imports) {
      const response = await source;
      const bytes = await response.arrayBuffer();
      return WebAssembly.instantiate(bytes, imports);
    };
  }
}
importScripts("stockfish.js");
