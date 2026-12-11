"""
Reproduit en Python le morceau Strudel « Progression & Flashcards » (deep / ambient dub techno, 110 BPM, do mineur /
mi bémol majeur) : mêmes motifs, mêmes notes, mêmes enveloppes et même courbe de volumes (8 paliers de 12 cycles).
Le morceau (96 cycles ≈ 3 min 29) est joué `PASSES` fois à la suite pour couvrir la plus longue vidéo.

Rien n'est joué dans Strudel : les sons sont synthétisés (kick sinusoïdal, bruit filtré pour clap et charleston, sinus,
dents de scie, triangle) puis passés dans un delay en ping-pong et une réverbération. Le rendu est donc proche en
structure, pas en timbre : il ne sonnera pas comme les échantillons de Strudel.

Dépendances (hors projet) : numpy et scipy dans un environnement Python à part.
    .venv/Scripts/python demos/audio/make-ambient-dub.py [sortie.wav]
Sortie par défaut : demos/recordings/audio/ambient-dub.wav (dossier ignoré par git).
NON ÉCOUTÉ par l'agent qui l'a écrit : seuls niveau et spectre ont été contrôlés.
"""
import sys
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
CPM = 110 / 4  # cycles par minute (setcpm(110 / 4)) : un cycle = 4 temps
CYCLE = 60 / CPM  # ≈ 2,18 s
PIECE_CYCLES = 96
PASSES = 2
CYCLES = PIECE_CYCLES * PASSES
TAIL = 7.0
LENGTH = int((CYCLES * CYCLE + TAIL) * SR)
rng = np.random.default_rng(11)

# Courbe de volumes de Strudel : "<a b c d e f g h>/12" = un palier tous les 12 cycles, 8 paliers
G = {
    "kick": [0.16, 0.21, 0.24, 0.23, 0.19, 0.24, 0.20, 0.12],
    "clap": [0.02, 0.04, 0.065, 0.055, 0.03, 0.06, 0.04, 0.01],
    "hat": [0.015, 0.035, 0.05, 0.05, 0.025, 0.055, 0.035, 0.01],
    "bass": [0.14, 0.18, 0.22, 0.21, 0.17, 0.22, 0.18, 0.09],
    "chord": [0.035, 0.055, 0.07, 0.065, 0.045, 0.07, 0.055, 0.018],
    "pad": [0.025, 0.035, 0.045, 0.05, 0.055, 0.05, 0.035, 0.01],
    "mel": [0.01, 0.02, 0.03, 0.035, 0.025, 0.035, 0.02, 0.005],
}


