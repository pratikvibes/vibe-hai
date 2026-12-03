/* Auth / 404 record: same vinyl as the player, with a plain printed label (no logo). */
export default function BrandCd() {
  return (
    <div className="cdp on brand" role="img" aria-label="Spinning record">
      <div className="cdp-body">
        <div className="cdp-disc">
          <div className="cdp-spin"><i className="cdp-grooves" /><div className="cdp-art brand-art" /></div>
          <i className="cdp-hub" /><i className="cdp-sheen" />
        </div>
      </div>
    </div>
  );
}
