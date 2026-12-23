float slideShape(vec3 p) {
  vec3 q = p - vec3(0, 1.6, 9);
  float side = abs(q.x);
  float d = box(q, vec3(1.3, 1.45, 9), .05);
  d = smax(d, (side + q.y - 2.12) * .7071, .05);                       // 上緣斜面
  d = smax(d, (side * .8 + q.z - 9.62) * .78, .06);                    // 前端收窄
  d = smax(d, (q.z - 8.1 - (q.y + 1.45) * 1.1) * .67, .05);            // 前端下緣斜切
  // 前後防滑紋
  float slant = p.z + (p.y - 1.6) * .3;
  float cut = max(max(grooves(slant, .47, .2), abs(p.z - 2.5) - 1.75), 1.215 - side);
  d = smax(d, -cut, .025);
  cut = max(max(grooves(slant, .47, .2), abs(p.z - 14.6) - 1.45), 1.215 - side);
  d = smax(d, -max(cut, 1.1 - p.y), .025);
  // 側面的長條減重槽
  d = smax(d, -extrude(box2(p.zy - vec2(8.6, .55), vec2(4., .05), .05), side - 1.3, .05, .01), .02);
  d = smax(d, -box(p - vec3(.6, 3.05, 9.7), vec3(1.2, 1.12, 1.7), .12), .04); // 拋殼口
  d = smax(d, -cylZ(p - vec3(0, 1.75, 17.5), .74, 1.6, .02), .05);          // 槍管孔
  // 後蓋
  float plate = abs(box2(p.xy - vec2(0, 1.65), vec2(.78, 1.), .18)) - .022;
  d = smax(d, -max(plate, p.z - .05), .015);
  return smax(d, -cylZ(p - vec3(0, 1.9, 0), .17, .12, .02), .02);
}

/** 前後準星的頂端同高，瞄準時才會對齊 */
const float SIGHT = 4.05;
vec2 sights(vec3 p) {
  vec3 q = p - vec3(0, SIGHT - .62, 1.2);
  float d = box(q, vec3(1.08, .62, .62), .06);
  d = smax(d, (q.y + q.z * .9 - .72) * .74, .04);
  d = smax(d, (abs(q.x) + q.y * .35 - 1.2) * .94, .04);
  // U 形缺口
  d = smax(d, -max(min(length(q.xy - vec2(0, .18)) - .29, box2(q.xy - vec2(0, .6), vec2(.29, .42), .01)), abs(q.z) - 1.), .02);
  q = p - vec3(0, SIGHT - .5, 16.4);
  d = min(d, smax(box(q, vec3(.19, .5, .55), .03), (q.y + q.z * .8 - .72) * .78, .03));
  vec2 r = vec2(d, STEEL);
  q = p - vec3(0, SIGHT - .44, .58);
  r = U(r, vec2(cylZ(vec3(abs(q.x) - .66, q.yz), .16, .025, .01), WHITE));
  return U(r, vec2(cylZ(p - vec3(0, SIGHT - .2, 15.85), .13, .03, .01), FIBER));
}

vec2 gun(vec3 p) {
  vec3 s = p + vec3(0, 0, uSlide);
  vec2 r = vec2(slideShape(s), SLIDE);
  r = U(r, sights(s));

  // 槍管
  float barrel = cylZ(p - vec3(0, 1.75, 13.8), .66, 4.75, .06);
  barrel = min(barrel, box(p - vec3(.02, 2.05, 9.7), vec3(.86, .78, 1.6), .1));
  barrel = smax(barrel, -cylZ(p - vec3(0, 1.75, 17.), .45, 3., .01), .05);
  r = U(r, vec2(barrel, STEEL));

  // 握把座
  float side = abs(p.x);
  float f = box(p - vec3(0, -.62, 8.6), vec3(1.17, .7, 8.4), .16);
  f = smax(f, -max(max(abs(p.y + .82) - .13, abs(p.z - 14.) - 2.6), 1.02 - side), .04); // 導軌
  f = smax(f, -box(p - vec3(0, -1.3, 14.3), vec3(2, .28, .26), .03), .04);
  f = smin(f, cone(p, vec3(0, -.75, 2.), vec3(0, -.62, -1.35), .85, .42), .5);        // 後方護翼
  vec3 g = p - vec3(0, -1., 2.7);
  g.yz = rot(-17.) * g.yz;
  float grip = box(g - vec3(0, -4.6, 0), vec3(1.5, 5.6, 2.45), 1.05);
  grip = max(grip, p.y + .1);
  f = smin(f, grip, .5);
  float guard = abs(box2(p.zy - vec2(8., -2.35), vec2(2.75, 1.75), 1.1)) - .2;
  f = smin(f, extrude(guard, p.x, .56, .14), .12);
  r = U(r, vec2(f, POLYMER));
  float trigger = cone(p, vec3(0, -1.2, 7.7), vec3(0, -2.2, 7.35), .26, .24);
  trigger = smin(trigger, cone(p, vec3(0, -2.2, 7.35), vec3(0, -3.2, 7.75), .24, .2), .1);
  r = U(r, vec2(trigger, POLYMER));

  // 左側的操作件
  float lever = box(p - vec3(-1.22, -.1, 6.2), vec3(.1, .17, 1.7), .06);
  lever = min(lever, box(p - vec3(-1.36, -.04, 4.95), vec3(.17, .21, .42), .06));
  lever = min(lever, box(p - vec3(-1.2, -.42, 10.6), vec3(.12, .2, .42), .06));
  lever = min(lever, cylX(p - vec3(-1.16, -.85, 8.8), .15, .06, .02));
  lever = min(lever, cylX(p - vec3(-1.16, -.95, 5.1), .15, .06, .02));
  return U(r, vec2(lever, STEEL));
}

