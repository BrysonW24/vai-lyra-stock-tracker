
interface SourceFaviconProps {
  domain: string;
  sourceName: string;
}

/**
 * A locally drawn source initial with a stable colour based on its domain.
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
    // A span, not a div: this sits inside paragraphs, and a div in a p is re-parsed by the browser, which
    // no longer matches what React rendered (React error 418). display:grid keeps it block-level as before.
    <span
      className="grid h-8 w-8 shrink-0 place-items-center rounded border border-line-strong text-xs font-semibold"
      style={{ backgroundColor: bgColor, color: textColor }}
      title={sourceName}
    >
      {letter}
    </span>
  );
}
