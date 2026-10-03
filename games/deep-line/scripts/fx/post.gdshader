// 仕上げ（HD-2D ふう）：画面ぜんたいを読み、光のにじみ（ブルーム）・上下のぼかし（ティルトシフト）・
// 四すみの暗さ・色の調子・ひらめき（フラッシュ）をかける。ドット絵は高い解像度の上で、光とぼけだけ
// なめらかにする。UI はこの上の層に描くので、ぼけない。
shader_type canvas_item;

uniform sampler2D screen_tex : hint_screen_texture, filter_linear;
// ぼかさない帯の真ん中（画面の上から 0〜1）と、帯のはば。
uniform float focus_y = 0.55;
uniform float focus_band = 0.22;
uniform float tilt = 1.0;
// 0〜1：画面ぜんたいをぼかす（お店・図鑑・結果のうしろ）。
uniform float blur_all = 0.0;
uniform float bloom = 0.55;
uniform float vignette = 0.45;
uniform vec3 flash_color : source_color = vec3(1.0);
uniform float flash = 0.0;
uniform vec3 grade_shadow : source_color = vec3(0.02, 0.05, 0.10);
uniform vec3 grade_light : source_color = vec3(1.04, 1.0, 0.94);

const int TAPS = 12;

vec3 disk(vec2 uv, vec2 radius) {
	vec3 sum = texture(screen_tex, uv).rgb;
	float golden = 2.39996;
	for (int i = 0; i < TAPS; i++) {
		float r = sqrt((float(i) + 0.5) / float(TAPS));
		float a = float(i) * golden;
		sum += texture(screen_tex, uv + vec2(cos(a), sin(a)) * r * radius).rgb;
	}
	return sum / float(TAPS + 1);
}

void fragment() {
	vec2 uv = SCREEN_UV;
	vec2 texel = SCREEN_PIXEL_SIZE;
	// ティルトシフト：帯から離れるほど、ぼける。
	float away = max(0.0, abs(uv.y - focus_y) - focus_band) / max(0.05, 1.0 - focus_band);
	float amount = clamp(away * 1.6 * tilt + blur_all, 0.0, 1.0);
	vec3 base = texture(screen_tex, uv).rgb;
	// 1 ドット（480×270 の1マス）が、画面の何ピクセルか。ぼけの大きさはドットで決める。
	float art = 1.0 / (texel.y * 270.0);
	vec2 radius = texel * art * 3.0;
	vec3 blurred = amount > 0.01 ? disk(uv, radius * amount) : base;
	vec3 color = mix(base, blurred, smoothstep(0.0, 0.35, amount));
	// ブルーム：明るいところだけを、大きくにじませて足す。
	vec3 glow = vec3(0.0);
	float golden = 2.39996;
	for (int i = 0; i < 10; i++) {
		float r = sqrt((float(i) + 0.5) / 10.0);
		float a = float(i) * golden + 0.7;
		vec3 s = texture(screen_tex, uv + vec2(cos(a), sin(a)) * r * radius * 2.6).rgb;
		float lum = dot(s, vec3(0.299, 0.587, 0.114));
		glow += s * smoothstep(0.78, 1.0, lum);
	}
	color += glow / 10.0 * bloom;
	// 色の調子：暗いところは少し青緑に、明るいところは少しあたたかく。
	color = grade_shadow + color * grade_light;
	// 四すみの暗さ。
	vec2 c = uv - 0.5;
	color *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(c, c) * 2.2);
	color = mix(color, flash_color, flash);
	COLOR = vec4(color, 1.0);
}