/** 雙手握槍：右手在內，左手包在外面 */
vec2 hands(vec3 p) {
  // 右手
  float palm = cone(p, vec3(1.7, -5.4, -7.), vec3(1.5, -2.6, -1.6), 2.1, 1.5);
  palm = smin(palm, cone(p, vec3(1.7, -5.4, -7.), vec3(2.2, -5.4, .8), 2.2, 1.55), 1.2);
  palm = smin(palm, cone(p, vec3(1.6, -2.4, -1.4), vec3(2.35, -2.1, 2.8), 1.35, 1.05), .9);
  vec2 thumb = finger(p, vec3(1.1, -1.9, -2.3), vec3(-.9, -1.15, -.9), vec3(-1.98, -.92, 2.1), vec3(-1.95, -.72, 4.9), .86);
  vec2 r = vec2(smin(palm, thumb.x, .8), GLOVE);
  r = U(r, finger(p, vec3(2.3, -2.1, 2.7), vec3(2.05, -2.2, 6.), vec3(1.15, -2.45, 7.9), vec3(.1, -2.5, 8.2), .82));
  r = U(r, finger(p, vec3(2.5, -4., 2.9), vec3(2.1, -4.1, 5.7), vec3(.1, -4.2, 6.1), vec3(-1.7, -4.3, 4.8), .86));

  // 左手
  float left = cone(p, vec3(-4.9, -7.6, -4.2), vec3(-3.25, -4.2, 3.6), 2.2, 1.35);
  left = smin(left, cone(p, vec3(-4.9, -7.6, -4.2), vec3(-3.1, -5.6, 3.), 2.3, 1.5), 1.2);
  vec2 t = finger(p, vec3(-3.7, -4.2, -.9), vec3(-3.15, -2.75, 2.2), vec3(-2.42, -2.3, 5.5), vec3(-2.05, -1.95, 8.2), .88);
  left = smin(left, t.x, .9);
  vec2 l = vec2(left, GLOVE);
  l = U(l, finger(p, vec3(-3.1, -3.9, 4.4), vec3(-1.7, -3.95, 7.3), vec3(1.2, -4.05, 7.7), vec3(3., -4.1, 6.2), .84));
  l = U(l, finger(p, vec3(-3.2, -5.6, 3.8), vec3(-1.9, -5.7, 6.8), vec3(1.1, -5.8, 7.2), vec3(3., -5.9, 5.6), .86));

  // 拇指背面的護墊
  float pad = grip(p, r.x, vec3(-1.5, -1., .7), vec3(-1.08, .23, 3.), vec3(.8, .6, 0), vec2(1.05, .46));
  pad = min(pad, grip(p, l.x, vec3(-2.8, -2.5, 3.9), vec3(.73, .45, 3.3), vec3(.8, .6, 0), vec2(1.05, .46)));
  r = U(U(r, l), vec2(pad, PAD));

  // 袖子
  float wrinkle = .16 * sin(p.z * 2.1 + p.x + 2. * noise(p * .7)) * noise(p * .9);
  float sleeve = cone(p, vec3(2., -6.4, -8.6), vec3(8., -16., -25.), 2.9, 4.2);
  sleeve = min(sleeve, cone(p, vec3(-5.6, -8.8, -6.), vec3(-15., -19., -19.), 2.9, 4.2));
  return U(r, vec2(sleeve + wrinkle, SLEEVE));
}

float leather(vec3 p) {
  float right = min(length(p - vec3(-.1, -1.5, -2.2)) - 1.75, 3.9 - p.z);        // 虎口、指尖
  right = min(right, dot(p - vec3(-1.95, -.9, 2.), vec3(-.35, .93, 0)) + .42);     // 拇指內側
  float left = min(min(length(p - vec3(-3.4, -4.6, -1.4)) - 1.7, 7.1 - p.z), dot(p - vec3(-2.7, -2.5, 4.), vec3(-.35, .93, -.1)) + .42);
  float rightThumb = cone(p, vec3(-.9, -1.15, -.9), vec3(-1.95, -.72, 4.9), .9, .8), leftThumb = cone(p, vec3(-3.15, -2.75, 2.2), vec3(-2.05, -1.95, 8.2), .9, .8);
  return rightThumb < leftThumb ? right : left;
}

vec2 scene(vec3 p) {
  vec2 r = vec2(1e3, 0);
  float b = box(p - vec3(0, -2.5, 7.), vec3(1.9, 6.6, 12.6), 0.);
  if (b < .6) r = gun(p); else r.x = b;
  b = box(p - vec3(-3., -8., -5.), vec3(18., 9., 21.), 0.);
  if (b < r.x) r = U(r, b < .6 ? hands(p) : vec2(b, GLOVE));
  return r;
}
