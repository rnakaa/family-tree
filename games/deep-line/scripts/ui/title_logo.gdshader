shader_type canvas_item;
// ロゴの字：上は夕日の白、下へいくほど海の青（水面から深みへ）。
// top・bottom は、字を描く部品の中での高さ（px）。

uniform vec4 top_color : source_color = vec4(1.0, 0.96, 0.9, 1.0);
uniform vec4 bottom_color : source_color = vec4(0.58, 0.80, 0.88, 1.0);
uniform float top = 0.0;
uniform float bottom = 40.0;

varying float local_y;

void vertex() {
	local_y = VERTEX.y;
}

void fragment() {
	float k = clamp((local_y - top) / max(bottom - top, 1.0), 0.0, 1.0);
	vec3 g = mix(top_color.rgb, bottom_color.rgb, smoothstep(0.0, 1.0, k));
	COLOR.rgb *= g;
}
