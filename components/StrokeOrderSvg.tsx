import { PACK_STARTS, strokeOrderPacks } from '@/assets/svgs-still';
import { useColors } from '@/hooks/useTheme';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

/**
 * Stroke-order rendering for a single character, backed by the bundled
 * makemeahanzi SVGs.
 *
 * The SVGs ship as ~75 `.svgpack` bundles (JSON maps of codepoint → svg xml)
 * rather than ~9.5k individual `.svg` assets — see scripts/pack-stroke-svgs.js
 * for why. A pack is fetched and parsed the first time any character inside it
 * is shown, then reused.
 */

/** codepoint → xml, post-`inlineSvgStyles`. Small, so it is never evicted. */
const svgCache = new Map<number, string>();
/** pack index → parsed pack. Capped, since each pack is several hundred KB. */
const packCache = new Map<number, Record<string, string>>();
/** In-flight pack loads, so concurrent characters in one pack share a read. */
const packLoads = new Map<number, Promise<Record<string, string> | null>>();

const PACK_CACHE_LIMIT = 8;

/** Index of the only pack whose codepoint range can contain `codepoint`. */
function packIndexFor(codepoint: number): number | null {
  if (PACK_STARTS.length === 0 || codepoint < PACK_STARTS[0]) return null;
  let lo = 0;
  let hi = PACK_STARTS.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (PACK_STARTS[mid] <= codepoint) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

async function readAssetText(source: number, cacheName: string): Promise<string | null> {
  const asset = Asset.fromModule(source);
  await asset.downloadAsync().catch(() => {});
  const uri = asset.localUri ?? asset.uri;
  if (!uri) return null;
  if (uri.startsWith('http://') || uri.startsWith('https://')) {
    return (await fetch(uri)).text();
  }
  if (uri.startsWith('file://')) {
    return FileSystem.readAsStringAsync(uri);
  }
  const res = await FileSystem.downloadAsync(uri, `${FileSystem.cacheDirectory}${cacheName}`);
  return FileSystem.readAsStringAsync(res.uri);
}

function loadPack(index: number): Promise<Record<string, string> | null> {
  const cached = packCache.get(index);
  if (cached) return Promise.resolve(cached);
  const inFlight = packLoads.get(index);
  if (inFlight) return inFlight;

  const load = (async () => {
    try {
      const raw = await readAssetText(strokeOrderPacks[index], `strokes-${index}.svgpack`);
      if (!raw) return null;
      const pack: Record<string, string> = JSON.parse(raw);
      // Evict oldest first; Map preserves insertion order.
      while (packCache.size >= PACK_CACHE_LIMIT) {
        const oldest = packCache.keys().next();
        if (oldest.done) break;
        packCache.delete(oldest.value);
      }
      packCache.set(index, pack);
      return pack;
    } catch (e: any) {
      console.warn('[StrokeOrderSvg] pack', index, e?.message ?? e);
      return null;
    } finally {
      packLoads.delete(index);
    }
  })();

  packLoads.set(index, load);
  return load;
}

async function getStrokeOrderXml(codepoint: number): Promise<string | null> {
  const cached = svgCache.get(codepoint);
  if (cached) return cached;
  const index = packIndexFor(codepoint);
  if (index === null) return null;
  const pack = await loadPack(index);
  const raw = pack?.[String(codepoint)];
  if (!raw) return null;
  const xml = inlineSvgStyles(raw);
  svgCache.set(codepoint, xml);
  return xml;
}

// react-native-svg doesn't apply CSS rules defined inside <style> blocks, so we
// inline class-based fills as attributes and strip the <style> block. Also
// converts inline `style="transform: …"` on text elements to the `transform`
// attribute (with transform-origin baked in).
function inlineSvgStyles(xml: string): string {
  // Collect `.className { fill: #xxx; }` rules from <style>.
  const classFill: Record<string, string> = {};
  // Collect a `text { … }` rule's key/value pairs.
  const textProps: Record<string, string> = {};
  const styleBlock = xml.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  if (styleBlock) {
    const css = styleBlock[1];
    const classRe = /\.([\w-]+)\s*{\s*fill:\s*([^;}]+)\s*;?\s*}/g;
    let m: RegExpExecArray | null;
    while ((m = classRe.exec(css)) !== null) {
      classFill[m[1]] = m[2].trim();
    }
    const textBlock = css.match(/text\s*{([^}]*)}/);
    if (textBlock) {
      for (const decl of textBlock[1].split(';')) {
        const [k, v] = decl.split(':').map((s) => s?.trim());
        if (k && v) textProps[k] = v;
      }
    }
  }

  // Strip all <style> blocks.
  xml = xml.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');

  // Replace `class="strokeN"` with `fill="#..."` on paths.
  xml = xml.replace(/class="([^"]+)"/g, (full, cls: string) => {
    const fill = classFill[cls];
    return fill ? `fill="${fill}"` : '';
  });

  // Text elements: add fill/stroke/font from the `text { … }` CSS rule, and
  // convert inline `style="transform-origin:Xpx Ypx; transform:scale(1,-1);"`
  // into a transform attribute with the origin baked in.
  xml = xml.replace(/<text([^>]*)>/g, (_full, attrs: string) => {
    const styleMatch = attrs.match(/style="([^"]*)"/);
    let newAttrs = attrs.replace(/style="[^"]*"/, '');
    if (styleMatch) {
      const style = styleMatch[1];
      const originMatch = style.match(/transform-origin:\s*([\d.]+)px\s+([\d.]+)px/);
      const transformMatch = style.match(/transform:\s*([^;]+)/);
      if (transformMatch) {
        const t = transformMatch[1].trim();
        if (originMatch) {
          const [, ox, oy] = originMatch;
          newAttrs += ` transform="translate(${ox} ${oy}) ${t} translate(-${ox} -${oy})"`;
        } else {
          newAttrs += ` transform="${t}"`;
        }
      }
    }
    // Translate CSS font/fill/stroke into SVG attribute names.
    const attrMap: Record<string, string> = {
      'font-family': 'font-family',
      'font-size': 'font-size',
      'font-weight': 'font-weight',
      fill: 'fill',
      stroke: 'stroke',
      'stroke-width': 'stroke-width',
      'stroke-linecap': 'stroke-linecap',
      'stroke-linejoin': 'stroke-linejoin',
      'paint-order': 'paint-order',
    };
    const numericAttrs = new Set(['font-size', 'stroke-width']);
    for (const [k, v] of Object.entries(textProps)) {
      const svgAttr = attrMap[k];
      if (!svgAttr) continue;
      const re = new RegExp(`\\b${svgAttr}="`);
      if (re.test(newAttrs)) continue;
      const cleaned = numericAttrs.has(svgAttr) ? v.replace(/px$/, '') : v;
      newAttrs += ` ${svgAttr}="${cleaned}"`;
    }
    return `<text${newAttrs}>`;
  });
  return xml;
}

export default function StrokeOrderSvg({ codepoint, size }: { codepoint: number; size: number }) {
  const colors = useColors();
  const [xml, setXml] = useState<string | null>(() => svgCache.get(codepoint) ?? null);

  useEffect(() => {
    let cancelled = false;
    const cached = svgCache.get(codepoint);
    if (cached) {
      setXml(cached);
      return;
    }
    setXml(null);
    getStrokeOrderXml(codepoint).then((result) => {
      if (!cancelled) setXml(result);
    });
    return () => {
      cancelled = true;
    };
  }, [codepoint]);

  // Characters with no bundled SVG fall back to the plain glyph.
  if (!xml) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: size * 0.5, color: colors.text }}>
          {String.fromCodePoint(codepoint)}
        </Text>
      </View>
    );
  }
  return (
    <View style={{ backgroundColor: colors.strokePanel, borderRadius: 12 }}>
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}
