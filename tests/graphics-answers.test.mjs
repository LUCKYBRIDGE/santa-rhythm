import assert from 'node:assert/strict';
import test from 'node:test';
import { rememberAnswers } from '../web/graphics-answers.mjs';

const SCISSOR = 0x0C11, BINDING = 0x8CA6, BOTH = 0x8D40, READ = 0x8CA8, DRAW = 0x8CA9;

/** A tiny graphics context that keeps the real state and counts how often it is asked. */
function fakeContext() {
  class Context {
    constructor() { this.asked = 0; this.scissor = false; this.bound = null; this.heard = {}; this.canvas = { addEventListener: (name, run) => { this.heard[name] = run; } }; }
    getParameter(name) { this.asked++; return name === SCISSOR ? this.scissor : name === BINDING ? this.bound : 'other'; }
    enable(what) { if (what === SCISSOR) this.scissor = true; }
    disable(what) { if (what === SCISSOR) this.scissor = false; }
    bindFramebuffer(target, buffer) { if (target !== READ) this.bound = buffer; }
    deleteFramebuffer(buffer) { if (this.bound === buffer) this.bound = null; }
  }
  rememberAnswers(Context);
  return Context;
}

test('그래픽 칩에 한 번만 묻고, 그 뒤에는 실제 상태와 같은 답을 준다', () => {
  const gl = new (fakeContext())();
  const a = { a: 1 }, b = { b: 1 };
  const same = () => { assert.equal(gl.getParameter(SCISSOR), gl.scissor); assert.equal(gl.getParameter(BINDING), gl.bound); };
  same();
  const steps = [() => gl.enable(SCISSOR), () => gl.enable(3042), () => gl.disable(3042), () => gl.bindFramebuffer(BOTH, a),
    () => gl.bindFramebuffer(READ, b), () => gl.bindFramebuffer(DRAW, b), () => gl.deleteFramebuffer(a), () => gl.disable(SCISSOR),
    () => gl.deleteFramebuffer(b), () => gl.bindFramebuffer(BOTH, null)];
  for (const step of steps) { step(); same(); }
  assert.equal(gl.asked, 2);
  assert.equal(gl.getParameter(1), 'other');
});

test('화면이 끊겼다 돌아오면 다시 묻고, 두 화면의 답을 섞지 않는다', () => {
  const Context = fakeContext();
  rememberAnswers(Context);
  const one = new Context(), two = new Context();
  one.enable(SCISSOR);
  assert.equal(two.getParameter(SCISSOR), false);
  one.scissor = false;
  one.heard.webglcontextrestored();
  assert.equal(one.getParameter(SCISSOR), false);
});
