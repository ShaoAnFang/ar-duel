void main() {
  state = uint(gl_FragCoord.x) * 1973u + uint(gl_FragCoord.y) * 9277u + uSample * 26699u + 1u;
  rnd();
  vec2 jitter = vec2(rnd() + rnd(), rnd() + rnd()) - .5;   // 三角形濾鏡，邊緣較平滑
  vec2 pixel = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) - .5 + jitter;
  vec2 at = uFrame.xy + pixel / uResolution * uFrame.zw;
  vec3 ray = normalize(vec3(at / uFocal, 1));
  vec3 eye = -uPosition;
  vec3 flip = vec3(1, -1, 1);
  vec3 ro = vec3(dot(eye, uRight), dot(eye, uDown), dot(eye, uForward)) * flip;
  vec3 rd = vec3(dot(ray, uRight), dot(ray, uDown), dot(ray, uForward)) * flip;
  outColor = trace(ro, rd);
}
