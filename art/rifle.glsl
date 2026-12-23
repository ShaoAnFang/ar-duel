/** 槍身上方的導軌，y 是頂面高度 */
float rail(vec3 p, float from, float to, float y) {
  vec2 q = p.xy - vec2(0, y - .24);
  float shape = max(box2(q, vec2(1.06, .24), .02), (abs(q.x) + abs(q.y) - 1.16) * .7071);
  shape = min(shape, box2(q + vec2(0, .3), vec2(.76, .35), .02));
  float d = extrude(shape, p.z - (from + to) * .5, (to - from) * .5, .03);
  return smax(d, -max(grooves(p.z, 1., .52), y - .3 - p.y), .03);
}

vec2 receiver(vec3 p) {
  float side = abs(p.x);
  // 上機匣
  float upper = smin(length(p.xy - vec2(0, .5)) - 1.48, box2(p.xy - vec2(0, 1.5), vec2(1., .95), .1), .5);
  upper = extrude(upper, p.z - 9.3, 9.3, .06);
  upper = smin(upper, extrude(length(p.xy - vec2(0, .5)) - 1.75, p.z - 17.8, .85, .1), .06);
  // 下機匣
  float lower = box(p - vec3(0, -1.75, 6.6), vec3(1.12, 1.35, 6.9), .28);
  lower = smin(lower, cone(p, vec3(0, -.75, -.4), vec3(0, .1, -.6), 1.05, 1.5), .5);
  float well = box(p - vec3(0, -2.9, 12.5), vec3(1.42 + .1 * smoothstep(-4., -5.6, p.y), 2.75, 3.35), .3);
  lower = smin(lower, well, .3);
  lower = smax(lower, p.y + .47, .04);
  // 彈匣井前緣的刻線
  lower = smax(lower, -max(grooves(p.y, .42, .13), max(abs(p.y + 3.6) - 1.4, 15.76 - p.z)), .03);
  float d = min(upper, lower);
  d = min(d, rail(p, .3, 18.4, 3.));

  vec2 r;

  // 左側的操作件
  float m = cylX(p - vec3(-1.13, -1.75, 2.5), .46, .13, .04);                  // 保險
  vec3 q = p - vec3(-1.33, -1.75, 2.5);
  q.yz = rot(8.) * q.yz;
  m = min(m, box(q - vec3(0, 0, .75), vec3(.13, .2, .95), .1));
  m = min(m, cylX(p - vec3(-1.12, -1.5, 5.1), .17, .06, .02));
  m = min(m, cylX(p - vec3(-1.12, -1.5, 7.3), .17, .06, .02));
  m = min(m, cylX(p - vec3(-1.14, -1.0, .75), .3, .1, .03));
  m = min(m, cylX(p - vec3(-1.45, -1.15, 14.9), .3, .1, .03));
  float stop = box(p - vec3(-1.3, -1.05, 9.35), vec3(.16, .52, .42), .1);      // 槍機釋放鈕
  stop = smax(stop, -max(grooves(p.y, .24, .09), -1.42 - p.x), .02);
  stop = min(stop, box(p - vec3(-1.26, -2.1, 9.45), vec3(.11, .62, .2), .06));
  m = min(m, stop);
  m = min(m, cylX(p - vec3(-1.5, -2.2, 10.9), .33, .07, .03));
  // 拉柄
  float handle = box(p - vec3(0, 2.12, -.35), vec3(1.5, .27, .42), .1);
  handle = min(handle, box(p - vec3(-1.55, 2.1, -.05), vec3(.5, .24, .5), .16));
  handle = min(handle, box(p - vec3(1.4, 2.1, -.05), vec3(.4, .24, .4), .16));
  handle = smax(handle, -max(grooves(p.z, .22, .08), -1.9 - p.x), .02);
  r = U(vec2(d, ALUMINIUM), vec2(m, STEEL));
  r = U(r, vec2(handle, ALUMINIUM));
  // 槍托管和固定環
  float nut = cylZ(p - vec3(0, .35, -1.5), 1.72, .42, .06);
  float a = atan(p.x, p.y - .35);
  nut = smax(nut, -max((abs(mod(a, PI / 3.) - PI / 6.) - .16) * 1.6, 1.52 - length(p.xy - vec2(0, .35))), .03);
  return U(r, vec2(min(nut, cylZ(p - vec3(0, .35, -9.), 1.42, 8., .05)), ALUMINIUM));
}

