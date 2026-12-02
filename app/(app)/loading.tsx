import { RowsSkeleton } from '@/components/TrackRow';

export default function AppLoading() {
  return (
    <div style={{ paddingTop: 24 }} aria-label="Loading">
      <div className="skel" style={{ height: 36, width: '38%', marginBottom: 20 }} />
      <RowsSkeleton count={8} />
    </div>
  );
}
