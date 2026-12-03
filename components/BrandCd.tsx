/* Auth brand panel disc: same classic CD, brand mark on an accent ring instead of a cover. */
export default function BrandCd() {
  return (
    <div className="cdp on brand" role="img" aria-label="Vibe Hai">
      <div className="cdp-body">
        <div className="cdp-disc">
          <div className="cdp-spin">
            <div className="cdp-art brand-art" />
            <i className="cdp-ring" /><i className="cdp-hub" />
          </div>
          <i className="cdp-sheen" />
        </div>
      </div>
    </div>
  );
}
