// The engine asks the graphics chip two questions every frame while it copies the finished picture to the page.
// A question makes the browser wait until the chip has caught up, so the page answers from what it was last told.
const SCISSOR_TEST = 0x0C11;
const FRAMEBUFFER_BINDING = 0x8CA6;
const FRAMEBUFFER = 0x8D40;
const DRAW_FRAMEBUFFER = 0x8CA9;

export function rememberAnswers(Context = globalThis.WebGL2RenderingContext) {
  const real = Context?.prototype;
  if (!real || real.remembersAnswers) return;
  const { getParameter, enable, disable, bindFramebuffer, deleteFramebuffer } = real;
  const known = new WeakMap();
  const answers = gl => {
    let held = known.get(gl);
    if (!held) {
      known.set(gl, held = new Map());
      // A lost and restored context starts over, so nothing remembered holds any more.
      for (const event of ['webglcontextlost', 'webglcontextrestored']) gl.canvas?.addEventListener?.(event, () => held.clear());
    }
    return held;
  };
  Object.assign(real, {
    remembersAnswers: true,
    getParameter(name) {
      if (name !== SCISSOR_TEST && name !== FRAMEBUFFER_BINDING) return getParameter.call(this, name);
      const held = answers(this);
      if (!held.has(name)) held.set(name, getParameter.call(this, name));
      return held.get(name);
    },
    enable(what) {
      if (what === SCISSOR_TEST) answers(this).set(what, true);
      enable.call(this, what);
    },
    disable(what) {
      if (what === SCISSOR_TEST) answers(this).set(what, false);
      disable.call(this, what);
    },
    bindFramebuffer(target, buffer) {
      if (target === FRAMEBUFFER || target === DRAW_FRAMEBUFFER) answers(this).set(FRAMEBUFFER_BINDING, buffer);
      bindFramebuffer.call(this, target, buffer);
    },
    deleteFramebuffer(buffer) {
      // Deleting the one in use quietly goes back to the page's own.
      if (buffer && answers(this).get(FRAMEBUFFER_BINDING) === buffer) answers(this).set(FRAMEBUFFER_BINDING, null);
      deleteFramebuffer.call(this, buffer);
    },
  });
}
