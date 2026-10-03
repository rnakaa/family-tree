// 深さの暗さ。ルアーのまわりだけ、ライトで明るい（なめらかに落ちる光と、すこしあたたかい光の輪）。
shader_type canvas_item;

uniform float darkness = 0.0;
uniform vec2 light_px = vec2(240.0, 90.0);
uniform float light_radius = 70.0;
uniform vec2 screen_px = vec2(480.0, 270.0);
uniform vec3 tint : source_color = vec3(0.01, 0.02, 0.07);

void fragment() {
	vec2 px = UV * screen_px;
	float d = distance(px, light_px) / light_radius;
	float lit = exp(-d * d * 2.2);
	float a = darkness * (1.0 - lit);
	COLOR = vec4(tint, clamp(a, 0.0, 0.94));
}
