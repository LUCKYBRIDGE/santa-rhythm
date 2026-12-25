"""Rebuild the original recordings and their matching rhythm charts."""
from pathlib import Path
import json
import subprocess
import sys
import tempfile
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "audio"
RATE = 44100
REST = -1

# Traditional Welsh tune 'Nos Galan', in C. The ending and accompaniment
# are arranged for this game. All sounds are synthesized here.
REFRAIN = [
    [(3, 67), (1, 65), (2, 64), (2, 62)],
    [(2, 60), (2, 62), (2, 64), (2, 60)],
    [(1, 62), (1, 64), (1, 65), (1, 62), (3, 64), (1, 62)],
    [(2, 60), (2, 59), (4, 60)],
]
CAROL = REFRAIN + REFRAIN[:3] + [[(2, 60), (2, 59), (2, 60), (2, REST)]] + [
    [(3, 62), (1, 64), (2, 65), (2, 62)],
    [(3, 64), (1, 65), (2, 67), (2, 62)],
    [(1, 64), (1, 66), (1, 67), (1, 69), (2, 71), (2, 72)],
    [(2, 71), (2, 69), (4, 67)],
] + REFRAIN[:2] + [
    [(1, 69), (1, 69), (1, 69), (1, 69), (3, 67), (1, 65)],
    [(2, 64), (2, 62), (2, 60), (2, REST)],
    [(8, 60)],
]
PRACTICE = [[(8, 60)], [(1, 64), (1, 67), (2, REST), (4, 65)]]
CAROL_CHORDS = [0, 0, 5, 0, 0, 0, 5, 0, 5, 0, 7, 7, 0, 0, 5, 7, 0]

# The traditional melody of J. Pierpont's Jingle Bells, arranged in C.
JINGLE_VOICE = "jingle-tone"
CAROL_VOICE = "carol-tone"
BELL_VOICE = "bell-tone"
JINGLE_VERSE = [
    [(2, 55), (2, 64), (2, 62), (2, 60)],
    [(6, 55), (1, 55), (1, 55)],
    [(2, 55), (2, 64), (2, 62), (2, 60)],
    [(6, 57), (2, REST)],
    [(2, 69), (2, 65), (2, 64), (2, 62)],
    [(6, 59), (1, REST), (1, 59)],
    [(2, 67), (2, 67), (2, 65), (2, 62)],
    [(6, 64), (1, REST), (1, 55)],
    [(2, 55), (2, 64), (2, 62), (2, 60)],
    [(6, 55), (1, REST), (1, 55)],
    [(2, 55), (2, 64), (2, 62), (2, 60)],
    [(6, 57), (1, REST), (1, 57)],
    [(2, 69), (2, 65), (2, 64), (2, 62)],
    [(2, 67), (2, 67), (2, 67), (2, 67)],
    [(2, 69), (2, 67), (2, 65), (2, 62)],
    [(6, 60), (2, REST)],
]
JINGLE_PHRASE = [
    [(2, 64), (2, 64), (4, 64)],
    [(2, 64), (2, 64), (4, 64)],
    [(2, 64), (2, 67), (3, 60), (1, 62)],
    [(6, 64), (2, REST)],
    [(2, 65), (2, 65), (3, 65), (1, 65)],
    [(2, 65), (2, 64), (2, 64), (1, 64), (1, 64)],
]
JINGLE_ENDING = [(2, 67), (2, 67), (2, 65), (2, 62)]
JINGLE_OPENING = JINGLE_PHRASE + [JINGLE_ENDING, [(4, 60), (4, REST)]]
JINGLE_CHORUS = JINGLE_PHRASE + [
    [(2, 64), (2, 62), (2, 62), (2, 64)],
    [(4, 62), (4, 67)],
] + JINGLE_PHRASE + [JINGLE_ENDING, [(8, 60)]]
JINGLE = JINGLE_OPENING + JINGLE_VERSE + JINGLE_CHORUS
JINGLE_CLOSING_CHORDS = [0, 0, 0, 0, 5, 0, 7, 0]
JINGLE_CHORDS = (
    JINGLE_CLOSING_CHORDS + [0, 0, 0, 5, 2, 7, 7, 0, 0, 0, 0, 5, 2, 0, 7, 0]
    + [0, 0, 0, 0, 5, 0, 7, 7] + JINGLE_CLOSING_CHORDS
)

