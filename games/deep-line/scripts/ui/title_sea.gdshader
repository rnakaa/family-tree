shader_type canvas_item;
render_mode unshaded;
// タイトルの背景：夕暮れの空と、水面の下で深くなっていく海の断面。
// 座標は 480×270 の画面の点（px）。cam を足すと、絵ごと下へ潜る。

uniform float horizon = 124.0;
uniform vec2 sun = vec2(372.0, 116.0);
uniform float cam = 0.0;
uniform float t = 0.0;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec3 sky(vec2 p) {
	float k = clamp(p.y / horizon, 0.0, 1.0);
	vec3 top = vec3(0.055, 0.075, 0.17);
	vec3 mid = vec3(0.20, 0.20, 0.36);
	vec3 low = vec3(0.70, 0.47, 0.44);
	vec3 rim = vec3(0.98, 0.78, 0.56);
	vec3 c = mix(top, mid, smoothstep(0.0, 0.55, k));
	c = mix(c, low, smoothstep(0.45, 0.88, k));
	c = mix(c, rim, smoothstep(0.86, 1.0, k));
	// 沈みかけの日と、そのまわりのにじみ。
	vec2 d = (p - sun) * vec2(1.0, 1.6);
	float r = length(d);
	c += vec3(1.0, 0.70, 0.45) * exp(-r / 70.0) * 0.30;
	c += vec3(1.0, 0.82, 0.60) * exp(-r / 18.0) * 0.35;
	c = mix(c, vec3(1.0, 0.93, 0.80), smoothstep(10.5, 9.0, length(p - sun)));
	// 横にのびる薄い雲。下の縁だけ日に照らされる。
	float band = noise(vec2(p.x * 0.012 + t * 0.004, p.y * 0.11)) * noise(vec2(p.x * 0.03 - t * 0.003, p.y * 0.2 + 3.0));
	float cloud = smoothstep(0.30, 0.55, band) * smoothstep(30.0, 70.0, p.y) * smoothstep(horizon - 2.0, horizon - 22.0, p.y);
	vec3 lit = mix(vec3(0.38, 0.30, 0.42), vec3(0.95, 0.62, 0.48), smoothstep(40.0, horizon, p.y));
	c = mix(c, lit, cloud * 0.55);
	// 上のほうに、まばらな星。
	vec2 cell = floor(p / 6.0);
	float s = hash(cell);
	vec2 o = fract(p / 6.0) - vec2(hash(cell + 7.0), hash(cell + 3.0)) * 0.6 - 0.2;
	float star = step(0.93, s) * exp(-dot(o, o) * 260.0) * (0.55 + 0.45 * sin(t * (0.6 + s) + s * 40.0));
	c += vec3(0.85, 0.90, 1.0) * star * (1.0 - smoothstep(0.05, 0.55, k)) * 0.8;
	return c;
}

vec3 sea(vec2 p, float surf) {
	float d = p.y - surf;
	vec3 shallow = vec3(0.15, 0.36, 0.48);
	vec3 mid = vec3(0.05, 0.17, 0.31);
	vec3 deep = vec3(0.016, 0.055, 0.13);
	vec3 abyss = vec3(0.006, 0.02, 0.055);
	vec3 c = mix(shallow, mid, smoothstep(0.0, 70.0, d));
	c = mix(c, deep, smoothstep(50.0, 170.0, d));
	c = mix(c, abyss, smoothstep(150.0, 360.0, d));
	// 水面のすぐ下は、夕日の色がほんのり残る。
	c += vec3(0.45, 0.28, 0.20) * exp(-d / 9.0) * 0.35 * exp(-abs(p.x - sun.x) / 140.0);
	// ななめに差しこむ光の筋（日の方向から）。ゆっくり揺れる。
	float u = p.x + d * 0.42;
	float rays = 0.0;
	rays += pow(0.5 + 0.5 * sin(u * 0.045 + t * 0.10), 6.0);
	rays += pow(0.5 + 0.5 * sin(u * 0.083 - t * 0.07 + 1.7), 8.0) * 0.7;
	rays += pow(0.5 + 0.5 * sin(u * 0.021 + t * 0.05 + 4.0), 4.0) * 0.6;
	float reach = exp(-d / 85.0) * smoothstep(0.0, 6.0, d);
	float side = 0.45 + 0.55 * exp(-abs(u - sun.x + 40.0) / 220.0);
	c += vec3(0.50, 0.66, 0.70) * rays * reach * side * 0.16;
	// 浅い所のゆらめき（コースティクス）。
	vec2 q = vec2(p.x * 0.09, d * 0.16);
	float wob = abs(sin(q.x + sin(q.y * 1.3 + t * 0.35) * 1.6) * cos(q.y * 1.1 + sin(q.x * 0.9 - t * 0.28)));
	c += vec3(0.55, 0.75, 0.75) * pow(1.0 - wob, 14.0) * exp(-d / 22.0) * 0.18;
	// ずっと下に、なにかの青い光（世界の秘密）。
	vec2 g = (p - vec2(150.0, 420.0)) * vec2(0.7, 1.0);
	float pulse = 0.75 + 0.25 * sin(t * 0.4);
	c += vec3(0.10, 0.45, 0.55) * exp(-length(g) / 90.0) * 0.32 * pulse;
	return c;
}

void fragment() {
	vec2 p = UV * vec2(480.0, 270.0) + vec2(0.0, cam);
	float surf = horizon + sin(p.x * 0.045 + t * 0.55) * 0.8 + sin(p.x * 0.11 - t * 0.8) * 0.4;
	vec3 c;
	if (p.y < surf) {
		c = sky(p);
	} else {
		c = sea(p, surf);
	}
	// 水面の細い光の線。
	float edge = exp(-abs(p.y - surf) * 2.2);
	float sparkle = 0.6 + 0.4 * exp(-abs(p.x - sun.x) / 90.0);
	c = mix(c, vec3(0.98, 0.86, 0.72), edge * 0.55 * sparkle);
	// 四すみを少し落とす。
	vec2 v = UV - 0.5;
	c *= 1.0 - dot(v * vec2(0.9, 1.2), v * vec2(0.9, 1.2)) * 0.55;
	// 帯の段差をなくす、ごく小さな粒。
	c += (hash(FRAGCOORD.xy + fract(t)) - 0.5) / 255.0;
	COLOR = vec4(c, 1.0);
}
