export default function CoinCell({ image, name, symbol, size = 24 }: {
  image?: string;
  name: string;
  symbol: string;
  size?: number;
}) {
  return (
    <span className="coin-cell">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote CoinGecko logos, no optimisation needed
        <img src={image} alt="" width={size} height={size} loading="lazy" />
      ) : (
        <span className="coin-fallback" style={{ width: size, height: size }}>{symbol.slice(0, 1)}</span>
      )}
      <span className="coin-symbol">{symbol}</span>
      <span className="coin-name">{name}</span>
    </span>
  );
}
