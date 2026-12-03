import { Suspense } from 'react';
import WrappedView from './WrappedView';
import { SkelStats } from '@/components/Skeletons';
export default function Page() { return <Suspense fallback={<><i className="sk title-sk" /><SkelStats /></>}><WrappedView /></Suspense>; }
