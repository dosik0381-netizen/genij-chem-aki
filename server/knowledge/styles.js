/**
 * Built-in looks. `prompt` describes only how the result looks (light, colour,
 * texture, camera or drawing technique), never what is in it, so a style can be
 * added to any request. No living artists or studios are named.
 */
export const BUILTIN_STYLES = [
  // Photo
  {
    id: 'sty_b_editorial-portrait',
    name: 'Журнальный портрет',
    description: 'Мягкий студийный свет, спокойный фон, живая кожа без пластика',
    kind: 'image',
    palette: ['#e9e3dc', '#b89f8a', '#5d4a41', '#22201f'],
    prompt:
      'Editorial magazine portrait photography, 85mm lens at f/2.8, one large soft key light from the side with a gentle falloff, seamless muted backdrop, natural skin with visible pores and fine hair, restrained neutral colour grading, calm confident mood, clean negative space, crisp focus on the eyes, subtle film-like contrast.',
  },
  {
    id: 'sty_b_studio-product',
    name: 'Предметная съёмка',
    description: 'Чистый студийный кадр для карточки товара',
    kind: 'image',
    palette: ['#ffffff', '#f1f1ef', '#c9ccce', '#6f7478'],
    prompt:
      'High-end commercial product photography, three-point softbox lighting, seamless light background with a soft contact shadow, slightly elevated 45-degree angle, 70mm lens at f/8, everything tack sharp, accurate colours and materials, controlled reflections, no clutter, premium catalogue look with generous empty space.',
  },
  {
    id: 'sty_b_natural-film',
    name: 'Плёнка и дневной свет',
    description: 'Тёплый живой кадр, как на плёночный фотоаппарат',
    kind: 'both',
    palette: ['#f3e2c4', '#d9a670', '#8f9a74', '#4e5b57'],
    prompt:
      'Shot on 35mm colour negative film in natural window or late afternoon light, warm highlights and slightly green shadows, visible fine grain, gentle halation around bright edges, soft contrast, honest unposed feeling, shallow depth of field with a 50mm lens, faded blacks, relaxed everyday atmosphere.',
  },
  {
    id: 'sty_b_night-flash',
    name: 'Ночная вспышка',
    description: 'Дерзкий кадр со вспышкой в лоб, как на вечеринке',
    kind: 'image',
    palette: ['#f7f3ea', '#d83a3a', '#2a2f45', '#0b0c10'],
    prompt:
      'Direct on-camera flash at night, compact point-and-shoot camera look, bright subject against a dark falling-off background, hard-edged shadow right behind, saturated accents, glossy skin highlights, slight motion blur in the background lights, casual snapshot framing, raw energetic party mood, mild digital noise.',
  },
  {
    id: 'sty_b_black-white',
    name: 'Чёрно-белое фото',
    description: 'Глубокие тени, фактура, классика',
    kind: 'both',
    palette: ['#f5f5f5', '#a9a9a9', '#4a4a4a', '#0d0d0d'],
    prompt:
      'Classic black and white photography, rich tonal range from deep blacks to clean whites, strong directional light that carves out shapes, pronounced texture, fine silver grain, simple geometric composition, 50mm lens, timeless and quiet mood, no colour tint, no digital sharpness.',
  },
  {
    id: 'sty_b_macro',
    name: 'Макро',
    description: 'Мир вблизи: капли, волокна, фактура',
    kind: 'both',
    palette: ['#dfeee2', '#7fb069', '#2f6b4f', '#10231c'],
    prompt:
      'Extreme macro photography with a 100mm macro lens, paper-thin plane of focus, enormous detail in fibres, droplets and surface texture, soft diffused side light, creamy blurred background of pure colour, tiny specular highlights, slow and attentive mood, scientific clarity with a poetic touch.',
  },
  {
    id: 'sty_b_food',
    name: 'Аппетитная еда',
    description: 'Свет из окна, пар, капли, хочется съесть',
    kind: 'both',
    palette: ['#fff6e6', '#e8a24a', '#a8431f', '#3d2a1e'],
    prompt:
      'Appetising food photography, soft window light from behind and one side, glistening highlights on fresh textures, rising steam where natural, shallow depth of field, 60mm macro lens, close three-quarter angle, warm balanced colours, rustic ceramics, linen and wood around, crumbs and drips left as they are, inviting homely mood.',
  },
  {
    id: 'sty_b_architecture',
    name: 'Архитектура и интерьер',
    description: 'Ровные линии, воздух и дневной свет',
    kind: 'both',
    palette: ['#f4f1ec', '#cfc6b8', '#8a8f8c', '#39424a'],
    prompt:
      'Professional architectural and interior photography, 24mm tilt-shift lens, perfectly straight verticals, eye-level camera, bright balanced daylight mixed with subtle warm lamps, true material textures of wood, stone and fabric, wide airy composition, deep focus, calm lived-in feeling, magazine quality, no distortion.',
  },
  {
    id: 'sty_b_street',
    name: 'Уличный репортаж',
    description: 'Случайный момент большого города',
    kind: 'both',
    palette: ['#e6dfd3', '#c96f3b', '#4b6478', '#1d2226'],
    prompt:
      'Candid street photography, 35mm lens at eye level, decisive moment, layered foreground and background, available light with strong sun and long shadows or wet evening reflections, slightly tilted unposed framing, realistic colours, moderate grain, busy but readable composition, documentary honesty and curiosity.',
  },
  {
    id: 'sty_b_retro-90s',
    name: 'Семейный альбом 90-х',
    description: 'Мыльница, тёплый оттенок, лёгкая ностальгия',
    kind: 'image',
    palette: ['#f6e7c9', '#e07a4f', '#6d8f8a', '#5a3b32'],
    prompt:
      'Snapshot from a 1990s family photo album, inexpensive compact film camera with a small flash, warm yellowish cast, slightly washed-out colours, soft focus towards the corners, visible grain and a few dust specks, centred simple framing, rounded print feeling, cosy nostalgic mood.',
  },

  // Cinema
  {
    id: 'sty_b_thriller',
    name: 'Кино: триллер',
    description: 'Холодный свет, тревога, резкие тени',
    kind: 'both',
    palette: ['#9db4b8', '#3f5a63', '#1b2a30', '#c2762e'],
    prompt:
      'Cinematic thriller look, anamorphic lens with subtle horizontal flares, low-key lighting from a single practical source, cold teal shadows with a small sodium-orange accent, light haze in the air, slow creeping camera, tight uneasy framing with empty space behind the subject, high contrast, fine film grain, quiet tense atmosphere.',
  },
  {
    id: 'sty_b_warm-drama',
    name: 'Кино: тёплая драма',
    description: 'Золотой час, близкие планы, нежность',
    kind: 'both',
    palette: ['#f8dcae', '#d98e4a', '#8c5a3c', '#3a2c2a'],
    prompt:
      'Intimate cinematic drama, golden hour backlight and soft window light, 50mm and 85mm lenses wide open, warm amber highlights with gentle brown shadows, handheld camera that breathes slowly, close framing on faces and hands, natural skin tones, soft film grain, tender reflective mood, unhurried pace.',
  },
  {
    id: 'sty_b_epic',
    name: 'Кино: эпик',
    description: 'Огромный масштаб, облака, величие',
    kind: 'both',
    palette: ['#d9e0e6', '#b88a4b', '#54687a', '#1f2630'],
    prompt:
      'Epic large-format cinema, sweeping wide shots on a 24mm lens, tiny figures against a monumental scale, dramatic sky with shafts of light through clouds, slow crane and aerial moves, rich detail into the distance, atmospheric perspective, steel-blue shadows and gold highlights, orchestral grandeur, solemn and awe-inspiring mood.',
  },
  {
    id: 'sty_b_documentary',
    name: 'Документальное кино',
    description: 'Честная камера с плеча и живой звук',
    kind: 'both',
    palette: ['#dcd8cf', '#9a8f7c', '#5f6f63', '#2b2d2b'],
    prompt:
      'Observational documentary footage, handheld shoulder camera with small natural corrections, available light only, realistic muted colours, 35mm lens at eye level, unstaged behaviour, real textures and imperfections, focus found during the shot, location sound with room tone, respectful and attentive mood, no glossy effects.',
  },
  {
    id: 'sty_b_music-video',
    name: 'Музыкальный клип',
    description: 'Неон, ритм и движение камеры',
    kind: 'both',
    palette: ['#ff3d81', '#7a4dff', '#19c3d6', '#120f1f'],
    prompt:
      'Stylised music video look, saturated neon gels in magenta, violet and cyan, wet reflective surfaces, light haze and lens flares, wide 18mm lens close to the subject, energetic camera with whip pans and push-ins cut to the beat, strong silhouettes, glossy highlights, bold confident mood, deep clean blacks.',
  },
  {
    id: 'sty_b_commercial',
    name: 'Рекламный ролик',
    description: 'Глянцевая картинка, чистый свет, плавная камера',
    kind: 'both',
    palette: ['#ffffff', '#f3c96b', '#3aa0c9', '#24303a'],
    prompt:
      'Polished television commercial look, bright high-key lighting with crisp rim light, clean uncluttered set, vivid but natural colours, smooth motorised slider and macro push-in shots, shallow depth of field, slow-motion accents on texture and splashes, perfect surfaces, optimistic fresh mood, space left for a caption.',
  },
  {
    id: 'sty_b_vhs',
    name: 'Видеокассета',
    description: 'Домашняя видеокамера, помехи и сдвиг цвета',
    kind: 'both',
    palette: ['#d8c9b0', '#b5545b', '#4f7f8c', '#2a2733'],
    prompt:
      'Home video from a consumer camcorder on analogue tape, low resolution with soft edges, colour bleeding and slight chroma shift, horizontal tracking noise, interlaced motion, blown-out highlights, automatic zoom and focus hunting, on-axis camera light indoors, playful amateur framing, warm nostalgic mood.',
  },

  // Illustration
  {
    id: 'sty_b_watercolour',
    name: 'Акварель',
    description: 'Прозрачные заливки, подтёки, белая бумага',
    kind: 'both',
    palette: ['#fbf7ee', '#a9cfe0', '#e6a6a1', '#7b9a6d'],
    prompt:
      'Loose traditional watercolour on cold-pressed paper, transparent layered washes, wet-on-wet blooms and soft bleeding edges, visible paper grain, unpainted white used as light, light pencil construction lines showing through, limited fresh palette, a few confident dark accents, airy delicate mood, hand-painted imperfections.',
  },
  {
    id: 'sty_b_ink',
    name: 'Тушь и перо',
    description: 'Линия, штрих и пятно',
    kind: 'both',
    palette: ['#f6f1e7', '#1a1a1a', '#6b6b6b'],
    prompt:
      'Black ink illustration with a dip pen and brush on cream paper, expressive line of varied width, cross-hatching for volume, solid black shapes balanced with empty paper, occasional splatter and dry-brush texture, no colour, strong graphic contrast, confident hand-drawn character, slightly literary mood.',
  },
  {
    id: 'sty_b_flat-vector',
    name: 'Плоский вектор',
    description: 'Простые формы и чистые цвета для сайта и презентации',
    kind: 'both',
    palette: ['#fff4e0', '#ff8a5b', '#2f6fed', '#1f2a44'],
    prompt:
      'Modern flat vector illustration, simplified geometric shapes, clean smooth edges, no outlines, limited palette of four or five harmonious colours, subtle two-step shading, generous negative space, balanced friendly composition, consistent stroke-free iconography, crisp at any size, contemporary product-website look.',
  },
  {
    id: 'sty_b_gouache-book',
    name: 'Детская книга',
    description: 'Гуашь, уютные цвета, добрый характер',
    kind: 'both',
    palette: ['#fdf0d5', '#f2a65a', '#6aa39a', '#c8553d', '#3d405b'],
    prompt:
      "Children's picture-book illustration in gouache, matte opaque brushwork with visible strokes, rounded friendly shapes, warm layered backgrounds, soft lamp-like light, cosy muted colours with one bright accent, small amusing details to discover, gentle paper texture, kind and safe bedtime-story mood.",
  },
  {
    id: 'sty_b_comic',
    name: 'Комикс',
    description: 'Контур, растр и динамика',
    kind: 'both',
    palette: ['#ffe14d', '#e63946', '#1d7bbf', '#14141c'],
    prompt:
      'Dynamic comic book art, bold black contour lines of varied weight, flat saturated colours with halftone dot shading, dramatic foreshortening and low camera angles, speed lines and strong cast shadows, high contrast, slightly offset vintage print texture, energetic adventurous mood, clear readable silhouettes.',
  },
  {
    id: 'sty_b_pixel-art',
    name: 'Пиксель-арт',
    description: 'Как в старой игровой приставке',
    kind: 'both',
    palette: ['#29adff', '#ff77a8', '#ffec27', '#008751', '#1d2b53'],
    prompt:
      'Detailed 16-bit pixel art, strict square pixel grid with no anti-aliasing or blur, limited palette of about thirty-two colours, careful dithering for gradients, clean one-pixel outlines, side-view or three-quarter game scene, readable sprites, soft ambient glow painted in pixels, nostalgic console game mood.',
  },
  {
    id: 'sty_b_isometric',
    name: 'Изометрия',
    description: 'Маленький аккуратный мир под углом',
    kind: 'both',
    palette: ['#eef3f8', '#8ecae6', '#ffb703', '#fb8500', '#264653'],
    prompt:
      'Isometric miniature diorama, orthographic camera at a true isometric angle, tidy modular geometry with small bevelled edges, soft global illumination and delicate contact shadows, pastel palette with a few vivid accents, crisp tiny details, plain light background, everything in focus, charming toy-like mood.',
  },
  {
    id: 'sty_b_clay',
    name: 'Пластилин',
    description: 'Лепные фигурки, отпечатки пальцев, мягкий свет',
    kind: 'both',
    palette: ['#ffd9c0', '#f28482', '#84a59d', '#f6bd60', '#5b4b49'],
    prompt:
      'Handmade clay stop-motion look, rounded sculpted forms with visible fingerprints and small dents, matte plasticine surfaces, miniature set with simple props, soft studio light and gentle shadows, shallow depth of field like a real tabletop shoot, slightly stepped twelve-frames-per-second movement, cheerful tactile mood.',
  },
  {
    id: 'sty_b_paper-cut',
    name: 'Бумажная аппликация',
    description: 'Слои цветной бумаги и тени между ними',
    kind: 'both',
    palette: ['#f7ede2', '#f5cac3', '#84a59d', '#f28482', '#355070'],
    prompt:
      'Layered paper-cut artwork, separate sheets of textured coloured paper with clean knife-cut edges, real soft shadows between layers that create depth, simplified silhouettes, restrained harmonious palette, frontal shadow-box composition, slight curl of the paper, warm side light, quiet handcrafted fairy-tale mood.',
  },
  {
    id: 'sty_b_anime',
    name: 'Аниме',
    description: 'Чистая линия, сияющее небо, живые эмоции',
    kind: 'both',
    palette: ['#bde0fe', '#ffafcc', '#ffc857', '#3a5a98', '#2b2d42'],
    prompt:
      'Modern hand-drawn anime film look, clean thin line art, cel shading with two tones and soft gradients, luminous painted backgrounds with detailed skies and foliage, expressive eyes and readable gestures, warm rim light, floating dust and light particles, vivid yet gentle colours, hopeful emotional mood.',
  },
  {
    id: 'sty_b_risograph',
    name: 'Ризограф',
    description: 'Две-три краски, зерно и лёгкое смещение печати',
    kind: 'image',
    palette: ['#f8f4e8', '#ff5a5f', '#0f5fa8', '#ffc72c'],
    prompt:
      'Risograph print aesthetic with two or three spot inks on uncoated off-white paper, coarse grain and halftone texture, overprinted areas that create extra colours, slight misregistration of layers, simplified bold shapes, flat graphic composition, uneven ink coverage, independent poster and zine mood.',
  },
  {
    id: 'sty_b_blueprint',
    name: 'Технический чертёж',
    description: 'Белые линии на синем, разрезы и выноски',
    kind: 'image',
    palette: ['#0b3d66', '#14557f', '#dfefff', '#ffffff'],
    prompt:
      'Technical blueprint drawing, precise thin white lines on deep blue paper, orthographic and exploded views, construction lines, hatching and dimension arrows, faint square grid, consistent line weights, slightly worn paper with fold marks, rational engineering clarity, flat even lighting, no photographic elements.',
  },
  {
    id: 'sty_b_collage',
    name: 'Коллаж',
    description: 'Вырезки, рваная бумага и неожиданные масштабы',
    kind: 'both',
    palette: ['#efe6d5', '#d1495b', '#00798c', '#edae49', '#30343f'],
    prompt:
      'Mixed-media collage of cut-out vintage photographs, torn coloured paper, printed patterns and tape, playful mismatched scales, rough scissor edges with small shadows, halftone and aged paper textures, bold blocks of flat colour, surreal but balanced composition, handmade magazine energy, witty mood.',
  },
  {
    id: 'sty_b_oil',
    name: 'Масляная живопись',
    description: 'Плотный мазок, глубокий цвет, музейный свет',
    kind: 'both',
    palette: ['#e8cf9a', '#a65e2e', '#4a5d4f', '#2a1f1c'],
    prompt:
      'Classical oil painting on canvas, visible impasto brushstrokes and canvas weave, rich layered glazes, directional light from one side emerging from a warm dark background, subtle colour transitions in shadows, painterly edges that are sharp only at the focus, dignified museum mood, light varnish sheen.',
  },
];

const byId = new Map(BUILTIN_STYLES.map((style) => [style.id, style]));

export function builtinStyle(id) {
  return byId.get(id) ?? null;
}
