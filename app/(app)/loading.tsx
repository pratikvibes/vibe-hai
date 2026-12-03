import { SkelPage } from '@/components/Skeletons';

/* Shown inside the app frame while a page's code is loading. */
export default function Loading() {
  return <SkelPage rows={8} />;
}
