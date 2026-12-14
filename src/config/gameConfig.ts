export type GraphicsQuality = 'low' | 'medium' | 'high';

export type DistrictId = 'south_meadow' | 'center_village' | 'west_farm' | 'east_forest' | 'north_foothills';

export interface BarnSpotConfig {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  z: number;
  /** Y rotation in radians: +Z in barn local space is the open front doorway */
  rotationY: number;
  hintGeneral: string;
  hintSpecific: string;
  decoyType: 'orchard_shed' | 'hay_camp' | 'wood_pile' | 'boulder_grove';
}

export interface GameConfig {
  map: {
    playableSize: number;
    halfSize: number;
    borderMargin: number;
    maxElevation: number;
    playerStart: { x: number; z: number; yaw: number };
    safeStartRadius: number;
  };
  duck: {
    runSpeed: number;
    flySpeed: number;
    flightHeight: number;
    flightMaxDuration: number;
    flightRegenDelay: number;
    flightRegenDuration: number;
    acceleration: number;
    deceleration: number;
    airAcceleration: number;
    collisionRadius: number;
    standingHeight: number;
    maxHearts: number;
    invulnerabilityDuration: number;
  };
  camera: {
    distance: number;
    flightDistance: number;
    barnDistance: number;
    heightOffset: number;
    fov: number;
    minPitch: number;
    maxPitch: number;
    followSmooth: number;
    collisionPadding: number;
  };
  hunters: {
    count: number;
    patrolSpeed: number;
    chaseSpeed: number;
    detectionRange: number;
    fovDegrees: number;
    searchDuration: number;
    alertDuration: number;
    collisionRadius: number;
    eyeHeight: number;
    hearingRadius: number;
  };
  corks: {
    speed: number;
    fireInterval: number;
    telegraphDuration: number;
    maxDistance: number;
    hitRadius: number;
    poolSize: number;
  };
  hints: {
    firstHintDelaySeconds: number;
    secondHintDelaySeconds: number;
  };
  victory: {
    hideDurationSeconds: number;
  };
  barn: {
    width: number;
    length: number;
    height: number;
    minDistanceFromStart: number;
    spots: BarnSpotConfig[];
  };
  simulation: {
    fixedTimeStep: number;
    maxFrameDelta: number;
  };
}

