// 背景：空・遠くの海面・海の中。画面の上のふち（top_m：海面からの深さ、メートル。空はマイナス）から、
// 1行ずつ深さを決めて色をつける。HD-2D ふうに、ドット絵のうしろは、なめらかな光と奥行きにする。
// - 空：時間帯の色、太陽（月）とその光の輪、夜は星
// - 水平線から手前の海面：遠近（奥ほど波が細かい）と、太陽の照り返し、遠くの島
// - 海の中：深さの色、上からの光の筋、海面のすぐ下のゆらめき（コースティクス）、奥の岩かげ（視差）
shader_type canvas_item;

uniform float top_m = -20.0;
uniform float px_per_m = 8.0;
uniform float time_s = 0.0;
uniform vec3 sky_top : source_color = vec3(0.35, 0.65, 0.95);
uniform vec3 sky_bottom : source_color = vec3(0.85, 0.93, 1.0);
uniform vec3 water_0 : source_color = vec3(0.247, 0.722, 0.690);
uniform vec3 water_50 : source_color = vec3(0.173, 0.471, 0.722);
uniform vec3 water_200 : source_color = vec3(0.094, 0.227, 0.471);
uniform vec3 water_1000 : source_color = vec3(0.031, 0.047, 0.133);
uniform vec2 screen_px = vec2(480.0, 270.0);
// 水平線（海面から上へ何メートルの所に見えるか。マイナス）。
uniform float horizon_m = -5.5;
// 太陽（月）：画面の x と、高さ（メートル、マイナス）。
uniform vec2 sun = vec2(380.0, -15.0);
uniform vec3 sun_color : source_color = vec3(1.0, 0.95, 0.8);
uniform float sun_size = 7.0;
uniform float stars = 0.0;
uniform vec3 island : source_color = vec3(0.30, 0.42, 0.55);
uniform float ray_strength = 1.0;
// 画面の左のふちの、世界の x（px）。奥の岩かげと光の筋を、横にもずらす。
uniform float cam_x = 0.0;
// いる場所の色合い（サンゴ礁は明るく、火山は赤く、海溝は青く）。
uniform vec3 area_tint : source_color = vec3(0.56, 0.83, 0.94);

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

vec3 water_at(float d) {
	if (d < 50.0) return mix(water_0, water_50, d / 50.0);
	if (d < 200.0) return mix(water_50, water_200, (d - 50.0) / 150.0);
	return mix(water_200, water_1000, clamp((d - 200.0) / 800.0, 0.0, 1.0));
}

vec3 sky_at(vec2 p, float depth) {
	float u = clamp((depth - (horizon_m - 30.0)) / 30.0, 0.0, 1.0);
	vec3 color = mix(sky_top, sky_bottom, u * u);
	// 太陽と光の輪。
	vec2 d = vec2(p.x - sun.x, (depth - sun.y) * px_per_m);
	float r = length(d);
	color += sun_color * (0.16 * exp(-r / 40.0) + 0.22 * exp(-r / 14.0));
	color = mix(color, sun_color * 1.25, smoothstep(sun_size + 1.0, sun_size - 0.5, r));
	// 星（夜）：またたく。
	if (stars > 0.0) {
		vec2 cell = floor(p / 3.0);
		float h = hash(cell);
		if (h > 0.985) {
			float tw = 0.6 + 0.4 * sin(time_s * (1.5 + h * 3.0) + h * 40.0);
			vec2 c = (cell + 0.5) * 3.0;
			color += vec3(0.9, 0.95, 1.0) * stars * tw * smoothstep(1.2, 0.0, length(p - c)) * (1.0 - u);
		}
	}
	return color;
}

