// 深さの暗さ。ルアーのまわりだけ、ライトで明るい。ふちはディザで、ドット絵らしく。
shader_type canvas_item;

uniform float darkness = 0.0;
uniform vec2 light_px = vec2(240.0, 90.0);
uniform float light_radius = 70.0;
uniform vec2 screen_px = vec2(480.0, 270.0);
uniform vec3 tint : source_color = vec3(0.02, 0.03, 0.10);

const float BAYER[16] = { 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 };

float bayer4(vec2 p) {
	int x = int(mod(p.x, 4.0));
	int y = int(mod(p.y, 4.0));
	return (BAYER[y * 4 + x] + 0.5) / 16.0;
}

void fragment() {
	vec2 px = floor(UV * screen_px);
	float d = distance(px, light_px) / light_radius;
	float lit = clamp(1.0 - d * d, 0.0, 1.0);
	float a = darkness * (1.0 - lit);
	// 4段に分け、境目はディザ。
	a = floor(a * 4.0 + bayer4(px)) / 4.0;
	COLOR = vec4(tint, clamp(a, 0.0, 0.92));
}
