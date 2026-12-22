/**
 * Mikrofon → 16 kHz, 16-bit PCM bo'laklari (Gemini Live kiritish formati).
 *
 * AudioWorklet (alohida audio oqimida) ishlatiladi; u Blob URL dan yuklanadi, shuning uchun
 * alohida fayl yoki build sozlamasi kerak emas. Eski brauzerlarda ScriptProcessor zaxira yo'li.
 * Pastga namunalash (downsampling) — oyna bo'yicha o'rtacha (anti-aliasing filtri vazifasini ham
 * bajaradi), har qanday kirish chastotasi (44.1 / 48 kHz) bilan ishlaydi.
 */

export const INPUT_SAMPLE_RATE = 16000;
const CHUNK_MS = 40;

const WORKLET_SOURCE = `
class HatifyMicProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.ratio = sampleRate / (o.targetRate || 16000);
    this.size = Math.round((o.targetRate || 16000) * (o.chunkMs || 40) / 1000);
    this.out = new Int16Array(this.size);
    this.n = 0;
    this.pos = 0;
    this.acc = 0;
    this.accN = 0;
    this.sq = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i];
      this.accN++;
      this.pos += 1;
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio;
        let v = this.acc / this.accN;
        this.acc = 0;
        this.accN = 0;
        v = v > 1 ? 1 : v < -1 ? -1 : v;
        this.sq += v * v;
        this.out[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        if (this.n === this.size) {
          const level = Math.sqrt(this.sq / this.size);
          const buf = this.out.buffer;
          this.port.postMessage({ pcm: buf, level }, [buf]);
          this.out = new Int16Array(this.size);
          this.n = 0;
          this.sq = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("hatify-mic", HatifyMicProcessor);
`;

/** Worklet'ni qo'llab-quvvatlamaydigan brauzerlar uchun asosiy oqimdagi xuddi shu algoritm. */
function createScriptProcessorCapture(ctx, source, emit) {
  const node = ctx.createScriptProcessor(2048, 1, 1);
  const ratio = ctx.sampleRate / INPUT_SAMPLE_RATE;
  const size = Math.round((INPUT_SAMPLE_RATE * CHUNK_MS) / 1000);
  let out = new Int16Array(size);
  let n = 0;
  let pos = 0;
  let acc = 0;
  let accN = 0;
  let sq = 0;
  node.onaudioprocess = (e) => {
    const ch = e.inputBuffer.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      acc += ch[i];
      accN++;
      pos += 1;
      if (pos >= ratio) {
        pos -= ratio;
        let v = acc / accN;
        acc = 0;
        accN = 0;
        v = v > 1 ? 1 : v < -1 ? -1 : v;
        sq += v * v;
        out[n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        if (n === size) {
          emit({ pcm: out.buffer, level: Math.sqrt(sq / size) });
          out = new Int16Array(size);
          n = 0;
          sq = 0;
        }
      }
    }
  };
  source.connect(node);
  return node;
}

/** Mikrofon xatosini o'quvchiga tushunarli matnga aylantiradi. */
export function describeMicError(err) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return {
      code: "MIC_DENIED",
      message:
        "Mikrofonga ruxsat berilmagan. Brauzer manzil qatoridagi qulf belgisini bosib, mikrofonga ruxsat bering — yoki savollarga matn orqali javob bering.",
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
    return { code: "MIC_MISSING", message: "Mikrofon topilmadi. Qurilmangizga mikrofon ulang yoki matn orqali javob bering." };
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return {
      code: "MIC_BUSY",
      message: "Mikrofon boshqa dastur tomonidan band. Uni yopib, qayta urinib ko'ring.",
    };
  }
  if (name === "MIC_UNSUPPORTED") {
    return {
      code: "MIC_UNSUPPORTED",
      message: "Bu brauzer mikrofonni qo'llab-quvvatlamaydi (yoki sahifa xavfsiz HTTPS orqali ochilmagan).",
    };
  }
  return { code: "MIC_ERROR", message: "Mikrofonni ishga tushirib bo'lmadi. Qayta urinib ko'ring." };
}

