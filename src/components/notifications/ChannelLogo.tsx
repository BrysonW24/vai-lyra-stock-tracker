import Image from 'next/image';

type Brand = 'telegram' | 'whatsapp' | 'slack';

/** Decorative beside a visible channel name. The brand originals ship with Lyra. */
export function ChannelLogo({ channel, size = 36 }: { channel: Brand; size?: number }) {
  const padding = channel === 'telegram' ? 0 : Math.round(size * 0.12);
  const side = size - padding * 2;
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center bg-white align-middle"
      style={{ width: size, height: size, borderRadius: channel === 'slack' ? '25%' : '50%' }}
    >
      <Image src={`/logos/${channel}.svg`} alt="" width={side} height={side} unoptimized />
    </span>
  );
}
