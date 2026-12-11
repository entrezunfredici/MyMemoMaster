"""
Synthétise une ambiance dub techno (≈ 118 BPM, 200 mesures ≈ 6 min 45) pour passer sous les vidéos de démo.

Aucun échantillon, aucune connexion : tout est calculé (kick sinusoïdal, charleston de bruit filtré, basse, accords
Cm7 / Abmaj7 / Bb7 noyés dans un delay en ping-pong et une réverbération). Les accords entrent progressivement,
un break retire la grosse caisse sur 4 mesures toutes les 32 mesures. Couvre la plus longue vidéo sans boucle.

Dépendances (hors du projet, non ajoutées à package.json) : numpy et scipy, dans un environnement Python à part.
    python -m venv .venv && .venv/Scripts/python -m pip install numpy scipy
    .venv/Scripts/python demos/audio/make-dub-techno.py [sortie.wav]

Sortie par défaut : demos/recordings/audio/ambiance-dub-techno.wav (dossier ignoré par git).
NON ÉCOUTÉ par l'agent qui l'a écrit : seuls le niveau sonore et le spectre ont été contrôlés.
"""
import sys
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
BPM = 118
BARS = 200
BEAT = 60 / BPM
BAR = 4 * BEAT
TAIL = 6.0  # secondes de queue de réverbération
rng = np.random.default_rng(7)

LENGTH = int((BARS * BAR + TAIL) * SR)


def t_arr(duration):
    return np.arange(int(duration * SR)) / SR


def midi_to_hz(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def place(buffer, sound, start_s, gain=1.0):
    i = int(start_s * SR)
    j = min(len(buffer), i + len(sound))
    if i < len(buffer):
        buffer[i:j] += gain * sound[: j - i]


def lowpass(x, cutoff, order=2):
    sos = signal.butter(order, cutoff, btype="low", fs=SR, output="sos")
    return signal.sosfilt(sos, x)


def highpass(x, cutoff, order=2):
    sos = signal.butter(order, cutoff, btype="high", fs=SR, output="sos")
    return signal.sosfilt(sos, x)


# ── Sons de base ───────────────────────────────────────────────────────────────────────────────────────
def kick():
    t = t_arr(0.55)
    freq = 46 + 95 * np.exp(-t * 30)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 7.5) * (1 - np.exp(-t * 900))
    return lowpass(body, 250)


def hat(open_=False):
    n = int((0.28 if open_ else 0.1) * SR)
    t = np.arange(n) / SR
    noise = highpass(rng.standard_normal(n), 7000, 3)
    return noise * np.exp(-t * (16 if open_ else 55))


def stab(midi_notes):
    t = t_arr(0.7)
    out = np.zeros(len(t))
    for note in midi_notes:
        f = midi_to_hz(note)
        for detune in (-0.07, 0.07):  # deux dents de scie légèrement désaccordées
            out += signal.sawtooth(2 * np.pi * (f * 2 ** (detune / 12)) * t)
    out = lowpass(out, 1500, 2)
    env = (1 - np.exp(-t * 700)) * np.exp(-t * 8)
    return out * env / (len(midi_notes) * 2)


def bass(midi_note, duration):
    t = t_arr(duration)
    f = midi_to_hz(midi_note)
    tone = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)
    env = np.minimum(t / 0.03, 1) * np.minimum((duration - t) / 0.2, 1)
    return tone * env


# ── Arrangement ────────────────────────────────────────────────────────────────────────────────────────
CHORDS = [  # une mesure chacun, en cycle de 4
    [48, 51, 55, 58],  # Cm7
    [48, 51, 55, 58],  # Cm7
    [44, 48, 51, 55],  # Abmaj7
    [46, 50, 53, 56],  # Bb7
]
BASS_NOTES = [36, 36, 32, 34]  # C2, C2, Ab1, Bb1

drums = np.zeros(LENGTH)
bass_bus = np.zeros(LENGTH)
chord_bus = np.zeros(LENGTH)

