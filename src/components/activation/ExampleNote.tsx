import { DataMark } from '@/components/phone/DataLabel';

/** Sits right above the figures in a setup scene: they are invented, and must say so (the one Example mark, row 518). */
export function ExampleNote() {
  return (
    <p className="mb-3 flex items-center justify-center gap-2 whitespace-nowrap font-mono text-[11px] text-ink-2">
      <DataMark kind="example" />
      <span className="whitespace-nowrap">Made-up figures</span>
    </p>
  );
}