# Franz Gruber's 'Stille Nacht' (1818). Written in C, played in F so its long high notes stay
# inside the 4.5 s instrument sample. Eighth note = 1 tick, three beats a bar.
SILENT_IN_C = [
    [(3, 67), (1, 69), (2, 67)], [(6, 64)], [(3, 67), (1, 69), (2, 67)], [(6, 64)],
    [(4, 74), (2, 74)], [(6, 71)], [(4, 72), (2, 72)], [(4, 67), (2, REST)],
    [(4, 69), (2, 69)], [(3, 72), (1, 71), (2, 69)], [(3, 67), (1, 69), (2, 67)], [(6, 64)],
    [(4, 69), (2, 69)], [(3, 72), (1, 71), (2, 69)], [(3, 67), (1, 69), (2, 67)], [(4, 64), (2, REST)],
    [(4, 74), (2, 74)], [(3, 77), (1, 74), (2, 71)], [(6, 72)], [(6, 76)],
    [(3, 72), (1, 67), (2, 64)], [(3, 67), (1, 65), (2, 62)], [(6, 60)], [(6, 60)],
]
SILENT = [[(length, pitch if pitch == REST else pitch - 7) for length, pitch in bar] for bar in SILENT_IN_C]
SILENT_CHORDS = [(root + 5) % 12 for root in [0, 0, 0, 0, 7, 7, 0, 0, 5, 5, 0, 0, 5, 5, 0, 0, 7, 7, 0, 0, 0, 7, 0, 0]]

# The traditional English 'We Wish You a Merry Christmas', in C, three beats a bar.
WISH_VERSE = [
    [(2, 60), (1, 60), (1, 62), (1, 60), (1, 59)], [(2, 57), (2, 57), (2, 57)],
    [(2, 62), (1, 62), (1, 64), (1, 62), (1, 60)], [(2, 59), (2, 55), (2, 55)],
    [(2, 64), (1, 64), (1, 65), (1, 64), (1, 62)], [(2, 60), (2, 57), (1, 55), (1, 55)],
    [(2, 57), (2, 62), (2, 59)],
]
WISH_VERSE_CHORDS = [0, 5, (2, 4), 7, (4, 4), (9, 3), 7]
WISH_REFRAIN = [
    [(2, 60), (2, 60), (2, 60)], [(4, 59), (2, 59)], [(2, 60), (2, 59), (2, 57)], [(4, 55), (2, 62)],
    [(2, 64), (2, 62), (2, 60)], [(2, 67), (2, 55), (1, 55), (1, 55)], [(2, 57), (2, 62), (2, 59)],
    [(4, 60), (2, 55)],
]
WISH_REFRAIN_CHORDS = [0, 7, (9, 3), 7, 0, 7, 7, 0]
WISH = [[(4, REST), (2, 55)]] + WISH_VERSE + [[(4, 60), (2, 55)]] + WISH_REFRAIN + WISH_VERSE + [[(6, 60)]]
WISH_CHORDS = [0] + WISH_VERSE_CHORDS + [0] + WISH_REFRAIN_CHORDS + WISH_VERSE_CHORDS + [0]

# The traditional French carol 'Les Anges dans nos campagnes' with its Gloria, in C.
ANGELS_VERSE = [
    [(2, 64), (2, 64), (2, 64), (2, 67)], [(3, 67), (1, 65), (4, 64)],
    [(2, 64), (2, 62), (2, 64), (2, 67)], [(3, 64), (1, 62), (4, 60)],
] * 2
ANGELS_GLORIA = [
    [(3, 67), (1, 65), (1, 64), (1, 65), (1, 67), (1, 64)],
    [(3, 65), (1, 64), (1, 62), (1, 64), (1, 65), (1, 62)],
    [(3, 64), (1, 62), (1, 60), (1, 62), (1, 64), (1, 60)],
    [(3, 62), (1, 55), (2, 60), (2, 62)],
    [(2, 64), (2, 65), (2, 64), (2, 62)],
]
ANGELS = ANGELS_VERSE + ANGELS_GLORIA + [[(6, 60), (2, REST)]] + ANGELS_VERSE + ANGELS_GLORIA + [[(8, 60)]]
ANGELS_VERSE_CHORDS = [0, 0, 7, 0] * 2
ANGELS_GLORIA_CHORDS = [0, (2, 3), (9, 3), 7, 5]
ANGELS_CHORDS = ANGELS_VERSE_CHORDS + ANGELS_GLORIA_CHORDS + [0] + ANGELS_VERSE_CHORDS + ANGELS_GLORIA_CHORDS + [0]