export function isMicSupported() {
  return Boolean(typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia && window.isSecureContext);
}

/**
 * @param {AudioContext} ctx  umumiy audio konteksti (ijro bilan bitta — iOS va exo bekor qilish uchun)
 * @param {(chunk: { pcm: ArrayBuffer, level: number }) => void} onChunk
 * @returns {Promise<{ stop: () => void, stream: MediaStream }>}
 */
export async function startMicCapture(ctx, onChunk) {
  if (!isMicSupported()) {
    const err = new Error("Mikrofon qo'llab-quvvatlanmaydi");
    err.name = "MIC_UNSUPPORTED";
    throw err;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const source = ctx.createMediaStreamSource(stream);
  // Ba'zi brauzerlar manzilga ulanmagan tugunni qayta ishlamaydi — ovozsiz chiqish orqali ulaymiz
  const sink = ctx.createGain();
  sink.gain.value = 0;
  sink.connect(ctx.destination);

  let node;
  let blobUrl = "";
  try {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === "undefined") throw new Error("no worklet");
    blobUrl = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: "application/javascript" }));
    await ctx.audioWorklet.addModule(blobUrl);
    node = new AudioWorkletNode(ctx, "hatify-mic", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      processorOptions: { targetRate: INPUT_SAMPLE_RATE, chunkMs: CHUNK_MS },
    });
    node.port.onmessage = (e) => onChunk(e.data);
    source.connect(node);
  } catch {
    node = createScriptProcessorCapture(ctx, source, onChunk);
  } finally {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  }
  node.connect(sink);

  let stopped = false;
  return {
    stream,
    stop() {
      if (stopped) return;
      stopped = true;
      try {
        source.disconnect();
        node.disconnect();
        sink.disconnect();
        if (node.port) node.port.onmessage = null;
        else node.onaudioprocess = null;
      } catch {
        /* allaqachon uzilgan */
      }
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

/** ArrayBuffer → base64 (katta buferlarda ham stack to'lmasligi uchun bo'laklab). */
export function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** base64 → ArrayBuffer */
export function base64ToBuffer(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Exo darvozasi: ustoz gapirayotganda karnaydan qaytgan ovoz modelga "o'quvchi gapirdi" bo'lib
 * borib, ustozni o'zi to'xtatib qo'ymasligi uchun. O'quvchi aniq gapira boshlasa (bir necha
 * ketma-ket baland bo'lak) darvoza ochiladi va oldingi ~300 ms ham yuboriladi — so'z boshi
 * kesilmaydi. Quloqchin rejimida darvoza o'chiq (exo yo'q).
 */
export function createEchoGate({ preRollChunks = 8, openChunks = 3, threshold = 0.045 } = {}) {
  const preRoll = [];
  let loud = 0;
  let open = false;
  return {
    /**
     * @returns {Array<{pcm: ArrayBuffer, level: number}>} hozir yuborilishi kerak bo'lgan bo'laklar
     */
    push(chunk, { tutorSpeaking, bypass }) {
      if (bypass || !tutorSpeaking) {
        // Ustoz jim — hammasi o'tadi. Darvoza yopiq paytda yig'ilgan bo'laklar exo edi: tashlanadi.
        open = false;
        loud = 0;
        preRoll.length = 0;
        return [chunk];
      }
      if (open) return [chunk];
      preRoll.push(chunk);
      if (preRoll.length > preRollChunks) preRoll.shift();
      loud = chunk.level >= threshold ? loud + 1 : 0;
      if (loud >= openChunks) {
        open = true;
        return preRoll.splice(0);
      }
      return [];
    },
    reset() {
      preRoll.length = 0;
      loud = 0;
      open = false;
    },
    get isOpen() {
      return open;
    },
  };
}
