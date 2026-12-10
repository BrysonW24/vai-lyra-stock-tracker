
interface SourceFaviconProps {
  domain: string;
  sourceName: string;
}

/**
 * SourceFavicon - logo-first fallback to deterministic coloured letter badge.
 * Always the local hue-hashed letter: no favicon service is called from the reader's browser.
 */
export function SourceFavicon({ domain, sourceName }: SourceFaviconProps) {
  // Extract first letter from source name for badge
  const letter = sourceName.charAt(0).toUpperCase();

  // Deterministic colour based on domain hash
  function hashStringToHue(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash) % 360;
  }

  const hue = hashStringToHue(domain);

  // Generate background colour from hue (using HSL)
  const bgColor = `hsl(${hue}, 65%, 35%)`;
  const textColor = '#ffffff';

  return (
    <div
      className="grid h-8 w-8 shrink-0 place-items-center rounded border border-line-strong text-xs font-semibold"
      style={{ backgroundColor: bgColor, color: textColor }}
      title={sourceName}
    >
      {letter}
    </div>
  );
}
