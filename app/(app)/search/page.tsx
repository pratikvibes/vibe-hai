import { Suspense } from 'react';
import SearchView from './SearchView';
import { SkelPage } from '@/components/Skeletons';
export default function Page() { return <Suspense fallback={<SkelPage rows={8} label="Loading search" />}><SearchView /></Suspense>; }
