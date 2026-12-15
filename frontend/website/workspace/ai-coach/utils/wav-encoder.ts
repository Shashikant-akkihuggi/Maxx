/**
 * Pure client-side PCM capture utilities for local Whisper STT.
 * Downsamples WebAudio Float32 buffers to 16 kHz mono 16-bit PCM WAV.
 */

export function computeFrameRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples.length);
}

export function downsampleTo16k(chunks: readonly Float32Array[], sourceRate: number): Int16Array {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  if (totalLen === 0) return new Int16Array(0);

  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  if (sourceRate === targetRate) {
    const out = new Int16Array(merged.length);
    for (let i = 0; i < merged.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, merged[i]));
      out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    return out;
  }

  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.floor(merged.length / ratio));
  const result = new Int16Array(outLength);

  for (let i = 0; i < outLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += merged[j];
      count += 1;
    }
    const avg = count > 0 ? sum / count : merged[Math.min(merged.length - 1, start)];
    const clamped = Math.max(-1, Math.min(1, avg));
    result[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return result;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function encodePcm16WavBlob(chunks: readonly Float32Array[], sourceRate: number): Blob {
  const pcm = downsampleTo16k(chunks, sourceRate);
  const sampleRate = 16000;
  const dataByteLength = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM header size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataByteLength, true);

  let writeOffset = 44;
  for (let i = 0; i < pcm.length; i += 1) {
    view.setInt16(writeOffset, pcm[i], true);
    writeOffset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