vec2 furniture(vec3 p) {
  vec3 g = p - vec3(0, -2.6, 2.);
  g.yz = rot(-20.) * g.yz;
  float d = box(g - vec3(0, -4., 0), vec3(1.35, 5., 2.1), .9);
  d = min(d, extrude(abs(box2(p.zy - vec2(6., -3.7), vec2(3., 1.35), .6)) - .16, p.x, .5, .1));
  float stock = box(p - vec3(0, -.4, -12.5), vec3(1.75, 2.4, 6.2), .6);
  d = min(d, stock);
  // 彈匣，往前彎
  vec3 q = p - vec3(0, -5.2, 12.4);
  q.yz = rot(4. + 1.6 * clamp(-q.y, 0., 12.)) * q.yz;
  float magazine = box(q - vec3(0, -6., 0), vec3(1.12, 7., 2.95), .2);
  magazine = smax(magazine, -max(max(grooves(q.y, 1.3, .4), abs(q.z) - 2.), 1.03 - abs(q.x)), .05);
  return U(vec2(d, POLYMER), vec2(magazine, MAGAZINE));
}

vec2 front(vec3 p) {
  // 護木：中空，兩側和斜面有長孔
  vec2 q = p.xy - vec2(0, .45);
  float shape = max(box2(q, vec2(1.95, 2.02), .25), (abs(q.x) + abs(q.y) - 3.05) * .7071);
  float d = extrude(abs(shape + .16) - .16, p.z - 29.6, 10.9, .04);
  float z = mod(p.z - 18.9, 4.3) - 2.15;
  float slot = box2(vec2(z, q.y), vec2(1.55, .36), .34);
  d = smax(d, -max(slot, 1.2 - abs(q.x)), .05);
  vec2 k = vec2(abs(q.x) + q.y, abs(q.x) - q.y) * .7071;   // 斜面
  slot = box2(vec2(z, k.y), vec2(1.2, .3), .28);
  d = smax(d, -max(slot, 1.6 - k.x), .05);
  d = min(d, rail(p, 18.8, 40.3, 3.));
  // 鎖緊螺絲
  vec2 r = vec2(d, ALUMINIUM);
  float s = cylX(p - vec3(-1.95, -.75, 19.6), .22, .06, .02);
  s = min(s, cylX(p - vec3(-1.95, -.75, 21.), .22, .06, .02));

  // 槍管和防火帽
  float bore = length(p.xy - vec2(0, .45));
  s = min(s, extrude(bore - .92, p.z - 31., 12.8, .04));
  float device = extrude(bore - 1.14, p.z - 45.7, 2.3, .1);
  device = smax(device, -extrude(abs(bore - 1.14) - .06, p.z - 43.95, .1, .01), .03);
  float a = atan(p.x, p.y - .45);
  float ports = max((abs(mod(a + .3, PI / 3.) - PI / 6.) - .24) * .9, abs(p.z - 46.) - 1.35);
  device = smax(device, -max(ports, .5 - bore), .05);
  s = min(s, max(device, .42 - bore));
  return U(r, vec2(s, STEEL));
}