def quarters(text):
    """Bars of four quarter notes, written as pitches: '64 71 71 69 / 67 66 64 62'."""
    return [[(2, int(pitch)) for pitch in bar.split()] for bar in text.split("/")]


# American traditional 'Jolly Old Saint Nicholas' (19th century), in C.
SAINT_LINE = quarters("64 64 64 64") + [[(2, 62), (2, 62), (4, 62)]] + quarters("60 60 60 60")
SAINT_ANSWER = quarters("57 57 57 57") + [[(2, 55), (2, 55), (4, 60)]]
SAINT = SAINT_LINE + [[(8, 64)]] + SAINT_ANSWER + quarters("59 60 62 64") + [[(4, 62), (4, REST)]] \
    + SAINT_LINE + [[(8, 64)]] + SAINT_ANSWER + quarters("62 60 62 64") + [[(8, 60)]]
SAINT_CHORDS = [0, 7, (9, 3), (4, 3), 5, 0, 7, 7, 0, 7, (9, 3), (4, 3), 5, 0, 7, 0]

# Traditional English 'The First Nowell', in C, three beats a bar.
NOEL_RISE = [(3, 60), (1, 62), (1, 64), (1, 65)]
NOEL_FALL = [[(2, 72), (2, 71), (2, 69)], [(2, 67), (2, 69), (2, 71)], [(2, 72), (2, 67), (2, 65)]]
NOEL_VERSE = [NOEL_RISE, [(4, 67), (1, 69), (1, 71)], [(2, 72), (2, 71), (2, 69)], [(4, 67), (1, 69), (1, 71)]] + NOEL_FALL
NOEL_REFRAIN = [NOEL_RISE, [(4, 67), (1, 72), (1, 71)], [(4, 69), (2, 69)], [(6, 67)]] + NOEL_FALL
NOEL_PICKUP = [(4, 64), (1, 64), (1, 62)]
NOEL = [[(4, REST), (1, 64), (1, 62)]] + NOEL_VERSE + [NOEL_PICKUP] + NOEL_VERSE + [NOEL_PICKUP] + NOEL_REFRAIN + [[(6, 64)]]
NOEL_CHORDS = [0] + [0, 0, 5, 0, 5, 7, 0, 0] * 3

# Lowell Mason's 'Joy to the World' (1839), in C. The refrain comes back once.
JOY_VERSE = [
    [(4, 72), (3, 71), (1, 69)], [(6, 67), (2, 65)], [(4, 64), (4, 62)], [(6, 60), (2, 67)],
    [(6, 69), (2, 69)], [(6, 71), (2, 71)], [(6, 72), (2, 72)],
]
JOY_REFRAIN = [
    [(2, 72), (2, 71), (2, 69), (2, 67)], [(3, 67), (1, 65), (2, 64), (2, 72)],
    [(2, 72), (2, 71), (2, 69), (2, 67)], [(3, 67), (1, 65), (2, 64), (2, 64)],
    [(2, 64), (2, 64), (2, 64), (1, 64), (1, 65)], [(6, 67), (1, 65), (1, 64)],
    [(2, 62), (2, 62), (2, 62), (1, 62), (1, 64)], [(6, 65), (1, 64), (1, 62)],
    [(2, 60), (4, 72), (2, 69)], [(3, 67), (1, 65), (2, 64), (2, 65)], [(4, 64), (4, 62)],
]
JOY = JOY_VERSE + JOY_REFRAIN + [[(4, 60), (2, REST), (2, 72)]] + JOY_REFRAIN + [[(8, 60)]]
JOY_REFRAIN_CHORDS = [0, 0, 0, 0, 0, 0, 7, 7, 0, 0, 0]
JOY_CHORDS = [0, 0, 0, 0, 5, 7, 0] + JOY_REFRAIN_CHORDS + [0] + JOY_REFRAIN_CHORDS + [0]

