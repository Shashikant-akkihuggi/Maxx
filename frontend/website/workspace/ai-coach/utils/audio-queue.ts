/**
 * Ordered low-latency streaming WAV playback queue with instant stop / barge-in support.
 */

export function base64WavToBlob(wavBase64: string): Blob {
  const binary = atob(wavBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

export class OrderedAudioQueue {
  private readonly queue: Blob[] = [];
  private activeAudio: HTMLAudioElement | null = null;
  private activeUrl: string | null = null;
  private playing = false;
  private streamFinished = false;
  private onStartCb?: () => void;
  private onDrainCb?: () => void;

  public configure(handlers: { onStart?: () => void; onDrain?: () => void }): void {
    this.onStartCb = handlers.onStart;
    this.onDrainCb = handlers.onDrain;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public enqueue(blob: Blob): void {
    this.queue.push(blob);
    if (!this.playing) {
      this.playNext();
    }
  }

  public markStreamComplete(): void {
    this.streamFinished = true;
    if (!this.playing && this.queue.length === 0) {
      this.onDrainCb?.();
    }
  }

  public resetForNewTurn(): void {
    this.stop();
    this.streamFinished = false;
  }

  public stop(): void {
    this.queue.length = 0;
    this.streamFinished = false;
    this.playing = false;
    if (this.activeAudio) {
      this.activeAudio.onended = null;
      this.activeAudio.onerror = null;
      this.activeAudio.pause();
      this.activeAudio.currentTime = 0;
      this.activeAudio = null;
    }
    if (this.activeUrl) {
      URL.revokeObjectURL(this.activeUrl);
      this.activeUrl = null;
    }
  }

  private playNext(): void {
    const nextBlob = this.queue.shift();
    if (!nextBlob) {
      this.playing = false;
      if (this.streamFinished) {
        this.streamFinished = false;
        this.onDrainCb?.();
      }
      return;
    }

    const wasPlaying = this.playing;
    this.playing = true;
    if (!wasPlaying) {
      this.onStartCb?.();
    }

    const url = URL.createObjectURL(nextBlob);
    this.activeUrl = url;
    const audio = new Audio(url);
    this.activeAudio = audio;

    let settled = false;
    const advance = () => {
      if (settled) return;
      settled = true;
      if (this.activeUrl === url) {
        URL.revokeObjectURL(url);
        this.activeUrl = null;
      }
      if (this.activeAudio === audio) {
        this.activeAudio = null;
      }
      this.playNext();
    };

    audio.onended = advance;
    audio.onerror = advance;
    void audio.play().catch(advance);
  }
}

