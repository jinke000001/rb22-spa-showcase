import './spa.css';
import { composeRoute, presets, resolveRoute, type Lap, type RouteOptions, type Segment } from './spa-routes';
import { SpaPlayer, type Clip, type PlayerState } from './spa-player';

interface MediaOption {
  label: string;
  file: string | null;
  frames?: number;
}

interface AudioCredit {
  title: string;
  author: string;
  source: string;
  license: string;
  licenseUrl?: string;
  changes?: string;
  creditUrl?: string;
  creditText?: string;
}

interface SpaCatalog {
  fps: number;
  presets: Record<string, string[]>;
  segments: Segment[];
  continuous: string | null;
  routeFilms?: Record<string, string | null>;
  visuals: Record<'cover' | 'drone' | 'pit', string | null>;
  demos: MediaOption[];
  audio: MediaOption[];
  audioCredits: AudioCredit[];
}

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const presetGroup = get<HTMLDivElement>('presets');
const playButton = get<HTMLButtonElement>('start');
const status = get<HTMLParagraphElement>('player-status');
const poster = get<HTMLImageElement>('stage-poster');
const optionsPanel = get<HTMLElement>('config');
const audio = get<HTMLAudioElement>('audio-sample');
const startSelect = get<HTMLSelectElement>('route-start');
const pitSelect = get<HTMLSelectElement>('route-pit');
const routeError = get<HTMLParagraphElement>('route-error');
const returnCheckbox = get<HTMLInputElement>('route-return');
const lapList = get<HTMLDivElement>('custom-laps');
const lapOptions: Lap[] = [{ speed: 'flying', camera: 'bc' }];

let data: SpaCatalog;
let player: SpaPlayer;
let route: Segment[] = [];
let selectedPreset: string | null = null;
let playingPreview = false;
let playingContinuous = false;
let chosenSound: HTMLButtonElement | null = null;

