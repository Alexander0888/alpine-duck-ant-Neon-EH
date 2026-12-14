import fs from 'node:fs/promises';
import path from 'node:path';

interface PolyHavenAssetInfo {
  name: string;
  authors: Record<string, string>;
  categories?: string[];
  tags?: string[];
}

interface DownloadRecord {
  id: string;
  name: string;
  type: 'hdri' | 'texture' | 'model';
  authors: string[];
  license: string;
  sourceUrl: string;
  files: string[];
}

const ROOT = process.cwd();
const TEX_DIR = path.join(ROOT, 'public/assets/textures');
const ENV_DIR = path.join(ROOT, 'public/assets/environment');

const HEADERS = {
  'User-Agent': 'AlpineDuckGameBuilder/1.0 (+https://github.com)',
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return (await res.json()) as T;
}

async function downloadFile(url: string, dest: string): Promise<void> {
  try {
    const stat = await fs.stat(dest);
    if (stat.size > 1000) {
      console.log(`  [cached] ${path.relative(ROOT, dest)}`);
      return;
    }
  } catch {
    // not cached yet
  }
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, buf);
  console.log(`  [saved]  ${path.relative(ROOT, dest)} (${(buf.length / 1024).toFixed(0)} KB)`);
}

function findMatchingTexture(
  catalog: Record<string, PolyHavenAssetInfo>,
  preferredIds: string[],
  keywords: string[],
): string | null {
  for (const id of preferredIds) {
    if (catalog[id]) return id;
  }
  for (const [id, info] of Object.entries(catalog)) {
    const hay = `${id} ${info.name} ${(info.tags ?? []).join(' ')} ${(info.categories ?? []).join(' ')}`.toLowerCase();
    if (keywords.every((k) => hay.includes(k))) return id;
  }
  return null;
}

async function downloadTextureSet(
  slotName: string,
  assetId: string,
  info: PolyHavenAssetInfo,
  records: DownloadRecord[],
): Promise<void> {
  console.log(`Texture [${slotName}] <- ${assetId} (${info.name})`);
  const filesData = await fetchJson<Record<string, any>>(`https://api.polyhaven.com/files/${assetId}`);
  const savedFiles: string[] = [];

  const maps: Array<{ apiKey: string[]; outSuffix: string }> = [
    { apiKey: ['Diffuse', 'diffuse', 'col_1', 'albedo'], outSuffix: 'diff' },
    { apiKey: ['nor_gl', 'Normal'], outSuffix: 'nor' },
    { apiKey: ['Rough', 'roughness'], outSuffix: 'rough' },
  ];

  for (const m of maps) {
    let entry: any = null;
    for (const k of m.apiKey) {
      if (filesData[k]?.['1k']) {
        entry = filesData[k]['1k'];
        break;
      }
    }
    if (!entry) continue;
    const fmt = entry.jpg ?? entry.png;
    if (!fmt?.url) continue;
    const ext = entry.jpg ? 'jpg' : 'png';
    const dest = path.join(TEX_DIR, `${slotName}_${m.outSuffix}.${ext}`);
    await downloadFile(fmt.url, dest);
    savedFiles.push(path.relative(ROOT, dest));
  }

  records.push({
    id: assetId,
    name: info.name,
    type: 'texture',
    authors: Object.keys(info.authors ?? {}),
    license: 'CC0 1.0 Universal',
    sourceUrl: `https://polyhaven.com/a/${assetId}`,
    files: savedFiles,
  });
}

