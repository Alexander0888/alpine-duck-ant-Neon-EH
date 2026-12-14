# Источники и лицензии (CREDITS)

Все используемые внешние ресурсы распространяются по лицензии **CC0 1.0 Universal (Public Domain)**, разрешающей свободное коммерческое и некоммерческое использование и распространение в открытых репозиториях, и сохранены локально в каталоге `public/assets/`.

## 1. HDRI окружение (Poly Haven — CC0 1.0)

| Ресурс | Автор | Лицензия | Источник | Файл в проекте |
|---|---|---|---|---|
| **Alps Field** (`alps_field`) | Andreas Mischok | CC0 1.0 Universal | https://polyhaven.com/a/alps_field | `public/assets/environment/alps_field_1k.hdr` |

## 2. PBR-текстуры (Poly Haven — CC0 1.0)

| Назначение | Название | Авторы | Лицензия | Источник |
|---|---|---|---|---|
| Альпийские луга | **Leafy Grass** (`leafy_grass`) | Charlotte Baglioni | CC0 1.0 Universal | https://polyhaven.com/a/leafy_grass |
| Грунтовые дороги | **Gravel Road** (`gravel_road`) | Amal Kumar | CC0 1.0 Universal | https://polyhaven.com/a/gravel_road |
| Горные камни и валуны | **Rock Boulder Dry** (`rock_boulder_dry`) | Dimitrios Savva, Rico Cilliers | CC0 1.0 Universal | https://polyhaven.com/a/rock_boulder_dry |
| Дерево шале | **Dark Wooden Planks** (`dark_wooden_planks`) | Amal Kumar | CC0 1.0 Universal | https://polyhaven.com/a/dark_wooden_planks |
| Состаренные доски амбара | **Weathered Planks** (`weathered_planks`) | Dario Barresi, Dimitrios Savva | CC0 1.0 Universal | https://polyhaven.com/a/weathered_planks |
| Каменные стены шале | **Stone Wall** (`stone_wall`) | Dario Barresi, Charlotte Baglioni | CC0 1.0 Universal | https://polyhaven.com/a/stone_wall |
| Штукатурка шале и церкви | **White Plaster 02** (`white_plaster_02`) | Rob Tuytel | CC0 1.0 Universal | https://polyhaven.com/a/white_plaster_02 |
| Черепица и сланец крыш | **Roof Slates 02** (`roof_slates_02`) | Rob Tuytel | CC0 1.0 Universal | https://polyhaven.com/a/roof_slates_02 |
| Кора хвойных деревьев | **Bark Brown 02** (`bark_brown_02`) | Rob Tuytel | CC0 1.0 Universal | https://polyhaven.com/a/bark_brown_02 |
| Брусчатка площади | **Cobblestone 05** (`cobblestone_05`) | Rob Tuytel | CC0 1.0 Universal | https://polyhaven.com/a/cobblestone_05 |

## 3. Оригинальные 3D-модели (.glb) и текстуры проекта

Все перечисленные ниже модели, анимации, текстуры и звуки созданы специально для проекта **Alpine Duck / Утка в Альпах** с помощью скриптов генерации (`scripts/build-textures.ts`, `scripts/build-models.ts`) и распространяются вместе с исходным кодом проекта:

- `public/assets/models/mallard_duck.glb` — органическая 3D-модель селезня кряквы с 13 плавными анимациями (`idle`, `idle_look`, `walk`, `run`, `turn_left`, `turn_right`, `wing_spread`, `takeoff`, `fly`, `glide`, `land`, `hit`, `hide`).
- `public/assets/models/alpine_cow.glb` — 3D-модель альпийской коровы с колокольчиком и 3 анимациями (`idle`, `walk`, `graze`) + 4 натуральные текстуры окраса (`cow_brown.png`, `cow_simmental.png`, `cow_holstein.png`, `cow_fawn.png`).
- `public/assets/models/alpine_hunter.glb` — 3D-модель альпийского охотника с рюкзаком, тирольской шляпой, пусковой бутылкой шампанского и 6 анимациями (`idle`, `patrol`, `chase`, `aim`, `shoot`, `search`).
- `public/assets/models/champagne_cork.glb` — 3D-модель пробки от шампанского с текстурой натуральной пробки (`cork_diff.png`, `cork_nor.png`).
- `public/assets/models/hay_bale.glb`, `hay_stack.glb`, `rock_boulder.glb`, `alpine_bird.glb` — тюки и стога сена, гранитные валуны и парящие альпийские птицы.
- `public/assets/textures/duck_body_diff.png`, `duck_wing_diff.png`, `hay_straw_diff.png`, `hay_straw_nor.png`, `pine_frond.png`, `leaf_cluster.png`, `fern_frond.png`, `barn_duck_carving.png`, `window_chalet.png` — авторские текстуры проекта.

## 4. Звуковое оформление и музыка

Вся пространственная звуковая сцена (ветер, горный ручей, пение птиц, далёкий церковный колокол, коровьи колокольчики и мычание, кряканье и взмахи крыльев утки, шаги по земле и мосту, хлопок пробки от шампанского, адаптивная фоновая музыка и победный аккорд) синтезируется в реальном времени через **Web Audio API** (`src/audio/AudioManager.ts`) с использованием 3D `PannerNode` (HRTF), без внешних зависимостей.