export const GAME_CONFIG: GameConfig = {
  map: {
    playableSize: 300,
    halfSize: 150,
    borderMargin: 6,
    maxElevation: 14.5,
    playerStart: { x: 0, z: 118, yaw: Math.PI }, // Facing North toward village & Alps!
    safeStartRadius: 42,
  },
  duck: {
    runSpeed: 5.0,
    flySpeed: 7.5, // Exactly 1.5x runSpeed
    flightHeight: 3.5,
    flightMaxDuration: 5.0,
    flightRegenDelay: 2.0,
    flightRegenDuration: 10.0,
    acceleration: 28.0,
    deceleration: 24.0,
    airAcceleration: 18.0,
    collisionRadius: 0.36,
    standingHeight: 0.45,
    maxHearts: 3,
    invulnerabilityDuration: 2.0,
  },
  camera: {
    distance: 3.6,
    flightDistance: 4.5,
    barnDistance: 2.35,
    heightOffset: 1.55,
    fov: 68,
    minPitch: -0.18,
    maxPitch: 1.05,
    followSmooth: 10.5,
    collisionPadding: 0.28,
  },
  hunters: {
    count: 6,
    patrolSpeed: 1.4,
    chaseSpeed: 3.3,
    detectionRange: 30.0,
    fovDegrees: 110,
    searchDuration: 7.0,
    alertDuration: 0.45,
    collisionRadius: 0.48,
    eyeHeight: 1.62,
    hearingRadius: 7.5,
  },
  corks: {
    speed: 10.0,
    fireInterval: 3.0,
    telegraphDuration: 0.8,
    maxDistance: 35.0,
    hitRadius: 0.46,
    poolSize: 24,
  },
  hints: {
    firstHintDelaySeconds: 120,
    secondHintDelaySeconds: 90,
  },
  victory: {
    hideDurationSeconds: 2.0,
  },
  barn: {
    width: 5.2,
    length: 7.2,
    height: 4.6,
    minDistanceFromStart: 120,
    // All 8 curated spots verified >= 122m from playerStart (0, 118), tucked naturally into terrain/scenery!
    spots: [
      {
        id: 'west_orchard',
        name: 'За старым фруктовым садом',
        district: 'west_farm',
        x: -116,
        z: 42, // dist from (0,118) = 138.7m
        rotationY: Math.PI * 0.35,
        hintGeneral: 'Кажется, стоит осмотреть западные фермы и сады за деревней.',
        hintSpecific: 'За старым фруктовым садом на западе, за деревянной изгородью, прячется старый амбар.',
        decoyType: 'orchard_shed',
      },
      {
        id: 'east_spruce_edge',
        name: 'На краю леса за группой елей',
        district: 'east_forest',
        x: 116,
        z: 36, // dist = 142.0m
        rotationY: -Math.PI * 0.45,
        hintGeneral: 'Кажется, стоит поискать на восточной окраине, у самого леса.',
        hintSpecific: 'Пройди в восточный лес и загляни за плотную группу высоких елей возле лесной тропы.',
        decoyType: 'wood_pile',
      },
      {
        id: 'nw_pasture_hill',
        name: 'За холмом возле пастбища',
        district: 'west_farm',
        x: -102,
        z: -56, // dist = 201.7m
        rotationY: Math.PI * 0.22,
        hintGeneral: 'Проверь дальние пастбища на северо-западе за деревней.',
        hintSpecific: 'Обойди высокий зелёный холм за коровьим пастбищем на северо-западе — там укрыт амбар.',
        decoyType: 'hay_camp',
      },
      {
        id: 'north_secluded_farm',
        name: 'За отдалённым фермерским домом',
        district: 'north_foothills',
        x: -28,
        z: -114, // dist = 233.7m
        rotationY: Math.PI * 0.08,
        hintGeneral: 'Осмотрись за церковью, ближе к северным предгорьям и горам.',
        hintSpecific: 'Поднимись на север к уединённой ферме у подножия гор — амбар спрятан позади её шале.',
        decoyType: 'orchard_shed',
      },
      {
        id: 'west_stream_hollow',
        name: 'В небольшой ложбине рядом с ручьём',
        district: 'west_farm',
        x: -124,
        z: 84, // dist = 128.6m
        rotationY: Math.PI * 0.42,
        hintGeneral: 'Попробуй пройти вдоль ручья на запад, ближе к окраине лугов.',
        hintSpecific: 'В тихой зелёной ложбине у самого западного изгиба ручья стоит старый деревянный амбар.',
        decoyType: 'hay_camp',
      },
      {
        id: 'north_stone_wall',
        name: 'За каменной стеной в предгорье',
        district: 'north_foothills',
        x: 42,
        z: -116, // dist = 237.7m
        rotationY: -Math.PI * 0.14,
        hintGeneral: 'Поднимись в северное предгорье за деревней, в сторону скал.',
        hintSpecific: 'За длинной каменной оградой на северо-восточном склоне предгорья скрыт деревянный амбар.',
        decoyType: 'boulder_grove',
      },
      {
        id: 'nw_farmyard_back',
        name: 'На заднем дворе хозяйственного участка',
        district: 'west_farm',
        x: -78,
        z: -102, // dist = 233.4m
        rotationY: Math.PI * 0.3,
        hintGeneral: 'Загляни за хозяйственные постройки между западными лугами и горами.',
        hintSpecific: 'На дальнем заднем дворе северо-западного хозяйства, за стогами сена, приоткрыта дверь амбара.',
        decoyType: 'wood_pile',
      },
      {
        id: 'ne_forest_crag',
        name: 'Между лесом и скалистым выступом',
        district: 'east_forest',
        x: 112,
        z: -74, // dist = 222.3m
        rotationY: -Math.PI * 0.65,
        hintGeneral: 'Исследуй северо-восточную чащу леса у каменных склонов.',
        hintSpecific: 'Между краем елового леса и крупным скалистым выступом на северо-востоке спрятан амбар.',
        decoyType: 'boulder_grove',
      },
    ],
  },
  simulation: {
    fixedTimeStep: 1 / 60,
    maxFrameDelta: 0.1,
  },
};

export interface GraphicsPresetSettings {
  pixelRatioMax: number;
  shadowMapSize: number;
  shadowRadius: number;
  grassCount: number;
  flowerCount: number;
  cloudCount: number;
  treeLodDistance: number;
  fogNear: number;
  fogFar: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPresetSettings> = {
  low: {
    pixelRatioMax: 1.0,
    shadowMapSize: 1024,
    shadowRadius: 2,
    grassCount: 6000,
    flowerCount: 500,
    cloudCount: 10,
    treeLodDistance: 65,
    fogNear: 120,
    fogFar: 950,
  },
  medium: {
    pixelRatioMax: 1.5,
    shadowMapSize: 2048,
    shadowRadius: 3,
    grassCount: 15000,
    flowerCount: 1200,
    cloudCount: 16,
    treeLodDistance: 95,
    fogNear: 150,
    fogFar: 1150,
  },
  high: {
    pixelRatioMax: 2.0,
    shadowMapSize: 2048,
    shadowRadius: 4,
    grassCount: 28000,
    flowerCount: 2200,
    cloudCount: 22,
    treeLodDistance: 135,
    fogNear: 180,
    fogFar: 1350,
  },
};