kick_sound = kick()
hat_closed = hat(False)
hat_open = hat(True)

for bar in range(BARS):
    start = bar * BAR
    phrase = bar % 32  # phrases de 32 mesures
    has_kick = not (24 <= phrase < 28)  # break : plus de grosse caisse sur 4 mesures
    has_hats = bar >= 4
    has_chords = bar >= 8 and phrase != 31
    for beat in range(4):
        if has_kick:
            place(drums, kick_sound, start + beat * BEAT, 0.95)
        if has_hats:
            place(drums, hat_open, start + beat * BEAT + BEAT / 2, 0.22)
            place(drums, hat_closed, start + beat * BEAT + BEAT * 0.75, 0.07)
    place(bass_bus, bass(BASS_NOTES[bar % 4], BAR * 0.97), start, 0.55)
    if has_chords:
        chord = stab(CHORDS[bar % 4])
        place(chord_bus, chord, start + 0.5 * BEAT, 0.9)
        place(chord_bus, chord, start + 2.75 * BEAT, 0.7)

# Pompage : la basse laisse la place à la grosse caisse
t_full = np.arange(LENGTH) / SR
since_beat = np.mod(t_full, BEAT)
duck = 1 - 0.55 * np.exp(-since_beat / 0.11)
bass_bus *= duck


# ── Delay en ping-pong (croche pointée) puis réverbération sur les accords ──────────────────────────
def ping_pong_delay(x, delay_s, feedback, repeats):
    left = np.zeros(len(x))
    right = np.zeros(len(x))
    echo = x.copy()
    shift = int(delay_s * SR)
    for k in range(repeats):
        echo = lowpass(np.roll(echo, shift) * feedback, 2800, 1)
        echo[:shift] = 0
        (left if k % 2 == 0 else right).__iadd__(echo)
    return left, right


echo_l, echo_r = ping_pong_delay(chord_bus, 0.75 * BEAT, 0.72, 14)


def reverb_ir(seconds=3.0, decay=0.9):
    t = t_arr(seconds)
    ir = rng.standard_normal(len(t)) * np.exp(-t / decay)
    return lowpass(ir, 4500, 2) * (1 - np.exp(-t * 60))


ir_l, ir_r = reverb_ir(), reverb_ir()
wet_source = chord_bus + 0.8 * (echo_l + echo_r)
verb_l = signal.fftconvolve(wet_source, ir_l)[:LENGTH] * 0.05
verb_r = signal.fftconvolve(wet_source, ir_r)[:LENGTH] * 0.05

# Souffle de fond, à peine audible
noise_bed = lowpass(rng.standard_normal(LENGTH), 900, 2)
noise_bed *= 0.012 * (0.6 + 0.4 * np.sin(2 * np.pi * t_full / 24))

# ── Mixage stéréo ──────────────────────────────────────────────────────────────────────────────────────
left = drums + bass_bus + 0.7 * chord_bus + echo_l * 0.8 + verb_l + noise_bed
right = drums + bass_bus + 0.7 * chord_bus + echo_r * 0.8 + verb_r + noise_bed
stereo = np.stack([left, right], axis=1)

# Fondus d'entrée et de sortie, puis normalisation de crête (le niveau final se règle au montage)
fade_in = np.minimum(t_full / 3.0, 1)
fade_out = np.minimum((LENGTH / SR - t_full) / 5.0, 1)
stereo *= (fade_in * fade_out)[:, None]
stereo *= 0.85 / np.max(np.abs(stereo))

out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "recordings" / "audio" / "ambiance-dub-techno.wav"
out_path.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(out_path), "wb") as wav:
    wav.setnchannels(2)
    wav.setsampwidth(2)
    wav.setframerate(SR)
    wav.writeframes((stereo * 32767).astype(np.int16).tobytes())
print(f"{out_path} — {LENGTH / SR:.0f} s")
