shader_type canvas_item;
// ドット絵の形だけを、一色の影絵にする（タイトルの船・遠くの生きもの）。
// rim は上の縁だけ、うしろの光でほんのり明るくする量。

uniform vec4 tint : source_color = vec4(0.05, 0.06, 0.12, 1.0);
uniform vec4 rim_color : source_color = vec4(1.0, 0.8, 0.6, 1.0);
uniform float rim = 0.0;

void fragment() {
	float a = texture(TEXTURE, UV).a;
	float above = texture(TEXTURE, UV - vec2(0.0, TEXTURE_PIXEL_SIZE.y)).a;
	vec3 c = mix(tint.rgb, rim_color.rgb, rim * a * (1.0 - above));
	COLOR = vec4(c, a * tint.a * COLOR.a);
}
