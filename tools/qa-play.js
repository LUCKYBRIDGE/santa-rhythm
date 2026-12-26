// QA player for the web build. Load a game with `?qa` (for example `?game=delivery&area=410&qa`),
// then paste this file into the browser console or inject it as a script.
// It drives the games through the same browser events a player makes: KeyA / KeyD down and up for the
// rhythm pads, mousedown / mouseup on the canvas for punch boxes. The games only publish what is on
// screen (song clock, notes, open boxes); nothing here changes game state directly.
//
//   await qaSong({ miss: 0.1 })     // plays the running song, skipping about 10% of notes
//   await qaPunch({ miss: 0.05 })   // punches until the round ends, ~5% of taps land on empty board
(() => {
  const canvas = () => document.getElementById('canvas');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  // Deterministic "random" so a run can be repeated.
  const chance = (i, rate) => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 < rate;

  function key(type, code) {
    canvas().dispatchEvent(new KeyboardEvent(type, { code, key: code === 'KeyA' ? 'a' : 'd', bubbles: true, cancelable: true }));
  }

  // The song clock arrives once per frame; extrapolate between frames with the page clock.
  function clock() {
    const value = window.xmasClock;
    if (typeof value !== 'number') return null;
    if (value !== clock.last) { clock.last = value; clock.at = performance.now(); }
    return value + (performance.now() - clock.at) / 1000;
  }

  window.qaSong = async ({ miss = 0, leadMs = 0, timeoutMs = 240_000 } = {}) => {
    const started = performance.now();
    while (typeof window.xmasClock !== 'number' || !window.xmasQaNotes) {
      if (performance.now() - started > 20_000) throw new Error('No song clock: open the game with ?qa and start a song');
      await wait(20);
    }
    const notes = JSON.parse(window.xmasQaNotes).map(([start, finish, lane], i) => ({ start, finish, lane, i, skip: chance(i, miss) }));
    const three = notes.some(note => note.lane === 2);
    const events = [];
    for (const note of notes) {
      if (note.skip) continue;
      const code = three ? ['KeyA', 'KeyS', 'KeyD'][note.lane] : note.lane === 0 ? 'KeyA' : 'KeyD';
      events.push({ at: note.start - leadMs / 1000, type: 'keydown', code, order: 1 });
      events.push({ at: note.finish - leadMs / 1000, type: 'keyup', code, order: 0 });
    }
    // Releases first at the same instant, so a hand can lift and press again.
    events.sort((a, b) => a.at - b.at || a.order - b.order);
    const end = notes.at(-1).finish + 0.5;
    let next = 0;
    let played = 0;
    while (next < events.length) {
      const now = clock();
      if (now === null || performance.now() - started > timeoutMs) break;
      while (next < events.length && events[next].at <= now) {
        key(events[next].type, events[next].code);
        if (events[next].type === 'keydown') played += 1;
        next += 1;
      }
      await wait(2);
    }
    key('keyup', 'KeyA');
    key('keyup', 'KeyS');
    key('keyup', 'KeyD');
    while (clock() !== null && clock() < end && performance.now() - started < timeoutMs) await wait(50);
    return { notes: notes.length, pressed: played, skipped: notes.filter(note => note.skip).length };
  };

  // Same places as CENTERS in modes/gift_punch/board.gd.
  const CENTERS = [[186, 326], [534, 326], [186, 624], [534, 624], [186, 922], [534, 922]];
  function screenPoint([x, y]) {
    const rect = canvas().getBoundingClientRect();
    const scale = Math.min(rect.width / 720, rect.height / 1280);
    return [rect.left + (rect.width - 720 * scale) / 2 + x * scale, rect.top + (rect.height - 1280 * scale) / 2 + y * scale];
  }
  function click([x, y]) {
    const init = { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true };
    canvas().dispatchEvent(new MouseEvent('mousedown', { ...init, buttons: 1 }));
    canvas().dispatchEvent(new MouseEvent('mouseup', { ...init, buttons: 0 }));
  }

  window.qaPunch = async ({ miss = 0, tapMs = 70, timeoutMs = 120_000 } = {}) => {
    const started = performance.now();
    while (!window.xmasQaBoxes || window.xmasQaBoxes === '[]') {
      if (performance.now() - started > 20_000) throw new Error('No boxes: open ?game=punch&qa');
      await wait(30);
    }
    let taps = 0;
    let empty = 0;
    let idle = 0;
    while (performance.now() - started < timeoutMs) {
      const boxes = JSON.parse(window.xmasQaBoxes || '[]');
      if (!boxes.length) {
        idle += 1;
        if (idle > 60) break;  // ~4s with no box: the round is over
        await wait(tapMs);
        continue;
      }
      idle = 0;
      taps += 1;
      if (chance(taps, miss)) {
        empty += 1;
        click(screenPoint([360, 1150]));  // an empty part of the board breaks the combo
      } else {
        const [slot] = boxes.find(([, left]) => left > 0) ?? boxes[0];
        click(screenPoint(CENTERS[slot]));
      }
      await wait(tapMs);
    }
    return { taps, empty };
  };
})();
