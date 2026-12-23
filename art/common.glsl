// 槍的座標（公分）：x 向右、y 向上、z 沿著槍管往前，原點在槍機後端
#define PI 3.14159265

uniform vec2 uResolution;
uniform vec4 uFrame;      // 圖片涵蓋的範圍：左、上、寬、高（螢幕上緣到下緣是 200）
uniform float uFocal;
uniform vec3 uRight, uDown, uForward, uPosition;
uniform vec2 uLens;       // 景深：光圈半徑、對焦距離；半徑 0 是全部清楚
uniform float uSlide;     // 滑套後退的距離
uniform uint uSample;
out vec4 outColor;

uint state;
float rnd() {
  state = state * 747796405u + 2891336453u;
  uint w = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return float((w >> 22u) ^ w) / 4294967296.0;
}

// ---- 雜訊 ----
float hash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) { return .5 * noise(p) + .25 * noise(p * 2.03 + 7.) + .125 * noise(p * 4.1 + 3.) + .0625 * noise(p * 8.2); }

// ---- 距離函式 ----
vec2 U(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
mat2 rot(float deg) { float a = deg * PI / 180.; return mat2(cos(a), -sin(a), sin(a), cos(a)); }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float box2(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
/** 把 2D 形狀 d 沿著一個軸拉長，h 是一半的長度 */
float extrude(float d, float z, float h, float r) { vec2 w = vec2(d, abs(z) - h) + r; return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - r; }
float cylZ(vec3 p, float r, float h, float e) { return extrude(length(p.xy) - r, p.z, h, e); }
float cylX(vec3 p, float r, float h, float e) { return extrude(length(p.yz) - r, p.x, h, e); }
float cylY(vec3 p, float r, float h, float e) { return extrude(length(p.xz) - r, p.y, h, e); }
float cone(vec3 p, vec3 a, vec3 b, float ra, float rb) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
  return length(pa - ba * h) - mix(ra, rb, h);
}
/** 在槽的位置重複挖溝：s 是沿著排列方向的座標 */
float grooves(float s, float period, float width) { return abs(mod(s, period) - period * .5) - width * .5; }

// ---- 材質 ----
const float SLIDE = 1., POLYMER = 2., STEEL = 3., WHITE = 4., GLOVE = 5., PAD = 6., SLEEVE = 7., ALUMINIUM = 8., LENS = 9., MAGAZINE = 10., FIBER = 12., BRASS = 13.;

/** 關節處的皺摺 */
float crease(vec3 p, vec3 joint, vec3 along) {
  vec3 q = p - joint;
  return .035 * sin(dot(q, normalize(along)) * 19.) * exp(-dot(q, q) * 1.1);
}
/** 手指：三節，關節稍微變粗 */
vec2 finger(vec3 p, vec3 a, vec3 b, vec3 c, vec3 d, float r) {
  float f = cone(p, a, b, r * 1.08, r);
  f = smin(f, cone(p, b, c, r * 1.02, r * .92), .28);
  f = smin(f, cone(p, c, d, r * .95, r * .82), .24);
  f += crease(p, b, c - a) + crease(p, c, d - b);
  return vec2(f, GLOVE);
}

/** 順著手指的止滑護墊：hand 是到手套的距離，center、along、side 決定位置和方向，size 是一半的長寬 */
float grip(vec3 p, float hand, vec3 center, vec3 along, vec3 side, vec2 size) {
  vec3 q = p - center;
  along = normalize(along);
  side = normalize(side - along * dot(side, along));
  float u = dot(q, along), v = dot(q, side);
  float shape = box2(vec2(u, v), size, size.y * .8);
  shape = max(shape, -dot(q, cross(along, side)));
  return smax(shape, hand - .1 - .035 * cos(u * 2. * PI / .42), .09) ;
}

vec2 scene(vec3 p);
/** 手套的皮革補強範圍：負值是皮革，正值是布料，0 是車縫線 */
float leather(vec3 p);

vec3 normalAt(vec3 p, float e) {
  vec2 k = vec2(1, -1);
  return normalize(k.xyy * scene(p + k.xyy * e).x + k.yyx * scene(p + k.yyx * e).x + k.yxy * scene(p + k.yxy * e).x + k.xxx * scene(p + k.xxx * e).x);
}

struct Material { vec3 color; float metal, rough; };

/** 表面的細微起伏，單位公分 */
float relief(vec3 p, vec3 n, float id) {
  if (id == SLIDE || id == ALUMINIUM || id == STEEL) return .0011 * noise(p * 46.) + .0016 * noise(p * vec3(9., 9., 3.));
  if (id == POLYMER || id == MAGAZINE) return .0024 * noise(p * 27.);
  vec3 a = abs(n);
  vec2 u = a.x > a.y && a.x > a.z ? p.yz : a.y > a.z ? p.xz : p.xy;
  if (id == GLOVE) {
    float panel = leather(p);
    float seam = -.035 * exp(-panel * panel / .0012);
    if (panel < 0.) return seam + .02 * fbm(p * 7.) + .005 * noise(p * 34.);
    vec2 w = (u + .03 * noise(p * 5.)) * 2. * PI / .1;
    return seam + .0045 * sin(w.x) * sin(w.y) + .06 * fbm(p * 2.3) + .012 * noise(p * 15.);
  }
  if (id == SLEEVE) { vec2 w = rot(38.) * u * 2. * PI / .11; return .007 * (sin(w.x) * .7 + sin(w.y) * .3) + .012 * noise(p * 9.); }
  if (id == PAD) return .003 * noise(p * 24.);
  return 0.;
}

Material material(vec3 p, vec3 n, float id) {
  // 往表面內側取樣：凸起的邊緣離其他面近，用來做邊緣磨損
  float edge = clamp(1. + scene(p - n * .09).x / .09, 0., 1.);
  float worn = smoothstep(.35, .95, edge + .55 * (fbm(p * 5.) - .5) + .25 * (noise(p * 30.) - .5));
  float smudge = fbm(p * vec3(1.6, 1.6, .9) + 4.);
  float scratch = smoothstep(.83, .9, noise(vec3(p.x * 14., p.y * 14. + p.z * 5., p.z * 1.4))) * smoothstep(.45, .6, fbm(p * 1.1));
  if (id == SLIDE) return Material(mix(vec3(.12, .125, .135), vec3(.6, .6, .59), worn * .55 + scratch * .16), 1., mix(.36, .28, worn) + .16 * (smudge - .45));
  if (id == ALUMINIUM) return Material(mix(vec3(.085, .088, .095), vec3(.48, .48, .47), worn * .42 + scratch * .1), 1., .43 + .18 * (smudge - .45));
  if (id == STEEL) return Material(mix(vec3(.27, .27, .275), vec3(.56, .55, .53), worn * .5), 1., .27 + .2 * (smudge - .45));
  if (id == POLYMER) return Material(vec3(.022, .023, .025) + .012 * worn, 0., .5 + .2 * (smudge - .45));
  if (id == MAGAZINE) return Material(vec3(.026, .026, .027) + .012 * worn, 0., .44 + .2 * (smudge - .45));
  if (id == WHITE) return Material(vec3(.85), 0., .5);
  if (id == FIBER) return Material(vec3(.25, 1.1, .12), 0., .3);
  if (id == BRASS) return Material(vec3(.83, .6, .28), 1., .25);
  if (id == GLOVE) {
    float panel = leather(p);
    // 車縫線在縫隙旁邊，一針一針的
    float stitch = smoothstep(.022, .012, abs(panel + .09)) * step(.35, fract(dot(p, vec3(3.1, 2.3, 4.3))));
    if (panel < 0.) return Material(mix(vec3(.03, .026, .022) * (.6 + smudge), vec3(.16, .13, .09), stitch), 0., .58);
    return Material(mix(vec3(.062, .05, .034), vec3(.1, .082, .056), smudge) * (.7 + .6 * fbm(p * 9.)), 0., .92);
  }
  if (id == PAD) return Material(vec3(.024), 0., .46);
  if (id == SLEEVE) return Material(mix(vec3(.05, .056, .048), vec3(.075, .082, .068), smudge), 0., .95);
  return Material(vec3(.05), 0., .5);
}

// ---- 光線：大片柔光箱加上室內環境 ----
float softbox(vec3 d, vec3 dir, vec3 up, vec2 size, float blur) {
  dir = normalize(dir);
  float z = dot(d, dir);
  if (z <= 0.) return 0.;
  vec3 x = normalize(cross(up, dir)), y = cross(dir, x);
  vec2 q = abs(vec2(dot(d, x), dot(d, y)) / z) - size;
  return smoothstep(blur, 0., max(q.x, q.y));
}
vec3 environment(vec3 d) {
  vec3 c = mix(vec3(.13, .115, .1), vec3(.62, .66, .72), smoothstep(-.35, .75, d.y));
  c += vec3(7.6, 7.3, 6.9) * softbox(d, vec3(-.55, .85, -.15), vec3(0, 0, 1), vec2(.42, .7), .12);
  c += vec3(2.4, 2.8, 3.4) * softbox(d, vec3(.9, .5, .55), vec3(0, 1, 0), vec2(.3, .6), .15);
  c += vec3(2.1, 1.9, 1.6) * softbox(d, vec3(-.9, .12, -.75), vec3(0, 1, 0), vec2(.35, .3), .25);
  c += vec3(1.25, 1.3, 1.4) * softbox(d, vec3(.25, .52, 1.), vec3(0, 1, 0), vec2(.5, .07), .22);
  c += vec3(.55, .53, .5) * softbox(d, vec3(-.62, -.08, .8), vec3(0, 1, 0), vec2(.1, .22), .22);
  return c;
}

bool march(vec3 ro, vec3 rd, float far, out float t, out float id) {
  t = 0.;
  for (int i = 0; i < 220; i++) {
    vec2 h = scene(ro + rd * t);
    if (h.x < .0012) { id = h.y; return true; }
    t += h.x * .86;
    if (t > far) return false;
  }
  return false;
}

void basis(vec3 n, out vec3 x, out vec3 y) {
  x = normalize(abs(n.y) < .9 ? cross(vec3(0, 1, 0), n) : cross(vec3(1, 0, 0), n));
  y = cross(n, x);
}
vec3 cosineDirection(vec3 n) {
  float a = 2. * PI * rnd(), z = 2. * rnd() - 1.;
  return normalize(n + vec3(sqrt(1. - z * z) * vec2(cos(a), sin(a)), z) * .999);
}
/** GGX 可見法線取樣 */
vec3 halfVector(vec3 v, vec3 n, float a) {
  vec3 x, y;
  basis(n, x, y);
  vec3 h = normalize(vec3(a * dot(v, x), a * dot(v, y), dot(v, n)));
  float l = h.x * h.x + h.y * h.y;
  vec3 t1 = l > 0. ? vec3(-h.y, h.x, 0) / sqrt(l) : vec3(1, 0, 0), t2 = cross(h, t1);
  float r = sqrt(rnd()), phi = 2. * PI * rnd(), p1 = r * cos(phi), p2 = r * sin(phi), s = .5 * (1. + h.z);
  p2 = (1. - s) * sqrt(1. - p1 * p1) + s * p2;
  vec3 m = p1 * t1 + p2 * t2 + sqrt(max(0., 1. - p1 * p1 - p2 * p2)) * h;
  m = normalize(vec3(a * m.x, a * m.y, max(0., m.z)));
  return x * m.x + y * m.y + n * m.z;
}
float smith(float c, float a) { return 2. * c / (c + sqrt(a * a + (1. - a * a) * c * c)); }

vec4 trace(vec3 ro, vec3 rd) {
  vec3 light = vec3(0), through = vec3(1);
  for (int bounce = 0; bounce < 4; bounce++) {
    float t, id;
    if (!march(ro, rd, bounce == 0 ? 110. : 40., t, id)) {
      if (bounce == 0) return vec4(0);
      light += through * min(environment(rd), vec3(9.));
      break;
    }
    vec3 p = ro + rd * t, n = normalAt(p, bounce == 0 ? .0035 : .008), v = -rd;
    if (bounce == 0) {
      const float e = .006;
      float h = relief(p, n, id);
      vec3 g = vec3(relief(p + vec3(e, 0, 0), n, id), relief(p + vec3(0, e, 0), n, id), relief(p + vec3(0, 0, e), n, id)) - h;
      g /= e;
      vec3 m = normalize(n - (g - dot(g, n) * n));
      if (dot(m, v) > .02) n = m;
    }
    if (dot(n, v) < .01) n = normalize(n + v * (.02 - dot(n, v)));
    vec3 q = p + n * .006;
    if (id == LENS) {
      // 鍍膜鏡片：反射帶顏色，其餘吸收
      float f = .1 + .9 * pow(1. - dot(n, v), 5.);
      vec3 tint = mix(vec3(1., .34, .12), vec3(.25, .6, 1.), smoothstep(.35, .95, dot(n, v)));
      light += through * vec3(.004, .009, .012);
      through *= mix(tint, vec3(1), f) * (f + .22);
      rd = reflect(rd, n);
      ro = q;
      continue;
    }
    Material m = material(p, n, id);
    if (id == FIBER) light += through * m.color * .55;
    float a = max(m.rough * m.rough, .02);
    vec3 h = halfVector(v, n, a);
    float fresnel = pow(1. - max(dot(v, h), 0.), 5.);
    float specular = m.metal > .5 ? 1. : .04 + .96 * fresnel * (1. - m.rough * .8);
    if (rnd() < specular) {
      rd = reflect(-v, h);
      float c = dot(rd, n);
      if (c <= 0.) break;
      through *= (m.metal > .5 ? m.color + (1. - m.color) * fresnel : vec3(1)) * smith(c, a);
    } else {
      rd = cosineDirection(n);
      through *= m.color;
    }
    ro = q;
    if (bounce > 1) { float keep = max(through.x, max(through.y, through.z)); if (rnd() > keep) break; through /= keep; }
  }
  return vec4(light, 1);
}