void fragment() {
	vec2 p = UV * screen_px;
	float depth = top_m + p.y / px_per_m;
	vec3 color;
	if (depth < horizon_m) {
		color = sky_at(p, depth);
		// 遠くの島（水平線の上の、かすんだ山）。
		float hx = p.x;
		float hill = (noise(vec2(hx * 0.018, 3.0)) * 0.8 + noise(vec2(hx * 0.06, 7.0)) * 0.2);
		float shape = smoothstep(250.0, 330.0, hx) * smoothstep(470.0, 400.0, hx);
		float top = horizon_m - (hill * 3.2 + 0.4) * shape;
		if (depth > top && shape > 0.01) {
			color = mix(color, island, 0.85);
		}
	} else if (depth < 0.0) {
		// 遠くの海面：v は水平線で 0、手前（船のところ）で 1。z は奥行き。
		float v = (depth - horizon_m) / -horizon_m;
		float z = 1.0 / (v + 0.04);
		vec2 plane = vec2((p.x - 240.0) * 0.012 * z, z * 3.0);
		float wave = noise(plane * vec2(1.0, 0.6) + vec2(time_s * 0.15, -time_s * 0.4))
			+ 0.5 * noise(plane * 2.3 + vec2(-time_s * 0.3, time_s * 0.2));
		vec3 near = mix(water_0, water_50, 0.25);
		vec3 far = mix(sky_bottom, water_0, 0.35);
		color = mix(far, near, smoothstep(0.0, 0.9, v));
		color += vec3(0.06, 0.08, 0.08) * (wave - 0.75);
		// 太陽の照り返し：太陽の下の縦の帯に、波の山がきらきらする。
		float band = exp(-abs(p.x - sun.x) / (6.0 + v * 70.0));
		float glint = smoothstep(1.05, 1.3, wave) * band;
		color += sun_color * (glint * 1.1 + band * 0.12 * (1.0 - v));
		// Sunlit crests sparkle at several scales, concentrated toward the reflection.
		float sparkle = pow(max(0.0, sin(plane.x * 5.0 + time_s * 0.7) * sin(plane.y * 3.5 - time_s)), 24.0);
		color += sun_color * sparkle * (0.15 + band * 0.55) * smoothstep(0.0, 0.25, v);
		// 水平線のかすみ。
		color = mix(color, sky_bottom, smoothstep(0.25, 0.0, v) * 0.6);
	} else {
		color = water_at(depth);
		// 場所の色合い：浅い所ほど強く、深い所でも少し残る。
		color = mix(color, color * (0.55 + area_tint * 0.7), 0.35 + 0.25 * exp(-depth / 80.0));
		float wy = depth * px_per_m;
		float wx = p.x + cam_x;
		// 上からの光の筋（斜めの、ゆっくり動く帯）。深いほど弱い。
		float r = p.x + cam_x * 0.8 + wy * 0.32;
		float beams = pow(max(0.0, sin(r * 0.031 + time_s * 0.25) * sin(r * 0.013 - time_s * 0.17 + 1.3)), 2.0);
		beams += 0.5 * pow(max(0.0, sin(r * 0.057 - time_s * 0.4 + 2.0)), 6.0);
		float fade = exp(-depth / 38.0) * ray_strength;
		color += vec3(0.45, 0.62, 0.58) * beams * fade * 0.5;
		// 海面のすぐ下のゆらめき。
		float cz = clamp(1.0 - depth / 10.0, 0.0, 1.0);
		if (cz > 0.0) {
			vec2 q = vec2(wx * 0.06, wy * 0.12);
			float n = abs(noise(q + vec2(time_s * 0.5, 0.0)) - noise(q * 1.3 + vec2(0.0, time_s * 0.4)));
			color += vec3(0.5, 0.7, 0.6) * smoothstep(0.08, 0.0, n) * cz * 0.35;
			color += vec3(0.10, 0.13, 0.10) * cz * cz;
		}
		// Broad shafts and fine caustics add depth in the shallows.
		float shaft = pow(max(0.0, sin((p.x + cam_x * 0.25 + wy * 0.20) * 0.019 + time_s * 0.12)), 12.0);
		color += vec3(0.32, 0.53, 0.42) * shaft * exp(-depth / 70.0) * ray_strength * 0.14;
		vec2 ca = vec2(wx * 0.028, wy * 0.045);
		float lace = abs(sin(ca.x + sin(ca.y + time_s * 0.35)) * cos(ca.y + sin(ca.x - time_s * 0.22)));
		color += vec3(0.35, 0.55, 0.45) * pow(1.0 - lace, 18.0) * exp(-depth / 28.0) * ray_strength * 0.13;
		// 奥の岩の柱（2枚。遠いほどゆっくり動き、水の色にかすむ）。どの深さでも、遠くに岩が見える。
		for (int i = 0; i < 2; i++) {
			float par = i == 0 ? 0.3 : 0.55;
			float period = i == 0 ? 260.0 : 340.0;
			float bx = p.x + cam_x * par + float(i) * 517.0;
			float by = p.y + top_m * px_per_m * par;
			float cell = floor(bx / period);
			float present = step(0.35, hash(vec2(cell, float(i) * 7.0)));
			float local = bx - (cell + 0.5) * period - (hash(vec2(cell, 3.0)) - 0.5) * period * 0.4;
			float w = (14.0 + noise(vec2(cell * 3.1, by * 0.012)) * 34.0 + noise(vec2(cell, by * 0.05)) * 8.0) * present;
			float edge = smoothstep(w + 1.5, w - 1.5, abs(local));
			float haze = i == 0 ? 0.22 : 0.4;
			vec3 rock = mix(color, water_at(depth + 150.0) * 0.55, haze);
			color = mix(color, rock, edge * smoothstep(0.0, 8.0, depth) * 0.8);
		}
	}
	// わずかなノイズで、色の段（バンディング）を消す。
	color += (hash(floor(p * 3.0) + fract(time_s)) - 0.5) / 255.0 * 2.0;
	COLOR = vec4(color, 1.0);
}
