import type { SoundMetadata } from "@/types";

/**
 * Curated character descriptions for the bundled procedural one-shot library.
 *
 * @remarks
 * Descriptions and tags summarize the synthesis recipes in scripts/generate-sounds.mjs,
 * cross-checked against inventory notes; they are qualitative, not measured timbre claims.
 * Duration is the exact PCM frame count divided by sample rate from each committed WAV,
 * including its finalized tail. Refresh the corresponding value whenever an asset changes.
 * Pitch is included only where generator note/chord inputs establish it. Pluck bass uses
 * twice its input frequency (C2 input yields C3); the 808 pitch is its C2 glide target,
 * rather than the conflicting shorthand in inventory notes. No tempo or fixed drum pitch
 * is inferred. This module contains no runtime filesystem/parser code or license inventory.
 */
export const SOUND_METADATA: Readonly<Record<string, SoundMetadata>> = {
  "kick-punchy-01": {
    description: "Punchy sine-sweep kick with a distinct click and soft-clipped body.",
    tags: ["punchy", "click attack", "soft clipped"],
    durationSeconds: 0.5,
  },
  "kick-deep-01": {
    description: "Deep sine-sweep kick with a rounded low body and a longer decay.",
    tags: ["deep", "rounded", "long decay"],
    durationSeconds: 0.7999773242630386,
  },
  "kick-boom-01": {
    description: "Boom-bap style sine kick with heavy saturation and a weighty body.",
    tags: ["saturated", "boom bap", "heavy body"],
    durationSeconds: 0.6,
  },
  "kick-909-01": {
    description: "909-style kick with a fast downward sweep and a strong click attack.",
    tags: ["909 style", "sharp attack", "pitch sweep"],
    durationSeconds: 0.6,
  },
  "kick-soft-01": {
    description: "Gentle low-pass-filtered kick with a softer attack and rounded body.",
    tags: ["soft", "low-pass filtered", "rounded"],
    durationSeconds: 0.5,
  },
  "snare-crisp-01": {
    description: "Crisp synthetic snare combining a tonal body with band-limited noise.",
    tags: ["crisp", "tonal body", "noise tail"],
    durationSeconds: 0.45,
  },
  "snare-fat-01": {
    description: "Saturated snare with a low tonal body and an extended noisy tail.",
    tags: ["saturated", "full body", "long noise tail"],
    durationSeconds: 0.5,
  },
  "snare-dusty-01": {
    description: "Low-pass-filtered snare with crackle for a dusty, softened texture.",
    tags: ["dusty", "softened", "crackle"],
    durationSeconds: 0.45,
  },
  "snare-gated-01": {
    description: "Eighties-style snare with held noise that cuts off in a hard gate.",
    tags: ["gated", "held noise", "abrupt cutoff"],
    durationSeconds: 0.4,
  },
  "snare-clap-01": {
    description: "Clap-like cluster of four band-pass-filtered noise bursts.",
    tags: ["clap", "multiple bursts", "band-pass filtered"],
    durationSeconds: 0.45,
  },
  "snare-clap-909-01": {
    description: "Bright 909-style clap with a compact, shorter noise tail.",
    tags: ["909 style", "bright clap", "short tail"],
    durationSeconds: 0.35,
  },
  "snare-rim-01": {
    description: "Compact rimshot-like hit made from two short, contrasting tones.",
    tags: ["rimshot", "short", "tonal click"],
    durationSeconds: 0.13591836734693877,
  },
  "snare-snap-01": {
    description: "Finger-snap-like hit with a narrow band-pass-filtered noise burst.",
    tags: ["snap", "noise burst", "compact"],
    durationSeconds: 0.18,
  },
  "hihat-closed-01": {
    description: "Closed metallic hi-hat with a tight decay from detuned square waves.",
    tags: ["metallic", "closed hat", "tight decay"],
    durationSeconds: 0.15,
  },
  "hihat-open-01": {
    description: "Open metallic hi-hat with an extended ringing decay.",
    tags: ["metallic", "open hat", "ringing"],
    durationSeconds: 0.6,
  },
  "hihat-pedal-01": {
    description: "Very short pedal hi-hat with a darker, tightly closed character.",
    tags: ["pedal hat", "dark", "very short"],
    durationSeconds: 0.08,
  },
  "hihat-vinyl-01": {
    description: "Dusty noise-based hi-hat softened with low-pass filtering.",
    tags: ["dusty", "noise based", "softened"],
    durationSeconds: 0.18,
  },
  "hihat-909-01": {
    description: "Bright 909-style hi-hat with a prominent noisy texture.",
    tags: ["909 style", "bright", "noise heavy"],
    durationSeconds: 0.2,
  },
  "hihat-crash-01": {
    description: "Crash-like cymbal combining metallic tones and a spreading noise tail.",
    tags: ["crash", "metallic", "noise tail"],
    durationSeconds: 1.6,
  },
  "hihat-ride-01": {
    description: "Ride-like metallic cymbal with a lower body and a bell-like partial.",
    tags: ["ride", "bell partial", "metallic"],
    durationSeconds: 1.3,
  },
  "perc-tom-high-01": {
    description: "High tom-like drum with a downward sine sweep and decaying body.",
    tags: ["high tom", "pitch sweep", "rounded"],
    durationSeconds: 0.6,
  },
  "perc-tom-mid-01": {
    description: "Mid tom-like drum with a downward sine sweep and rounded decay.",
    tags: ["mid tom", "pitch sweep", "rounded"],
    durationSeconds: 0.6,
  },
  "perc-tom-low-01": {
    description: "Low tom-like drum with a downward sine sweep and deep decaying body.",
    tags: ["low tom", "pitch sweep", "deep"],
    durationSeconds: 0.7,
  },
  "perc-conga-high-01": {
    description: "High conga-like skin tone with a pronounced slap at the attack.",
    tags: ["high conga", "skin tone", "slap attack"],
    durationSeconds: 0.4,
  },
  "perc-conga-low-01": {
    description: "Lower conga-like skin tone with a slap and a rounded resonant body.",
    tags: ["low conga", "skin tone", "slap attack"],
    durationSeconds: 0.4,
  },
  "perc-bongo-high-01": {
    description: "High bongo-like pitched skin hit with a compact resonant body.",
    tags: ["high bongo", "skin tone", "resonant"],
    durationSeconds: 0.25,
  },
  "perc-bongo-low-01": {
    description: "Lower bongo-like pitched skin hit with a rounded resonant body.",
    tags: ["low bongo", "skin tone", "rounded"],
    durationSeconds: 0.25,
  },
  "perc-shaker-01": {
    description: "Noise shaker with a soft attack and band-pass-filtered texture.",
    tags: ["shaker", "soft attack", "filtered noise"],
    durationSeconds: 0.2,
  },
  "perc-cowbell-01": {
    description: "Synthetic cowbell made from two band-pass-filtered square-wave tones.",
    tags: ["cowbell", "square waves", "metallic"],
    durationSeconds: 0.4,
  },
  "perc-woodblock-01": {
    description: "Short woodblock-like tone with a distinct click at its attack.",
    tags: ["woodblock", "short", "click attack"],
    durationSeconds: 0.15,
  },
  "perc-clave-01": {
    description: "Brief, high clave-like tone for a dry percussive accent.",
    tags: ["clave", "brief", "high tone"],
    durationSeconds: 0.12,
  },
  "perc-tambourine-01": {
    description: "Tambourine-like jingle bursts combining high noise and metallic tones.",
    tags: ["tambourine", "jingle bursts", "metallic noise"],
    durationSeconds: 0.4,
  },
  "perc-triangle-01": {
    description: "Ringing triangle-like hit made from inharmonic sine partials.",
    tags: ["triangle", "inharmonic", "ringing"],
    durationSeconds: 1.2,
  },
  "bass-sub-c-01": {
    description: "Rounded C2 sine sub bass with gentle upper harmonics and a held body.",
    tags: ["sub bass", "sine tone", "soft harmonics"],
    durationSeconds: 0.8548072562358277,
    pitch: "C2",
  },
  "bass-sub-eb-01": {
    description: "Rounded Eb2 sine sub bass with gentle upper harmonics and a held body.",
    tags: ["sub bass", "sine tone", "soft harmonics"],
    durationSeconds: 0.8543083900226758,
    pitch: "Eb2",
  },
  "bass-sub-g-01": {
    description: "Rounded G2 sine sub bass with gentle upper harmonics and a held body.",
    tags: ["sub bass", "sine tone", "soft harmonics"],
    durationSeconds: 0.8548526077097506,
    pitch: "G2",
  },
  "bass-sub-bb-01": {
    description: "Rounded Bb2 sine sub bass with gentle upper harmonics and a held body.",
    tags: ["sub bass", "sine tone", "soft harmonics"],
    durationSeconds: 0.8546031746031746,
    pitch: "Bb2",
  },
  "bass-saw-c-01": {
    description: "Detuned C2 saw bass with an opening filter snap and a saturated decay.",
    tags: ["saw bass", "detuned", "filter envelope"],
    durationSeconds: 0.6,
    pitch: "C2",
  },
  "bass-saw-eb-01": {
    description: "Detuned Eb2 saw bass with an opening filter snap and a saturated decay.",
    tags: ["saw bass", "detuned", "filter envelope"],
    durationSeconds: 0.6,
    pitch: "Eb2",
  },
  "bass-saw-f-01": {
    description: "Detuned F2 saw bass with an opening filter snap and a saturated decay.",
    tags: ["saw bass", "detuned", "filter envelope"],
    durationSeconds: 0.6,
    pitch: "F2",
  },
  "bass-saw-g-01": {
    description: "Detuned G2 saw bass with an opening filter snap and a saturated decay.",
    tags: ["saw bass", "detuned", "filter envelope"],
    durationSeconds: 0.6,
    pitch: "G2",
  },
  "bass-saw-bb-01": {
    description: "Detuned Bb2 saw bass with an opening filter snap and a saturated decay.",
    tags: ["saw bass", "detuned", "filter envelope"],
    durationSeconds: 0.6,
    pitch: "Bb2",
  },
  "bass-pluck-c-01": {
    description: "Plucked-string-style C3 bass with a quick attack and a low-pass-softened decay.",
    tags: ["plucked string", "quick attack", "filtered decay"],
    durationSeconds: 0.7,
    pitch: "C3",
  },
  "bass-pluck-eb-01": {
    description: "Plucked-string-style Eb3 bass with a quick attack and a low-pass-softened decay.",
    tags: ["plucked string", "quick attack", "filtered decay"],
    durationSeconds: 0.7,
    pitch: "Eb3",
  },
  "bass-pluck-g-01": {
    description: "Plucked-string-style G3 bass with a quick attack and a low-pass-softened decay.",
    tags: ["plucked string", "quick attack", "filtered decay"],
    durationSeconds: 0.7,
    pitch: "G3",
  },
  "bass-808-c-01": {
    description: "Saturated 808-style sine boom with a downward pitch glide settling toward C2.",
    tags: ["808 style", "saturated", "downward glide"],
    durationSeconds: 1.4,
    pitch: "C2 (glide target)",
  },
  "piano-c4-01": {
    description:
      "Additive C4 piano-like note with a hammer click and a decaying, slightly detuned body.",
    tags: ["piano like", "hammer attack", "decaying"],
    durationSeconds: 1.6,
    pitch: "C4",
  },
  "piano-d4-01": {
    description:
      "Additive D4 piano-like note with a hammer click and a decaying, slightly detuned body.",
    tags: ["piano like", "hammer attack", "decaying"],
    durationSeconds: 1.6,
    pitch: "D4",
  },
  "piano-e4-01": {
    description:
      "Additive E4 piano-like note with a hammer click and a decaying, slightly detuned body.",
    tags: ["piano like", "hammer attack", "decaying"],
    durationSeconds: 1.6,
    pitch: "E4",
  },
  "piano-f4-01": {
    description:
      "Additive F4 piano-like note with a hammer click and a decaying, slightly detuned body.",
    tags: ["piano like", "hammer attack", "decaying"],
    durationSeconds: 1.6,
    pitch: "F4",
  },
  "piano-g4-01": {
    description:
      "Additive G4 piano-like note with a hammer click and a decaying, slightly detuned body.",
    tags: ["piano like", "hammer attack", "decaying"],
    durationSeconds: 1.6,
    pitch: "G4",
  },
  "piano-a4-01": {
    description:
      "Additive A4 piano-like note with a hammer click and a decaying, slightly detuned body.",
    tags: ["piano like", "hammer attack", "decaying"],
    durationSeconds: 1.6,
    pitch: "A4",
  },
  "piano-b4-01": {
    description:
      "Additive B4 piano-like note with a hammer click and a decaying, slightly detuned body.",
    tags: ["piano like", "hammer attack", "decaying"],
    durationSeconds: 1.6,
    pitch: "B4",
  },
  "piano-c5-01": {
    description:
      "Additive C5 piano-like note with a hammer click and a decaying, slightly detuned body.",
    tags: ["piano like", "hammer attack", "decaying"],
    durationSeconds: 1.6,
    pitch: "C5",
  },
  "piano-chord-c-01": {
    description: "Piano-like C major triad voiced as C4, E4, G4, with a struck attack and decay.",
    tags: ["piano triad", "struck attack", "decaying"],
    durationSeconds: 1.8,
    pitch: "C major (C4, E4, G4)",
  },
  "piano-chord-f-01": {
    description: "Piano-like F major triad voiced as A3, C4, F4, with a struck attack and decay.",
    tags: ["piano triad", "struck attack", "decaying"],
    durationSeconds: 1.8,
    pitch: "F major (A3, C4, F4)",
  },
  "piano-chord-g-01": {
    description: "Piano-like G major triad voiced as B3, D4, G4, with a struck attack and decay.",
    tags: ["piano triad", "struck attack", "decaying"],
    durationSeconds: 1.7999773242630386,
    pitch: "G major (B3, D4, G4)",
  },
  "piano-chord-am-01": {
    description: "Piano-like A minor triad voiced as A3, C4, E4, with a struck attack and decay.",
    tags: ["piano triad", "struck attack", "decaying"],
    durationSeconds: 1.8,
    pitch: "A minor (A3, C4, E4)",
  },
  "piano-rhodes-cmaj7-01": {
    description: "Warm FM electric-piano-style Cmaj7 chord softened by a low-pass filter.",
    tags: ["electric piano", "FM tone", "warm chord"],
    durationSeconds: 2.0,
    pitch: "Cmaj7",
  },
  "piano-rhodes-am7-01": {
    description: "Warm FM electric-piano-style Am7 chord softened by a low-pass filter.",
    tags: ["electric piano", "FM tone", "warm chord"],
    durationSeconds: 2.0,
    pitch: "Am7",
  },
  "piano-rhodes-dm7-01": {
    description: "Warm FM electric-piano-style Dm7 chord softened by a low-pass filter.",
    tags: ["electric piano", "FM tone", "warm chord"],
    durationSeconds: 2.0,
    pitch: "Dm7",
  },
  "piano-rhodes-g7-01": {
    description: "Warm FM electric-piano-style G7 chord softened by a low-pass filter.",
    tags: ["electric piano", "FM tone", "warm chord"],
    durationSeconds: 2.0,
    pitch: "G7",
  },
  "synth-stab-cm-01": {
    description: "Short C-minor saw chord with a sharp filter snap and quick decay.",
    tags: ["saw chord", "filter snap", "short stab"],
    durationSeconds: 0.55,
    pitch: "C minor (C4, Eb4, G4)",
  },
  "synth-stab-fm-01": {
    description: "Short F-minor saw chord with a sharp filter snap and quick decay.",
    tags: ["saw chord", "filter snap", "short stab"],
    durationSeconds: 0.55,
    pitch: "F minor (F4, Ab4, C5)",
  },
  "synth-arp-c-01": {
    description:
      "Four ascending C-minor notes, C4–Eb4–G4–C5, with snappy filtered square/saw tones.",
    tags: ["arpeggio", "ascending", "snappy filter"],
    durationSeconds: 0.65,
    pitch: "C4 → Eb4 → G4 → C5",
  },
  "synth-arp-g-01": {
    description:
      "Four ascending G-minor notes, G3–Bb3–D4–G4, with snappy filtered square/saw tones.",
    tags: ["arpeggio", "ascending", "snappy filter"],
    durationSeconds: 0.65,
    pitch: "G3 → Bb3 → D4 → G4",
  },
  "synth-pad-cm-01": {
    description: "Detuned C-minor saw pad with a broad chord body and a gradual swell.",
    tags: ["detuned saw", "chord pad", "swelling"],
    durationSeconds: 2.196734693877551,
    pitch: "C minor (C3, Eb3, G3, C4)",
  },
  "synth-pad-ab-01": {
    description: "Detuned A-flat-major saw pad with a broad chord body and a gradual swell.",
    tags: ["detuned saw", "chord pad", "swelling"],
    durationSeconds: 2.1968480725623585,
    pitch: "Ab major (Ab2, C3, Eb3, Ab3)",
  },
  "synth-pad-bb-01": {
    description: "Detuned B-flat-major saw pad with a broad chord body and a gradual swell.",
    tags: ["detuned saw", "chord pad", "swelling"],
    durationSeconds: 2.197233560090703,
    pitch: "Bb major (Bb2, D3, F3, Bb3)",
  },
  "synth-pad-eb-01": {
    description: "Detuned E-flat-major saw pad with a broad chord body and a gradual swell.",
    tags: ["detuned saw", "chord pad", "swelling"],
    durationSeconds: 2.1978684807256235,
    pitch: "Eb major (Eb3, G3, Bb3, Eb4)",
  },
  "synth-lead-c-01": {
    description:
      "C5 synth lead blending square and saw tones, with vibrato entering after the attack.",
    tags: ["square-saw lead", "delayed vibrato", "melodic"],
    durationSeconds: 0.7597052154195011,
    pitch: "C5",
  },
  "synth-lead-g-01": {
    description:
      "G4 synth lead blending square and saw tones, with vibrato entering after the attack.",
    tags: ["square-saw lead", "delayed vibrato", "melodic"],
    durationSeconds: 0.759750566893424,
    pitch: "G4",
  },
  "beatbox-kick-01": {
    description: "Synthesized beatbox lip-pop attack followed by a low thump.",
    tags: ["beatbox style", "lip pop", "low thump"],
    durationSeconds: 0.3,
  },
  "beatbox-kick-02": {
    description: "Synthesized throat-kick pulse with a voiced, low-pass-filtered body.",
    tags: ["beatbox style", "voiced pulse", "low-pass filtered"],
    durationSeconds: 0.3,
  },
  "beatbox-snare-01": {
    description: "Synthesized “pf” snare combining a plosive pop with band-limited noise.",
    tags: ["beatbox style", "plosive", "noise tail"],
    durationSeconds: 0.3,
  },
  "beatbox-snare-02": {
    description: "Synthesized “k” snare with a short click and a narrow noisy texture.",
    tags: ["beatbox style", "short click", "narrow noise"],
    durationSeconds: 0.18,
  },
  "beatbox-hat-01": {
    description: "Synthesized “ts” hi-hat made from short high-pass-filtered breath noise.",
    tags: ["beatbox style", "breathy", "short hat"],
    durationSeconds: 0.18,
  },
  "beatbox-hat-02": {
    description: "Synthesized “tk” hi-hat formed from two closely spaced clicks.",
    tags: ["beatbox style", "double click", "compact"],
    durationSeconds: 0.10448979591836735,
  },
  "beatbox-hat-03": {
    description: "Synthesized open “tss” hi-hat with a longer high-passed breath tail.",
    tags: ["beatbox style", "breathy", "open hat"],
    durationSeconds: 0.45,
  },
  "beatbox-click-01": {
    description: "Very short synthesized tongue-click pop for a compact accent.",
    tags: ["beatbox style", "tongue click", "very short"],
    durationSeconds: 0.06015873015873016,
  },
  "beatbox-hum-01": {
    description: "Synthesized low “mm” hum with a voiced, bass-like character.",
    tags: ["beatbox style", "hummed", "low voiced"],
    durationSeconds: 0.5689342403628118,
  },
  "vocal-ah-01": {
    description: "Synthesized “ah” vowel shaped by formant filtering of a voiced tone.",
    tags: ["synthetic vocal", "ah vowel", "formant filtered"],
    durationSeconds: 0.789546485260771,
  },
  "vocal-oh-01": {
    description: "Synthesized “oh” vowel with a rounded, formant-filtered voiced body.",
    tags: ["synthetic vocal", "oh vowel", "rounded"],
    durationSeconds: 0.7896145124716554,
  },
  "vocal-ooh-01": {
    description: "Synthesized “ooh” vowel with a soft, formant-filtered voiced body.",
    tags: ["synthetic vocal", "ooh vowel", "soft"],
    durationSeconds: 0.8797732426303855,
  },
  "vocal-hey-01": {
    description: "Synthesized “hey” gesture with a breathy onset and a changing vowel shape.",
    tags: ["synthetic vocal", "breathy onset", "vowel glide"],
    durationSeconds: 0.37993197278911567,
  },
  "ambient-vinyl-01": {
    description: "Sparse vinyl-like clicks scattered over a soft bed of hiss.",
    tags: ["vinyl texture", "sparse clicks", "hiss"],
    durationSeconds: 1.9987074829931972,
  },
  "ambient-rain-01": {
    description: "Rain-like low-pass-filtered noise punctuated by small droplet clicks.",
    tags: ["rain texture", "filtered noise", "droplet clicks"],
    durationSeconds: 1.9991156462585034,
  },
  "ambient-wind-01": {
    description: "Wind-like noise swell moving through a slowly sweeping band-pass filter.",
    tags: ["wind texture", "noise swell", "filter sweep"],
    durationSeconds: 2.1980272108843537,
  },
  "ambient-drone-01": {
    description: "Low C-and-G detuned saw drone with a slowly breathing filter.",
    tags: ["drone", "detuned saw", "breathing filter"],
    durationSeconds: 2.499092970521542,
    pitch: "C2 / G2 / C3",
  },
  "fx-riser-01": {
    description: "Rising noise and saw tone with an upward sweep and increasing intensity.",
    tags: ["riser", "upward sweep", "noise and saw"],
    durationSeconds: 1.199909297052154,
  },
  "fx-downer-01": {
    description: "Falling sine effect that sweeps from a high tone into a low body.",
    tags: ["downer", "downward sweep", "sine tone"],
    durationSeconds: 0.6,
  },
  "fx-laser-01": {
    description: "Laser-like square-wave zap with a fast downward pitch sweep.",
    tags: ["laser", "square wave", "downward sweep"],
    durationSeconds: 0.3,
  },
  "fx-zap-01": {
    description: "Compact FM zap with a noisy burst at its attack.",
    tags: ["FM zap", "noise burst", "compact"],
    durationSeconds: 0.22,
  },
  "fx-glitch-01": {
    description: "Glitch texture assembled from short, randomly pitched square-wave fragments.",
    tags: ["glitch", "square fragments", "randomized"],
    durationSeconds: 0.36,
  },
  "fx-glitch-02": {
    description: "Gated tonal stutter whose repeating pulses accelerate.",
    tags: ["stutter", "gated tone", "accelerating"],
    durationSeconds: 0.4496598639455782,
  },
  "fx-blip-01": {
    description: "Short electronic blip combining a high tone with its octave.",
    tags: ["blip", "octave layer", "short"],
    durationSeconds: 0.12,
  },
  "fx-blip-02": {
    description: "Two-step electronic blip that jumps upward by an octave.",
    tags: ["blip", "octave jump", "two step"],
    durationSeconds: 0.18,
  },
  "fx-crunch-01": {
    description: "Bit-crushed kick mixed with noise for a grainy, distorted impact.",
    tags: ["bit crushed", "kick and noise", "distorted"],
    durationSeconds: 0.35,
  },
  "fx-scratch-01": {
    description: "Turntable-like scratch made by reading a synthesized vowel back and forth.",
    tags: ["scratch", "varispeed", "vowel texture"],
    durationSeconds: 0.4199546485260771,
  },
  "fx-reverse-01": {
    description: "C-minor saw chord with an exponential rise for a reverse-style swell.",
    tags: ["reverse style", "rising envelope", "saw chord"],
    durationSeconds: 1.0,
    pitch: "C minor (C3, Eb3, G3)",
  },
  "fx-impact-01": {
    description: "Low falling boom layered with a short low-pass-filtered noise burst.",
    tags: ["impact", "sub boom", "noise burst"],
    durationSeconds: 1.2,
  },
  "fx-bubble-01": {
    description: "Three spaced sine chirps that rise in pitch with a bubbling character.",
    tags: ["bubbles", "rising chirps", "three bursts"],
    durationSeconds: 0.32,
  },
  "fx-coin-01": {
    description: "Game-pickup-style square tone stepping from B5 to E6 with a quick decay.",
    tags: ["game pickup", "two note", "square wave"],
    durationSeconds: 0.35,
    pitch: "B5 → E6",
  },
};
