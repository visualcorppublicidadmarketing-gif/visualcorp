type GameSound =
  'gem' | 'hit' | 'shield' | 'boost' | 'lost' | 'won' | 'start' | 'move';
type Voice = {
  source: AudioScheduledSourceNode;
  gain: GainNode;
  nodes: AudioNode[];
  music: boolean;
};

type ToneOptions = {
  wave?: OscillatorType;
  filter?: number;
  attack?: number;
  release?: number;
  endHz?: number;
  detune?: number;
  echo?: boolean;
};

const STEP_SECONDS = 60 / 118 / 4;
const CHORDS = [
  { bass: 33, notes: [57, 60, 64] },
  { bass: 29, notes: [53, 57, 60] },
  { bass: 36, notes: [55, 60, 64] },
  { bass: 31, notes: [55, 59, 62] },
];
const MOTIFS = [
  [0, -1, 1, -1, 2, -1, 1, 0],
  [2, -1, 1, 0, -1, 1, 2, -1],
  [0, 1, -1, 2, -1, 1, 0, -1],
  [2, -1, 2, 1, 0, -1, 1, -1],
];
const LEAD_STEPS = [0, 2, 4, 6, 8, 10, 12, 14];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2];
const BASS_STEPS = [0, 3, 6, 8, 11, 14];

