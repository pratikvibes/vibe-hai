import { Suspense } from 'react';
import WrappedView from './WrappedView';
export default function Page() { return <Suspense fallback={null}><WrappedView /></Suspense>; }