const timecode = (value: number, tenths = false) => {
  const scale = tenths ? 10 : 1;
  const units = tenths ? Math.round(value * scale) : Math.floor(value * scale);
  const minutes = Math.floor(units / (60 * scale));
  const seconds = (Math.floor(units / scale) % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}${tenths ? `.${units % scale}` : ''}`;
};

function stopAudio() {
  audio.pause();
  chosenSound?.setAttribute('aria-pressed', 'false');
}

function currentChapter(elapsed: number): string {
  let frame = Math.floor(elapsed * data.fps);
  for (const segment of route) {
    if (frame < segment.frames) return segment.label;
    frame -= segment.frames;
  }
  return route.at(-1)?.label ?? '';
}

function renderPlayback(state: PlayerState) {
  const { status: mode, elapsed, total } = state;
  const label = playingContinuous ? currentChapter(elapsed) : state.label;
  const visible = mode !== 'idle';
  get('player-controls').hidden = !visible;
  get('stage-caption').hidden = visible;
  get<HTMLButtonElement>('play-toggle').textContent = mode === 'playing' || mode === 'loading' ? '暂停' :
    mode === 'ended' ? '重播' : mode === 'error' ? '重试' : '继续';
  get('clock').textContent = `${timecode(elapsed)} / ${timecode(total)}`;
  const seek = get<HTMLProgressElement>('progress');
  seek.max = total || 1;
  seek.value = elapsed;
  const messages: Record<PlayerState['status'], string> = {
    idle: '',
    loading: `正在读取 · ${label}`,
    playing: playingPreview ? `无声预览 · ${label}` : label,
    paused: `已暂停 · ${label}`,
    ended: playingPreview ? '预览结束' : '路线播放完毕',
    error: '片段加载失败。可重试，或返回配置选择其他路线。',
  };
  status.textContent = messages[mode];
}

function chooseRoute(ids: readonly string[], preset: string | null) {
  player.reset();
  stopAudio();
  selectedPreset = preset;
  routeError.textContent = '';
  try {
    route = resolveRoute(ids, new Map(data.segments.map((segment) => [segment.id, segment])));
  } catch (error) {
    route = [];
    routeError.textContent = error instanceof Error ? error.message : '路线无法读取。';
  }
  drawRoute();
}

function continuousForRoute(): Pick<Clip, 'file' | 'label'> | null {
  for (const preset of presets) {
    const file = preset.id === presets[0].id ? data.continuous : data.routeFilms?.[preset.id];
    const ids = data.presets[preset.id];
    if (file && ids?.length === route.length && route.every((segment, index) => segment.id === ids[index])) {
      return { file, label: preset.title };
    }
  }
  return null;
}

function drawRoute() {
  for (const button of presetGroup.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.preset === selectedPreset));
  }
  const frames = route.reduce((sum, segment) => sum + segment.frames, 0);
  const missing = continuousForRoute() ? 0 : route.filter((segment) => !segment.file).length;
  const count = route.length;
  get('route-duration').textContent = frames ? timecode(frames / data.fps, true) : '';
  get('route-availability').textContent = count ? (missing ? `${missing} 段待出片` : '音画齐备') : '';
  get('route-availability').classList.toggle('ready', Boolean(count && !missing));
  get('route-segments').replaceChildren(...route.map((segment) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    const duration = document.createElement('span');
    label.textContent = segment.label;
    duration.className = 'segment-duration';
    duration.textContent = timecode(segment.frames / data.fps, true);
    item.append(label, duration);
    return item;
  }));
  playButton.disabled = !count || Boolean(missing);
  playButton.textContent = missing ? '等待正式成片' : '播放路线';
  const name = selectedPreset === presets[2].id ? 'drone' : selectedPreset === presets[1].id ? 'pit' : 'cover';
  const image = data.visuals[name] ?? data.visuals.cover;
  if (image) poster.src = image;
  poster.hidden = !image;
  get('stage-caption').querySelector('strong')!.textContent =
    presets.find((entry) => entry.id === selectedPreset)?.title ?? '自定义路线';
}

function option(value: string, label: string) {
  return new Option(label, value);
}

function drawCustom() {
  const oldPit = Number(pitSelect.value);
  pitSelect.replaceChildren(option('0', '不换胎'), ...lapOptions.map((_, index) =>
    option(String(index + 1), `第 ${index + 1} 圈末段`)));
  pitSelect.value = oldPit && oldPit <= lapOptions.length ? String(oldPit) : '0';
  lapList.replaceChildren(...lapOptions.map((lap, index) => {
    const row = document.createElement('fieldset');
    const title = document.createElement('legend');
    title.textContent = `第 ${index + 1} 圈`;
    row.append(title);
    const speed = document.createElement('select');
    speed.setAttribute('aria-label', `第 ${index + 1} 圈配速`);
    speed.append(option('normal', '正常圈'), option('flying', '飞驰圈'));
    speed.value = lap.speed;
    speed.addEventListener('change', () => { lap.speed = speed.value as Lap['speed']; });
    const camera = document.createElement('select');
    camera.setAttribute('aria-label', `第 ${index + 1} 圈镜头`);
    camera.append(option('bc', '赛事转播'), option('dr', '含无人机'));
    camera.value = lap.camera;
    camera.addEventListener('change', () => { lap.camera = camera.value as Lap['camera']; });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'spa-button quiet';
    remove.textContent = '移除';
    remove.setAttribute('aria-label', `移除第 ${index + 1} 圈`);
    remove.disabled = lapOptions.length < 2;
    remove.addEventListener('click', () => {
      const pit = Number(pitSelect.value);
      lapOptions.splice(index, 1);
      drawCustom();
      pitSelect.value = String(pit === index + 1 ? 0 : pit > index + 1 ? pit - 1 : pit);
      get('add-lap').focus();
    });
    row.append(speed, camera, remove);
    return row;
  }));
}

function createButton(label: string, action: () => void, className = 'spa-button secondary') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.addEventListener('click', action);
  return button;
}

function createExternalLink(text: string, href: string) {
  const link = document.createElement('a');
  link.textContent = text;
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function canonicalLicenseUrl(license: string, explicitUrl?: string): string | null {
  if (explicitUrl) return explicitUrl;
  const normalized = license.trim().toUpperCase();
  if (normalized.includes('CC BY-NC 4.0')) return 'https://creativecommons.org/licenses/by-nc/4.0/';
  if (normalized.includes('CC BY 4.0')) return 'https://creativecommons.org/licenses/by/4.0/';
  if (normalized.includes('CC BY-NC 3.0')) return 'https://creativecommons.org/licenses/by-nc/3.0/';
  if (normalized.includes('CC BY 3.0')) return 'https://creativecommons.org/licenses/by/3.0/';
  if (normalized.includes('CC0')) return 'https://creativecommons.org/publicdomain/zero/1.0/';
  if (normalized.includes('SAMPLING+')) return 'https://creativecommons.org/licenses/sampling+/1.0/';
  return null;
}

function setup() {
  player = new SpaPlayer([get<HTMLVideoElement>('video-a'), get<HTMLVideoElement>('video-b')], data.fps, renderPlayback);
  for (const entry of presets) {
    const button = createButton('', () => chooseRoute(data.presets[entry.id] ?? [], entry.id), 'preset');
    button.dataset.preset = entry.id;
    const name = document.createElement('strong');
    const detail = document.createElement('small');
    const lens = document.createElement('span');
    name.textContent = entry.title;
    detail.textContent = entry.detail;
    lens.textContent = entry.mode;
    button.append(name, lens, detail);
    presetGroup.append(button);
  }

  for (const item of data.demos) {
    if (!item.file) continue;
    const clip: Clip = { file: item.file, label: item.label, frames: item.frames ?? 0 };
    get('demo-actions').append(createButton(item.label, () => {
      stopAudio();
      playingPreview = true;
      playingContinuous = false;
      player.start([clip]);
    }, 'spa-button quiet'));
    get('demos').hidden = false;
  }

  for (const item of data.audio) {
    if (!item.file) continue;
    const file = item.file;
    const button = createButton(item.label, () => {
      player.pause();
      const url = new URL(file, location.href).href;
      if (audio.src === url && !audio.paused) {
        stopAudio();
        return;
      }
      stopAudio();
      chosenSound = button;
      audio.hidden = false;
      if (audio.src !== url) audio.src = url;
      audio.setAttribute('aria-label', `${item.label}试听`);
      get('audio-status').textContent = '';
      void audio.play().catch(() => {
        get('audio-status').textContent = '音频暂时无法播放，请重试。';
      });
    });
    button.setAttribute('aria-pressed', 'false');
    get('audio-buttons').append(button);
  }
  audio.addEventListener('play', () => {
    player.pause();
    chosenSound?.setAttribute('aria-pressed', 'true');
  });
  audio.addEventListener('pause', () => chosenSound?.setAttribute('aria-pressed', 'false'));
  audio.addEventListener('ended', () => chosenSound?.setAttribute('aria-pressed', 'false'));

  playButton.addEventListener('click', () => {
    const continuous = continuousForRoute();
    if (!route.length || (!continuous && route.some((segment) => !segment.file))) return;
    const clips = continuous ? [{
      ...continuous,
      frames: route.reduce((sum, segment) => sum + segment.frames, 0),
    }] : route.map((segment) => ({ file: segment.file!, label: segment.label, frames: segment.frames }));
    stopAudio();
    playingPreview = false;
    playingContinuous = Boolean(continuous);
    player.start(clips);
    if (matchMedia('(max-width: 700px)').matches) {
      get('stage').scrollIntoView({ block: 'start' });
    }
  });
  get('play-toggle').addEventListener('click', () => { stopAudio(); player.toggle(); });
  get('replay').addEventListener('click', () => { stopAudio(); player.replay(); });
  get('back-config').addEventListener('click', () => {
    player.reset();
    stopAudio();
    const current = presetGroup.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    (current ?? optionsPanel.querySelector<HTMLElement>('summary'))?.focus();
  });

  get('add-lap').addEventListener('click', () => {
    lapOptions.push({ speed: 'normal', camera: 'bc' });
    drawCustom();
    lapList.lastElementChild?.querySelector('select')?.focus();
  });
  startSelect.addEventListener('change', () => {
    if (startSelect.value === 'garage' && lapOptions[0].speed !== 'normal') {
      lapOptions[0].speed = 'normal';
      drawCustom();
    }
  });
  get<HTMLFormElement>('custom-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const options: RouteOptions = {
      start: startSelect.value as RouteOptions['start'],
      laps: lapOptions,
      pitAfter: Number(pitSelect.value),
      returnGarage: returnCheckbox.checked,
    };
    try {
      chooseRoute(composeRoute(options), null);
    } catch (error) {
      chooseRoute([], null);
      routeError.textContent = error instanceof Error ? error.message : '路线无法组合。';
    }
  });

  for (const entry of data.audioCredits) {
    const item = document.createElement('li');
    const isGeoffBremner = /geoff[\s-]*bremner/i.test(entry.author) || entry.source.includes('/752264');
    const creditUrl = entry.creditUrl ?? (isGeoffBremner ? 'https://linktr.ee/gbaudio' : undefined);
    const creditLabel = entry.creditText ?? (isGeoffBremner ? 'Sound by Geoff Bremner' : entry.author);
    const licenseUrl = canonicalLicenseUrl(entry.license, entry.licenseUrl);

    item.append(createExternalLink(entry.title, entry.source), ' · ');
    if (creditUrl) {
      item.append(createExternalLink(creditLabel, creditUrl));
    } else {
      item.append(entry.author);
    }
    item.append(' · ');
    if (licenseUrl) {
      item.append(createExternalLink(entry.license, licenseUrl));
    } else {
      item.append(entry.license);
    }
    if (entry.changes) {
      item.append(` · ${entry.changes}`);
    }
    get('audio-credits').append(item);
  }
  const credits = get<HTMLDetailsElement>('spa-credits');
  if (location.hash === '#spa-credits') credits.open = true;
  document.querySelector('.header-link')?.addEventListener('click', () => { credits.open = true; });
  drawCustom();
  chooseRoute(data.presets[presets[0].id] ?? [], presets[0].id);
}

async function load() {
  try {
    const response = await fetch('./media/spa/index.json');
    if (!response.ok) throw new Error();
    data = await response.json() as SpaCatalog;
    setup();
  } catch {
    routeError.textContent = 'Spa 片段清单暂不可用。';
  }
}

void load();
