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
  if (uLens.x > 0.) {
    // 景深：焦點在準星，離眼睛很近的照門會模糊，和真的瞄準時一樣
    float a = 2. * PI * rnd(), r = uLens.x * sqrt(rnd());
    vec3 focus = ro + rd * uLens.y / ray.z;
    vec3 lens = vec3(cos(a), sin(a), 0) * r;
    ro += vec3(dot(lens, uRight), dot(lens, uDown), dot(lens, uForward)) * flip;
    rd = normalize(focus - ro);
  }
  outColor = trace(ro, rd);
}
