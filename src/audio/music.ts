/**
 * Battle music: either a local file from public/music, or a YouTube link the
 * player pastes in (played through YouTube's embedded player, which stays
 * visible in the corner as YouTube's terms require).
 */

interface YTPlayer {
  playVideo(): void; pauseVideo(): void; stopVideo(): void; setVolume(v: number): void;
  loadVideoById(o: { videoId: string; startSeconds?: number }): void;
  cueVideoById(o: { videoId: string; startSeconds?: number }): void;
  loadPlaylist(o: { list: string; listType: 'playlist' }): void;
  cuePlaylist(o: { list: string; listType: 'playlist' }): void;
  destroy(): void;
}
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement | string, opts: unknown) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YouTubeRef { videoId?: string; list?: string; start?: number }

/** Accepts youtube.com/watch?v=, youtu.be/, /shorts/, /embed/ and playlist links. */
export function parseYouTube(url: string): YouTubeRef | null {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
    let videoId: string | undefined;
    if (host === 'youtu.be') videoId = u.pathname.slice(1).split('/')[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      videoId = u.searchParams.get('v') ?? undefined;
      const m = u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{6,})/);
      if (m) videoId = m[2];
    } else return null;
    const list = u.searchParams.get('list') ?? undefined;
    const t = u.searchParams.get('t') ?? u.searchParams.get('start');
    const start = t ? parseInt(t, 10) || undefined : undefined;
    if (videoId && !/^[\w-]{6,20}$/.test(videoId)) return null;
    if (!videoId && !list) return null;
    return { videoId, list, start };
  } catch {
    return null;
  }
}

let apiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { apiPromise = null; reject(new Error('Could not load YouTube')); };
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

export class Music {
  enabled = true;
  private audio: HTMLAudioElement | null = null;
  private yt: YTPlayer | null = null;
  private ytRef: YouTubeRef | null = null;
  private ytReady: Promise<void> | null = null;
  private volume = 0.6;
  private playing = false;

  constructor(private container: HTMLElement) {}

  /** Chooses the track for a battle: a YouTube link wins over the local file. */
  async set(localFile: string | undefined, youtubeUrl: string | null) {
    this.stop();
    this.audio = null;
    this.ytRef = youtubeUrl ? parseYouTube(youtubeUrl) : null;
    if (this.ytRef) {
      this.ytReady = this.prepareYouTube(this.ytRef);
      this.ytReady.catch(() => { this.ytRef = null; });
    } else {
      this.destroyYouTube();
      if (localFile) {
        const a = new Audio(`${import.meta.env.BASE_URL}music/${localFile}`);
        a.loop = true; a.volume = this.volume;
        a.onerror = () => { if (this.audio === a) this.audio = null; };
        this.audio = a;
      }
    }
  }

  get hasTrack() { return !!(this.ytRef || this.audio); }

  private async prepareYouTube(ref: YouTubeRef) {
    await loadYouTubeApi();
    this.container.classList.remove('hidden');
    const cue = (p: YTPlayer) => {
      if (ref.list && !ref.videoId) p.cuePlaylist({ list: ref.list, listType: 'playlist' });
      else p.cueVideoById({ videoId: ref.videoId!, startSeconds: ref.start });
    };
    if (this.yt) { cue(this.yt); return; }
    await new Promise<void>((resolve) => {
      const host = document.createElement('div');
      this.container.querySelector('.player')!.replaceChildren(host);
      this.yt = new window.YT!.Player(host, {
        width: 240, height: 135,
        videoId: ref.videoId,
        playerVars: { playsinline: 1, rel: 0, loop: 1, start: ref.start, ...(ref.list ? { list: ref.list } : {}) },
        events: {
          onReady: () => { this.yt!.setVolume(this.volume * 100); resolve(); },
          onStateChange: (e: { data: number }) => {
            // Loop a single video when it ends.
            if (e.data === 0 && this.playing) this.yt?.playVideo();
          },
        },
      });
    });
  }

  private destroyYouTube() {
    this.yt?.destroy();
    this.yt = null;
    this.container.classList.add('hidden');
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.audio) this.audio.volume = v;
    this.yt?.setVolume(v * 100);
  }

  async play() {
    this.playing = true;
    if (!this.enabled) return;
    if (this.ytRef) { try { await this.ytReady; this.yt?.playVideo(); } catch { /* ignore */ } }
    else void this.audio?.play().catch(() => {});
  }

  pause() {
    this.playing = false;
    this.audio?.pause();
    this.yt?.pauseVideo();
  }

  stop() {
    this.pause();
    if (this.audio) this.audio.currentTime = 0;
    if (this.yt && this.ytRef) {
      const r = this.ytRef;
      if (r.videoId) this.yt.cueVideoById({ videoId: r.videoId, startSeconds: r.start });
    }
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) { this.audio?.pause(); this.yt?.pauseVideo(); }
    else if (this.playing) void this.play();
  }
}
