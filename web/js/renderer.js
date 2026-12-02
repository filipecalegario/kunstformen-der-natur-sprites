// Desenha um exemplar deformado.
import { program } from './gl.js';
import { SPRITE_VS, SPRITE_FS } from './shaders.js';

export class SpriteRenderer {
  constructor(gl) {
    this.gl = gl;
    this.prog = program(gl, SPRITE_VS, SPRITE_FS);
  }

  begin() {
    const gl = this.gl;
    gl.useProgram(this.prog.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
  }

  // world: mat3 coluna (px da textura -> clip)
  draw(asset, rig, ph, world, o = {}) {
    const gl = this.gl, u = this.prog.u, sp = rig.sp, c = rig.cfg;
    const U = rig.frame(ph);
    gl.uniform1f(u.uPhase, ph);
    gl.uniform1f(u.uR, sp.R);
    gl.uniform2f(u.uSize, sp.w, sp.h);
    gl.uniformMatrix3fv(u.uWorld, false, world);
    gl.uniform2fv(u.uCompC, rig.compC);
    gl.uniform1fv(u.uCompRc, rig.compRc);
    gl.uniform1fv(u.uCompPh, rig.compPh);
    gl.uniformMatrix3fv(u.uCompM, false, U.compM);
    gl.uniform3fv(u.uCompN, U.compN);
    gl.uniform2f(u.uSym, rig.symN, sp.sym.phase);
    const L = o.layers ?? 0xffff;
    gl.uniform1f(u.uLayerMask, L);
    const rigid = (L >> 11) & 1;
    gl.uniform4f(u.uBreathe, c.breathe.amp, c.breathe.cyc, c.breathe.lobe, c.breathe.rad);
    gl.uniform4f(u.uPulse, c.pulse.amp, c.pulse.cyc, c.pulse.lag, rig.symN >= 3 ? c.pulse.lobe : 0);
    gl.uniform4f(u.uBend, c.bend.K, c.bend.k, c.bend.cyc, c.bend.m);
    gl.uniform4f(u.uBend2, c.bend.g0, c.bend.stiff, c.bend.noise, c.bend.flexT);
    gl.uniform4f(u.uSwirl, c.swirl.amp, c.swirl.m, c.swirl.cyc, c.swirl.g0);
    gl.uniform4f(u.uCilia, c.cilia.amp, c.cilia.thick, c.cilia.cyc, c.cilia.k);
    gl.uniform4f(u.uRipple, c.ripple.amp, c.ripple.m, c.ripple.cyc, c.ripple.edge);
    gl.uniform1i(u.uRippleS, c.ripple.alongS && sp.spine ? 1 : 0);
    gl.uniform4f(u.uPeri, c.peri.amp, c.peri.k, c.peri.cyc, c.peri.alongS && sp.spine ? 1 : 0);
    gl.uniform4f(u.uRetract, c.retract.amp, c.retract.cyc, c.retract.g0, c.retract.len);
    gl.uniform4f(u.uBlobP, c.blobs.amp, c.blobs.cyc, c.blobs.amp ? rig.nBlobs : 0, c.blobs.mode);
    gl.uniform4fv(u.uBlobs, rig.blobs);
    gl.uniform4f(u.uTwistP, c.twist.amp, c.twist.cyc, c.twist.amp ? rig.nTwist : 0, 0);
    gl.uniform4fv(u.uTwist, rig.twist);
    gl.uniform1i(u.uSpineOn, U.spineOn ? 1 : 0);
    gl.uniform1i(u.uSpineComp, sp.spine ? sp.spine.comp : -1);
    if (sp.spine) gl.uniform2fv(u.uSpine0, rig.sp0);
    if (U.spineOn) gl.uniform4fv(u.uSpine, U.spine);
    if (!rigid) {
      gl.uniformMatrix3fv(u.uCompM, false, IDENT8);
      gl.uniform3fv(u.uCompN, N8);
    }
    gl.uniform1i(u.uFieldView, o.fieldView || 0);
    // fragmento
    gl.uniform1f(u.uLod, o.lod || 0);
    gl.uniform3fv(u.uFog, o.fog || [0, 0, 0]);
    gl.uniform1f(u.uFogAmt, o.fogAmt || 0);
    gl.uniform1f(u.uAlpha, o.alpha ?? 1);
    gl.uniform4f(u.uGlint, (o.glint ?? 1) * c.glint, 0, 0.55, 0);
    gl.uniform2fv(u.uLight, o.light || [-0.55, 0.83]);
    gl.uniform1f(u.uTiltShade, c.tiltShade);
    gl.uniform3fv(u.uTint, o.tint || [1, 1, 1]);
    gl.uniform3fv(u.uCaustic, o.caustic || [0, 0, 0]);
    const det = world[0] * world[4] - world[1] * world[3];
    gl.uniform1i(u.uFlip, det < 0 ? 0 : 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, asset.tex);
    gl.uniform1i(u.uTex, 0);
    gl.uniform1i(u.uDebug, o.debug || 0);
    gl.bindVertexArray(asset.vao);
    gl.drawElements(gl.TRIANGLES, asset.nTri * 3, gl.UNSIGNED_INT, 0);
    if (o.wire) {
      gl.uniform1i(u.uDebug, 3);
      gl.bindVertexArray(asset.wire(gl));
      gl.drawElements(gl.LINES, asset.nWire, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }
}

const IDENT8 = new Float32Array(72);
const N8 = new Float32Array(24);
for (let k = 0; k < 8; k++) { IDENT8.set([1, 0, 0, 0, 1, 0, 0, 0, 1], k * 9); N8.set([0, 0, 1], k * 3); }
