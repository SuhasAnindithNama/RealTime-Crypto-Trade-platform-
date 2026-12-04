import floorAsset from "@/assets/trading_floor.png.asset.json";
import bullAsset from "@/assets/bull_market.jpg.asset.json";

/**
 * Fixed decorative background: the trading-floor photo on the left half, the
 * bull-market engraving on the right half, both masked toward the middle so
 * the content column stays readable. Purely presentational.
 */
export function Backdrop() {
  return (
    <div aria-hidden className="qf-backdrop">
      <div
        className="qf-backdrop__half qf-backdrop__half--left"
        style={{ backgroundImage: `url(${floorAsset.url})` }}
      />
      <div
        className="qf-backdrop__half qf-backdrop__half--right"
        style={{ backgroundImage: `url(${bullAsset.url})` }}
      />
      <div className="qf-backdrop__scrim" />
    </div>
  );
}
