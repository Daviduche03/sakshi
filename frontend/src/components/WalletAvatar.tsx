import { identicon } from '@/lib/walletName';

/** Local DiceBear-style identicon, deterministic per wallet address. */
export default function WalletAvatar({ address, className = 'size-9' }: { address: string; className?: string }) {
  const { cells, color } = identicon(address);
  const rects: React.ReactNode[] = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3; col++) {
      if (!cells[row * 3 + col]) continue;
      rects.push(<rect key={`${row}-${col}`} x={col} y={row} width={1} height={1} fill={color} />);
      if (col < 2) rects.push(<rect key={`${row}-${4 - col}`} x={4 - col} y={row} width={1} height={1} fill={color} />);
    }
  }
  return (
    <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted ${className}`} aria-hidden="true">
      <svg viewBox="0 0 5 5" className="size-full" shapeRendering="crispEdges">
        {rects}
      </svg>
    </span>
  );
}
