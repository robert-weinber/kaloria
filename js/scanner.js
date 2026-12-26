// Vonalkód-olvasás a böngésző beépített BarcodeDetector-ával (Android Chrome), külső könyvtár nélkül.
export const canScan = () => 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

const WANTED = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];

/** Elindítja a kamerát, és a kód felismerésekor meghívja onCode-ot (egyszer). */
export async function startScanner(video, onCode) {
  const supported = await BarcodeDetector.getSupportedFormats();
  const formats = WANTED.filter(f => supported.includes(f));
  const detector = new BarcodeDetector(formats.length ? { formats } : undefined);
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play();

  let stopped = false, last = null, hits = 0;
  const track = stream.getVideoTracks()[0];
  const stop = () => {
    if (stopped) return;
    stopped = true;
    stream.getTracks().forEach(t => t.stop());
    video.srcObject = null;
  };
  const tick = async () => {
    if (stopped) return;
    try {
      if (video.readyState >= 2) {
        const codes = await detector.detect(video);
        if (codes.length) {
          const v = codes[0].rawValue;
          // Két egyező olvasás kell egymás után, hogy kiszűrjük a téves felismerést.
          hits = v === last ? hits + 1 : 1;
          last = v;
          if (hits >= 2) { stop(); navigator.vibrate?.(60); onCode(v); return; }
        }
      }
    } catch { /* átmeneti hiba: próbáljuk újra */ }
    setTimeout(tick, 120);
  };
  tick();

  const caps = track.getCapabilities?.() || {};
  const torch = caps.torch ? on => track.applyConstraints({ advanced: [{ torch: on }] }) : null;
  return { stop, torch };
}