# Traditional English 'God Rest Ye Merry, Gentlemen', in E minor. The tidings of joy come back once.
GODREST_LINE = quarters("64 71 71 69 / 67 66 64 62 / 64 66 67 69")
GODREST_TIDINGS = [
    [(4, 71), (2, 72), (2, 71)], *quarters("71 69 67 66"), [(4, 64), (1, 67), (1, 66), (2, 64)],
    [(4, 69), (2, 67), (2, 69)], *quarters("71 72 74 76 / 71 69 67 66"),
]
GODREST = [[(6, REST), (2, 64)]] + GODREST_LINE + [[(6, 71), (2, 64)]] + GODREST_LINE + [[(6, 71), (2, 71)]] \
    + quarters("72 69 71 72 / 74 76 71 69 / 67 64 66 67") + [[(4, 69), (2, 67), (2, 69)]] \
    + GODREST_TIDINGS + [[(4, 64), (2, 67), (2, 69)]] + GODREST_TIDINGS + [[(8, 64)]]
E_MINOR, A_MINOR, B_MAJOR, D_MAJOR = (4, 3), (9, 3), (11, 4), (2, 4)
GODREST_TIDINGS_CHORDS = [7, B_MAJOR, E_MINOR, D_MAJOR, 7, B_MAJOR]
GODREST_CHORDS = [E_MINOR] + [E_MINOR, E_MINOR, 0, B_MAJOR] * 2 + [A_MINOR, 7, E_MINOR, D_MAJOR] \
    + GODREST_TIDINGS_CHORDS + [E_MINOR] + GODREST_TIDINGS_CHORDS + [E_MINOR]

# The 'Ode to Joy' theme from Beethoven's Ninth Symphony (1824), in C.
ODE_LINE = quarters("64 64 65 67 / 67 65 64 62 / 60 60 62 64")
ODE_CLOSE = [(3, 62), (1, 60), (4, 60)]
ODE_SECOND = quarters("62 62 64 60") + [
    [(2, 62), (1, 64), (1, 65), (2, 64), (2, 60)], [(2, 62), (1, 64), (1, 65), (2, 64), (2, 62)],
    [(2, 60), (2, 62), (4, 55)],
] + ODE_LINE
ODE = ODE_LINE + [[(3, 64), (1, 62), (4, 62)]] + ODE_LINE + [ODE_CLOSE] \
    + ODE_SECOND + [[(3, 62), (1, 60), (2, 60), (2, REST)]] + ODE_SECOND + [ODE_CLOSE]
ODE_CHORDS = [0, 7, 0, 7, 0, 7, 0, 7] + [7, 7, 7, 7, 0, 7, 0, 7] * 2

# Mykola Leontovych's 'Shchedryk' (1916), known as Carol of the Bells, in E minor so its high middle section stays
# inside the staff. The soprano line as written; only the repeats of the four-note bell figure are shortened.
BELL = [[(2, 67), (1, 66), (1, 67), (2, 64)]] * 4
BELL_HIGH = [[(2, 71), (1, 69), (1, 71), (2, 67)]] * 4
BELL_MIDDLE = [
    [(2, 76), (1, 76), (1, 76), (1, 74), (1, 72)], [(2, 71), (1, 71), (1, 71), (1, 69), (1, 67)],
    [(2, 69), (1, 69), (1, 69), (1, 71), (1, 69)], [(2, 64), (1, 64), (1, 64), (2, 64)],
]
BELL_RUN = [[(1, 59), (1, 61), (1, 63), (1, 64), (1, 66), (1, 67)], [(1, 69), (1, 71), (2, 69), (2, 67)]]
BELLS = BELL + BELL_HIGH + BELL_MIDDLE * 2 + BELL_RUN * 2 + BELL + BELL_HIGH + BELL_MIDDLE + BELL_RUN + BELL + [[(4, 64), (2, REST)]]
BELL_CHORDS = [E_MINOR, 7, 0, E_MINOR]
BELL_MIDDLE_CHORDS = [0, 7, A_MINOR, E_MINOR]
BELL_RUN_CHORDS = [B_MAJOR, B_MAJOR]
BELLS_CHORDS = BELL_CHORDS * 2 + BELL_MIDDLE_CHORDS * 2 + BELL_RUN_CHORDS * 2 + BELL_CHORDS * 2 \
    + BELL_MIDDLE_CHORDS + BELL_RUN_CHORDS + BELL_CHORDS + [E_MINOR]


