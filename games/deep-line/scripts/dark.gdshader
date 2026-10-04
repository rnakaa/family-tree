// 深さの暗さ。ルアーのまわりだけ、ライトで明るい（なめらかに落ちる光と、すこしあたたかい光の輪）。
shader_type canvas_item;

uniform float darkness = 0.0;
uniform vec2 light_px = vec2(240.0, 90.0);
uniform float light_radius = 70.0;
// 2つ目の光（潜水艇モードの、もう1人の潜水艇）。使わないときは light2_on = 0。
uniform vec2 light2_px = vec2(240.0, 90.0);
uniform float light2_on = 0.0;
uniform vec2 screen_px = vec2(480.0, 270.0);
uniform vec3 tint : source_color = vec3(0.01, 0.02, 0.07);
// 沈没船の中にいるとき：船の中（mask の白）だけを見せ、外を暗くする。
// wreck_rect は mask の左上と大きさ（画面の px）。
uniform sampler2D wreck_mask : filter_linear;
uniform vec4 wreck_rect = vec4(0.0, 0.0, 1.0, 1.0);
uniform float wreck_focus = 0.0;

void fragment() {
	vec2 px = UV * screen_px;
	float d = distance(px, light_px) / light_radius;
	float lit = exp(-d * d * 2.2);
	float d2 = distance(px, light2_px) / light_radius;
	lit = max(lit, exp(-d2 * d2 * 2.2) * light2_on);
	float a = darkness * (1.0 - lit);
	if (wreck_focus > 0.0) {
		vec2 m = (px - wreck_rect.xy) / wreck_rect.zw;
		float inside = 0.0;
		if (m.x >= 0.0 && m.y >= 0.0 && m.x <= 1.0 && m.y <= 1.0) {
			inside = texture(wreck_mask, m).r;
		}
		a = max(a * (1.0 - 0.45 * wreck_focus * inside), wreck_focus * 0.78 * (1.0 - inside) * (1.0 - lit * 0.5));
	}
	COLOR = vec4(tint, clamp(a, 0.0, 0.94));
}