async function main() {
  await fs.mkdir(TEX_DIR, { recursive: true });
  await fs.mkdir(ENV_DIR, { recursive: true });

  const records: DownloadRecord[] = [];

  // 1. Download Alps Field HDRI (1k .hdr)
  console.log('Fetching Poly Haven HDRI catalog...');
  const hdris = await fetchJson<Record<string, PolyHavenAssetInfo>>('https://api.polyhaven.com/assets?t=hdris');
  const hdriId = hdris['alps_field'] ? 'alps_field' : 'kloofendal_48d_partly_cloudy_puresky';
  const hdriInfo = hdris[hdriId];
  console.log(`HDRI <- ${hdriId} (${hdriInfo.name})`);
  const hdriFiles = await fetchJson<Record<string, any>>(`https://api.polyhaven.com/files/${hdriId}`);
  const hdrUrl = hdriFiles.hdri?.['1k']?.hdr?.url;
  if (!hdrUrl) throw new Error(`No 1k hdr URL for ${hdriId}`);
  const hdrDest = path.join(ENV_DIR, 'alps_field_1k.hdr');
  await downloadFile(hdrUrl, hdrDest);
  records.push({
    id: hdriId,
    name: hdriInfo.name,
    type: 'hdri',
    authors: Object.keys(hdriInfo.authors ?? {}),
    license: 'CC0 1.0 Universal',
    sourceUrl: `https://polyhaven.com/a/${hdriId}`,
    files: [path.relative(ROOT, hdrDest)],
  });

  // 2. Fetch Texture catalog & pick realistic Alpine materials
  console.log('Fetching Poly Haven Texture catalog...');
  const textures = await fetchJson<Record<string, PolyHavenAssetInfo>>('https://api.polyhaven.com/assets?t=textures');

  const slots: Array<{ slot: string; preferred: string[]; keywords: string[] }> = [
    {
      slot: 'grass_meadow',
      preferred: ['leafy_grass', 'coast_sand_rocks_02', 'sparse_grass', 'grass_path_2'],
      keywords: ['grass', 'green'],
    },
    {
      slot: 'dirt_path',
      preferred: ['gravel_road', 'brown_mud_leaves_01', 'dirt_aerial_02', 'forrest_ground_01'],
      keywords: ['gravel', 'dirt'],
    },
    {
      slot: 'alpine_rock',
      preferred: ['rock_boulder_dry', 'rock_face_03', 'aerial_rocks_02', 'cliff_side'],
      keywords: ['rock', 'stone'],
    },
    {
      slot: 'chalet_wood',
      preferred: ['dark_wooden_planks', 'wood_planks_dirt', 'weathered_brown_planks', 'plank_flooring_04'],
      keywords: ['wood', 'planks', 'brown'],
    },
    {
      slot: 'barn_wood',
      preferred: ['weathered_planks', 'wood_planks_grey', 'old_wood_planks', 'rough_wood'],
      keywords: ['weathered', 'planks'],
    },
    {
      slot: 'chalet_stone',
      preferred: ['stone_wall', 'castle_wall_slates', 'cobblestone_floor_02', 'medieval_blocks_05'],
      keywords: ['stone', 'wall'],
    },
    {
      slot: 'chalet_plaster',
      preferred: ['white_plaster_02', 'plastered_wall', 'rough_plasterbrick_05'],
      keywords: ['plaster', 'wall'],
    },
    {
      slot: 'roof_tiles',
      preferred: ['roof_slates_02', 'clay_roof_tiles', 'clay_roof_tiles_03', 'roof_tiles_14'],
      keywords: ['roof', 'tile'],
    },
    {
      slot: 'pine_bark',
      preferred: ['bark_brown_02', 'pine_bark', 'tree_bark_01', 'bark_willow'],
      keywords: ['bark', 'brown'],
    },
    {
      slot: 'cobblestone',
      preferred: ['cobblestone_05', 'cobblestone_floor_02', 'cobblestone_large_01'],
      keywords: ['cobblestone'],
    },
  ];

  for (const s of slots) {
    const id = findMatchingTexture(textures, s.preferred, s.keywords);
    if (!id) {
      console.warn(`Could not find Poly Haven texture for ${s.slot}`);
      continue;
    }
    await downloadTextureSet(s.slot, id, textures[id], records);
  }

  await fs.writeFile(
    path.join(ROOT, 'scripts/polyhaven-manifest.json'),
    JSON.stringify(records, null, 2),
    'utf-8',
  );
  console.log(`\nDone! Downloaded ${records.length} CC0 assets from Poly Haven.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
