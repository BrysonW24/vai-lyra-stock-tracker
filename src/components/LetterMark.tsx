/**
 * A channel, exchange or source mark drawn locally: a coloured letter badge. No image is requested
 * from anywhere, so a reader's browser never calls a third party just to show a name.
 */
function hueOf(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
  return Math.abs(hash) % 360;
}

export function LetterMark({ name, size = 16, className = '' }: { name: string; size?: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={name}
      data-letter-mark
      className={`inline-grid shrink-0 place-items-center rounded font-semibold text-white ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.58)), backgroundColor: `hsl(${hueOf(name)}, 55%, 38%)` }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
