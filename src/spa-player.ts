import Hls from 'hls.js';

export interface Clip {
  file: string;
  label: string;
  frames: number;
}

type Status = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';
export interface PlayerState {
  status: Status;
  elapsed: number;
  total: number;
  label: string;
}

interface MediaDeck {
  url?: string;
  hls?: Hls;
}

export class SpaPlayer {
  private clips: Clip[] = [];
  private index = 0;
  private active = 0;
  private revision = 0;
  private status: Status = 'idle';
  private readonly decks: [MediaDeck, MediaDeck] = [{}, {}];

  constructor(
    private readonly videos: [HTMLVideoElement, HTMLVideoElement],
    private readonly fps: number,
    private readonly onChange: (state: PlayerState) => void,
  ) {
    for (const [slot, video] of videos.entries()) {
      video.addEventListener('timeupdate', () => {
        if (slot === this.active && this.clips.length) this.report();
      });
      video.addEventListener('ended', () => {
        if (slot === this.active && this.status === 'playing') this.advance();
      });
      video.addEventListener('error', () => {
        if (slot !== this.active || !this.clips.length) return;
        this.status = 'error';
        this.report();
      });
    }
  }

  start(clips: Clip[]) {
    this.reset();
    this.clips = clips;
    if (!clips.length) return;
    this.load(this.active, clips[0]);
    void this.play();
  }

  toggle() {
    switch (this.status) {
      case 'playing':
      case 'loading':
        this.pause();
        break;
      case 'ended':
      case 'error':
        this.replay();
        break;
      case 'paused':
        void this.play();
        break;
    }
  }

  pause() {
    if (this.status !== 'playing' && this.status !== 'loading') return;
    this.revision++;
    this.videos[this.active].pause();
    this.status = 'paused';
    this.report();
  }

  replay() {
    if (this.clips.length) this.start(this.clips);
  }

  reset() {
    this.revision++;
    this.clips = [];
    this.index = 0;
    this.active = 0;
    this.status = 'idle';
    for (const slot of this.videos.keys()) {
      this.clear(slot);
      this.videos[slot].classList.remove('on-air');
    }
    this.report();
  }

  private clear(slot: number) {
    const video = this.videos[slot];
    const previous = this.decks[slot];
    this.decks[slot] = {};
    video.pause();
    previous.hls?.destroy();
    video.removeAttribute('src');
    video.load();
    video.hidden = true;
  }

  private load(slot: number, clip: Clip) {
    const video = this.videos[slot];
    const url = new URL(clip.file, location.href);
    video.preload = 'auto';
    if (this.decks[slot].url !== url.href) {
      this.clear(slot);
      const deck = this.decks[slot];
      deck.url = url.href;
      const isPlaylist = url.pathname.endsWith('.m3u8');
      const supportsNative = video.canPlayType('application/vnd.apple.mpegurl') !== '';
      const isSafari = /Safari\//.test(navigator.userAgent) &&
        !/(Chrome|Chromium|Edg|OPR)\//.test(navigator.userAgent);
      if (isPlaylist && !(supportsNative && isSafari) && Hls.isSupported()) {
        const hls = new Hls();
        deck.hls = hls;
        hls.on(Hls.Events.ERROR, (_event, error) => {
          if (!error.fatal || this.decks[slot] !== deck) return;
          this.clear(slot);
          if (slot !== this.active || !this.clips.length) return;
          this.revision++;
          this.status = 'error';
          this.report();
        });
        hls.attachMedia(video);
        hls.loadSource(url.href);
      } else {
        video.src = url.href;
      }
    }
    video.hidden = false;
  }

  private async play() {
    const slot = this.active;
    const video = this.videos[slot];
    const generation = ++this.revision;
    const next = this.clips[this.index + 1];
    this.status = 'loading';
    this.report();
    try {
      await video.play();
      if (generation !== this.revision) return;
      this.status = 'playing';
      this.report();

      let revealed = false;
      const reveal = () => {
        if (generation !== this.revision || revealed) return;
        revealed = true;
        for (const [candidate, element] of this.videos.entries()) {
          element.classList.toggle('on-air', candidate === slot);
          if (candidate === slot) continue;
          element.pause();
          if (next) this.load(candidate, next);
          else this.clear(candidate);
        }
      };
      if (video.classList.contains('on-air') || !video.requestVideoFrameCallback) reveal();
      else {
        video.requestVideoFrameCallback(reveal);
        window.setTimeout(reveal, 250);
      }
    } catch (error) {
      if (generation !== this.revision) return;
      this.status = error instanceof DOMException && error.name === 'NotAllowedError' ? 'paused' : 'error';
      this.report();
    }
  }

  private advance() {
    if (this.index + 1 >= this.clips.length) {
      this.status = 'ended';
      this.report();
      return;
    }
    this.index++;
    this.active = 1 - this.active;
    const next = this.videos[this.active];
    this.load(this.active, this.clips[this.index]);
    if (next.currentTime !== 0) next.currentTime = 0;
    void this.play();
  }

  private report() {
    const elapsedBefore = this.clips.slice(0, this.index).reduce((sum, clip) => sum + clip.frames, 0) / this.fps;
    const total = this.clips.reduce((sum, clip) => sum + clip.frames, 0) / this.fps;
    const current = this.videos[this.active]?.currentTime ?? 0;
    this.onChange({
      status: this.status,
      elapsed: this.status === 'ended' ? total : Math.min(total, elapsedBefore + current),
      total,
      label: this.clips[this.index]?.label ?? '',
    });
  }
}
