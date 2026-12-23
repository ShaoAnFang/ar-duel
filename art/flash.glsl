// 槍口火光：中心白熱，往外變成橘色的火舌，最外圈是光暈
// common.glsl 會用到，這裡沒有模型
vec2 scene(vec3 p) { return vec2(1e3, 0); }
float leather(vec3 p) { return 1.; }

void main() {
  vec2 p = (gl_FragCoord.xy / uResolution - .5) * 2.;
  float r = length(p), a = atan(p.y, p.x);
  vec3 q = vec3(cos(a), sin(a), 0) * 1.7;
  // 五道長短不一的火舌
  float spike = pow(abs(sin(a * 2.5 + .9 * noise(q + 9.))), 3.5);
  float tongue = .36 + .14 * noise(q * 1.6 + 3.) + .46 * spike * (.5 + .7 * noise(q * .8 + 5.));
  // 沿著半徑拉長的紊流，看起來像往外噴
  float swirl = fbm(vec3(q.xy * 4., r * 2.6)) + .5 * fbm(vec3(p * 9., 6.));
  float heat = 1. - r / tongue - .75 * (swirl - .7);
  float body = smoothstep(.02, .3, heat);
  float core = smoothstep(.42, .1, r + .2 * (swirl - .7));
  float glow = .5 * pow(max(0., 1. - r), 2.);
  vec3 color = mix(vec3(1., .16, .015), vec3(1., .33, .04), smoothstep(.05, .35, heat));
  color = mix(color, vec3(1., .66, .26), smoothstep(.3, .6, heat));
  color = mix(color, vec3(1., .98, .9), max(core, smoothstep(.55, .85, heat)));
  float alpha = clamp(max(max(body, core), glow), 0., 1.);
  outColor = vec4(color * alpha, alpha);
}
