// 背景：空と海。画面の上のふち（top_m：海面からの深さ、メートル。空はマイナス）から、
// 1行ずつ色を決める。海は深さの色の段（ゾーン）で変わり、海面の近くには光の筋。
// 色はディザでまぜて、ドット絵らしく段にする。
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
uniform float levels = 10.0;
uniform vec2 screen_px = vec2(480.0, 270.0);

const float BAYER[16] = { 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 };

float bayer4(vec2 p) {
	int x = int(mod(p.x, 4.0));
	int y = int(mod(p.y, 4.0));
	return (BAYER[y * 4 + x] + 0.5) / 16.0;
}

vec3 water_at(float d) {
	if (d < 50.0) return mix(water_0, water_50, d / 50.0);
	if (d < 200.0) return mix(water_50, water_200, (d - 50.0) / 150.0);
	return mix(water_200, water_1000, clamp((d - 200.0) / 800.0, 0.0, 1.0));
}

void fragment() {
	vec2 px = floor(UV * screen_px);
	float depth = top_m + px.y / px_per_m;
	float threshold = bayer4(px);
	vec3 color;
	if (depth < 0.0) {
		float u = clamp((depth - top_m) / max(0.001, -top_m), 0.0, 1.0);
		color = mix(sky_top, sky_bottom, u);
	} else {
		color = water_at(depth);
		// 海面の近くの光の筋（ゆっくり動く斜めの帯）。
		float ray = sin(px.x * 0.045 + depth * 0.06 + time_s * 0.35) * sin(px.x * 0.021 - time_s * 0.2);
		float fade = clamp(1.0 - depth / 45.0, 0.0, 1.0);
		color += vec3(0.10, 0.14, 0.12) * step(0.55, ray) * fade;
		// 海面のすぐ下は明るい。
		color += vec3(0.08, 0.10, 0.08) * clamp(1.0 - depth / 3.0, 0.0, 1.0);
	}
	// 色を段にする（境目はディザ）。
	color = floor(color * levels + threshold) / levels;
	COLOR = vec4(color, 1.0);
}