vec2 optic(vec3 p) {
  vec3 q = p - vec3(0, 6.05, 11.2);
  float radius = length(q.xy);
  float d = extrude(radius - 1.86, q.z, 3.5, .08);
  d = smin(d, extrude(radius - 2.08, q.z + 2.75, .85, .1), .1);
  d = smin(d, extrude(radius - 2.12, q.z - 2.6, 1., .1), .1);
  d = smax(d, 1.62 - radius, .05);
  // 調節旋鈕
  float knob = cylY(q - vec3(0, 2.1, .2), .78, .42, .08);
  float a = atan(q.x, q.z - .2);
  knob = smax(knob, -max((abs(mod(a, PI / 9.) - PI / 18.) - .05) * .7, .72 - length(q.xz - vec2(0, .2))), .02);
  knob = min(knob, cylX(q - vec3(2.1, 0, .2), .78, .42, .08));
  float dial = cylX(q - vec3(-2.15, 0, -.1), .95, .4, .1);
  a = atan(q.y, q.z + .1);
  dial = smax(dial, -max((abs(mod(a, PI / 10.) - PI / 20.) - .06) * .8, .87 - length(q.yz - vec2(0, -.1))), .02);
  dial = smax(dial, -box(q - vec3(-2.56, 0, -.1), vec3(.06, .09, .55), .01), .02);
  d = min(smin(d, box(q - vec3(0, -1.1, .1), vec3(1.05, 1.1, 1.9), .25), .3), min(knob, dial));
  // 底座
  float mount = box(q - vec3(0, -2.6, .1), vec3(.95, .75, 2.1), .12);
  mount = smin(mount, box(q - vec3(0, -3.2, .1), vec3(1.32, .32, 2.1), .1), .1);
  d = min(d, mount);
  vec2 r = vec2(d, ALUMINIUM);
  r = U(r, vec2(cylX(q - vec3(-1.36, -3.2, -.9), .3, .13, .04), STEEL));
  r = U(r, vec2(cylX(q - vec3(-1.36, -3.2, 1.1), .3, .13, .04), STEEL));
  float lens = min(cylZ(q - vec3(0, 0, -2.9), 1.66, .1, .02), cylZ(q - vec3(0, 0, 3.), 1.66, .1, .02));
  return U(r, vec2(lens, LENS));
}

/** 左手從下方托住護木 */
vec2 hand(vec3 p) {
  float palm = cone(p, vec3(-4.6, -6.4, 19.6), vec3(-2.2, -3.5, 27.8), 2.2, 1.6);
  palm = smin(palm, cone(p, vec3(-4.6, -6.4, 19.6), vec3(-1.6, -3.7, 24.6), 2.3, 1.6), 1.2);
  vec2 thumb = finger(p, vec3(-3.75, -3.9, 22.8), vec3(-3.35, -1.35, 25.6), vec3(-2.95, .35, 28.7), vec3(-2.72, 1.25, 31.5), .92);
  vec2 r = vec2(smin(palm, thumb.x, 1.), GLOVE);
  for (float i = 0.; i < 4.; i++) {
    float z = 29.6 - i * 1.85;
    r = U(r, finger(p, vec3(-2.1, -3.2, z - .4), vec3(.6, -3., z + .2), vec3(2.75, -1.9, z + .3), vec3(2.85, .2, z + .3), .86));
  }
  float pad = grip(p, r.x, vec3(-3.2, -.55, 27.1), vec3(.4, 1.7, 3.1), vec3(.45, .75, -.45), vec2(1.15, .5));
  r = U(r, vec2(pad, PAD));
  // 袖口和袖子
  vec3 wrist = vec3(-4.9, -6.8, 18.8), elbow = vec3(-14., -20., 2.);
  float strap = cone(p, wrist + vec3(.2, .3, .5), wrist, 2.42, 2.45);
  strap = max(strap, abs(dot(p - wrist, normalize(elbow - wrist)) + .3) - .6);
  r = U(r, vec2(strap - .04, PAD));
  float wrinkle = .2 * sin(p.z * 1.7 - p.y + 2.5 * noise(p * .6)) * noise(p * .8 + 3.);
  return U(r, vec2(cone(p, mix(wrist, elbow, .1), elbow, 2.85, 4.4) + wrinkle, SLEEVE));
}

float leather(vec3 p) {
  float d = min(length(p - vec3(-3.7, -4.2, 22.4)) - 2.1, 30.3 - p.z);
  return min(d, dot(p - vec3(-3.1, -.4, 27.2), normalize(vec3(-.85, .45, -.2))) + .3);
}

vec2 scene(vec3 p) {
  vec2 r = vec2(1e3, 0);
  #define GROUP(center, size, call) { float b = box(p - center, size, 0.); if (b < r.x) r = U(r, b < .5 ? call(p) : vec2(b, 1)); }
  GROUP(vec3(0, -1.2, 1.), vec3(2.3, 5., 18.5), receiver)
  GROUP(vec3(0, -6., -.5), vec3(1.9, 14., 18.6), furniture)
  GROUP(vec3(0, .6, 33.2), vec3(2.3, 2.7, 15.2), front)
  GROUP(vec3(0, 5.6, 11.2), vec3(2.8, 3.4, 3.8), optic)
  GROUP(vec3(-7.5, -11., 15.5), vec3(12., 13., 19.), hand)
  return r;
}