def gain(layer, cycle):
    return G[layer][(cycle // 12) % 8]


def hz(note):  # numéro MIDI -> Hz
    return 440.0 * 2 ** ((note - 69) / 12)


NOTE = {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}


def midi(name):  # « eb3 » -> 51 (do central = c4 = 60)
    letter, rest = name[0], name[1:]
    shift = 0
    while rest and rest[0] in "b#":
        shift += -1 if rest[0] == "b" else 1
        rest = rest[1:]
    return 12 * (int(rest) + 1) + NOTE[letter] + shift


def lowpass(x, cutoff, order=2):
    sos = signal.butter(order, min(cutoff, SR * 0.45), btype="low", fs=SR, output="sos")
    return signal.sosfilt(sos, x)


def highpass(x, cutoff, order=2):
    sos = signal.butter(order, cutoff, btype="high", fs=SR, output="sos")
    return signal.sosfilt(sos, x)


def adsr(n, a, d, s, hold, r):
    """Enveloppe : attaque `a`, déclin `d` vers `s`, maintien jusqu'à `hold` s, relâchement `r` ; n échantillons."""
    t = np.arange(n) / SR
    env = np.where(t < a, t / max(a, 1e-6), 1.0)
    if d > 0:
        env = np.where((t >= a) & (t < a + d), 1.0 - (1.0 - s) * (t - a) / d, env)
        env = np.where(t >= a + d, s, env)
    release = np.clip(1.0 - (t - hold) / r, 0, 1)
    return env * np.where(t >= hold, release, 1.0)


# ── Voix ─────────────────────────────────────────────────────────────────────────────────────────────
def kick():
    t = np.arange(int(0.5 * SR)) / SR
    freq = 48 + 90 * np.exp(-t * 32)
    body = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t * 8.0) * (1 - np.exp(-t * 900))
    return lowpass(body, 700)


def clap():
    t = np.arange(int(0.3 * SR)) / SR
    noise = highpass(rng.standard_normal(len(t)), 1200)
    return noise * (np.exp(-t * 22) * 0.6 + 0.4 * np.exp(-((t - 0.012) ** 2) / 0.00002)) * 0.35


def hat():
    t = np.arange(int(0.08 * SR)) / SR
    return highpass(rng.standard_normal(len(t)), 6000, 3) * np.exp(-t * 60)


def sine_voice(freq, hold, a, r):
    n = int((hold + r) * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * freq * t) * adsr(n, a, 0, 1, hold, r)


def chord_voice(freq, hold, cutoff):
    n = int((hold + 1.7) * SR)
    t = np.arange(n) / SR
    tone = signal.sawtooth(2 * np.pi * freq * t)
    return lowpass(tone, cutoff) * adsr(n, 0.04, 0.7, 0.12, hold, 1.7)


def pad_voice(freq, hold):
    n = int((hold + 4.0) * SR)
    t = np.arange(n) / SR
    tone = signal.sawtooth(2 * np.pi * freq * t, 0.5)  # triangle
    return lowpass(tone, 800) * adsr(n, 2.0, 0, 1, hold, 4.0)


# ── Placement ────────────────────────────────────────────────────────────────────────────────────────
dry = np.zeros(LENGTH)  # centre
echo_src = np.zeros(LENGTH)  # alimente le delay des accords (0,375 s, retour 0,55)
echo_src2 = np.zeros(LENGTH)  # alimente le delay des notes (0,5 s, retour 0,5)
verb_src = np.zeros(LENGTH)  # alimente la réverbération
noise_floor = 0


def place(buffer, sound, start_s, amount=1.0):
    i = int(start_s * SR)
    if i >= len(buffer):
        return
    j = min(len(buffer), i + len(sound))
    buffer[i:j] += amount * sound[: j - i]


kick_s, clap_s, hat_s = kick(), clap(), hat()

CHORDS = [
    ["c3", "eb3", "g3", "bb3"],
    ["ab2", "c3", "eb3", "g3"],
    ["eb3", "g3", "bb3", "d4"],
    ["bb2", "d3", "f3", "ab3"],
]
PAD_NOTES = ["c3", "ab2", "eb3", "bb2"]
STEP8 = CYCLE / 8

for c in range(CYCLES):
    t0 = c * CYCLE
    # kick : 4 par cycle ; clap : temps 2 et 4 (reverb 0,5) ; charleston : contretemps (8 pas, pas 1/3/5/7)
    for b in range(4):
        place(dry, kick_s, t0 + b * CYCLE / 4, gain("kick", c))
    for b in (1, 3):
        place(dry, clap_s, t0 + b * CYCLE / 4, gain("clap", c))
        place(verb_src, clap_s, t0 + b * CYCLE / 4, gain("clap", c) * 0.5 * 0.6)
    for k in (1, 3, 5, 7):
        place(dry, hat_s, t0 + k * STEP8, gain("hat", c))
    # basse : « c2 ~ ~ c2 ~ eb2 ~ bb1 »
    for k, name in ((0, "c2"), (3, "c2"), (5, "eb2"), (7, "bb1")):
        place(dry, sine_voice(hz(midi(name)), STEP8, 0.025, 0.45), t0 + k * STEP8, gain("bass", c))
    # accords : un par cycle, 4 voix sommées, filtre dont la coupure suit sine.slow(20).range(350, 1050)
    cutoff = 700 + 350 * np.sin(2 * np.pi * c / 20)
    chord = np.zeros(int((CYCLE + 1.7) * SR))
    for name in CHORDS[c % 4]:
        v = chord_voice(hz(midi(name)), CYCLE, cutoff)
        chord[: len(v)] += v
    place(dry, chord, t0, gain("chord", c))
    place(echo_src, chord, t0, gain("chord", c) * 0.55)  # delay 0,55
    place(verb_src, chord, t0, gain("chord", c) * 0.75 * 0.6)  # room 0,75
    # nappe : une note tous les 4 cycles (« <c3 ab2 eb3 bb2> » ralenti 4 fois)
    if c % 4 == 0:
        pad = pad_voice(hz(midi(PAD_NOTES[(c // 4) % 4])), 4 * CYCLE)
        place(dry, pad, t0, gain("pad", c))
        place(verb_src, pad, t0, gain("pad", c) * 0.85 * 0.6)
    # petites notes : « ~ g4 ~ ~ bb4 ~ eb5 ~ » sur 2 cycles (pas de 1/4 de cycle)
    if c % 2 == 0:
        for k, name in ((1, "g4"), (4, "bb4"), (6, "eb5")):
            n = sine_voice(hz(midi(name)), CYCLE / 4, 0.25, 2.0)
            start = t0 + k * (2 * CYCLE / 8)
            place(dry, n, start, gain("mel", c))
            place(echo_src2, n, start, gain("mel", c) * 0.45)
            place(verb_src, n, start, gain("mel", c) * 0.8 * 0.6)


def echoes(src, delay_s, feedback, repeats):
    left, right = np.zeros(len(src)), np.zeros(len(src))
    echo = src.copy()
    shift = int(delay_s * SR)
    for k in range(repeats):
        echo = lowpass(np.roll(echo, shift) * feedback, 4000, 1)
        echo[:shift] = 0
        (left if k % 2 == 0 else right).__iadd__(echo)
    return left, right


ch_l, ch_r = echoes(echo_src, 0.375, 0.55, 10)
me_l, me_r = echoes(echo_src2, 0.5, 0.5, 8)


def reverb_ir(seconds=3.2, decay=1.0):
    t = np.arange(int(seconds * SR)) / SR
    ir = rng.standard_normal(len(t)) * np.exp(-t / decay)
    ir = lowpass(ir, 5000) * (1 - np.exp(-t * 80))
    return ir / np.sqrt(np.sum(ir**2))  # énergie unitaire : le dosage se fait avec les envois


wet = verb_src + ch_l + ch_r + me_l + me_r
verb_l = signal.fftconvolve(wet, reverb_ir())[:LENGTH]
verb_r = signal.fftconvolve(wet, reverb_ir())[:LENGTH]

left = dry + ch_l + me_l + verb_l
right = dry + ch_r + me_r + verb_r
stereo = np.stack([left, right], axis=1)

t_full = np.arange(LENGTH) / SR
stereo *= np.minimum(t_full / 2.0, 1)[:, None]  # entrée douce
stereo *= np.minimum((LENGTH / SR - t_full) / 6.0, 1)[:, None]  # sortie en fondu
stereo *= 0.85 / np.max(np.abs(stereo))

out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "recordings" / "audio" / "ambient-dub.wav"
out.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(out), "wb") as wav:
    wav.setnchannels(2)
    wav.setsampwidth(2)
    wav.setframerate(SR)
    wav.writeframes((stereo * 32767).astype(np.int16).tobytes())
print(f"{out} — {LENGTH / SR:.0f} s")
