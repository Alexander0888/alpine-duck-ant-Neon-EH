import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Minimal FileReader polyfill for Node.js so GLTFExporter binary mode works natively
if (typeof globalThis.FileReader === 'undefined') {
  class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    onload: (() => void) | null = null;
    onerror: ((err: unknown) => void) | null = null;

    async readAsArrayBuffer(blob: Blob): Promise<void> {
      try {
        this.result = await blob.arrayBuffer();
        this.onload?.();
        this.onloadend?.();
      } catch (err) {
        this.onerror?.(err);
      }
    }

    async readAsDataURL(blob: Blob): Promise<void> {
      try {
        const ab = await blob.arrayBuffer();
        const b64 = Buffer.from(ab).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        this.onload?.();
        this.onloadend?.();
      } catch (err) {
        this.onerror?.(err);
      }
    }
  }
  (globalThis as unknown as Record<string, unknown>).FileReader = NodeFileReader;
}

export async function exportToGlb(
  object: THREE.Object3D,
  outPath: string,
  animations: THREE.AnimationClip[] = [],
): Promise<number> {
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(object, {
    binary: true,
    animations,
    onlyVisible: true,
    truncateDrawRange: true,
  });

  if (!(result instanceof ArrayBuffer)) {
    throw new Error(`Expected binary ArrayBuffer from GLTFExporter for ${outPath}`);
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const buf = Buffer.from(result);
  await fs.writeFile(outPath, buf);
  return buf.length;
}
