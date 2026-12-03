/* Auth / 404 disc: the same CD as the player, but with a plain printed label (no logo). */
export default function BrandCd() {
  return (
    <div className="cdp on brand" role="img" aria-label="Spinning disc">
      <div className="cdp-body">
        <div className="cdp-disc">
          <div className="cdp-spin">
            <div className="cdp-art brand-art" />
            <i className="cdp-grooves" />
          </div>
          <i className="cdp-ring" /><i className="cdp-hub" /><i className="cdp-sheen" />
        </div>
      </div>
    </div>
  );
}
