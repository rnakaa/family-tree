// 結果のうしろの光：真ん中から回る光の筋と、やわらかな光の玉。
shader_type canvas_item;
render_mode blend_add;

uniform vec2 center = vec2(0.5, 0.4);
uniform float time_s = 0.0;
uniform float strength = 1.0;
uniform vec3 color : source_color = vec3(1.0, 0.85, 0.45);
uniform float aspect = 1.7778;

void fragment() {
	vec2 d = (UV - center) * vec2(aspect, 1.0);
	float r = length(d);
	float a = atan(d.y, d.x);
	float rays = pow(max(0.0, sin(a * 9.0 + time_s * 0.35)), 6.0) * 0.6 + pow(max(0.0, sin(a * 5.0 - time_s * 0.22 + 1.0)), 10.0) * 0.5;
	float fall = exp(-r * 2.2);
	float core = exp(-r * r * 22.0);
	vec3 c = color * (rays * fall * 0.55 + core * 0.55);
	COLOR = vec4(c * strength, 1.0);
}