function hz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Local, asset-free synth. Call unlock() from a pointer or keyboard gesture. */
export function createAudio() {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let musicBus: GainNode | null = null;
  let effectsBus: GainNode | null = null;
  let echoSend: DelayNode | null = null;
  let feedback: GainNode | null = null;
  let echoWet: GainNode | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let noise: AudioBuffer | null = null;
  let enabled = true;
  let active = false;
  let disposed = false;
  let timer: number | undefined;
  let step = 0;
  let nextTime = 0;
  let seed = 0x4f37a2b1;
  const voices = new Set<Voice>();

  function random(): number {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function level(node: GainNode | null, value: number, seconds = 0.025) {
    if (!context || !node || context.state === 'closed') return;
    const now = context.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setTargetAtTime(value, now, seconds);
  }

  function finish(voice: Voice) {
    voices.delete(voice);
    try {
      voice.source.disconnect();
    } catch {
      /* already disconnected */
    }
    for (const node of voice.nodes) {
      try {
        node.disconnect();
      } catch {
        /* already disconnected */
      }
    }
  }

  function track(
    source: AudioScheduledSourceNode,
    gain: GainNode,
    nodes: AudioNode[],
    music: boolean,
  ) {
    const voice = { source, gain, nodes, music };
    voices.add(voice);
    source.onended = () => finish(voice);
  }

  function stopVoices(musicOnly: boolean) {
    if (!context) return;
    const now = context.currentTime;
    for (const voice of voices) {
      if (musicOnly && !voice.music) continue;
      try {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(0.0001, now, 0.007);
        voice.source.stop(now + 0.035);
      } catch {
        finish(voice);
      }
    }
  }

  function tone(
    at: number,
    duration: number,
    frequency: number,
    volume: number,
    music: boolean,
    options: ToneOptions = {},
  ) {
    if (!context || !musicBus || !effectsBus || context.state === 'closed')
      return;
    const time = Math.max(at, context.currentTime + 0.002);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const wave = options.wave || 'sine';
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), time);
    if (options.endHz) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(20, options.endHz),
        time + duration * 0.8,
      );
    }
    if (options.detune) oscillator.detune.setValueAtTime(options.detune, time);
    const nodes: AudioNode[] = [gain];
    if (options.filter) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = options.filter;
      filter.Q.value = 0.65;
      oscillator.connect(filter);
      filter.connect(gain);
      nodes.push(filter);
    } else {
      oscillator.connect(gain);
    }
    gain.connect(music ? musicBus : effectsBus);
    if (options.echo && echoSend) gain.connect(echoSend);
    const attack = Math.min(options.attack ?? 0.008, duration * 0.35);
    const release = Math.min(
      options.release ?? duration * 0.65,
      duration - attack,
    );
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0002, volume),
      time + attack,
    );
    gain.gain.setValueAtTime(
      Math.max(0.0002, volume),
      time + duration - release,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    track(oscillator, gain, nodes, music);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.01);
  }

  function drumNoise(
    at: number,
    duration: number,
    volume: number,
    frequency: number,
    highpass: boolean,
  ) {
    if (!context || !musicBus || !noise || context.state === 'closed') return;
    const time = Math.max(at, context.currentTime + 0.002);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = noise;
    filter.type = highpass ? 'highpass' : 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = 0.85;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(musicBus);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    track(source, gain, [filter, gain], true);
    source.start(time, random() * 0.12);
    source.stop(time + duration + 0.01);
  }

  function scheduleStep(index: number, at: number) {
    const position = index % 16;
    const bar = Math.floor(index / 16);
    const chord = CHORDS[bar % CHORDS.length];
    // Kick, snare and offbeat hats leave room for the bass and the lead.
    if (
      position === 0 ||
      position === 8 ||
      position === 10 ||
      (position === 14 && bar % 2 === 1)
    ) {
      tone(at, 0.19, 145, 0.42, true, { endHz: 43, release: 0.16 });
    }
    if (position === 4 || position === 12) {
      drumNoise(at, 0.16, 0.19, 1700, false);
      tone(at, 0.1, 185, 0.09, true, { wave: 'triangle', endHz: 95 });
    }
    if (position % 4 === 2) drumNoise(at, 0.055, 0.075, 7200, true);
    if (
      (position === 3 || position === 11 || position === 15) &&
      random() > 0.48
    ) {
      drumNoise(at, 0.033, 0.035, 8500, true);
    }

    if (position === 0) {
      for (const note of chord.notes) {
        tone(at, STEP_SECONDS * 13, hz(note), 0.022, true, {
          wave: 'sawtooth',
          filter: 950,
          attack: 0.18,
          release: 0.38,
          detune: (bar % 2 ? -1 : 1) * 5,
        });
      }
    }
    if (BASS_STEPS.includes(position)) {
      const note = chord.bass + (position === 6 || position === 14 ? 12 : 0);
      tone(at, STEP_SECONDS * 1.55, hz(note), 0.14, true, {
        wave: 'sawtooth',
        filter: 470,
        release: 0.1,
      });
      tone(at, STEP_SECONDS * 1.4, hz(note), 0.1, true, { release: 0.09 });
    }
    if (position % 2 === 0) {
      const note = chord.notes[ARP[(position / 2 + bar) % ARP.length]] + 12;
      tone(at, STEP_SECONDS * 1.5, hz(note), 0.038, true, {
        wave: 'triangle',
        attack: 0.006,
        release: 0.14,
        echo: true,
      });
    }
    const leadIndex = LEAD_STEPS.indexOf(position);
    if (leadIndex >= 0) {
      const phrase = MOTIFS[(bar + Math.floor(bar / 4)) % MOTIFS.length];
      const choice = phrase[leadIndex];
      if (choice >= 0 && (position === 0 || random() > 0.12)) {
        const note = chord.notes[choice] + 12;
        tone(at, STEP_SECONDS * 2.25, hz(note), 0.073, true, {
          wave: 'square',
          filter: 1800,
          attack: 0.013,
          release: 0.19,
          echo: true,
        });
      }
    }
  }

  function tick() {
    if (!context || !enabled || !active || context.state !== 'running') return;
    const now = context.currentTime;
    if (nextTime < now - 0.08) nextTime = now + 0.025;
    while (nextTime < now + 0.14) {
      scheduleStep(step++, nextTime);
      nextTime += STEP_SECONDS;
    }
  }

  function stopMusic() {
    if (timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
    level(musicBus, 0, 0.008);
    stopVoices(true);
  }

  function startMusic() {
    if (
      !context ||
      !enabled ||
      !active ||
      context.state !== 'running' ||
      timer !== undefined
    )
      return;
    level(musicBus, 0.53);
    nextTime = context.currentTime + 0.035;
    step = 0;
    tick();
    timer = window.setInterval(tick, 25);
  }

  function unlock() {
    if (disposed || typeof window === 'undefined') return;
    if (!context) {
      const AudioCtor =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) return;
      try {
        context = new AudioCtor();
        master = context.createGain();
        musicBus = context.createGain();
        effectsBus = context.createGain();
        compressor = context.createDynamicsCompressor();
        echoSend = context.createDelay(1);
        feedback = context.createGain();
        echoWet = context.createGain();

        master.gain.value = enabled ? 0.72 : 0;
        musicBus.gain.value = 0;
        effectsBus.gain.value = 0.72;
        compressor.threshold.value = -18;
        compressor.knee.value = 18;
        compressor.ratio.value = 3;
        compressor.attack.value = 0.008;
        compressor.release.value = 0.17;
        echoSend.delayTime.value = STEP_SECONDS * 3;
        feedback.gain.value = 0.26;
        echoWet.gain.value = 0.28;
        echoSend.connect(feedback);
        feedback.connect(echoSend);
        echoSend.connect(echoWet);
        echoWet.connect(musicBus);
        musicBus.connect(master);
        effectsBus.connect(master);
        master.connect(compressor);
        compressor.connect(context.destination);

        noise = context.createBuffer(
          1,
          Math.ceil(context.sampleRate * 0.75),
          context.sampleRate,
        );
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
      } catch {
        if (context) void context.close().catch(() => {});
        context = null;
        return;
      }
    }
    if (context.state === 'running') {
      startMusic();
    } else if (context.state !== 'closed') {
      void context
        .resume()
        .then(() => {
          if (!disposed) startMusic();
        })
        .catch(() => {});
    }
  }

  function setEnabled(value: boolean) {
    if (disposed || enabled === value) return;
    enabled = value;
    level(master, enabled ? 0.72 : 0, 0.015);
    if (enabled) {
      startMusic();
    } else {
      stopMusic();
      stopVoices(false);
    }
  }

  function play(value: boolean) {
    if (disposed || active === value) return;
    active = value;
    if (active) startMusic();
    else stopMusic();
  }

  function event(sound: GameSound) {
    if (disposed || !enabled || !context || context.state === 'closed') return;
    const at = context.currentTime + 0.008;
    const note = (
      offset: number,
      midi: number,
      duration: number,
      volume: number,
      wave: OscillatorType = 'sine',
    ) =>
      tone(at + offset, duration, hz(midi), volume, false, {
        wave,
        attack: 0.008,
        release: duration * 0.72,
      });
    switch (sound) {
      case 'gem':
        note(0, 81, 0.12, 0.14, 'triangle');
        note(0.07, 88, 0.18, 0.12);
        break;
      case 'hit':
        tone(at, 0.23, 210, 0.22, false, {
          wave: 'sawtooth',
          filter: 650,
          endHz: 52,
        });
        break;
      case 'shield':
        tone(at, 0.32, 360, 0.15, false, {
          wave: 'triangle',
          endHz: 900,
          release: 0.22,
        });
        note(0.12, 83, 0.19, 0.09);
        break;
      case 'boost':
        tone(at, 0.3, 110, 0.19, false, {
          wave: 'sawtooth',
          filter: 1100,
          endHz: 490,
        });
        break;
      case 'move':
        note(0, 72, 0.045, 0.035, 'triangle');
        break;
      case 'start':
        [57, 64, 69, 72].forEach((n, i) =>
          note(i * 0.07, n, 0.18, 0.1, 'triangle'),
        );
        break;
      case 'lost':
        [64, 60, 57, 52].forEach((n, i) =>
          note(i * 0.14, n, 0.28, 0.12, 'triangle'),
        );
        break;
      case 'won':
        [69, 72, 76, 81, 84].forEach((n, i) =>
          note(i * 0.095, n, 0.28, 0.12, 'triangle'),
        );
        [57, 60, 64].forEach((n) => note(0.46, n, 0.6, 0.07, 'sine'));
        break;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active = false;
    stopMusic();
    stopVoices(false);
    for (const voice of Array.from(voices)) finish(voice);
    for (const node of [
      echoSend,
      feedback,
      echoWet,
      musicBus,
      effectsBus,
      master,
      compressor,
    ]) {
      try {
        node?.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    if (context && context.state !== 'closed')
      void context.close().catch(() => {});
    context = null;
    noise = null;
  }

  return { unlock, setEnabled, play, event, dispose };
}