def chord_of(chord):
    """A bar's chord as (root, third): plain roots are major, except D which was always minor here."""
    if isinstance(chord, tuple):
        return chord
    return chord, 3 if chord == 2 else 4


def harmonize(measures, chords, *, holds):
    """Lay a two-hand chart over a melody.

    Bars where the melody has at most `holds` notes and no rest keep the melody on the right hand while
    the left holds the chord root for three beats. Other bars add a chord tone for the other hand on
    the downbeat and the middle of the bar. An added note ends an eighth before that hand's next note;
    it may start the moment the same hand lets go of the melody, like two notes in a row on one side.
    """
    spans, extra = [], []
    tick, lane = 0, 0
    free = [0, 0]  # tick each hand is free from
    bar_ticks = sum(length for length, _ in measures[0])
    for bar, chord in zip(measures, chords):
        root, third = chord_of(chord)
        tones = sorted({(root + step) % 12 for step in (0, third, 7)})
        start = tick
        hold = len([p for _, p in bar if p != REST]) <= holds and all(p != REST for _, p in bar) \
            and free[0] <= start and bar_ticks >= 6
        if hold:
            extra.append([start, bar_ticks * 3 // 4, 48 + root, 0])
            free[0] = start + bar_ticks * 3 // 4 + 1
        for length, pitch in bar:
            if pitch == REST:
                spans.append([length, pitch])
                tick += length
                continue
            hand = 1 if hold else lane
            spans.append([length, pitch, hand])
            other = 1 - hand
            offset = tick - start
            if not hold and offset in (0, bar_ticks // 2) and length >= 2 and free[other] <= tick:
                below = [p for p in range(pitch - 9, pitch - 2) if p % 12 in tones]
                if below:
                    # The longest plain note value that still ends before that hand's next note.
                    ring = max(value for value in (1, 2, 3, 4, 6) if value <= length - 1)
                    extra.append([tick, ring, below[-1], other])
                    free[other] = tick + ring
            free[hand] = tick + length
            lane = 1 - hand
            tick += length
    return spans, extra


def synth(out, onset, length, midi, level, color, pan=0.0):
    start = round(onset * RATE)
    count = min(round(length * RATE), len(out) - start)
    if count <= 0:
        return
    t = np.arange(count) / RATE
    phase = 2 * np.pi * 440 * 2 ** ((midi - 69) / 12) * t
    attack = np.minimum(t / 0.008, 1)
    release = np.minimum((count / RATE - t) / 0.055, 1)
    if color == "bell":
        tone = (
            np.sin(phase)
            + 0.37 * np.exp(-5 * t) * np.sin(2.0 * phase)
            + 0.13 * np.exp(-10 * t) * np.sin(3.0 * phase)
            + 0.09 * np.exp(-15 * t) * np.sin(4.07 * phase)
        ) * np.exp(-0.54 * t)
    elif color == "lead":
        tone = (
            (0.53 + 0.30 * np.exp(-2.6 * t)) * np.sin(phase)
            + (0.12 + 0.20 * np.exp(-7 * t)) * np.sin(2 * phase)
            + 0.13 * np.exp(-12 * t) * np.sin(3 * phase)
            + 0.08 * np.exp(-20 * t) * np.sin(4.07 * phase)
        )
    elif color == "chime":
        tone = (
            (0.72 + 0.19 * np.exp(-2.7 * t)) * np.sin(phase)
            + 0.24 * np.exp(-5 * t) * np.sin(2 * phase)
            + 0.12 * np.exp(-11 * t) * np.sin(3 * phase)
            + 0.08 * np.exp(-19 * t) * np.sin(5.04 * phase)
        )
    elif color == "jingle":
        tone = (np.sin(2.31 * phase) + .38 * np.sin(3.43 * phase)) * np.exp(-33 * t)
    elif color == "bass":
        tone = (np.sin(phase) + 0.17 * np.sin(2 * phase)) * np.exp(-1.6 * t)
    else:
        tone = (np.sin(phase) + 0.30 * np.sin(2.6 * phase) * np.exp(-36*t)) * np.exp(-24*t)
    signal = tone * attack * release * level
    out[start:start+count, 0] += signal * np.sqrt((1.0-pan) / 2)
    out[start:start+count, 1] += signal * np.sqrt((1.0+pan) / 2)


def clap_sample():
    count = round(.11 * RATE)
    rng = np.random.default_rng(144)
    noise = rng.normal(0, 1, count + 9)
    bright = np.convolve(noise, np.ones(3) / 3, mode="valid")[3:3+count] - np.convolve(
        noise, np.ones(9) / 9, mode="valid")[:count]
    t = np.arange(count) / RATE
    envelope = np.zeros(count)
    for delay, decay, level in [(0, .004, .52), (.008, .005, .72), (.017, .022, .90)]:
        age = np.maximum(0, t - delay)
        envelope += level * np.minimum(age / .0018, 1) * np.exp(-age / decay)
    signal = bright * envelope * np.clip((.11 - t) / .022, 0, 1)
    signal /= np.max(np.abs(signal))
    return np.column_stack((signal, signal))


def place_clap(out, onset, sample, level):
    start = round(onset * RATE)
    end = min(len(out), start + len(sample))
    out[start:end] += sample[:end-start] * level


def accompany(audio, style, start, beat, beats, root, third, clap):
    """One bar of backing. Every style keeps a clap on each beat, so the pulse to play along with stays clear."""
    for j in range(beats):
        onset = start + j * beat
        place_clap(audio, onset, clap, .20 if j == 0 else .11 if style in ("musicbox", "waltz") else .15)
        if style == "musicbox":  # light broken chords, almost no bass
            if j % 2 == 0:
                synth(audio, onset, beat * 1.8, 48 + root, .13, "bass", -.2)
            for half, step in enumerate([0, 7] if j % 2 == 0 else [12, 7]):
                synth(audio, onset + half * beat * .5, beat * .8, 60 + root + step, .075, "bell", .4 - half * .8)
        elif style == "waltz":  # bass, chord, chord
            if j == 0:
                synth(audio, onset, beat * 1.9, 36 + root, .21, "bass", -.2)
            else:
                for step in (third, 7):
                    synth(audio, onset, beat * .7, 60 + root + step, .062, "bell", .35)
        elif style == "march":  # bass on the beat, a short chord after it
            synth(audio, onset, beat * .5, (43 if j % 2 else 36) + root, .21, "bass", -.2)
            for step in (0, third, 7):
                synth(audio, onset + beat * .5, beat * .35, 60 + root + step, .05, "bell", .3)
        elif style == "drive":  # running bass and sleigh bells between the beats
            for half in range(2):
                synth(audio, onset + half * beat * .5, beat * .42, 36 + root + 12 * half, .17, "bass", -.2)
            synth(audio, onset + beat * .5, .12, 84, .046, "jingle", .3 if j % 2 else -.3)
            synth(audio, onset, beat * .8, 60 + root + [0, 7, third, 7][j % 4], .07, "bell", .4)


def write_audio(name, audio, quality=5):
    with tempfile.TemporaryDirectory() as directory:
        wav = Path(directory) / "original.wav"
        with wave.open(str(wav), "wb") as handle:
            handle.setnchannels(2)
            handle.setsampwidth(2)
            handle.setframerate(RATE)
            handle.writeframes((np.clip(audio, -.98, .98) * 32767).astype("<i2").tobytes())
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "libvorbis",
                        "-q:a", str(quality), str(OUT / f"{name}.ogg")], check=True)

def build(name, title, bpm, measures, chords, *, melody_sample, beats=4, hands=None, audio_of=None, style=None):
    """Write the backing recording and chart. `hands` = (spans, extra) for a two-hand chart;
    `audio_of` reuses another song's recording instead of rendering one; `style` picks a backing from accompany()."""
    assert all(sum(length for length, _ in m) == beats * 2 for m in measures)
    assert len(measures) == len(chords)
    beat = 60.0 / bpm
    intro = 4
    if audio_of is None:
        audio = np.zeros((round((intro + beats*len(measures) + 2.5) * beat * RATE), 2))
        clap = clap_sample()
        for j in range(intro):
            place_clap(audio, j * beat, clap, .28 if j == 0 else .21)
        accompanied = name != "practice"
        for bar, chord in enumerate(chords):
            root, third = chord_of(chord)
            start = (intro + bar*beats) * beat
            if style is not None:
                accompany(audio, style, start, beat, beats, root, third, clap)
                continue
            sleigh_level = .054 if bar >= len(JINGLE_OPENING) + len(JINGLE_VERSE) else .036
            for j in range(beats):
                onset = start + j*beat
                place_clap(audio, onset, clap, .22 if j == 0 else .16)
                if accompanied:
                    synth(audio, onset, beat*.91, 43 + root if j % 2 else 36 + root, .19, "bass", -.24)
                    arpeggio = [0, third, 7, third][j % 4]
                    synth(audio, onset + beat*.20, beat*.65, 60 + root + arpeggio, .084, "bell", .42)
                if name == "jingle":
                    synth(audio, onset + beat*.50, .14, 84, sleigh_level, "jingle", -.16 if j % 2 else .16)
        # A quiet stereo tail, kept out of the attack.
        delay = round(.105 * RATE)
        audio[delay:, :] += audio[:-delay, ::-1] * .10
        write_audio(name, audio * (.78 / max(.78, np.max(np.abs(audio)))), 5 if style is None else 3)
    spans = [list(event) for bar in measures for event in bar] if hands is None else hands[0]
    chart = {"title": title, "audio": f"res://assets/audio/{audio_of or name}.ogg", "bpm": bpm,
             "intro_beats": intro, "meter": [beats, 4], "spans": spans}
    if hands is not None and hands[1]:
        chart["extra"] = hands[1]
    chart["melody_sample"] = f"res://assets/audio/{melody_sample}.ogg"
    (OUT / f"{name}.json").write_text(json.dumps(chart, ensure_ascii=False, indent=2) + "\n")

def build_voice(name, color, seconds=4.5):
    voice = np.zeros((round(seconds * RATE), 2))
    synth(voice, 0, seconds, 60, .9, color)
    write_audio(name, voice)


SONGS = {
    "practice": lambda: build("practice", "첫 배달 연습", 92, PRACTICE, [0, 0], melody_sample=JINGLE_VOICE),
    "jingle": lambda: build("jingle", "징글벨", 112, JINGLE, JINGLE_CHORDS, melody_sample=JINGLE_VOICE),
    "carol": lambda: build("carol", "아름답게 장식하세", 108, CAROL, CAROL_CHORDS, melody_sample=CAROL_VOICE),
    "silent": lambda: build("silent", "고요한 밤", 80, SILENT, SILENT_CHORDS, melody_sample=CAROL_VOICE, beats=3),
    "wish": lambda: build("wish", "즐거운 크리스마스", 132, WISH, WISH_CHORDS, melody_sample=JINGLE_VOICE, beats=3),
    # Gloria runs with chord tones on strong beats: both hands start to work together.
    "angels": lambda: build("angels", "천사들의 노래", 108, ANGELS, ANGELS_CHORDS, melody_sample=CAROL_VOICE,
                            hands=harmonize(ANGELS, ANGELS_CHORDS, holds=0)),
    # Jingle Bells for two hands: left holds under the right hand's melody, chords everywhere else.
    "rush": lambda: build("rush", "징글벨 썰매 질주", 112, JINGLE, JINGLE_CHORDS, melody_sample=JINGLE_VOICE,
                          hands=harmonize(JINGLE, JINGLE_CHORDS, holds=3), audio_of="jingle"),
    "saint": lambda: build("saint", "산타 할아버지", 108, SAINT, SAINT_CHORDS, melody_sample=JINGLE_VOICE, style="musicbox"),
    "noel": lambda: build("noel", "저 들 밖에 한밤중에", 108, NOEL, NOEL_CHORDS, melody_sample=BELL_VOICE, beats=3, style="waltz"),
    "joy": lambda: build("joy", "기쁘다 구주 오셨네", 126, JOY, JOY_CHORDS, melody_sample=CAROL_VOICE, style="march"),
    "godrest": lambda: build("godrest", "만백성 기뻐하여라", 144, GODREST, GODREST_CHORDS, melody_sample=CAROL_VOICE, style="drive"),
    "ode": lambda: build("ode", "환희의 송가", 132, ODE, ODE_CHORDS, melody_sample=JINGLE_VOICE, style="march",
                         hands=harmonize(ODE, ODE_CHORDS, holds=0)),
    "bells": lambda: build("bells", "종소리 캐럴", 144, BELLS, BELLS_CHORDS, melody_sample=BELL_VOICE, beats=3, style="drive",
                           hands=harmonize(BELLS, BELLS_CHORDS, holds=0)),
}


def build_songs(names=None):
    build_voice(JINGLE_VOICE, "lead")
    build_voice(CAROL_VOICE, "chime", 5.0)  # the long high note of Silent Night at three times the speed
    build_voice(BELL_VOICE, "bell")
    for name in names or SONGS:
        SONGS[name]()
    write_audio("count", clap_sample() * .26)

def effects():
    for name, pitches, duration, level in [
        ("tap", [76], .09, .12), ("release", [83], .13, .11),
        ("snow", [43], .17, .15)
    ]:
        out = np.zeros((round(duration*RATE),2))
        for i,pitch in enumerate(pitches):
            delay = i * .027
            synth(out, delay, duration-delay, pitch, level, "bass" if name == "snow" else "bell")
        write_audio(name,out)

    delivery_effects()

def delivery_effects():
    for name, duration, taps in [
        ("okay", .12, [(0.0, 72, .21, "tick")]),
        ("good", .18, [(0.0, 84, .23, "bell")]),
        ("great", .25, [(0.0, 84, .24, "bell"), (.046, 91, .17, "bell")]),
        ("perfect", .32, [(0.0, 84, .28, "bell"), (.033, 91, .20, "bell"), (.076, 96, .16, "bell")]),
    ]:
        out = np.zeros((round(duration * RATE), 2))
        for onset, pitch, level, color in taps:
            synth(out, onset, duration - onset, pitch, level, color)
        write_audio(name, out)

def punch_effects():
    rng = np.random.default_rng(238)
    for name, duration, weight in [("punch-hit", .095, .65), ("punch-open", .265, 1.0)]:
        count = round(duration * RATE)
        t = np.arange(count) / RATE
        phase = 2 * np.pi * (108 * t + 1.36 * (1 - np.exp(-52 * t)))
        attack = np.minimum(t / .0015, 1)
        thump = (np.sin(phase) + .28 * np.sin(2.05 * phase)) * np.exp(-t / (.021 * weight))
        noise = rng.normal(0, 1, count + 4)
        snap = (noise[4:] - np.convolve(noise, np.ones(5) / 5, mode="valid")) * np.exp(-t / .006)
        signal = np.tanh(attack * (.51 * weight * thump + .16 * snap))
        signal *= np.clip((duration - t) / .012, 0, 1)
        out = np.column_stack((signal, signal))
        if name == "punch-open":
            synth(out, .022, .225, 84, .24, "bell", -.16)
            synth(out, .055, .200, 91, .19, "bell", .17)
        write_audio(name, out)

    landing = np.zeros((round(.12 * RATE), 2))
    synth(landing, 0, .12, 89, .19, "tick")
    write_audio("punch-land", landing)

if __name__ == "__main__":
    # `make_music.py silent wish` rebuilds only those songs; no arguments rebuilds everything.
    if len(sys.argv) > 1:
        for song in sys.argv[1:]:
            SONGS[song]()
    else:
        build_songs()
        effects()
        punch_effects()
